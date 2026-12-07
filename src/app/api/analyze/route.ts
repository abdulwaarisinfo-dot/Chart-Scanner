import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { validateImage, ImageError } from "@/lib/image";
import { analyzeChart } from "@/lib/ai";
import { reserveScan, refundScan, hashIp, LimitError } from "@/lib/free-scans";
import { connectDB, Scan } from "@/lib/mongodb";
import { activeProvider } from "@/lib/ai";

export const runtime = "nodejs";
export const maxDuration = 60;

function getIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const visitorId = req.cookies.get("vid")?.value ?? randomUUID();
  const ipHash = hashIp(getIp(req));

  // ── parse the uploaded image ──────────────────────────────────────────
  let imageBuffer: Buffer;
  let mimeType: string;
  try {
    const form = await req.formData();
    const file = form.get("image");
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "No image uploaded" }, { status: 400 });
    }
    const arrayBuffer = await (file as File).arrayBuffer();
    imageBuffer = Buffer.from(arrayBuffer);
    mimeType = (file as File).type || "image/jpeg";
  } catch {
    return NextResponse.json({ error: "Could not read the uploaded file" }, { status: 400 });
  }

  // ── validate magic bytes ───────────────────────────────────────────────
  let base64: string;
  try {
    ({ base64, mimeType } = validateImage(imageBuffer));
  } catch (err) {
    if (err instanceof ImageError) {
      return NextResponse.json({ error: err.message }, { status: 415 });
    }
    throw err;
  }

  // ── reserve a free scan slot ──────────────────────────────────────────
  try {
    await reserveScan(visitorId, ipHash);
  } catch (err) {
    if (err instanceof LimitError) {
      return NextResponse.json({ error: err.message, limitKind: err.kind }, { status: 429 });
    }
    throw err;
  }

  // ── call the AI ───────────────────────────────────────────────────────
  let result;
  try {
    result = await analyzeChart(base64, mimeType);
  } catch (err) {
    await refundScan(visitorId);
    console.error("AI analysis error:", err);
    return NextResponse.json({ error: "Analysis failed — please try again" }, { status: 502 });
  }

  // ── persist (never store the image) ──────────────────────────────────
  const scanId = randomUUID();
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  try {
    await connectDB();
    await Scan.create({ scanId, result, visitorId, ipHash, expiresAt });
  } catch {
    // Non-fatal: analysis still returns to the user
  }

  const res = NextResponse.json({ ...result, scanId });
  res.cookies.set("vid", visitorId, { httpOnly: true, maxAge: 365 * 24 * 60 * 60, sameSite: "lax" });
  return res;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const visitorId = req.cookies.get("vid")?.value;
  if (!visitorId) return NextResponse.json({ scans: [], scansLeft: Number(process.env.FREE_SCANS ?? 3) });

  try {
    await connectDB();
    const scans = await Scan.find({ visitorId }).sort({ createdAt: -1 }).limit(20).lean();
    const { scansLeft } = await import("@/lib/free-scans");
    const left = await scansLeft(visitorId);
    return NextResponse.json({ scans: scans.map((s) => ({ scanId: s.scanId, result: s.result, createdAt: s.createdAt })), scansLeft: left, provider: activeProvider() });
  } catch {
    return NextResponse.json({ scans: [], scansLeft: 0 });
  }
}
