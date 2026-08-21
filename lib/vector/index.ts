import { DocumentChunk, VectorSearchResult, ChunkingStrategy } from '../types/rag';
import { MSMARCO_XI_SAMPLES } from '../dataset/msmarco';
import { applyChunkingStrategy } from '../chunking/engine';

const QDRANT_REST_URL = process.env.NEXT_PUBLIC_QDRANT_URL || 'http://localhost:6333';
const QDRANT_COLLECTION = process.env.NEXT_PUBLIC_QDRANT_COLLECTION || 'msmarco_xi_multilingual';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'because', 'as', 'what', 'which',
  'who', 'whom', 'this', 'that', 'these', 'those', 'am', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing',
  'would', 'should', 'could', 'ought', 'i', 'you', 'he', 'she', 'it', 'we', 'they',
  'how', 'to', 'make', 'tell', 'give', 'know', 'can', 'about', 'for', 'with', 'at',
  'by', 'from', 'up', 'into', 'over', 'after', 'in', 'on', 'of', 'off',
  // Hindi Stop Words
  'के', 'का', 'की', 'है', 'हैं', 'था', 'थी', 'थे', 'में', 'से', 'पर', 'और', 'या',
  'को', 'ने', 'एक', 'यह', 'वह', 'जो', 'तो', 'भी', 'ही', 'कर', 'करें', 'किया', 'गया',
  'लिए', 'सकता', 'सकते', 'होता', 'होते', 'होना', 'क्या', 'कहाँ', 'कब', 'कैसे', 'कौन',
  // Bengali Stop Words
  'এই', 'একটি', 'এবং', 'বা', 'কিন্তু', 'করে', 'করা', 'হল', 'হলো', 'হচ্ছে', 'হবে',
  'ছিল', 'আছে', 'থেকে', 'দ্বারা', 'দিয়ে', 'জন্য', 'উপর', 'মধ্যে', 'কি', 'কী', 'কেন'
]);

/**
 * Multilingual Normalized TF-IDF Vector Embedding Generator supporting Unicode, Devanagari (Hindi) scripts,
 * and stop-word filtering to prevent spurious matches.
 */
function generateVector(text: string, vocab: string[]): number[] {
  const allWords = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const words = allWords.filter(w => w.length > 1 && !STOP_WORDS.has(w));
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
      // Substring and stem match for agglutinated or repeated STT tokens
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
    const isHindi = /[\u0900-\u097F]/.test(query);
    const isBengali = /[\u0980-\u09FF]/.test(query);
    const queryLang = isHindi ? 'hi' : isBengali ? 'bn' : 'en';
    
    let queryVector = this.indexCache.get(query);
    if (!queryVector) {
      queryVector = generateVector(query, this.vocab);
      this.indexCache.set(query, queryVector);
    }

    const scored: { chunk: DocumentChunk; score: number }[] = [];

    for (const chunk of this.chunks) {
      if (!chunk.vector) continue;
      let score = cosineSimilarity(queryVector, chunk.vector);
      if (chunk.metadata.language === queryLang) {
        score *= 1.35;
      }
      if (score >= 0.15) {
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
   * Dedicated Qdrant database search.
   */
  public async searchQdrant(query: string, topK: number = 3): Promise<{ results: VectorSearchResult[]; searchTimeMs: number }> {
    const start = performance.now();
    try {
      const qdrantRes = await fetch(`${QDRANT_REST_URL}/collections/${QDRANT_COLLECTION}/points/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vector: generateVector(query, this.vocab),
          limit: topK,
          with_payload: true
        }),
      });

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
            searchTimeMs: Math.round((performance.now() - start) * 100) / 100
          };
        }
      }
    } catch {
      // Qdrant unreachable or timed out
    }

    return { results: [], searchTimeMs: Math.round((performance.now() - start) * 100) / 100 };
  }

  /**
   * Hybrid Vector Search:
   * 1. Searches instant local in-memory JSON chunks first (< 0.1ms).
   * 2. Only falls back to Qdrant if no relevant local chunk is found.
   */
  public async searchHybrid(query: string, topK: number = 3): Promise<{ results: VectorSearchResult[]; searchTimeMs: number; source: 'qdrant' | 'in_memory' }> {
    // 1. Instant local in-memory JSON search first (< 0.1ms)
    const localRes = this.search(query, topK);
    if (localRes.results.length > 0 && localRes.results[0].score >= 0.15) {
      return {
        results: localRes.results,
        searchTimeMs: localRes.searchTimeMs,
        source: 'in_memory'
      };
    }

    // 2. Only ping Qdrant if local JSON has no match
    const qdrantRes = await this.searchQdrant(query, topK);
    if (qdrantRes.results.length > 0) {
      return {
        results: qdrantRes.results,
        searchTimeMs: qdrantRes.searchTimeMs,
        source: 'qdrant'
      };
    }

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
