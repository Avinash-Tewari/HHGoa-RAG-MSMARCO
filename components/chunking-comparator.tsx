'use client';

import React, { useState } from 'react';
import { ChunkingStrategy, DocumentChunk } from '@/lib/types/rag';
import { MSMARCO_XI_SAMPLES } from '@/lib/dataset/msmarco';
import { applyChunkingStrategy } from '@/lib/chunking/engine';
import { Layers, FileText, Sparkles, Database, Check, Cpu } from 'lucide-react';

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
  color: string;
}[] = [
  {
    id: 'fixed',
    name: 'Fixed-Size Overlapping',
    badge: 'Standard Sliding Window',
    description: 'Splits passages into fixed 50-word tokens with a 12-word overlap window to prevent boundary text truncation.',
    features: ['Predictable memory footprint', 'Configurable overlap ratio', 'Fast indexing speed'],
    color: 'from-sky-500/20 to-blue-600/10 border-sky-500/30 text-sky-400'
  },
  {
    id: 'semantic',
    name: 'Semantic Boundary Splitting',
    badge: 'Sentence Boundary Aware',
    description: 'Splits passages along natural sentence structures and semantic punctuation breaks rather than arbitrary word counts.',
    features: ['Zero sentence boundary truncation', 'Preserves clause cohesion', 'Enhanced answer accuracy'],
    color: 'from-emerald-500/20 to-teal-600/10 border-emerald-500/30 text-emerald-400'
  },
  {
    id: 'metadata',
    name: 'Metadata-Aware Chunking',
    badge: 'Structured Header Injection',
    description: 'Injects document title, passage ID, and language tags directly into vector text embeddings for context enrichment.',
    features: ['Title & ID embedded in vectors', 'Cross-passage disambiguation', 'Multilingual tag awareness'],
    color: 'from-purple-500/20 to-indigo-600/10 border-purple-500/30 text-purple-400'
  },
  {
    id: 'parent_child',
    name: 'Hierarchical Parent-Child',
    badge: 'High Precision Retrieval',
    description: 'Indexes micro 25-word child chunks for high-precision vector matches while retrieving full parent passages for answer synthesis.',
    features: ['High precision child index', 'Full parent context retrieval', 'Ideal for long-form answers'],
    color: 'from-amber-500/20 to-orange-600/10 border-amber-500/30 text-amber-400'
  }
];

export const ChunkingComparatorComponent: React.FC<ChunkingComparatorProps> = ({
  activeStrategy,
  onSelectStrategy
}) => {
  const [selectedPassageId, setSelectedPassageId] = useState<string>(MSMARCO_XI_SAMPLES[0].id);

  const samplePassage = MSMARCO_XI_SAMPLES.find(p => p.id === selectedPassageId) || MSMARCO_XI_SAMPLES[0];
  const activeChunks: DocumentChunk[] = applyChunkingStrategy([samplePassage], activeStrategy);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-400" />
            Vast Chunking Strategy Engine
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare 4 advanced document chunking algorithms on MSMARCO-XI dataset passages
          </p>
        </div>

        {/* Passage Selector dropdown */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 font-medium">Sample Passage:</span>
          <select
            value={selectedPassageId}
            onChange={(e) => setSelectedPassageId(e.target.value)}
            className="bg-slate-950 text-white text-xs px-3 py-1.5 rounded-lg border border-slate-800 focus:outline-none focus:border-indigo-500"
          >
            {MSMARCO_XI_SAMPLES.map(p => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.language.toUpperCase()})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Strategy Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {STRATEGIES.map((strat) => {
          const isSelected = activeStrategy === strat.id;
          const chunkCount = applyChunkingStrategy([samplePassage], strat.id).length;

          return (
            <div
              key={strat.id}
              onClick={() => onSelectStrategy(strat.id)}
              className={`cursor-pointer rounded-xl p-4 border transition-all duration-200 bg-gradient-to-b ${strat.color} ${
                isSelected
                  ? 'ring-2 ring-indigo-500 scale-[1.02] shadow-lg shadow-indigo-500/10'
                  : 'hover:border-slate-700 opacity-80 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-950/80 border border-slate-800">
                  {strat.badge}
                </span>
                {isSelected && (
                  <span className="bg-indigo-500 text-white rounded-full p-0.5">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>

              <h4 className="text-sm font-bold text-white mb-1">{strat.name}</h4>
              <p className="text-[11px] text-slate-300 leading-snug mb-3">{strat.description}</p>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-400">Generated Chunks:</span>
                <span className="text-white font-mono bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                  {chunkCount} chunks
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Visual Chunk Inspector */}
      <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-400" />
              Interactive Chunk Segment Visualizer - &quot;{samplePassage.title}&quot;
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Active Strategy: <span className="text-sky-400 font-semibold uppercase">{activeStrategy}</span>
            </p>
          </div>
          <span className="text-xs text-slate-400 font-mono bg-slate-900 px-3 py-1 rounded border border-slate-800">
            Total Tokens: {samplePassage.passage.split(/\s+/).length} words
          </span>
        </div>

        {/* Render Chunk Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeChunks.map((chunk, index) => (
            <div key={chunk.id} className="bg-slate-900 p-4 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-sky-400 flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5" /> Chunk #{index + 1}
                </span>
                <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded">
                  {chunk.tokenCount} tokens | {chunk.metadata.section}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/60 font-mono text-[11px]">
                {chunk.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
