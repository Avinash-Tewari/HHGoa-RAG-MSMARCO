'use client';

import React, { useState } from 'react';
import { MSMARCO_XI_SAMPLES } from '@/lib/dataset/msmarco';
import { Database, Search, Globe, FileText, CheckCircle2 } from 'lucide-react';

export const DatasetExplorerComponent: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLang, setSelectedLang] = useState('all');

  const filteredPassages = MSMARCO_XI_SAMPLES.filter(p => {
    const matchesSearch = p.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          p.passage.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLang = selectedLang === 'all' || p.language === selectedLang;
    return matchesSearch && matchesLang;
  });

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-sky-400" />
            MSMARCO-XI Multilingual Dataset Explorer
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Indexed passage corpus from ai4bharat/MSMARCO-XI with query match annotations
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Search bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search passages..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-slate-950 border border-slate-800 text-white text-xs pl-9 pr-3 py-2 rounded-xl focus:outline-none focus:border-sky-500 w-48 sm:w-64"
            />
          </div>
        </div>
      </div>

      {/* Grid of Passages */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredPassages.map((p) => (
          <div key={p.id} className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white truncate flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                {p.title}
              </span>
              <span className="text-[10px] uppercase font-mono font-bold bg-sky-950 text-sky-400 border border-sky-800 px-2 py-0.5 rounded shrink-0">
                {p.language}
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed font-sans font-medium line-clamp-3">
              {p.passage}
            </p>

            {p.sampleQuery && (
              <div className="pt-2 border-t border-slate-900 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 truncate">Query: &quot;{p.sampleQuery}&quot;</span>
                <span className="text-emerald-400 font-bold flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3 h-3" /> Indexed
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
