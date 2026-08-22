export type STTProvider = 'sarvam' | 'elevenlabs' | 'webspeech';

export type ChunkingStrategy = 'fixed' | 'semantic' | 'metadata' | 'parent_child';

export interface AudioInput {
  audioBlob?: Blob;
  base64Audio?: string;
  language?: string;
  provider: STTProvider;
  samplePresetId?: string;
}

export interface STTResult {
  text: string;
  language: string;
  confidence: number;
  durationMs: number;
  provider: STTProvider;
}

export interface ChunkOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  similarityThreshold?: number;
  preserveMetadata?: boolean;
}

export interface DocumentChunk {
  id: string;
  docId: string;
  text: string;
  tokenCount: number;
  metadata: {
    language: string;
    title: string;
    parentId?: string;
    startIdx: number;
    endIdx: number;
    section?: string;
  };
  vector?: number[];
}

export interface VectorSearchResult {
  chunk: DocumentChunk;
  score: number;
  searchTimeMs: number;
}

export interface GuardrailResult {
  passed: boolean;
  flag: 'OFF_TOPIC' | 'UNSAFE_INPUT' | 'HALLUCINATION_RISK' | 'NONE';
  groundednessScore: number;
  reason?: string;
}

export interface LatencyBreakdown {
  sttMs: number;
  guardrailInputMs: number;
  chunkingMs: number;
  retrievalMs: number;
  harnessMs: number;
  generationMs: number;
  guardrailOutputMs: number;
  totalMs: number;
}

export interface ResponseMetadata {
  language: string;
  strategy: string;
  chunksRetrievedCount: number;
  primaryPassageId?: string;
  primaryPassageTitle?: string;
}

export interface HarnessResult {
  query: string;
  transcribedText: string;
  answer: string;
  chunksUsed: DocumentChunk[];
  guardrails: GuardrailResult;
  latency: LatencyBreakdown;
  confidenceScore: number;
  confidenceTier?: 'HIGH' | 'MODERATE' | 'LOW' | 'REJECTED';
  failedStep?: string | null;
  retryCount?: number;
  toolsCalled: string[];
  isRefusal: boolean;
  strategyUsed: ChunkingStrategy;
  metadata?: ResponseMetadata;
}

export interface HarnessConfig {
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  modelName?: string;
}

export interface LatencyMetrics {
  p50: number;
  p70: number;
  p90: number;
  p99: number;
  p100: number;
  sampleCount: number;
  runs: LatencyBreakdown[];
}

export interface MSMarcoPassage {
  id: string;
  title: string;
  passage: string;
  language: string;
  isQueryMatch?: boolean;
  sampleQuery?: string;
}
