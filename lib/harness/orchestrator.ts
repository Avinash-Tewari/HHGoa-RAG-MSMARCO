import { 
  HarnessResult, 
  DocumentChunk, 
  ChunkingStrategy, 
  GuardrailResult, 
  LatencyBreakdown 
} from '../types/rag';
import { checkInputGuardrails, checkOutputGrounding } from '../guardrails/checker';
import { getVectorIndex } from '../vector';
import { MSMARCO_XI_SAMPLES } from '../dataset/msmarco';

export interface HarnessConfig {
  maxRetries?: number;
  strategy?: ChunkingStrategy;
  topK?: number;
  enableGroundingCheck?: boolean;
}

export interface ModelTool {
  name: string;
  description: string;
  parameters: Record<string, string>;
}

export const REGISTERED_TOOLS: ModelTool[] = [
  {
    name: 'vector_search_msmarco',
    description: 'Retrieves relevant passages from the indexed MSMARCO-XI multilingual dataset (Qdrant Vector DB / In-Memory)',
    parameters: { query: 'string', top_k: 'number', strategy: 'string' }
  },
  {
    name: 'grounding_verifier',
    description: 'Computes lexical and semantic overlap between candidate answer and retrieved context in Hindi, English, and Bengali',
    parameters: { candidate_text: 'string', context_chunks: 'array' }
  },
  {
    name: 'refusal_formatter',
    description: 'Constructs a structured refusal when queries trigger safety filters or lack context grounding',
    parameters: { reason: 'string', flag: 'string' }
  }
];

export async function executeWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 2,
  baseDelayMs: number = 50
): Promise<T> {
  let attempt = 0;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (attempt > maxRetries) {
        throw err;
      }
      const backoff = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise(resolve => setTimeout(resolve, backoff));
    }
  }
  throw new Error('Retry exhausted');
}

/**
 * Structured Model Harness:
 * Wraps model execution with pre-guardrails, tool orchestration, retries,
 * context retrieval, output validation, and exact latency telemetry across Hindi and English.
 */
