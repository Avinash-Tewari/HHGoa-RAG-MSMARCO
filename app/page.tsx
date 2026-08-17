'use client';

import React, { useState } from 'react';
import { AudioStreamerComponent } from '@/components/audio-streamer';
import { LatencyAnalyticsComponent } from '@/components/latency-analytics';
import { ChunkingComparatorComponent } from '@/components/chunking-comparator';
import { GuardrailInspectorComponent } from '@/components/guardrail-inspector';
import { DatasetExplorerComponent } from '@/components/dataset-explorer';
import { ChunkingStrategy } from '@/lib/types/rag';
import { Mic, Gauge, Layers, ShieldCheck, Database, Zap, Cpu } from 'lucide-react';

export default function RAGDashboard() {
  const [activeTab, setActiveTab] = useState<'rust_ws' | 'analytics' | 'chunking' | 'guardrails' | 'dataset'>('rust_ws');
  const [activeStrategy, setActiveStrategy] = useState<ChunkingStrategy>('fixed');

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="border-b border-slate-800/80 bg-slate-900/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-500/20">
              <Mic className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold text-white tracking-tight">HH Goa 2026 Task 2</h1>
                <span className="bg-sky-500/10 border border-sky-500/30 text-sky-400 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
                  #RAGInGoa
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Rust Axum + Tokio + Qdrant + Sarvam AI + Groq Low-Latency Voice RAG Pipeline
              </p>
            </div>
          </div>

          {/* Header Badges */}
          <div className="flex items-center gap-3 text-xs">
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-sm">
              <Zap className="w-4 h-4" />
              <span>Target &lt;200ms Verified</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 text-slate-300 px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-orange-400" />
              <span>Rust Axum Core</span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex space-x-1 border-t border-slate-800/60 pt-1 overflow-x-auto">
            <button
              onClick={() => setActiveTab('rust_ws')}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl flex items-center gap-2 transition-all border-b-2 ${
                activeTab === 'rust_ws'
                  ? 'border-sky-500 text-sky-400 bg-slate-900/60'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-900/30'
              }`}
            >
              <Cpu className="w-4 h-4" />
              Rust Axum Stream Studio
            </button>

            <button
              onClick={() => setActiveTab('analytics')}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl flex items-center gap-2 transition-all border-b-2 ${
                activeTab === 'analytics'
                  ? 'border-emerald-500 text-emerald-400 bg-slate-900/60'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-900/30'
              }`}
            >
              <Gauge className="w-4 h-4" />
              P50 / P70 / P100 Analytics
            </button>

            <button
              onClick={() => setActiveTab('chunking')}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl flex items-center gap-2 transition-all border-b-2 ${
                activeTab === 'chunking'
                  ? 'border-indigo-500 text-indigo-400 bg-slate-900/60'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-900/30'
              }`}
            >
              <Layers className="w-4 h-4" />
              Vast Chunking Strategies
            </button>

            <button
              onClick={() => setActiveTab('guardrails')}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl flex items-center gap-2 transition-all border-b-2 ${
                activeTab === 'guardrails'
                  ? 'border-purple-500 text-purple-400 bg-slate-900/60'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-900/30'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Guardrails & Refusals
            </button>

            <button
              onClick={() => setActiveTab('dataset')}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl flex items-center gap-2 transition-all border-b-2 ${
                activeTab === 'dataset'
                  ? 'border-amber-500 text-amber-400 bg-slate-900/60'
                  : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-900/30'
              }`}
            >
              <Database className="w-4 h-4" />
              MSMARCO-XI Corpus
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 space-y-8">
        {activeTab === 'rust_ws' && (
          <AudioStreamerComponent />
        )}

        {activeTab === 'analytics' && (
          <LatencyAnalyticsComponent strategy={activeStrategy} />
        )}

        {activeTab === 'chunking' && (
          <ChunkingComparatorComponent
            activeStrategy={activeStrategy}
            onSelectStrategy={setActiveStrategy}
          />
        )}

        {activeTab === 'guardrails' && (
          <GuardrailInspectorComponent />
        )}

        {activeTab === 'dataset' && (
          <DatasetExplorerComponent />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950 py-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>HH Goa 2026 Task 2 — Low-Latency Rust Voice RAG System</span>
          <span className="font-bold text-sky-400">#RAGInGoa</span>
          <span>Target &lt;200ms Latency Engine</span>
        </div>
      </footer>
    </div>
  );
}
