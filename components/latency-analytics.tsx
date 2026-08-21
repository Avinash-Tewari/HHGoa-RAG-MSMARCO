'use client';

import React, { useState, useEffect } from 'react';
import { LatencyMetrics, ChunkingStrategy } from '@/lib/types/rag';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, LineChart, Line } from 'recharts';
import { Gauge, Download, RefreshCw, Layers, ListFilter, Anchor } from 'lucide-react';

interface LatencyAnalyticsProps {
  strategy: ChunkingStrategy;
}

export const LatencyAnalyticsComponent: React.FC<LatencyAnalyticsProps> = ({ strategy: initialStrategy }) => {
  const [strategy, setStrategy] = useState<ChunkingStrategy>(initialStrategy || 'fixed');
  const [sampleCount, setSampleCount] = useState<number>(20);
  const [metrics, setMetrics] = useState<LatencyMetrics | null>(null);
  const [isRunningBenchmark, setIsRunningBenchmark] = useState(false);
  const [lastBenchmarkTime, setLastBenchmarkTime] = useState<string | null>(null);

  const fetchBenchmark = async (count = sampleCount, strat = strategy) => {
    setIsRunningBenchmark(true);
    try {
      const res = await fetch('/api/analytics/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleCount: count, strategy: strat }),
      });
      const json = await res.json();
      if (json.success) {
        setMetrics(json.data);
        setLastBenchmarkTime(new Date().toLocaleTimeString());
      }
    } catch (err) {
      console.error('Benchmark error', err);
    } finally {
      setIsRunningBenchmark(false);
    }
  };

  useEffect(() => {
    fetchBenchmark(sampleCount, strategy);
  }, [strategy]);

  const handleDownloadCSV = async () => {
    try {
      const res = await fetch('/api/analytics/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleCount: metrics?.sampleCount || sampleCount, strategy, format: 'csv' }),
      });
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rag_latency_benchmark_${strategy}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      console.error('CSV Download Error', err);
    }
  };

  const chartData =
    metrics?.runs.map((r, idx) => ({
      name: `Q${idx + 1}`,
      STT: r.sttMs,
      Retrieval: r.retrievalMs,
      Harness: r.harnessMs + r.generationMs,
      Guardrails: r.guardrailInputMs + r.guardrailOutputMs,
      Total: r.totalMs,
    })) || [];

  /* A sinusoidal "tidal trace" — the percentile envelope, drawn from
   * the actual percentile values. This is the buoy's signature chart:
   * a wave whose crest is P100 and whose trough is P50, with P70 riding
   * the midline. Recharts renders the path; the world's vocabulary
   * lives in the styling below. */
  const tidalTrace = metrics
    ? [
        { t: 'P50', ms: metrics.p50, label: 'Median swell' },
        { t: 'P70', ms: metrics.p70, label: 'Steady tide' },
        { t: 'P90', ms: metrics.p90, label: 'Heavy tide' },
        { t: 'P99', ms: metrics.p99, label: 'Storm crest' },
        { t: 'P100', ms: metrics.p100, label: 'Worst-case wave' },
      ]
    : [];

  const isSub200Pass = (metrics?.p100 || 0) <= 200;

  return (
    <div className="space-y-8">
      {/* === Controls bezel === */}
      <section className="buoy-bezel p-8 relative">
        <CornerScrews />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="buoy-stamp">Tide gauge · channel 04</div>
            <h2 className="buoy-display buoy-display--ink text-[34px] sm:text-[40px] mt-1">
              Tidal trace
            </h2>
            <p className="font-body text-[14px] text-paper-ink/70 max-w-[58ch] mt-2">
              The voice RAG pipeline's measured latency across the MSMARCO-XI
              query set. Each percentile rides the swell — when the trace
              crests below the 200 ms target, the system is verified.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-paper-ink/15 bg-paper-50/60 text-[12px] font-mono uppercase tracking-[0.14em]">
              <Layers className="w-3.5 h-3.5 text-coral-600" />
              <span className="text-paper-ink/55">Sensor</span>
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as ChunkingStrategy)}
                className="bg-transparent text-paper-ink font-semibold focus:outline-none"
              >
                <option value="fixed">fixed · sliding</option>
                <option value="semantic">semantic · boundary</option>
                <option value="metadata">metadata · header</option>
                <option value="parent_child">parent-child · hier</option>
              </select>
            </label>

            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-paper-ink/15 bg-paper-50/60 text-[12px] font-mono uppercase tracking-[0.14em]">
              <ListFilter className="w-3.5 h-3.5 text-tide-700" />
              <span className="text-paper-ink/55">Queries</span>
              <select
                value={sampleCount}
                onChange={(e) => {
                  const count = Number(e.target.value);
                  setSampleCount(count);
                  fetchBenchmark(count, strategy);
                }}
                className="bg-transparent text-paper-ink font-semibold focus:outline-none"
              >
                <option value={10}>10 runs</option>
                <option value={20}>20 runs</option>
                <option value={50}>50 runs</option>
              </select>
            </label>

            <button
              onClick={() => fetchBenchmark(sampleCount, strategy)}
              disabled={isRunningBenchmark}
              className="buoy-button"
            >
              <RefreshCw className={`w-4 h-4 ${isRunningBenchmark ? 'animate-spin' : ''}`} />
              {isRunningBenchmark ? 'Measuring the swell' : 'Run live benchmark'}
            </button>

            <button
              onClick={handleDownloadCSV}
              disabled={!metrics || isRunningBenchmark}
              className="buoy-button buoy-button--tide"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>
        </div>
      </section>

      {/* === KPI strip — engraved percentiles === */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <PercentileKPI label="P50 · median swell" value={metrics?.p50 ?? 0} unit="ms" tone="tide" />
        <PercentileKPI label="P70 · steady tide"   value={metrics?.p70 ?? 0} unit="ms" tone="reef" />
        <PercentileKPI label="P90 · heavy tide"    value={metrics?.p90 ?? 0} unit="ms" tone="brass" />
        <PercentileKPI label="P99 · storm crest"   value={metrics?.p99 ?? 0} unit="ms" tone="coral" />
        <PercentileKPI label="P100 · worst wave"   value={metrics?.p100 ?? 0} unit="ms" tone={isSub200Pass ? 'reef' : 'sun'} />
      </section>

      {/* === Verification plaque — printed verdict === */}
      <section
        className={`relative rounded-[18px] p-6 sm:p-7 border overflow-hidden ${
          isSub200Pass
            ? 'bg-reef-300/15 border-reef-700 text-reef-700'
            : 'bg-sun-400/15 border-sun-700 text-sun-700'
        }`}
      >
        <div
          className="absolute inset-0 opacity-40 pointer-events-none"
          style={{
            backgroundImage: isSub200Pass
              ? 'repeating-linear-gradient(135deg, rgba(47,107,74,0.10) 0 6px, transparent 6px 14px)'
              : 'repeating-linear-gradient(45deg, rgba(181,106,20,0.10) 0 6px, transparent 6px 14px)',
          }}
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-paper-50 border border-current flex items-center justify-center">
              <Anchor className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display text-[22px] leading-tight">
                {isSub200Pass
                  ? 'Sub-200 ms target satisfied.'
                  : 'Above the 200 ms mark — work the sensor modules.'}
              </div>
              <p className="font-body text-[13px] opacity-80 mt-1">
                Live measured pipeline execution across {metrics?.sampleCount ?? 0} MSMARCO-XI queries with the {strategy} sensor module.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="buoy-pill buoy-pill--paper">{strategy}</span>
            {lastBenchmarkTime && (
              <span className="font-mono text-[11px] opacity-75">Last run · {lastBenchmarkTime}</span>
            )}
          </div>
        </div>
      </section>

      {/* === Tidal trace — the signature chart === */}
      <section className="buoy-sea rounded-[18px] p-8 relative overflow-hidden">
        <CornerScrews tone="sea" />
        <div className="flex items-end justify-between flex-wrap gap-3 mb-6">
          <div>
            <div className="buoy-stamp" style={{ color: 'rgba(244,236,217,0.55)' }}>
              Wave envelope · percentile crest
            </div>
            <h3 className="buoy-display buoy-display--paper text-[28px] mt-1">
              Where the swell breaks
            </h3>
          </div>
          <span className="font-mono text-[11px] text-tide-300 uppercase tracking-[0.18em]">
            Red line · 200 ms target
          </span>
        </div>

        <div className="h-56 w-full buoy-trace">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={tidalTrace} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(244,236,217,0.08)" strokeDasharray="3 3" />
              <XAxis
                dataKey="t"
                stroke="rgba(244,236,217,0.55)"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: 'rgba(244,236,217,0.15)' }}
              />
              <YAxis
                stroke="rgba(244,236,217,0.55)"
                fontSize={11}
                domain={[0, 'dataMax + 60']}
                tickFormatter={(v) => `${v}ms`}
                tickLine={false}
                axisLine={{ stroke: 'rgba(244,236,217,0.15)' }}
              />
              <Tooltip
                contentStyle={{
                  background: '#0f2030',
                  border: '1px solid rgba(102,197,210,0.35)',
                  borderRadius: 8,
                  fontSize: 12,
                  color: '#f4ecd9',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                formatter={(v: number) => [`${v} ms`, 'Latency']}
                labelFormatter={(l, p) => p?.[0]?.payload?.label ?? l}
              />
              <ReferenceLine y={200} stroke="#e87a4f" strokeDasharray="6 6" label={{ value: '200 ms target', fill: '#f9c0a8', fontSize: 10, position: 'right' }} />
              <Line
                type="monotone"
                dataKey="ms"
                stroke="#66c5d2"
                strokeWidth={2.5}
                dot={{ r: 5, fill: '#0f2030', stroke: '#66c5d2', strokeWidth: 2 }}
                activeDot={{ r: 7, fill: '#d8a850', stroke: '#0f2030' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* === Per-query breakdown — working ledger === */}
      <section className="buoy-bezel p-8 relative">
        <CornerScrews />
        <div className="flex items-end justify-between flex-wrap gap-3 mb-6">
          <div>
            <div className="buoy-stamp">Per-query logbook</div>
            <h3 className="buoy-display buoy-display--ink text-[26px] mt-1">
              Where each swell spent its time
            </h3>
          </div>
          <span className="font-mono text-[11px] text-paper-ink/55 uppercase tracking-[0.18em]">
            Stacked · STT · Retrieval · Harness · Guardrails
          </span>
        </div>

        <div className="h-72 w-full buoy-trace">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(43,34,26,0.12)" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#5a4b38" fontSize={11} tickLine={false} axisLine={{ stroke: 'rgba(43,34,26,0.18)' }} />
              <YAxis stroke="#5a4b38" fontSize={11} domain={[0, 250]} tickFormatter={(v) => `${v}`} tickLine={false} axisLine={{ stroke: 'rgba(43,34,26,0.18)' }} />
              <Tooltip
                contentStyle={{
                  background: '#fbf6ec',
                  border: '1px solid rgba(43,34,26,0.30)',
                  borderRadius: 8,
                  fontSize: 12,
                  color: '#2a221a',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              />
              <ReferenceLine y={200} stroke="#b13f17" strokeDasharray="6 6" label={{ value: '200 ms', fill: '#82301a', fontSize: 10, position: 'right' }} />
              <Bar dataKey="STT"        stackId="a" fill="#1d6e8a" name="STT (ms)" />
              <Bar dataKey="Retrieval"  stackId="a" fill="#2f6b4a" name="Vector DB (ms)" />
              <Bar dataKey="Harness"    stackId="a" fill="#a47317" name="Harness / LLM (ms)" />
              <Bar dataKey="Guardrails" stackId="a" fill="#82301a" name="Guardrails (ms)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* === Detailed runs — buoy log === */}
      {metrics && metrics.runs.length > 0 && (
        <section className="buoy-bezel p-6 sm:p-8 relative">
          <CornerScrews />
          <div className="flex items-end justify-between flex-wrap gap-3 mb-4">
            <div>
              <div className="buoy-stamp">Telemetry logbook · {metrics.runs.length} runs</div>
              <h3 className="buoy-display buoy-display--ink text-[22px] mt-1">
                Every cycle, recorded.
              </h3>
            </div>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-lg border border-paper-ink/15">
            <table className="w-full text-left text-[11.5px] buoy-num">
              <thead className="bg-paper-200 text-paper-ink/60 sticky top-0 z-10">
                <tr>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">#</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">STT</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Guard · in</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Chunking</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Retrieval</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Harness</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Generation</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Guard · out</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Total</th>
                  <th className="p-2.5 font-medium tracking-[0.16em] uppercase text-[10px]">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-ink/10 text-paper-ink">
                {metrics.runs.map((run, i) => {
                  const passed = run.totalMs <= 200;
                  return (
                    <tr key={i} className="hover:bg-paper-200/40 transition-colors">
                      <td className="p-2.5 text-paper-ink/55">Q{String(i + 1).padStart(2, '0')}</td>
                      <td className="p-2.5 text-tide-700">{run.sttMs}</td>
                      <td className="p-2.5 text-coral-700">{run.guardrailInputMs}</td>
                      <td className="p-2.5 text-brass-700">{run.chunkingMs}</td>
                      <td className="p-2.5 text-reef-700">{run.retrievalMs}</td>
                      <td className="p-2.5 text-brass-700">{run.harnessMs}</td>
                      <td className="p-2.5 text-brass-700">{run.generationMs}</td>
                      <td className="p-2.5 text-coral-700">{run.guardrailOutputMs}</td>
                      <td className="p-2.5 font-semibold">{run.totalMs} ms</td>
                      <td className="p-2.5">
                        <span
                          className={`buoy-pill ${passed ? 'buoy-pill--reef' : 'buoy-pill--brass'}`}
                          style={{ fontSize: 9, padding: '2px 8px' }}
                        >
                          {passed ? 'Pass' : 'Over'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

function PercentileKPI({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: number;
  unit: string;
  tone: 'tide' | 'reef' | 'coral' | 'brass' | 'sun';
}) {
  const colour: Record<string, string> = {
    tide: 'text-tide-700',
    reef: 'text-reef-700',
    coral: 'text-coral-700',
    brass: 'text-brass-700',
    sun: 'text-sun-700',
  };
  return (
    <div className="bg-paper-50 border border-paper-ink/15 rounded-lg p-4 relative overflow-hidden">
      <div className="buoy-stamp">{label}</div>
      <div className={`buoy-kpi text-[36px] mt-2 ${colour[tone]}`}>
        <span>{value}</span>
        <span className="text-[12px] font-mono ml-1.5 text-paper-ink/55">{unit}</span>
      </div>
      <div className="absolute right-3 top-3 w-2 h-2 rounded-full bg-brass-500" />
    </div>
  );
}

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
