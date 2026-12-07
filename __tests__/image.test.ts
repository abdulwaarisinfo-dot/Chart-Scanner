import { validateImage, ImageError } from "../src/lib/image";

function makeBuffer(bytes: number[]): Buffer {
  return Buffer.from(bytes);
}

test("accepts JPEG magic bytes", () => {
  const buf = makeBuffer([0xff, 0xd8, 0xff, 0xe0, ...Array(100).fill(0x00)]);
  const { mimeType } = validateImage(buf);
  expect(mimeType).toBe("image/jpeg");
});

test("accepts PNG magic bytes", () => {
  const buf = makeBuffer([0x89, 0x50, 0x4e, 0x47, ...Array(100).fill(0x00)]);
  const { mimeType } = validateImage(buf);
  expect(mimeType).toBe("image/png");
});

test("accepts WebP magic bytes", () => {
  const buf = makeBuffer([0x52, 0x49, 0x46, 0x46, ...Array(100).fill(0x00)]);
  const { mimeType } = validateImage(buf);
  expect(mimeType).toBe("image/webp");
});

test("rejects unknown format", () => {
  const buf = makeBuffer([0x00, 0x01, 0x02, 0x03]);
  expect(() => validateImage(buf)).toThrow(ImageError);
});

test("rejects files over 4 MB", () => {
  const big = Buffer.alloc(5 * 1024 * 1024, 0);
  big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
  expect(() => validateImage(big)).toThrow(ImageError);
});