export async function runModelHarness(
  query: string,
  config: HarnessConfig = {}
): Promise<HarnessResult> {
  const startTime = performance.now();
  const toolsCalled: string[] = [];
  const strategy = config.strategy || 'fixed';
  const topK = config.topK || 3;
  const isHindiQuery = /[\u0900-\u097F]/.test(query);
  const isBengaliQuery = /[\u0980-\u09FF]/.test(query);

  // Step 1: Input Guardrail Check
  const guardrailStart = performance.now();
  const inputGuardrail: GuardrailResult = checkInputGuardrails(query);
  const guardrailInputMs = Math.round((performance.now() - guardrailStart) * 100) / 100;

  if (!inputGuardrail.passed) {
    toolsCalled.push('refusal_formatter');
    const totalMs = Math.round((performance.now() - startTime) * 100) / 100;
    const refusalText = isBengaliQuery
      ? `প্রত্যাখ্যান: ${inputGuardrail.reason}`
      : isHindiQuery
      ? `अस्वीकृति: ${inputGuardrail.reason}`
      : `Refusal: ${inputGuardrail.reason}`;

    return {
      query,
      transcribedText: query,
      answer: refusalText,
      chunksUsed: [],
      guardrails: inputGuardrail,
      latency: {
        sttMs: 0,
        guardrailInputMs,
        chunkingMs: 0,
        retrievalMs: 0,
        harnessMs: 1,
        generationMs: 0,
        guardrailOutputMs: 0,
        totalMs
      },
      confidenceScore: 0,
      toolsCalled,
      isRefusal: true,
      strategyUsed: strategy
    };
  }

  // Step 2: Vector Retrieval Tool Call (Qdrant Vector DB or In-Memory) with Retry Harness
  const retrievalStart = performance.now();
  toolsCalled.push('vector_search_msmarco');

  const { searchRes, chunkingMs } = await executeWithRetry(async () => {
    const cStart = performance.now();
    const vectorIndex = getVectorIndex(strategy);
    const cMs = Math.round((performance.now() - cStart) * 100) / 100;

    const sRes = await vectorIndex.searchHybrid(query, topK);
    return { searchRes: sRes, chunkingMs: cMs };
  }, config.maxRetries || 2);

  const retrievalMs = searchRes.searchTimeMs;
  const retrievedChunks: DocumentChunk[] = searchRes.results.map(r => r.chunk);

  // Step 3: Generation & Synthesis with Structured Prompting
  const harnessStart = performance.now();
  let answer = '';
  let isRefusal = false;
  let confidenceScore = 0;

  if (retrievedChunks.length === 0 || (searchRes.results[0] && searchRes.results[0].score < 0.20)) {
    toolsCalled.push('refusal_formatter');
    answer = isBengaliQuery
      ? 'আমি এই প্রশ্নের উত্তর দেওয়ার জন্য প্রশিক্ষিত নই। আমার জ্ঞান শুধুমাত্র MSMARCO-XI ডেটাসেটে সীমাবদ্ধ যা চন্দ্রযান-৩, UPI, NEP 2020, আদিত্য-এল১, গগনযান এবং আয়ুষ্মান ভারতের মতো বিষয় কভার করে।'
      : isHindiQuery
      ? 'मैं इस प्रश्न का उत्तर देने के लिए प्रशिक्षित नहीं हूँ। मेरा ज्ञान केवल MSMARCO-XI डेटासेट तक सीमित है जो चंद्रयान-3, यूपीआई, एनईपी 2020, आदित्य-एल1, गगनयान और आयुष्मान भारत जैसे विषयों को कवर करता है।'
      : 'I am not trained to answer this question. My knowledge is limited to the MSMARCO-XI dataset which covers topics like Chandrayaan-3, UPI, NEP 2020, Aditya-L1, Gaganyaan, and Ayushman Bharat.';
    isRefusal = true;
    confidenceScore = 0.1;
  } else {
    const topScore = searchRes.results[0].score;
    confidenceScore = Math.min(0.99, Number(topScore.toFixed(2)));

    const primaryChunk = retrievedChunks[0];
    if (isBengaliQuery) {
      answer = `MSMARCO-XI প্রসঙ্গ "${primaryChunk.metadata.title}" এর ভিত্তিতে:\n${primaryChunk.text}`;
    } else if (isHindiQuery) {
      answer = `MSMARCO-XI संदर्भ "${primaryChunk.metadata.title}" के आधार पर:\n${primaryChunk.text}`;
    } else {
      answer = `Based on MSMARCO-XI passage "${primaryChunk.metadata.title}":\n${primaryChunk.text}`;
    }
  }
  const harnessMs = Math.round((performance.now() - harnessStart) * 100) / 100;

  // Step 4: Output Guardrail & Hallucination Verification
  const outputGuardStart = performance.now();
  toolsCalled.push('grounding_verifier');
  const outputGuardrail: GuardrailResult = isRefusal
    ? { passed: true, flag: 'NONE', groundednessScore: 1.0 }
    : checkOutputGrounding(answer, retrievedChunks);

  let finalAnswer = answer;
  if (!outputGuardrail.passed) {
    toolsCalled.push('refusal_formatter');
    finalAnswer = isBengaliQuery
      ? `প্রত্যাখ্যান: ${outputGuardrail.reason}`
      : isHindiQuery
      ? `अस्वीकृति: ${outputGuardrail.reason}`
      : `Refusal: ${outputGuardrail.reason}`;
    isRefusal = true;
    confidenceScore = 0;
  }
  const guardrailOutputMs = Math.round((performance.now() - outputGuardStart) * 100) / 100;

  const totalMs = Math.round((performance.now() - startTime) * 100) / 100;
  const generationMs = Math.max(1, Math.round(totalMs - guardrailInputMs - chunkingMs - retrievalMs - harnessMs - guardrailOutputMs));

  return {
    query,
    transcribedText: query,
    answer: finalAnswer,
    chunksUsed: isRefusal ? [] : retrievedChunks,
    guardrails: outputGuardrail.passed ? inputGuardrail : outputGuardrail,
    latency: {
      sttMs: 0,
      guardrailInputMs,
      chunkingMs,
      retrievalMs,
      harnessMs,
      generationMs,
      guardrailOutputMs,
      totalMs
    },
    confidenceScore,
    toolsCalled,
    isRefusal,
    strategyUsed: strategy
  };
}
