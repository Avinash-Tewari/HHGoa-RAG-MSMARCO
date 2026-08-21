'use client';

import React, { useState } from 'react';
import { ChunkingStrategy, DocumentChunk } from '@/lib/types/rag';
import { MSMARCO_XI_SAMPLES } from '@/lib/dataset/msmarco';
import { applyChunkingStrategy } from '@/lib/chunking/engine';
import { Layers, FileText, Check, Cpu } from 'lucide-react';

interface ChunkingComparatorProps {
  activeStrategy: ChunkingStrategy;
  onSelectStrategy: (strategy: ChunkingStrategy) => void;
}

const STRATEGIES: {
  id: ChunkingStrategy;
  name: string;
  badge: string;
  description: string;
  features: string[];
  numeral: string;
  module: string;
  accent: 'tide' | 'reef' | 'coral' | 'brass';
}[] = [
  {
    id: 'fixed',
    name: 'Fixed-Size Overlapping',
    badge: 'Standard Sliding Window',
    description:
      'Splits passages into fixed 50-word tokens with a 12-word overlap window to prevent boundary text truncation.',
    features: ['Predictable memory footprint', 'Configurable overlap ratio', 'Fast indexing speed'],
    numeral: 'I',
    module: 'Module · M-01',
    accent: 'tide',
  },
  {
    id: 'semantic',
    name: 'Semantic Boundary Splitting',
    badge: 'Sentence Boundary Aware',
    description:
      'Splits passages along natural sentence structures and semantic punctuation breaks rather than arbitrary word counts.',
    features: ['Zero sentence boundary truncation', 'Preserves clause cohesion', 'Enhanced answer accuracy'],
    numeral: 'II',
    module: 'Module · M-02',
    accent: 'reef',
  },
  {
    id: 'metadata',
    name: 'Metadata-Aware Chunking',
    badge: 'Structured Header Injection',
    description:
      'Injects document title, passage ID, and language tags directly into vector text embeddings for context enrichment.',
    features: ['Title & ID embedded in vectors', 'Cross-passage disambiguation', 'Multilingual tag awareness'],
    numeral: 'III',
    module: 'Module · M-03',
    accent: 'coral',
  },
  {
    id: 'parent_child',
    name: 'Hierarchical Parent-Child',
    badge: 'High Precision Retrieval',
    description:
      'Indexes micro 25-word child chunks for high-precision vector matches while retrieving full parent passages for answer synthesis.',
    features: ['High precision child index', 'Full parent context retrieval', 'Ideal for long-form answers'],
    numeral: 'IV',
    module: 'Module · M-04',
    accent: 'brass',
  },
];

const ACCENT_BAR: Record<string, string> = {
  tide: 'bg-tide-500',
  reef: 'bg-reef-500',
  coral: 'bg-coral-500',
  brass: 'bg-brass-500',
};

const ACCENT_TEXT: Record<string, string> = {
  tide: 'text-tide-700',
  reef: 'text-reef-700',
  coral: 'text-coral-700',
  brass: 'text-brass-700',
};

