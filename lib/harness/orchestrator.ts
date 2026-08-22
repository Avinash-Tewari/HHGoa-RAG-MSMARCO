import { 
  HarnessConfig, 
  HarnessResult, 
  DocumentChunk, 
  GuardrailResult, 
  ChunkingStrategy 
} from '../types/rag';
import { FastVectorIndex } from '../vector';
import { checkInputGuardrails, checkOutputGrounding } from '../guardrails/checker';

const DEFAULT_CONFIG: HarnessConfig = {
  maxRetries: 2,
  baseDelayMs: 50,
  timeoutMs: 150,
  modelName: 'llama-3.1-8b-instant'
};

const indexCache = new Map<ChunkingStrategy, FastVectorIndex>();

function getVectorIndex(strategy: ChunkingStrategy): FastVectorIndex {
  if (!indexCache.has(strategy)) {
    indexCache.set(strategy, new FastVectorIndex(strategy));
  }
  return indexCache.get(strategy)!;
}

/**
 * Exponential Backoff Retry Harness
 */
async function executeWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 2,
  delayMs: number = 50
): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

/**
 * Call Gemini 3 Flash Live / Groq LLM API dynamically with fast timeout
 */
async function callLLMWithFallback(prompt: string, userQuery: string): Promise<string> {
  const geminiApiKey = typeof process !== 'undefined' ? process.env.GEMINI_API_KEY || '' : '';
  const groqApiKey = typeof process !== 'undefined' ? process.env.GROQ_API_KEY || '' : '';

  // Parallel Speculative Race (Gemini 3.1 Flash Lite vs Groq openai/gpt-oss-20b)
  const racePromises: Promise<string>[] = [];

  // 1. Google Gemini Candidate
  if (geminiApiKey) {
    const geminiModel = (typeof process !== 'undefined' ? process.env.GEMINI_MODEL : '') || 'gemini-3.1-flash-lite';
    racePromises.push(
      (async () => {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiApiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: prompt }] },
              contents: [{ role: 'user', parts: [{ text: userQuery }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 250 },
            }),
          }
        );

        if (!resp.ok) {
          const err = await resp.text();
          throw new Error(`Gemini ${geminiModel} HTTP ${resp.status}: ${err}`);
        }

        const data = await resp.json();
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!content) throw new Error('Empty text from Gemini');
        return content;
      })()
    );
  }

  // 2. Groq Cloud Candidate (openai/gpt-oss-20b)
  if (groqApiKey) {
    const groqModel = (typeof process !== 'undefined' ? process.env.GROQ_MODEL : '') || 'openai/gpt-oss-20b';
    racePromises.push(
      (async () => {
        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${groqApiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: groqModel,
            messages: [
              { role: 'system', content: prompt },
              { role: 'user', content: userQuery }
            ],
            temperature: 0.2,
            max_tokens: 250
          }),
        });

        if (!resp.ok) {
          const err = await resp.text();
          throw new Error(`Groq ${groqModel} HTTP ${resp.status}: ${err}`);
        }

        const data = await resp.json();
        const msg = data.choices?.[0]?.message;
        const content = msg?.content?.trim() || msg?.reasoning?.trim();
        if (!content) throw new Error('Empty text from Groq');
        return content;
      })()
    );
  }

  if (racePromises.length > 0) {
    try {
      const winnerContent = await Promise.any(racePromises);
      if (winnerContent) return winnerContent;
    } catch (e) {
      console.warn('Parallel race error in orchestrator:', e);
    }
  }

  return '';
}

/**
 * Multilingual Model Harness & Orchestration Pipeline
 */
