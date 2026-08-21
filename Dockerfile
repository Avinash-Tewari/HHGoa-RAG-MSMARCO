# Multi-Stage Dockerfile for Hugging Face Docker Space Deployment
# Port 7860 (Hugging Face standard)
#
# This image packages:
#   1. Compiled Rust Axum WebSocket backend (voice-rag-server)
#   2. Next.js standalone production build (frontend dashboard)
#   3. Pre-computed Qdrant on-disk storage (./qdrant_storage)
#   4. Portable JSON vector index (qdrant_local_store.json)
#
# Build: docker build -t voice-rag .
# Run:   docker run -p 7860:7860 -e GROQ_API_KEY=... -e SARVAM_API_KEY=... voice-rag

# ===== Stage 1: Build Rust Backend =====
FROM docker.io/library/rust:1-bookworm AS rust-builder

WORKDIR /app/backend
COPY backend/Cargo.toml backend/Cargo.lock* ./
COPY backend/src ./src

RUN cargo build --release

# ===== Stage 2: Build Next.js Frontend =====
FROM docker.io/library/node:22-bookworm-slim AS node-builder

RUN corepack enable && corepack prepare pnpm@9 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY app ./app
COPY components ./components
COPY lib ./lib
COPY public* ./public/
COPY next.config.js tsconfig.json tailwind.config.js postcss.config.js ./

# Build standalone Next.js output for minimal container size
RUN mkdir -p /app/public && pnpm build

# ===== Stage 3: Runtime =====
FROM docker.io/library/node:22-bookworm-slim AS runtime

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy Rust binary
COPY --from=rust-builder /app/backend/target/release/low-latency-voice-rag ./voice-rag-server

# Copy Next.js production build and dependencies
COPY --from=node-builder /app/package.json /app/pnpm-lock.yaml ./
COPY --from=node-builder /app/node_modules ./node_modules
COPY --from=node-builder /app/.next ./.next
COPY --from=node-builder /app/public ./public
COPY --from=node-builder /app/lib ./lib
COPY --from=node-builder /app/components ./components
COPY --from=node-builder /app/app ./app
COPY --from=node-builder /app/next.config.js /app/tsconfig.json /app/tailwind.config.js /app/postcss.config.js ./

# Copy pre-computed vector data and local storage
COPY qdrant_local_store.json ./qdrant_local_store.json
COPY qdrant_multilingual_db* ./qdrant_multilingual_db/
COPY qdrant_storage* ./qdrant_storage/

# Copy entrypoint script
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

# Expose Render (10000), HuggingFace (7860), and WebSocket (8080)
EXPOSE 10000 7860 8080

# Environment defaults (Render sets PORT dynamically)
ENV PORT=10000
ENV RUST_PORT=8080
ENV NODE_ENV=production

CMD ["./docker-entrypoint.sh"]