export const ChunkingComparatorComponent: React.FC<ChunkingComparatorProps> = ({
  activeStrategy,
  onSelectStrategy,
}) => {
  const [selectedPassageId, setSelectedPassageId] = useState<string>(MSMARCO_XI_SAMPLES[0].id);

  const samplePassage = MSMARCO_XI_SAMPLES.find((p) => p.id === selectedPassageId) || MSMARCO_XI_SAMPLES[0];
  const activeChunks: DocumentChunk[] = applyChunkingStrategy([samplePassage], activeStrategy);

  return (
    <div className="space-y-8">
      {/* === Sensor module header === */}
      <section className="buoy-bezel p-8 relative">
        <CornerScrews />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="buoy-stamp">Buoy instrument deck · four sensor modules</div>
            <h2 className="buoy-display buoy-display--ink text-[34px] sm:text-[40px] mt-1">
              Pick the chunking gear
            </h2>
            <p className="font-body text-[14px] text-paper-ink/70 max-w-[58ch] mt-2">
              Each module slices MSMARCO-XI differently. The active module drives
              the live benchmark in the tidal trace and the hydrophone loop in
              the hydrophone bay.
            </p>
          </div>

          <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-paper-ink/15 bg-paper-50/60 text-[12px] font-mono uppercase tracking-[0.14em]">
            <FileText className="w-3.5 h-3.5 text-tide-700" />
            <span className="text-paper-ink/55">Passage</span>
            <select
              value={selectedPassageId}
              onChange={(e) => setSelectedPassageId(e.target.value)}
              className="bg-transparent text-paper-ink font-semibold focus:outline-none max-w-[280px] truncate"
            >
              {MSMARCO_XI_SAMPLES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} · {p.language.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* === Four sensor modules === */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {STRATEGIES.map((strat) => {
          const isSelected = activeStrategy === strat.id;
          const chunkCount = applyChunkingStrategy([samplePassage], strat.id).length;

          return (
            <button
              type="button"
              key={strat.id}
              data-active={isSelected}
              className="buoy-sensor text-left p-5 relative"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-ink/55">
                  {strat.module}
                </span>
                {isSelected ? (
                  <span className={`flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] ${ACCENT_TEXT[strat.accent]}`}>
                    <Check className="w-3 h-3" />
                    Active
                  </span>
                ) : (
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-ink/35">
                    {strat.numeral}
                  </span>
                )}
              </div>

              <h3 className="font-display text-[20px] leading-tight text-paper-ink">
                {strat.name}
              </h3>

              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink/55 mt-1.5">
                {strat.badge}
              </div>

              <p className="font-body text-[13px] leading-relaxed text-paper-ink/80 mt-3">
                {strat.description}
              </p>

              <ul className="mt-4 space-y-1.5">
                {strat.features.map((f) => (
                  <li
                    key={f}
                    className="flex items-start gap-2 font-body text-[12px] text-paper-ink/75"
                  >
                    {/* <span className={`mt-[7px] w-1 h-1 rounded-full ${ACCENT_BAR[strat.accent]}`} /> */}
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 pt-4 border-t border-paper-ink/15 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-ink/55">
                  Generated
                </span>
                <span className={`buoy-num text-[18px] font-semibold ${ACCENT_TEXT[strat.accent]}`}>
                  {chunkCount} <span className="text-[10px] font-mono text-paper-ink/55 ml-0.5">chunks</span>
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* === Live chunk inspector === */}
      <section className="buoy-bezel p-8 relative">
        <CornerScrews />
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <div className="buoy-stamp">Chunk segment visualizer</div>
            <h3 className="buoy-display buoy-display--ink text-[26px] mt-1">
              &ldquo;{samplePassage.title}&rdquo;
            </h3>
            <p className="font-body text-[12.5px] text-paper-ink/65 mt-1.5">
              Active module · <span className="font-mono uppercase tracking-[0.16em] text-coral-700">{activeStrategy}</span>
              {' '}· {samplePassage.language.toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="buoy-pill buoy-pill--paper" style={{ color: '#5a4b38', borderColor: 'rgba(43,34,26,0.30)' }}>
              <Cpu className="w-3 h-3" />
              {samplePassage.passage.split(/\s+/).length} words
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeChunks.map((chunk, index) => (
            <article
              key={chunk.id}
              className="bg-paper-50 border border-paper-ink/15 rounded-lg p-4 relative"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="buoy-num text-[10px] text-paper-ink/45">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-coral-700">
                    Chunk {index + 1}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-paper-ink/55">
                  {chunk.tokenCount} tokens · {chunk.metadata.section ?? 'passage'}
                </span>
              </div>
              <p className="font-body text-[13px] leading-relaxed text-paper-ink/85">
                {chunk.text}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};

function CornerScrews() {
  const positions = ['top-3 left-3', 'top-3 right-3', 'bottom-3 left-3', 'bottom-3 right-3'];
  return (
    <>
      {positions.map((p, i) => (
        <span key={i} className={`absolute ${p} buoy-screw`} aria-hidden />
      ))}
    </>
  );
}
