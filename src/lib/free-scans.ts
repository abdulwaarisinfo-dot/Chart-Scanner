import crypto from "crypto";
import { connectDB, FreeScan } from "./mongodb";

const FREE_LIMIT = Number(process.env.FREE_SCANS ?? 3);
const IP_DAILY = Number(process.env.IP_DAILY_LIMIT ?? 15);
const SALT = process.env.IP_HASH_SALT ?? "default-salt-change-me";

export function hashIp(ip: string): string {
  return crypto.createHmac("sha256", SALT).update(ip).digest("hex").slice(0, 32);
}

export class LimitError extends Error {
  constructor(public readonly kind: "visitor" | "ip") {
    super(kind === "visitor" ? "Free scans used up" : "Daily IP limit reached");
  }
}

export async function reserveScan(visitorId: string, ipHash: string): Promise<void> {
  await connectDB();

  const [visitor, ipDoc] = await Promise.all([
    FreeScan.findByIdAndUpdate(
      visitorId,
      { $inc: { count: 1 }, $setOnInsert: { resetAt: null } },
      { upsert: true, new: true }
    ),
    FreeScan.findById(`ip:${ipHash}`),
  ]);

  const ipCount = (() => {
    if (!ipDoc) return 0;
    const now = Date.now();
    if (ipDoc.resetAt && ipDoc.resetAt.getTime() < now) return 0; // daily window expired
    return ipDoc.count as number;
  })();

  if (visitor.count > FREE_LIMIT) {
    // undo the increment we just applied
    await FreeScan.findByIdAndUpdate(visitorId, { $inc: { count: -1 } });
    throw new LimitError("visitor");
  }

  if (ipCount >= IP_DAILY) {
    await FreeScan.findByIdAndUpdate(visitorId, { $inc: { count: -1 } });
    throw new LimitError("ip");
  }

  // Update or create the IP document
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  await FreeScan.findByIdAndUpdate(
    `ip:${ipHash}`,
    [
      {
        $set: {
          count: {
            $cond: [{ $lt: [{ $ifNull: ["$resetAt", new Date(0)] }, new Date()] }, 1, { $add: ["$count", 1] }],
          },
          resetAt: {
            $cond: [{ $lt: [{ $ifNull: ["$resetAt", new Date(0)] }, new Date()] }, midnight, "$resetAt"],
          },
        },
      },
    ],
    { upsert: true }
  );
}

export async function refundScan(visitorId: string): Promise<void> {
  await connectDB();
  await FreeScan.findByIdAndUpdate(visitorId, { $inc: { count: -1 } });
}

export async function scansLeft(visitorId: string): Promise<number> {
  await connectDB();
  const doc = await FreeScan.findById(visitorId);
  return Math.max(0, FREE_LIMIT - (doc?.count ?? 0));
}
