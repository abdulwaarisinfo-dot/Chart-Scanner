import mongoose from "mongoose";

let cached: typeof mongoose | null = null;

export async function connectDB(): Promise<typeof mongoose> {
  if (cached) return cached;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  cached = await mongoose.connect(uri, { dbName: "chartscanner" });
  return cached;
}

const scanSchema = new mongoose.Schema(
  {
    scanId: { type: String, required: true, unique: true, index: true },
    result: { type: mongoose.Schema.Types.Mixed, required: true },
    visitorId: { type: String, required: true, index: true },
    ipHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true }
);

const freeScanSchema = new mongoose.Schema({
  _id: String,          // visitorId or "ip:<hash>"
  count: { type: Number, default: 0 },
  resetAt: Date,        // for IP daily resets
});

export const Scan = mongoose.models.Scan ?? mongoose.model("Scan", scanSchema);
export const FreeScan = mongoose.models.FreeScan ?? mongoose.model("FreeScan", freeScanSchema);