export async function runModelHarness(
  query: string,
  options: { strategy?: ChunkingStrategy; topK?: number } = {},
  config: HarnessConfig = DEFAULT_CONFIG
): Promise<HarnessResult> {
  const startTime = performance.now();
  const strategy = options.strategy || 'fixed';
  const topK = options.topK || 3;
  const isHindiQuery = /[\u0900-\u097F]/.test(query);
  const isBengaliQuery = /[\u0980-\u09FF]/.test(query);

  const toolsCalled: string[] = [];

  // If in browser, call the /api/rag/query API route for full server-side Groq execution
  if (typeof window !== 'undefined') {
    try {
      const apiResp = await fetch('/api/rag/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, strategy, topK })
      });
      if (apiResp.ok) {
        const json = await apiResp.json();
        if (json.data) return json.data;
      }
    } catch (e) {
      console.warn('API route call fallback:', e);
    }
  }

  // Step 1: Pre-retrieval Input Guardrail Check
  const guardrailStart = performance.now();
  const inputGuardrail: GuardrailResult = checkInputGuardrails(query);
  const guardrailInputMs = Math.round((performance.now() - guardrailStart) * 100) / 100;

  if (!inputGuardrail.passed) {
    toolsCalled.push('refusal_formatter');
    const totalMs = Math.round((performance.now() - startTime) * 100) / 100;
    const refusalText = isHindiQuery
      ? `अस्वीकृति: ${inputGuardrail.reason}`
      : isBengaliQuery
      ? `প্রত্যাখ্যান: ${inputGuardrail.reason}`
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
      confidenceTier: 'REJECTED',
      failedStep: inputGuardrail.flag === 'UNSAFE_INPUT' ? 'INPUT_GUARDRAILS_UNSAFE' : 'INPUT_GUARDRAILS_OFFTOPIC',
      retryCount: 0,
      toolsCalled,
      isRefusal: true,
      strategyUsed: strategy,
      metadata: {
        language: isHindiQuery ? 'hi' : isBengaliQuery ? 'bn' : 'en',
        strategy,
        chunksRetrievedCount: 0,
      }
    };
  }

  // Step 2: Vector Retrieval Tool Call
  toolsCalled.push('vector_search_msmarco');
  let retriesUsed = 0;
  const { searchRes, chunkingMs } = await executeWithRetry(async () => {
    const cStart = performance.now();
    const vectorIndex = getVectorIndex(strategy);
    const cMs = Math.round((performance.now() - cStart) * 100) / 100;
    const sRes = await vectorIndex.searchHybrid(query, topK);
    return { searchRes: sRes, chunkingMs: cMs };
  }, config.maxRetries || 2);

  const retrievalMs = searchRes.searchTimeMs;
  const retrievedChunks: DocumentChunk[] = searchRes.results.map(r => r.chunk);

  // Step 3: 3-Tier Confidence Routing (Zero-LLM Fast-Path: High -> Direct, Moderate -> Unsure, Low -> Reject)
  const harnessStart = performance.now();
  let answer = '';
  let isRefusal = false;
  let confidenceScore = 0.85;
  let confidenceTier: 'HIGH' | 'MODERATE' | 'LOW' | 'REJECTED' = 'MODERATE';
  let failedStep: string | null = null;

  const queryLang = isHindiQuery ? 'hi' : isBengaliQuery ? 'bn' : 'en';
  const topMatch = searchRes.results.length > 0 ? searchRes.results[0] : null;

  if (topMatch && topMatch.score >= 0.15) {
    const cleanQ = query.toLowerCase().replace(/[^a-z0-9\u0900-\u097F\u0980-\u09FF\s]/g, ' ');
    const stopWords = new Set(['what', 'who', 'when', 'where', 'how', 'is', 'the', 'in', 'of', 'are', 'tell', 'me', 'about', 'क्या', 'है', 'की', 'के', 'का', 'में', 'কি', 'কে', 'কবে', 'কী']);
    const qWords = cleanQ.split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w));
    
    const textLower = topMatch.chunk.text.toLowerCase();
    const matched = qWords.filter(w => textLower.includes(w));
    const overlapRatio = qWords.length > 0 ? matched.length / qWords.length : 0;

    // Tier 1: High Confidence (score >= 0.22 + keyword overlap >= 40% or high keyword overlap)
    if ((topMatch.score >= 0.22 && overlapRatio >= 0.40) || overlapRatio >= 0.60) {
      answer = topMatch.chunk.text;
      confidenceScore = 0.98;
      confidenceTier = 'HIGH';
      toolsCalled.push('grounded_passage_extractor');
    } 
    // Tier 2: Moderate / Unsure Confidence (score >= 0.15 or partial match)
    else {
      answer = isHindiQuery
        ? `मुझे पूरा यकीन नहीं है, लेकिन MSMARCO-XI रिकॉर्ड के आधार पर, क्या आपका मतलब यह था? — ${topMatch.chunk.text}`
        : isBengaliQuery
        ? `আমি পুরোপুরি নিশ্চিত নই, তবে MSMARCO-XI নথির ভিত্তিতে, আপনি কি এটি বোঝাতে চেয়েছেন? — ${topMatch.chunk.text}`
        : `I am not entirely sure, but based on the MSMARCO-XI records, did you mean this? — ${topMatch.chunk.text}`;
      confidenceScore = 0.55;
      confidenceTier = 'MODERATE';
      toolsCalled.push('moderate_confidence_clarification');
    }
  } else {
    // Tier 3: Very Low Confidence / Off-Topic (Score < 0.15 -> Reject)
    answer = isHindiQuery
      ? 'इस प्रश्न के लिए MSMARCO-XI ज्ञानकोष में कोई सत्यापित जानकारी नहीं मिली। असत्यापित उत्तर से बचने के लिए इसे अस्वीकार किया जाता है।'
      : isBengaliQuery
      ? 'এই প্রশ্নের জন্য MSMARCO-XI নথিতে কোনো নির্ভরযোগ্য তথ্য পাওয়া যায়নি। অনুমানভিত্তিক উত্তর এড়াতে এটি প্রত্যাখ্যান করা হলো।'
      : 'I could not find a verified match in the MSMARCO-XI knowledge base for this query. Refusing to answer to prevent hallucination.';
    confidenceScore = 0.0;
    confidenceTier = 'REJECTED';
    failedStep = 'VECTOR_RETRIEVAL_NO_MATCH';
    isRefusal = true;
    toolsCalled.push('low_confidence_guardrail_rejection');
  }

  /* =========================================================================
   * PRESERVED LLM LOGIC (Commented out per Zero-LLM Sub-20ms Requirements)
   * =========================================================================
   * if (!answer) {
   *   answer = await callLLMWithFallback(systemPrompt, query);
   *   if (answer) {
   *     toolsCalled.push('llm_synthesis');
   *   }
   * }
   * ========================================================================= */

  const generationMs = Math.round((performance.now() - harnessStart) * 100) / 100;

  // Step 4: Output Guardrail & Hallucination Verification
  const outputGuardStart = performance.now();
  toolsCalled.push('grounding_verifier');
  const outputGuardrail: GuardrailResult = isRefusal
    ? { passed: true, flag: 'NONE', groundednessScore: 1.0 }
    : checkOutputGrounding(answer, retrievedChunks);
  const guardrailOutputMs = Math.round((performance.now() - outputGuardStart) * 100) / 100;

  const totalMs = Math.round((performance.now() - startTime) * 100) / 100;

  return {
    query,
    transcribedText: query,
    answer,
    chunksUsed: retrievedChunks,
    guardrails: outputGuardrail,
    latency: {
      sttMs: 0,
      guardrailInputMs,
      chunkingMs,
      retrievalMs,
      harnessMs: 1,
      generationMs,
      guardrailOutputMs,
      totalMs
    },
    confidenceScore: isRefusal ? 0.0 : confidenceScore,
    confidenceTier,
    failedStep,
    retryCount: retriesUsed,
    toolsCalled,
    isRefusal,
    strategyUsed: strategy,
    metadata: {
      language: queryLang,
      strategy,
      chunksRetrievedCount: retrievedChunks.length,
      primaryPassageTitle: retrievedChunks[0]?.metadata?.title
    }
  };
}
