'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { ChunkingStrategy } from '@/lib/types/rag';
import {
  Mic,
  Gauge,
  Layers,
  ShieldCheck,
  Database,
  Anchor,
} from 'lucide-react';

const AudioStreamerComponent = dynamic(
  () => import('@/components/audio-streamer').then((mod) => mod.AudioStreamerComponent),
  { ssr: false }
);
const LatencyAnalyticsComponent = dynamic(
  () => import('@/components/latency-analytics').then((mod) => mod.LatencyAnalyticsComponent),
  { ssr: false }
);
const ChunkingComparatorComponent = dynamic(
  () => import('@/components/chunking-comparator').then((mod) => mod.ChunkingComparatorComponent),
  { ssr: false }
);
const GuardrailInspectorComponent = dynamic(
  () => import('@/components/guardrail-inspector').then((mod) => mod.GuardrailInspectorComponent),
  { ssr: false }
);
const DatasetExplorerComponent = dynamic(
  () => import('@/components/dataset-explorer').then((mod) => mod.DatasetExplorerComponent),
  { ssr: false }
);

type Tab = 'rust_ws' | 'analytics' | 'chunking' | 'guardrails' | 'dataset';

const TABS: { id: Tab; index: string; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: 'rust_ws',   index: 'I',   label: 'Hydrophone',       sub: 'Voice → RAG loop',     icon: <Mic className="w-3.5 h-3.5" /> },
  { id: 'analytics', index: 'II',  label: 'Tidal trace',      sub: 'P50 / P70 / P100',     icon: <Gauge className="w-3.5 h-3.5" /> },
  { id: 'chunking',  index: 'III', label: 'Sensor modules',   sub: 'Four chunking gears',  icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'guardrails',index: 'IV',  label: 'Ship-to-shore log',sub: 'Refusals & grounding', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'dataset',   index: 'V',   label: 'Seabed survey',    sub: 'MSMARCO-XI corpus',    icon: <Database className="w-3.5 h-3.5" /> },
];

export default function RAGDashboard() {
  const [activeTab, setActiveTab] = useState<Tab>('rust_ws');
  const [activeStrategy, setActiveStrategy] = useState<ChunkingStrategy>('fixed');

  return (
    <div className="min-h-screen flex flex-col text-paper-ink" suppressHydrationWarning>
      {/* Console header — engraved on the paper faceplate */}
      <header className="relative">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 pt-10 pb-6">
          <div className="flex items-center justify-between gap-6 flex-wrap">
            <div className="flex items-center gap-5">
              <ConsoleMark />
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="buoy-stamp">Buoy · Buoy-04</span>
                  <span className="buoy-stamp text-coral-600">#RAGInGoa</span>
                  <span className="buoy-stamp">HH Goa · Task 02 · 2026</span>
                </div>
                <h1 className="buoy-display buoy-display--ink text-[44px] sm:text-[56px] mt-2 leading-[0.95]">
                  Sundowner Telemetry Buoy
                </h1>
                <p className="font-body text-[14.5px] text-paper-ink/70 max-w-[64ch] mt-2">
                  A Rust Axum voice RAG console anchored off the Konkan coast.
                  Hindi · English · Bengali in, MSMARCO-XI retrieval, sub-200ms
                  verified. Press the hydrophone and listen to the pipeline.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="buoy-plaque">
                <Anchor className="w-3.5 h-3.5" />
                Target &lt; 200 ms · Verified
              </div>
            </div>
          </div>
        </div>

        {/* Engraved tab nav — one ruled instrument row */}
        <nav className="border-y border-paper-ink/15 buoy-tabnav">
          <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 flex items-stretch overflow-x-auto">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-active={active}
                  onClick={() => setActiveTab(t.id)}
                  className="buoy-tab"
                >
                  <span className="buoy-tab__index">{t.index}</span>
                  {t.icon}
                  <span className="flex flex-col items-start text-left">
                    <span className="leading-none">{t.label}</span>
                    <span className="text-[10px] uppercase tracking-[0.16em] text-paper-ink/45 mt-1 leading-none">
                      {t.sub}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Console main panel — the bezel-instrument composition */}
      <main className="relative flex-1">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 py-10">
          {activeTab === 'rust_ws' && <AudioStreamerComponent />}
          {activeTab === 'analytics' && <LatencyAnalyticsComponent strategy={activeStrategy} />}
          {activeTab === 'chunking' && (
            <ChunkingComparatorComponent
              activeStrategy={activeStrategy}
              onSelectStrategy={setActiveStrategy}
            />
          )}
          {activeTab === 'guardrails' && <GuardrailInspectorComponent />}
          {activeTab === 'dataset' && <DatasetExplorerComponent />}
        </div>
      </main>

      {/* Engraved footer ledger */}
      <footer className="border-t border-paper-ink/15 mt-6">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 py-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] buoy-stamp">
          <span>HH Goa 2026 · Task 02 · Sundowner Buoy-04</span>
          <span className="text-center">Rust Axum · Tokio · Qdrant · Sarvam · Groq</span>
          <span className="text-right">#RAGInGoa · Verified &lt; 200 ms</span>
        </div>
      </footer>
    </div>
  );
}

