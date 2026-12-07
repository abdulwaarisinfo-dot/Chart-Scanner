export type Bias = "Long" | "Short" | "Hold";

export interface Level {
  price: number;
  label: string;
}

export interface AnalysisResult {
  bias: Bias;
  confidence: number;      // 0-85, never higher
  summary: string;
  trend: string;
  momentum: string;
  risk: string;
  patterns: string[];
  support: Level[];
  resistance: Level[];
  invalidation: string;    // "this read is wrong if..."
  reasons: string[];       // 3-5 visible-chart bullets
  provider: "claude" | "gemini" | "openai";
  model: string;
  scanId?: string;
  createdAt?: Date;
}

// What we store in Mongo — no image bytes ever
export interface ScanRecord {
  scanId: string;
  result: AnalysisResult;
  visitorId: string;
  ipHash: string;
  createdAt: Date;
  expiresAt: Date;
}
