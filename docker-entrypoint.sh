#!/bin/bash
set -e

echo "=== Voice RAG - Starting Services ==="

# Start Rust WebSocket backend in background
echo "[*] Starting Rust WebSocket server on port ${RUST_PORT:-8080}..."
./voice-rag-server &
RUST_PID=$!

# Wait for Rust server to be ready
sleep 2

# Start Next.js frontend on assigned port (Render / HF / local)
APP_PORT=${PORT:-10000}
echo "[*] Starting Next.js frontend on port $APP_PORT..."
cd frontend
PORT=$APP_PORT node server.js &
NODE_PID=$!

echo "[OK] Both services started."
echo "     Rust WebSocket: ws://localhost:${RUST_PORT:-8080}/api/v1/voice-rag"
echo "     Next.js UI:     http://localhost:$APP_PORT"

# Wait for either process to exit
wait -n $RUST_PID $NODE_PID
