const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type AllowedMime = (typeof ALLOWED_TYPES)[number];

const MAGIC: Record<AllowedMime, number[][]> = {
  "image/jpeg": [[0xff, 0xd8, 0xff]],
  "image/png": [[0x89, 0x50, 0x4e, 0x47]],
  "image/webp": [[0x52, 0x49, 0x46, 0x46]],
};

const MAX_BYTES = 4 * 1024 * 1024;

export class ImageError extends Error {}

export function validateImage(buffer: Buffer): { base64: string; mimeType: AllowedMime } {
  if (buffer.byteLength > MAX_BYTES) throw new ImageError("Image exceeds 4 MB");

  for (const [mime, sigs] of Object.entries(MAGIC) as [AllowedMime, number[][]][]) {
    for (const sig of sigs) {
      if (sig.every((b, i) => buffer[i] === b)) {
        return { base64: buffer.toString("base64"), mimeType: mime };
      }
    }
  }

  throw new ImageError("Only JPEG, PNG and WebP are accepted");
}
