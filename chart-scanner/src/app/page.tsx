"use client";

import { useState, useEffect, useCallback } from "react";
import UploadBox from "@/components/UploadBox";
import ResultCard from "@/components/ResultCard";
import RecentScans from "@/components/RecentScans";
import type { AnalysisResult } from "@/types/analysis";

interface ScanEntry {
  scanId: string;
  result: AnalysisResult;
  createdAt: string;
}

type Status = "idle" | "loading" | "done" | "error";

export default function Home() {
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string>("");
  const [scansLeft, setScansLeft] = useState<number>(3);
  const [scans, setScans] = useState<ScanEntry[]>([]);
  const [provider, setProvider] = useState<"claude" | "gemini">("claude");
  const [preview, setPreview] = useState<string>("");

  const fetchHistory = useCallback(async () => {
    try {
      const r = await fetch("/api/analyze");
      if (r.ok) {
        const d = await r.json();
        setScansLeft(d.scansLeft ?? 3);
        setScans(d.scans ?? []);
        setProvider(d.provider ?? "claude");
      }
    } catch {}
  }, []);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  const analyze = useCallback(async (file: File) => {
    if (scansLeft <= 0) return;
    setStatus("loading");
    setResult(null);
    setError("");
    setPreview(URL.createObjectURL(file));

    const form = new FormData();
    form.append("image", file);

    try {
      const r = await fetch("/api/analyze", { method: "POST", body: form });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error ?? "Something went wrong");
        setStatus("error");
        return;
      }
      setResult(data as AnalysisResult);
      setStatus("done");
      fetchHistory();
    } catch {
      setError("Network error — please try again");
      setStatus("error");
    }
  }, [scansLeft, fetchHistory]);

  return (
    <main className="max-w-2xl mx-auto px-4 py-10 space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-100 tracking-tight">Chart Scanner</h1>
        <p className="text-gray-500 text-sm mt-1">
          AI technical analysis · powered by {provider === "gemini" ? "Google Gemini" : "Anthropic Claude"}
        </p>
      </div>

      {/* Scan counter */}
      <div className="flex items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
          scansLeft > 0 ? "bg-indigo-900/30 text-indigo-300 border-indigo-800" : "bg-gray-800 text-gray-500 border-gray-700"
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${scansLeft > 0 ? "bg-indigo-400" : "bg-gray-600"}`} />
          {scansLeft} free scan{scansLeft !== 1 ? "s" : ""} left
        </span>
      </div>

      {/* Upload */}
      <UploadBox onFile={analyze} disabled={status === "loading" || scansLeft <= 0} />

      {/* Loading */}
      {status === "loading" && (
        <div className="flex items-center gap-3 text-gray-400 text-sm">
          <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          Analyzing chart…
          {preview && <img src={preview} alt="" className="w-12 h-12 object-cover rounded-lg opacity-60 ml-2" />}
        </div>
      )}

      {/* Error */}
      {status === "error" && (
        <div className="p-4 rounded-xl bg-red-900/20 border border-red-800 text-red-400 text-sm">{error}</div>
      )}

      {/* Result */}
      {status === "done" && result && <ResultCard result={result} />}

      {/* History */}
      {scans.length > 0 && (
        <RecentScans
          scans={scans}
          onSelect={(r) => { setResult(r); setStatus("done"); }}
        />
      )}

      <p className="text-gray-700 text-xs text-center pb-4">
        Not investment advice. For educational and informational purposes only.
      </p>
    </main>
  );
}
