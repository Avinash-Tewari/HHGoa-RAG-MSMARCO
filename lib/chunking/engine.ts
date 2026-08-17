import { DocumentChunk, ChunkOptions, ChunkingStrategy, MSMarcoPassage } from '../types/rag';

/**
 * 1. Fixed-Size Overlapping Chunking:
 * Splits text into uniform token windows with configurable sliding overlap.
 */
export function chunkTextFixedSize(
  passage: MSMarcoPassage,
  chunkSize: number = 50,
  overlap: number = 12
): DocumentChunk[] {
  const words = passage.passage.split(/\s+/).filter(w => w.length > 0);
  const chunks: DocumentChunk[] = [];
  
  if (words.length === 0) return chunks;

  let start = 0;
  let chunkIdx = 0;

  while (start < words.length) {
    const end = Math.min(start + chunkSize, words.length);
    const chunkWords = words.slice(start, end);
    const text = chunkWords.join(' ');
    
    chunks.push({
      id: `${passage.id}_fixed_${chunkIdx}`,
      docId: passage.id,
      text,
      tokenCount: chunkWords.length,
      metadata: {
        language: passage.language,
        title: passage.title,
        startIdx: start,
        endIdx: end,
        section: `Fixed Window ${chunkIdx + 1}`
      }
    });

    chunkIdx++;
    if (end >= words.length) break;
    start += Math.max(1, chunkSize - overlap);
  }

  return chunks;
}

/**
 * 2. Semantic Boundary Chunking:
 * Splits along natural multilingual sentence terminations (. ! ? ।) to preserve grammatical cohesion.
 */
export function chunkTextSemantic(
  passage: MSMarcoPassage,
  maxWordsPerChunk: number = 45
): DocumentChunk[] {
  // Regex supporting both Latin (. ! ?) and Devanagari (।) sentence terminators
  const sentences = passage.passage
    .split(/(?<=[.!?।])\s+/)
    .filter(s => s.trim().length > 0);

  if (sentences.length === 0) {
    return chunkTextFixedSize(passage, maxWordsPerChunk, 10);
  }

  const chunks: DocumentChunk[] = [];
  let currentGroup: string[] = [];
  let currentWordCount = 0;
  let chunkIdx = 0;

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i].trim();
    const words = sentence.split(/\s+/).filter(w => w.length > 0).length;

    if (currentWordCount + words > maxWordsPerChunk && currentGroup.length > 0) {
      const text = currentGroup.join(' ');
      chunks.push({
        id: `${passage.id}_semantic_${chunkIdx}`,
        docId: passage.id,
        text,
        tokenCount: currentWordCount,
        metadata: {
          language: passage.language,
          title: passage.title,
          startIdx: chunkIdx * maxWordsPerChunk,
          endIdx: (chunkIdx + 1) * maxWordsPerChunk,
          section: `Semantic Clause ${chunkIdx + 1}`
        }
      });
      chunkIdx++;
      currentGroup = [sentence];
      currentWordCount = words;
    } else {
      currentGroup.push(sentence);
      currentWordCount += words;
    }
  }

  if (currentGroup.length > 0) {
    const text = currentGroup.join(' ');
    chunks.push({
      id: `${passage.id}_semantic_${chunkIdx}`,
      docId: passage.id,
      text,
      tokenCount: currentWordCount,
      metadata: {
        language: passage.language,
        title: passage.title,
        startIdx: chunkIdx * maxWordsPerChunk,
        endIdx: (chunkIdx + 1) * maxWordsPerChunk,
        section: `Semantic Clause ${chunkIdx + 1}`
      }
    });
  }

  return chunks;
}

/**
 * 3. Metadata-Aware Chunking:
 * Enriches each text chunk with structured contextual headers (title, ID, language) for vector indexing.
 */
export function chunkTextMetadataAware(
  passage: MSMarcoPassage
): DocumentChunk[] {
  const baseChunks = chunkTextFixedSize(passage, 45, 10);
  
  return baseChunks.map((chunk, idx) => {
    const metadataHeader = `[DOC: ${passage.title} | ID: ${passage.id} | LANG: ${passage.language}]\n`;
    const enrichedText = `${metadataHeader}${chunk.text}`;

    return {
      ...chunk,
      id: `${passage.id}_meta_${idx}`,
      text: enrichedText,
      tokenCount: enrichedText.split(/\s+/).length,
      metadata: {
        ...chunk.metadata,
        section: `Metadata-Enriched Segment ${idx + 1}`
      }
    };
  });
}

/**
 * 4. Hierarchical Parent-Child Chunking:
 * Indexes granular 20-word child chunks for high-precision retrieval while retaining parent passage references.
 */
export function chunkTextParentChild(
  passage: MSMarcoPassage
): DocumentChunk[] {
  const parentId = `${passage.id}_parent_root`;
  const words = passage.passage.split(/\s+/).filter(w => w.length > 0);
  const childSize = 25;
  const chunks: DocumentChunk[] = [];
  
  let start = 0;
  let childIdx = 0;

  while (start < words.length) {
    const end = Math.min(start + childSize, words.length);
    const childWords = words.slice(start, end);
    const childText = childWords.join(' ');

    chunks.push({
      id: `${passage.id}_child_${childIdx}`,
      docId: passage.id,
      text: childText,
      tokenCount: childWords.length,
      metadata: {
        language: passage.language,
        title: passage.title,
        parentId: parentId,
        startIdx: start,
        endIdx: end,
        section: `Child Chunk ${childIdx + 1} of ${passage.title}`
      }
    });

    childIdx++;
    if (end >= words.length) break;
    start += childSize;
  }

  return chunks;
}

export function applyChunkingStrategy(
  passages: MSMarcoPassage[],
  strategy: ChunkingStrategy,
  options?: ChunkOptions
): DocumentChunk[] {
  const allChunks: DocumentChunk[] = [];

  for (const passage of passages) {
    switch (strategy) {
      case 'fixed':
        allChunks.push(...chunkTextFixedSize(passage, options?.chunkSize || 50, options?.chunkOverlap || 12));
        break;
      case 'semantic':
        allChunks.push(...chunkTextSemantic(passage, options?.chunkSize || 45));
        break;
      case 'metadata':
        allChunks.push(...chunkTextMetadataAware(passage));
        break;
      case 'parent_child':
        allChunks.push(...chunkTextParentChild(passage));
        break;
      default:
        allChunks.push(...chunkTextFixedSize(passage, 50, 10));
    }
  }

  return allChunks;
}
