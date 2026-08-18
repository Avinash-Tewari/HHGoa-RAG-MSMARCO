import { DocumentChunk, VectorSearchResult, ChunkingStrategy } from '../types/rag';
import { MSMARCO_XI_SAMPLES } from '../dataset/msmarco';
import { applyChunkingStrategy } from '../chunking/engine';

const QDRANT_REST_URL = process.env.NEXT_PUBLIC_QDRANT_URL || 'http://localhost:6333';
const QDRANT_COLLECTION = 'msmarco_xi_trilingual';

/**
 * Multilingual Normalized TF-IDF Vector Embedding Generator supporting Unicode,
 * Devanagari (Hindi), Bengali, and Latin (English) scripts,
 * with fuzzy substring matching for STT transcription artifacts.
 */
function generateVector(text: string, vocab: string[]): number[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const freqMap: Record<string, number> = {};
  
  for (const w of words) {
    freqMap[w] = (freqMap[w] || 0) + 1;
  }

  const vec = new Array(vocab.length).fill(0);
  for (let i = 0; i < vocab.length; i++) {
    const vocabWord = vocab[i];
    if (freqMap[vocabWord]) {
      vec[i] = 1 + Math.log(freqMap[vocabWord]);
    } else {
      // Substring and stem match for agglutinated or repeated STT tokens (e.g. चंद्रयाचंद्रयान)
      for (const w of words) {
        if (w.length >= 3 && (w.includes(vocabWord) || vocabWord.includes(w))) {
          vec[i] = 0.85;
          break;
        }
      }
    }
  }

  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  
  if (sumSq > 0) {
    const norm = Math.sqrt(sumSq);
    for (let i = 0; i < vec.length; i++) {
      vec[i] /= norm;
    }
  }

  return vec;
}

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length) return 0;
  let dotProduct = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
  }
  return dotProduct;
}

export class FastVectorIndex {
  private chunks: DocumentChunk[] = [];
  private vocab: string[] = [];
  private indexCache: Map<string, number[]> = new Map();
  private strategy: ChunkingStrategy;

  constructor(strategy: ChunkingStrategy = 'fixed') {
    this.strategy = strategy;
    this.buildIndex(strategy);
  }

  public buildIndex(strategy: ChunkingStrategy): void {
    this.strategy = strategy;
    this.chunks = applyChunkingStrategy(MSMARCO_XI_SAMPLES, strategy);
    
    const wordSet = new Set<string>();
    for (const chunk of this.chunks) {
      const words = chunk.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      for (const w of words) {
        if (w.length > 1) wordSet.add(w);
      }
    }
    this.vocab = Array.from(wordSet);

    this.chunks.forEach(chunk => {
      chunk.vector = generateVector(chunk.text, this.vocab);
    });
  }

  public search(query: string, topK: number = 3): { results: VectorSearchResult[]; searchTimeMs: number } {
    const startTime = performance.now();
    
    let queryVector = this.indexCache.get(query);
    if (!queryVector) {
      queryVector = generateVector(query, this.vocab);
      this.indexCache.set(query, queryVector);
    }

    const scored: { chunk: DocumentChunk; score: number }[] = [];

    for (const chunk of this.chunks) {
      if (!chunk.vector) continue;
      const score = cosineSimilarity(queryVector, chunk.vector);
      if (score > 0.15) {
        scored.push({ chunk, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);

    const results = scored.slice(0, topK).map(item => ({
      chunk: item.chunk,
      score: Math.min(1.0, Number(item.score.toFixed(4))),
      searchTimeMs: 0
    }));

    const endTime = performance.now();
    const searchTimeMs = Math.max(0.1, Math.round((endTime - startTime) * 100) / 100);

    results.forEach(r => {
      r.searchTimeMs = searchTimeMs;
    });

    return { results, searchTimeMs };
  }

  /**
   * Hybrid Vector Search:
   * Attempts to query Qdrant vector database (ingested by ingest.py),
   * and falls back to high-speed in-memory vector index if Qdrant is unreachable.
   */
  public async searchHybrid(query: string, topK: number = 3): Promise<{ results: VectorSearchResult[]; searchTimeMs: number; source: 'qdrant' | 'in_memory' }> {
    const start = performance.now();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 80);

      const qdrantRes = await fetch(`${QDRANT_REST_URL}/collections/${QDRANT_COLLECTION}/points/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vector: generateVector(query, this.vocab),
          limit: topK,
          with_payload: true
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (qdrantRes.ok) {
        const data = await qdrantRes.json();
        const points = data.result || [];
        if (points.length > 0) {
          const results: VectorSearchResult[] = points.map((p: any) => ({
            chunk: {
              id: String(p.id),
              docId: p.payload?.query_id || String(p.id),
              text: p.payload?.passage_text || '',
              tokenCount: (p.payload?.passage_text || '').split(/\s+/).length,
              metadata: {
                language: p.payload?.target_lang || 'hi',
                title: p.payload?.title || `Qdrant Passage ${p.id}`,
                startIdx: 0,
                endIdx: 50
              }
            },
            score: p.score || 0.85,
            searchTimeMs: Math.round((performance.now() - start) * 100) / 100
          }));

          return {
            results,
            searchTimeMs: Math.round((performance.now() - start) * 100) / 100,
            source: 'qdrant'
          };
        }
      }
    } catch (e) {
      // Graceful fallback to in-memory index
    }

    const localRes = this.search(query, topK);
    return {
      results: localRes.results,
      searchTimeMs: localRes.searchTimeMs,
      source: 'in_memory'
    };
  }

  public getChunkCount(): number {
    return this.chunks.length;
  }

  public getChunks(): DocumentChunk[] {
    return this.chunks;
  }
}

const indexMap: Map<ChunkingStrategy, FastVectorIndex> = new Map();

export function getVectorIndex(strategy: ChunkingStrategy = 'fixed'): FastVectorIndex {
  if (!indexMap.has(strategy)) {
    indexMap.set(strategy, new FastVectorIndex(strategy));
  }
  return indexMap.get(strategy)!;
}
