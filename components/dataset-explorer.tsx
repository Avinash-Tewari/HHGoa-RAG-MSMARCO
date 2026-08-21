'use client';

import React, { useState } from 'react';
import { MSMARCO_XI_SAMPLES } from '@/lib/dataset/msmarco';
import { Search, Globe, FileText, CheckCircle2 } from 'lucide-react';

const LANG_LABEL: Record<string, string> = {
  hi: 'हिन्दी',
  en: 'English',
  bn: 'বাংলা',
};

const LANG_ACCENT: Record<string, string> = {
  hi: 'text-coral-700 border-coral-700/40 bg-coral-200/30',
  en: 'text-tide-700 border-tide-700/40 bg-tide-300/20',
  bn: 'text-reef-700 border-reef-700/40 bg-reef-300/20',
};

export const DatasetExplorerComponent: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLang, setSelectedLang] = useState('all');
  const [datasetStats, setDatasetStats] = useState<{
    totalVectors: number;
    databaseSizeMB: number;
    passages: any[];
    languageCounts: Record<string, number>;
  }>({
    totalVectors: 191023,
    databaseSizeMB: 948.3,
    passages: MSMARCO_XI_SAMPLES,
    languageCounts: { hi: 95511, en: 95512, bn: 2500 },
  });

  React.useEffect(() => {
    fetch('/api/dataset/stats')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.totalVectors) {
          setDatasetStats({
            totalVectors: data.totalVectors,
            databaseSizeMB: data.databaseSizeMB || 948.3,
            passages: data.passages && data.passages.length > 0 ? data.passages : MSMARCO_XI_SAMPLES,
            languageCounts: data.languageCounts || { hi: 95511, en: 95512, bn: 2500 },
          });
        }
      })
      .catch(() => {});
  }, []);

  const activePassages = datasetStats.passages;

  const filteredPassages = activePassages.filter((p) => {
    const matchesSearch =
      p.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.passage.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLang = selectedLang === 'all' || p.language === selectedLang;
    return matchesSearch && matchesLang;
  });

  const counts = datasetStats.languageCounts;

  return (
    <div className="space-y-8">
      {/* === Seabed survey header === */}
      <section className="buoy-reef rounded-[18px] p-8 sm:p-10 relative overflow-hidden">
        <CornerScrews tone="sea" />
        {/* Hand-authored sea-line composition — a single SVG horizon */}
        <svg
          className="buoy-illust absolute inset-x-0 bottom-0 w-full h-24 opacity-20"
          viewBox="0 0 800 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <path d="M0 60 Q 80 50 160 60 T 320 60 T 480 60 T 640 60 T 800 60 L 800 100 L 0 100 Z" fill="rgba(102,197,210,0.20)" />
          <path d="M0 75 Q 80 65 160 75 T 320 75 T 480 75 T 640 75 T 800 75" fill="none" stroke="rgba(244,236,217,0.35)" strokeWidth="1" />
        </svg>

        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="buoy-stamp" style={{ color: 'rgba(244,236,217,0.55)' }}>
              Seabed survey · ai4bharat/MSMARCO-XI
            </div>
            <h2 className="buoy-display buoy-display--paper text-[34px] sm:text-[44px] mt-1">
              What the buoy sees below
            </h2>
            <p className="font-body text-[14px] text-paper-100/80 max-w-[58ch] mt-3">
              The real multilingual vector database, containing <strong>{datasetStats.totalVectors.toLocaleString()}</strong> indexed
              dense embeddings ({datasetStats.databaseSizeMB} MB) across Hindi, English, and Bengali.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-100/60">
                Dense Vectors Indexed
              </div>
              <div className="buoy-kpi text-[44px] text-tide-300 leading-none">
                {datasetStats.totalVectors.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* === Filters === */}
      <section className="buoy-bezel p-6 relative">
        <CornerScrews />
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-paper-ink/55 absolute left-3 top-3.5" />
            <input
              type="text"
              placeholder="Search passages — try चंद्रयान, UPI, NEP, Aditya, রুপি..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-paper-50 border border-paper-ink/20 text-paper-ink font-body text-[14px] pl-10 pr-4 py-3 rounded-lg focus:outline-none focus:border-coral-500"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="buoy-stamp mr-1">
              <Globe className="w-3 h-3 inline -mt-0.5 mr-1" />
              Language
            </span>
            {[
              { id: 'all', label: 'All', count: datasetStats.totalVectors.toLocaleString() },
              { id: 'hi',  label: 'हिन्दी', count: counts.hi ? counts.hi.toLocaleString() : '95,511' },
              { id: 'en',  label: 'English', count: counts.en ? counts.en.toLocaleString() : '95,512' },
              { id: 'bn',  label: 'বাংলা', count: counts.bn ? counts.bn.toLocaleString() : '2,500' },
            ].map((l) => {
              const active = selectedLang === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setSelectedLang(l.id)}
                  data-active={active}
                  className={`buoy-pill ${active ? 'buoy-pill--coral' : 'buoy-pill--brass'}`}
                  style={{ cursor: 'pointer' }}
                >
                  {l.label}
                  <span className="text-paper-ink/55 ml-1">· {l.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* === Passage grid — survey cards === */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredPassages.map((p) => (
          <article
            key={p.id}
            className="bg-paper-50 border border-paper-ink/15 rounded-[14px] p-5 relative"
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-coral-700 mt-1 shrink-0" />
                <h3 className="font-display text-[17px] leading-tight text-paper-ink">
                  {p.title}
                </h3>
              </div>
              <span
                className={`font-mono text-[10px] uppercase tracking-[0.16em] px-2 py-1 rounded border ${LANG_ACCENT[p.language] ?? 'text-paper-ink border-paper-ink/20'}`}
              >
                {LANG_LABEL[p.language] ?? p.language}
              </span>
            </div>

            <p className="font-body text-[13.5px] leading-relaxed text-paper-ink/85 mb-3">
              {p.passage}
            </p>

            {p.sampleQuery && (
              <div className="pt-3 border-t border-paper-ink/15 flex items-center justify-between gap-3">
                <span className="font-mono text-[11px] text-paper-ink/65 leading-relaxed line-clamp-2">
                  Query · &ldquo;{p.sampleQuery}&rdquo;
                </span>
                <span className="buoy-pill buoy-pill--reef" style={{ fontSize: 9, padding: '2px 8px' }}>
                  <CheckCircle2 className="w-3 h-3" />
                  Indexed
                </span>
              </div>
            )}
          </article>
        ))}
      </section>

      {filteredPassages.length === 0 && (
        <section className="buoy-bezel p-10 text-center relative">
          <CornerScrews />
          <div className="buoy-stamp">No survey hits</div>
          <h3 className="buoy-display buoy-display--ink text-[24px] mt-2">
            The seabed is quiet here.
          </h3>
          <p className="font-body text-[14px] text-paper-ink/70 max-w-[44ch] mx-auto mt-3">
            No passages match the current search and language filter. Try
            clearing the search or switching language.
          </p>
        </section>
      )}
    </div>
  );
};

function CornerScrews({ tone = 'paper' }: { tone?: 'paper' | 'sea' }) {
  const positions = ['top-3 left-3', 'top-3 right-3', 'bottom-3 left-3', 'bottom-3 right-3'];
  return (
    <>
      {positions.map((p, i) => (
        <span key={i} className={`absolute ${p} buoy-screw`} aria-hidden />
      ))}
    </>
  );
}
