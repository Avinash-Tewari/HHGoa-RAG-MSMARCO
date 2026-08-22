# Product

<!-- uizze:product-schema 1 -->

## Platform

web

## Stack

Next.js 16 (App Router, React client components), TypeScript, Tailwind CSS, Recharts, lucide-react icons. Python ingestion + Rust Axum WebSocket backend. pnpm package manager. No product-truth changes from existing stack.

## Users

Hackathon judges at HH Goa 2026 evaluating a Task 2 submission in a 5–10 minute window, plus the engineer-operator running the live benchmark themselves. Judges scan for what the system actually is, what it demonstrably does, and how seriously the team took performance and safety. Engineers live in the harness to watch latency distributions move under different chunking strategies.

## Product Purpose

Demonstrate a low-latency, multilingual (Hindi / English / Bengali) Voice RAG pipeline built on ai4bharat/MSMARCO-XI that hits a sub-200ms retrieval target across four chunking strategies, with guardrails on input and groundedness on output. Success for the demo is: a judge presses the mic (or hits a preset), the system transcribes, retrieves, refuses or answers, and the percentile telemetry tells the truth about how it did.

## Positioning

The Rust Axum + Tokio core with vector retrieval (Qdrant or in-memory cosine) is the mechanism the team is showing off. MSMARCO-XI is the corpus, Sarvam AI / ElevenLabs is the STT path, and a verified <200ms target on the retrieval+guardrail path is the headline number a competitor without Rust cannot truthfully copy.

## Operating Context

- The dashboard sits behind a single page (`app/page.tsx`) with five tabs: Rust Axum Stream Studio, P50/P70/P100 Analytics, Chunking Comparator, Guardrails & Refusals, MSMARCO-XI Corpus.
- The Next.js server exposes one POST endpoint, `/api/analytics/benchmark`, that runs `runModelHarness` over a 10-query benchmark set, looping to a user-selected sample count (5–100), and returns P50/P70/P90/P99/P100 plus the per-stage breakdown (sttMs, guardrailInputMs, chunkingMs, retrievalMs, harnessMs, generationMs, guardrailOutputMs, totalMs). Same endpoint emits CSV.
- The Rust backend (`backend/`) speaks WebSocket on `ws://0.0.0.0:8080/api/v1/voice-rag` and is invoked by the AudioStreamerComponent when the live WS path is connected.
- Multilingual behavior is first-class: Hindi and Bengali queries run against the same harness and the dataset explorer filters passages by language.

## Capabilities and Constraints

- Voice input via Web Speech API fallback or Sarvam AI / ElevenLabs over WebSocket, with per-language sample query presets (en-US, hi-IN, bn-IN).
- Four chunking strategies exposed in the comparator: `fixed` (sliding window), `semantic` (sentence boundary), `metadata` (header injection), `parent_child` (hierarchical).
- Guardrails: input pattern blocks (English + Devanagari + Bengali), keyword domain check against MSMARCO-XI topics (Chandrayaan, UPI, NEP, Aditya-L1, Gaganyaan, NGHM, Semicon, Digital Rupee, India Stack, ABHA, etc.), output grounding via overlap between candidate answer and retrieved context, refusal formatting when guardrail flag fires.
- Latency target: <200ms verified on the retrieval+guardrail path. Latency target is a hard claim on the live demo, not aspirational copy.
- Stack: Rust Axum + Tokio core, Qdrant vector DB with a built-in local JSON store fallback when Qdrant is unavailable.
- Constraint: No claims about commercial deployment, scale beyond the benchmark, or productized versions. All demonstration data is synthetic unless tied to MSMARCO-XI sample passages.

## Brand Commitments

- Submission name: "HH Goa 2026 Task 2 — Voice RAG Model".
- Handle: `#RAGInGoa`.
- Visual binding from the user: "Beach Tropical Theme fused with Technical" with reference to https://hhgoa.com/. Tropical / beach / Goa palette and motifs are pinned as a brand commitment and must be honored across the new visual world, even if they conflict with the system's usual "technical instrument" default.

## Evidence on Hand

- README.md with full architecture, setup, and benchmark workflow.
- `latency_logs.csv` — recorded latency traces from prior runs.
- `benchmark.py` and `ingest.py` — reproducible benchmark and ingestion scripts.
- `qdrant_local_store.json` — indexed MSMARCO-XI passages.
- MSMARCO-XI sample passages shipped inline in `lib/dataset/msmarco.ts` (Hindi, English, Bengali) — these are real and must be displayed, not invented.

## Product Principles

1. The dashboard is a live demo, not a screenshot. Every panel must be operable from the judge's chair.
2. Numbers shown must come from the harness. A percentile chart that does not reflect a real run is worse than no chart.
3. The four chunking strategies and the guardrail path are the story; everything else is support.
4. Multilingual behavior is first-class, not a switch tucked into a corner.
5. Tropical / Goa visual binding is non-negotiable; the technical depth must read through the tropical surface, not replace it.

## Accessibility & Inclusion

Hindi and Bengali are first-class script renderings, not translations. Use a face with real Devanagari and Bengali coverage for body text. Microphone permission denied is a handled state, not a crash. The CSV export serves engineers without a browser available.
