"use client";

import type { AnalysisResult } from "@/types/analysis";

interface ScanEntry {
  scanId: string;
  result: AnalysisResult;
  createdAt: string;
}

interface Props {
  scans: ScanEntry[];
  onSelect: (result: AnalysisResult) => void;
}

const BIAS_DOT: Record<string, string> = {
  Long: "bg-emerald-400",
  Short: "bg-red-400",
  Hold: "bg-amber-400",
};

export default function RecentScans({ scans, onSelect }: Props) {
  if (!scans.length) return null;

  return (
    <div>
      <p className="text-gray-500 text-xs uppercase tracking-wider mb-3">Recent scans</p>
      <div className="space-y-2">
        {scans.map((s) => (
          <button
            key={s.scanId}
            onClick={() => onSelect(s.result)}
            className="w-full flex items-center gap-3 p-3 rounded-xl bg-[#141720] border border-gray-800 hover:border-gray-600 transition text-left"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${BIAS_DOT[s.result.bias] ?? BIAS_DOT.Hold}`} />
            <div className="flex-1 min-w-0">
              <p className="text-gray-200 text-sm font-medium truncate">{s.result.bias} · {s.result.confidence}%</p>
              <p className="text-gray-500 text-xs truncate">{s.result.summary}</p>
            </div>
            <span className="text-gray-600 text-xs shrink-0">
              {new Date(s.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
