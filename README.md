---
title: Voice RAG MSMARCO-XI Low Latency
emoji: "⚡"
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
---

# Voice RAG - MSMARCO-XI Multilingual Low-Latency Harness

Low-latency multilingual (Hindi, English, Bengali) Voice Retrieval-Augmented Generation (RAG) benchmarking suite and interactive dashboard built on the MSMARCO-XI dataset with sub-200ms target response times.

---

## Architecture Overview

The system consists of three core layers:
1. **Next.js Dashboard (`app/`, `components/`, `lib/`)**: Real-time evaluation interface, chunking strategy comparison, dataset explorer, live latency analytics charts, and guardrail inspector.
2. **Rust Voice RAG Server (`backend/`)**: High-throughput Axum WebSocket server for streaming audio STT, vector retrieval, and LLM generation over WebSockets.
3. **Data & Benchmark Pipelines (`ingest.py`, `run_live_benchmark.py`, `calc_metrics.py`)**: Multi-strategy document chunking, Qdrant ingestion, live P50/P70/P90/P100 latency measurement, and ROUGE/MRR evaluation.

---

## Prerequisites

Ensure the following tools are installed on your machine:

- **Node.js**: v20.x or higher
- **pnpm**: v9.x or higher (`corepack enable && corepack prepare pnpm@latest --activate`)
- **Rust & Cargo**: v1.75+ (`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`)
- **Python**: v3.10+ with `pip` and `venv`
- **Qdrant** *(Optional)*: Standalone vector database instance (`docker run -p 6333:6333 -p 6334:6334 qdrant/qdrant`) or fallback to built-in local store mode.

---

## Local Setup Guide

### 1. Clone Repository & Setup Environment

```bash
git clone https://github.com/Zyaxxy/HHGoa-RAG-MSMARCO.git
cd HHGoa-RAG-MSMARCO

# Copy the environment template
cp .env.example .env
```

Configure the necessary API keys in `.env`:
```env
# Speech-to-Text API Credentials (Sarvam AI or ElevenLabs)
SARVAM_API_KEY=your_sarvam_api_key_here
ELEVENLABS_API_KEY=your_elevenlabs_api_key_here

# LLM Provider API Keys
GROQ_API_KEY=your_groq_api_key_here
OPENAI_API_KEY=your_openai_api_key_here

# Dataset Configuration
DATASET_NAME=ai4bharat/MSMARCO-XI
LATENCY_TARGET_MS=200
```

---

### 2. Python Environment & Data Ingestion

Set up a virtual environment and install dependencies:

```bash
# Create and activate Python virtual environment
python3 -m venv .venv
source .venv/bin/activate

# Install required Python packages
pip install -r requirements.txt
```

Run the bilingual multi-strategy ingestion pipeline to chunk and index MSMARCO-XI passages:

```bash
python3 ingest.py
```

This generates `qdrant_local_store.json` indexing passages across 4 chunking strategies:
- Fixed-Size Overlapping Window
- Semantic Sentence Boundary Splitting (Multilingual Devanagari & Latin)
- Metadata-Aware Header Injection
- Hierarchical Parent-Child Segmentation

---

### 3. Run the Next.js Frontend Dashboard

Install Node dependencies with `pnpm` and start the local development server:

```bash
# Install dependencies
pnpm install

# Start Next.js development server
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to access the dashboard.

---

### 4. Run the Rust Voice RAG Backend

Start the high-performance Axum WebSocket server:

```bash
# Navigate to backend directory
cd backend

# Build and run the server
cargo run
```

Alternatively, run directly from the workspace root:
```bash
cargo run --manifest-path backend/Cargo.toml
```

The WebSocket server listens on `ws://0.0.0.0:8080/api/v1/voice-rag`.

---

### 5. Run Live Benchmarks & Latency Evaluation

With the Next.js server running on `http://localhost:3000`:

```bash
# Run live empirical benchmark queries against the active engine
python3 run_live_benchmark.py

# Calculate precision, MRR@10, ROUGE-1, ROUGE-L, and latency percentiles
python3 calc_metrics.py
```

Results are logged into `latency_logs.csv` and rendered dynamically on the analytics dashboard.

---

## Project Structure

```text
├── app/
│   ├── api/analytics/benchmark/ # Real-time latency benchmark API route
│   ├── globals.css              # Global styling & design system tokens
│   ├── layout.tsx               # Root application layout
│   └── page.tsx                 # Main dashboard UI
├── backend/
│   ├── Cargo.toml               # Rust dependencies (Axum, Tokio, Qdrant, OpenAI)
│   └── src/
│       ├── main.rs              # Server entrypoint and route configuration
│       └── socket.rs            # WebSocket connection handler, STT & RAG loop
├── components/
│   ├── audio-streamer.tsx       # Live microphone streaming & WebSocket client
│   ├── chunking-comparator.tsx  # Interactive chunking strategy comparison
│   ├── dataset-explorer.tsx     # MSMARCO-XI bilingual passage explorer
│   ├── guardrail-inspector.tsx  # PII, toxicity, and hallucination checker UI
│   └── latency-analytics.tsx    # Empirical latency percentile visualization
├── lib/
│   ├── chunking/engine.ts       # Chunking algorithms implementation
│   ├── dataset/msmarco.ts       # Dataset schema & loader utilities
│   ├── guardrails/checker.ts    # Input/Output validation & guardrail checks
│   ├── harness/orchestrator.ts  # End-to-end RAG harness orchestration
│   ├── types/rag.ts             # TypeScript definitions and interfaces
│   └── vector/index.ts          # Vector search & cosine similarity engine
├── calc_metrics.py              # Statistical metrics & benchmark evaluator
├── ingest.py                    # Bilingual passage ingestion pipeline
├── run_live_benchmark.py        # Live query benchmark runner
├── package.json                 # Node package configuration
├── pnpm-lock.yaml               # pnpm lockfile
└── requirements.txt             # Python requirements
```

---

## Scripts & Commands

| Task | Command |
|---|---|
| Install Node dependencies | `pnpm install` |
| Start Next.js development server | `pnpm dev` |
| Build Next.js production bundle | `pnpm build` |
| Run Next.js production server | `pnpm start` |
| Run Rust WebSocket server | `cargo run --manifest-path backend/Cargo.toml` |
| Ingest MSMARCO-XI data | `python3 ingest.py` |
| Run live benchmarks | `python3 run_live_benchmark.py` |
| Calculate RAG metrics | `python3 calc_metrics.py` |