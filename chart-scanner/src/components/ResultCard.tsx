"use client";

import type { AnalysisResult } from "@/types/analysis";

interface Props {
  result: AnalysisResult;
}

const BIAS_STYLE: Record<string, string> = {
  Long: "text-emerald-400 bg-emerald-900/30 border-emerald-700",
  Short: "text-red-400 bg-red-900/30 border-red-700",
  Hold: "text-amber-400 bg-amber-900/30 border-amber-700",
};

function Bar({ value }: { value: number }) {
  const pct = Math.min(100, Math.max(0, value));
  const color = pct >= 65 ? "bg-emerald-500" : pct >= 45 ? "bg-amber-500" : "bg-gray-600";
  return (
    <div className="flex items-center gap-2 mt-1">
      <div className="flex-1 h-1.5 rounded-full bg-gray-800 overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-400 w-7 text-right">{pct}%</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <span className="text-gray-500 text-sm w-24 shrink-0">{label}</span>
      <span className="text-gray-200 text-sm">{value}</span>
    </div>
  );
}

export default function ResultCard({ result }: Props) {
  const { bias, confidence, summary, trend, momentum, risk, patterns, support, resistance, invalidation, reasons, provider, model } = result;

  return (
    <div className="rounded-2xl bg-[#141720] border border-gray-800 overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 p-5 border-b border-gray-800">
        <div>
          <span className={`inline-block px-3 py-1 rounded-full text-sm font-semibold border ${BIAS_STYLE[bias] ?? BIAS_STYLE.Hold}`}>
            {bias}
          </span>
          <p className="mt-2 text-gray-300 text-sm leading-relaxed max-w-lg">{summary}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-gray-500 text-xs">Confidence</p>
          <p className="text-2xl font-bold text-gray-100">{confidence}%</p>
          <Bar value={confidence} />
        </div>
      </div>

      {/* Detail rows */}
      <div className="p-5 space-y-3">
        <Row label="Trend" value={trend} />
        <Row label="Momentum" value={momentum} />
        <Row label="Risk" value={risk} />
        {patterns.length > 0 && (
          <div className="flex gap-3">
            <span className="text-gray-500 text-sm w-24 shrink-0">Patterns</span>
            <div className="flex flex-wrap gap-1">
              {patterns.map((p) => (
                <span key={p} className="px-2 py-0.5 rounded bg-gray-800 text-gray-300 text-xs">{p}</span>
              ))}
            </div>
          </div>
        )}

        {/* Levels */}
        {(support.length > 0 || resistance.length > 0) && (
          <div className="flex gap-3">
            <span className="text-gray-500 text-sm w-24 shrink-0">Levels</span>
            <div className="flex flex-wrap gap-2">
              {support.map((l) => (
                <span key={l.price} className="px-2 py-0.5 rounded bg-emerald-900/30 text-emerald-400 text-xs border border-emerald-900">
                  S {l.price} · {l.label}
                </span>
              ))}
              {resistance.map((l) => (
                <span key={l.price} className="px-2 py-0.5 rounded bg-red-900/30 text-red-400 text-xs border border-red-900">
                  R {l.price} · {l.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Reasons */}
        <div className="mt-4">
          <p className="text-gray-500 text-xs uppercase tracking-wider mb-2">Why</p>
          <ul className="space-y-1.5">
            {reasons.map((r, i) => (
              <li key={i} className="flex gap-2 text-sm text-gray-300">
                <span className="text-indigo-400 mt-0.5">→</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Invalidation */}
        <div className="mt-3 p-3 rounded-xl bg-gray-900/60 border border-gray-800">
          <p className="text-gray-500 text-xs uppercase tracking-wider mb-1">Invalidated if</p>
          <p className="text-gray-300 text-sm">{invalidation}</p>
        </div>

        {/* Footer */}
        <p className="text-gray-700 text-xs pt-2">
          Powered by {provider === "gemini" ? "Google Gemini" : "Anthropic Claude"} · {model} · Not investment advice
        </p>
      </div>
    </div>
  );
}
