// Uploaded photos lose what the camera embedded (issue #191): location, device, comments. The orientation and the
// picture data stay.
import { describe, expect, it } from "vitest";
import { exifOrientation, stripPhotoMetadata } from "@/lib/photo-metadata";

const bytes = (...parts: (number[] | string | Uint8Array)[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : [...p])));
const text = (b: Uint8Array) => String.fromCharCode(...b);
const be16 = (n: number) => [n >> 8, n & 0xff];
const be32 = (n: number) => [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const le32 = (n: number) => be32(n).reverse();

/** A little-endian EXIF block, as phones write it: orientation, then a stand-in for the GPS data. */
const exif = (orientation: number) => bytes("Exif\0\0", "II", [42, 0], le32(8), [1, 0], [0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0], le32(0), "GPS 5.6037N 0.1870W Pixel 9");
const segment = (marker: number, data: Uint8Array) => bytes([0xff, marker], be16(data.length + 2), data);

const PICTURE = bytes([0xff, 0xda, 0, 4, 1, 2], [9, 8, 7, 6, 5, 0xff, 0x00, 4], [0xff, 0xd9]);
const jpeg = (orientation: number) =>
  bytes([0xff, 0xd8], segment(0xe0, bytes("JFIF\0", [1, 1, 0, 0, 1, 0, 1, 0, 0])), segment(0xe1, exif(orientation)), segment(0xe1, bytes("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>home address</x:xmpmeta>")), segment(0xe2, bytes("ICC_PROFILE\0", [1, 1, 5, 5])), segment(0xfe, bytes("shot by Ama")), segment(0xdb, bytes([0, 1, 2, 3])), PICTURE);

describe("JPEG", () => {
  it("drops location, XMP and comments, and keeps the picture and colour profile", () => {
    const out = stripPhotoMetadata("jpg", jpeg(1));
    expect(text(out)).not.toMatch(/GPS|Pixel|home address|shot by|Exif/);
    expect(text(out)).toContain("JFIF");
    expect(text(out)).toContain("ICC_PROFILE");
    expect([...out.subarray(out.length - PICTURE.length)]).toEqual([...PICTURE]);
    expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
  });

  it("keeps a sideways photo's orientation, and nothing else from its EXIF", () => {
    const out = stripPhotoMetadata("jpg", jpeg(6));
    expect(text(out)).not.toMatch(/GPS|Pixel/);
    const at = text(out).indexOf("Exif");
    expect(at).toBeGreaterThan(0);
    expect(exifOrientation(out.subarray(at))).toBe(6);
    // Cleaning it again changes nothing.
    expect([...stripPhotoMetadata("jpg", out)]).toEqual([...out]);
  });

  it("leaves a file it can't read as it is", () => {
    const odd = bytes([0xff, 0xd8, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
    expect([...stripPhotoMetadata("jpg", odd)]).toEqual([...odd]);
  });
});

describe("PNG and WebP", () => {
  const chunk = (type: string, data: Uint8Array) => bytes(be32(data.length), type, data, [0, 0, 0, 0]);
  it("drops a PNG's text, time and EXIF chunks", () => {
    const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], chunk("IHDR", bytes([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), chunk("tEXt", bytes("Author\0Kofi")), chunk("eXIf", exif(1).subarray(6)), chunk("IDAT", bytes([1, 2, 3])), chunk("IEND", bytes([])));
    const out = stripPhotoMetadata("png", png);
    expect(text(out)).not.toMatch(/Kofi|GPS|tEXt|eXIf/);
    expect(text(out)).toMatch(/IHDR[\s\S]*IDAT[\s\S]*IEND/);
    expect(out.length).toBe(png.length - (12 + 11) - (12 + exif(1).length - 6));
  });

  const riffChunk = (type: string, data: Uint8Array) => bytes(type, le32(data.length), data, data.length & 1 ? [0] : []);
  const webp = (orientation: number) => {
    const body = bytes(riffChunk("VP8X", bytes([0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0])), riffChunk("VP8 ", bytes([7, 7, 7])), riffChunk("EXIF", exif(orientation).subarray(6)), riffChunk("XMP ", bytes("<x>home</x>")));
    return bytes("RIFF", le32(4 + body.length), "WEBP", body);
  };
  it("drops a WebP's EXIF and XMP, and corrects its header", () => {
    const out = stripPhotoMetadata("webp", webp(1));
    expect(text(out)).not.toMatch(/GPS|home|EXIF|XMP/);
    expect(new DataView(out.buffer).getUint32(4, true)).toBe(out.length - 8);
    expect(out[20] & 0x0c).toBe(0);
    expect(text(out)).toContain("VP8 ");
    expect(exifOrientation(stripPhotoMetadata("webp", webp(8)).subarray(text(stripPhotoMetadata("webp", webp(8))).indexOf("EXIF") + 8))).toBe(8);
  });
});