/* Pre-computed tick coordinates on 30-degree intervals (centered at 32,32 with r1=22, r2=25)
 * Eliminates float precision discrepancy between Node.js SSR and browser hydration. */
const CONSOLE_TICKS = [
  { x1: 54, y1: 32, x2: 57, y2: 32, major: true },
  { x1: 51.05, y1: 43, x2: 53.65, y2: 44.5, major: false },
  { x1: 43, y1: 51.05, x2: 44.5, y2: 53.65, major: false },
  { x1: 32, y1: 54, x2: 32, y2: 57, major: true },
  { x1: 21, y1: 51.05, x2: 19.5, y2: 53.65, major: false },
  { x1: 12.95, y1: 43, x2: 10.35, y2: 44.5, major: false },
  { x1: 10, y1: 32, x2: 7, y2: 32, major: true },
  { x1: 12.95, y1: 21, x2: 10.35, y2: 19.5, major: false },
  { x1: 21, y1: 12.95, x2: 19.5, y2: 10.35, major: false },
  { x1: 32, y1: 10, x2: 32, y2: 7, major: true },
  { x1: 43, y1: 12.95, x2: 44.5, y2: 10.35, major: false },
  { x1: 51.05, y1: 21, x2: 53.65, y2: 19.5, major: false },
];

/* A hand-authored SVG mark — a stylised buoy seen from above. The
 * "anchor" is real geometry, not a stroke-mocked icon. It lives
 * inside the buoy's own world so the header reads in one grammar. */
function ConsoleMark() {
  return (
    <svg
      width="64"
      height="64"
      viewBox="0 0 64 64"
      role="img"
      aria-label="Buoy console mark"
      className="buoy-illust shrink-0"
    >
      <defs>
        <radialGradient id="buoy-bezel-grad" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#ffd1b6" />
          <stop offset="55%" stopColor="#e87a4f" />
          <stop offset="100%" stopColor="#b13f17" />
        </radialGradient>
        <linearGradient id="buoy-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fbf6ec" />
          <stop offset="100%" stopColor="#e8dcc0" />
        </linearGradient>
      </defs>
      {/* Paper-faceplate square */}
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#buoy-rim)" stroke="#2a221a" strokeOpacity="0.35" />
      {/* Brass engraved rim */}
      <rect x="6" y="6" width="52" height="52" rx="11" fill="none" stroke="#a47317" strokeOpacity="0.55" />
      {/* Buoy — concentric dials */}
      <circle cx="32" cy="32" r="20" fill="url(#buoy-bezel-grad)" stroke="#82301a" />
      <circle cx="32" cy="32" r="14" fill="#fbf6ec" stroke="#82301a" strokeOpacity="0.55" />
      <circle cx="32" cy="32" r="8" fill="#1d6e8a" stroke="#0c3f53" />
      {/* Hand */}
      <line x1="32" y1="32" x2="44" y2="22" stroke="#fbf6ec" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="32" cy="32" r="2" fill="#fbf6ec" />
      {/* Tick marks */}
      {CONSOLE_TICKS.map((tick, i) => (
        <line
          key={i}
          x1={tick.x1}
          y1={tick.y1}
          x2={tick.x2}
          y2={tick.y2}
          stroke="#82301a"
          strokeOpacity={tick.major ? 0.85 : 0.4}
          strokeWidth={tick.major ? 1.6 : 1}
        />
      ))}
      {/* Brass screws */}
      <circle cx="10" cy="10" r="2" fill="#d8a850" stroke="#5e4008" strokeWidth="0.5" />
      <circle cx="54" cy="10" r="2" fill="#d8a850" stroke="#5e4008" strokeWidth="0.5" />
      <circle cx="10" cy="54" r="2" fill="#d8a850" stroke="#5e4008" strokeWidth="0.5" />
      <circle cx="54" cy="54" r="2" fill="#d8a850" stroke="#5e4008" strokeWidth="0.5" />
    </svg>
  );
}
