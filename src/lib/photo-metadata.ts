// Removes what a camera or phone embeds in a photo besides the picture (issue #191): where it was taken (GPS), the
// device, the time, the editing software, comments. Uploaded photos are public, and a photo taken at home shouldn't
// give away the address. Only the orientation is kept, because phones store a sideways picture plus "turn it upright".
//
// Pure byte work (no image library: the site runs on Cloudflare Workers). The picture data itself is never touched.
// A file whose structure isn't understood is returned unchanged, so an unusual but valid photo still uploads.

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The orientation (1 to 8) stored in an EXIF block, or 1 when there's none. Accepts the block with or without its "Exif" prefix. */
export function exifOrientation(exif: Uint8Array): number {
  const t = ascii(exif, 0, 4) === "Exif" ? 6 : 0;
  const order = ascii(exif, t, 2);
  if (order !== "II" && order !== "MM") return 1;
  const le = order === "II";
  const v = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
  try {
    if (v.getUint16(t + 2, le) !== 42) return 1;
    const ifd = t + v.getUint32(t + 4, le);
    const count = v.getUint16(ifd, le);
    for (let i = 0; i < count; i++) {
      const e = ifd + 2 + i * 12;
      if (v.getUint16(e, le) === 0x0112) {
        const o = v.getUint16(e + 8, le);
        return o >= 1 && o <= 8 ? o : 1;
      }
    }
  } catch {
    // Cut short or damaged: treat as upright.
  }
  return 1;
}

/** The smallest EXIF block that says only "this way up": a TIFF header and one entry. */
function orientationTiff(o: number) {
  // prettier-ignore
  return new Uint8Array([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF, first directory at 8
    0x00, 0x01,                                     // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00, // Orientation, SHORT, 1 value
    0x00, 0x00, 0x00, 0x00,                         // no further directory
  ]);
}

function stripJpeg(b: Uint8Array): Uint8Array {
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let at = 2;
  let rest: Uint8Array | null = null;
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) return b;
    // Markers may be padded with extra FF bytes.
    while (b[at + 1] === 0xff && at + 1 < b.length) at++;
    const marker = b[at + 1];
    // Start of the picture data: everything from here is kept as it is.
    if (marker === 0xda) {
      rest = b.subarray(at);
      break;
    }
    const len = (b[at + 2] << 8) | b[at + 3];
    if (len < 2 || at + 2 + len > b.length) return b;
    const seg = b.subarray(at, at + 2 + len);
    // APP1 = EXIF and XMP, APP13 = IPTC/Photoshop, COM = comments. Colour profiles (APP2) and the rest stay.
    if (marker === 0xe1) {
      if (ascii(seg, 4, 4) === "Exif") orientation = exifOrientation(seg.subarray(4));
    } else if (marker !== 0xed && marker !== 0xfe) kept.push(seg);
    at += 2 + len;
  }
  if (!rest) return b;
  const head: Uint8Array[] = [b.subarray(0, 2)];
  // JFIF's own header, when present, must stay first.
  if (kept[0]?.[1] === 0xe0) head.push(kept.shift()!);
  if (orientation !== 1) {
    const tiff = orientationTiff(orientation);
    const len = 2 + 6 + tiff.length;
    head.push(new Uint8Array([0xff, 0xe1, len >> 8, len & 0xff, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00]), tiff);
  }
  return join([...head, ...kept, rest]);
}

const PNG_DROP = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

function stripPng(b: Uint8Array): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const kept: Uint8Array[] = [b.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= b.length) {
    const size = 12 + v.getUint32(at);
    if (at + size > b.length) return b;
    const type = ascii(b, at + 4, 4);
    if (!PNG_DROP.has(type)) kept.push(b.subarray(at, at + size));
    at += size;
    if (type === "IEND") return join(kept);
  }
  return b;
}

function stripWebp(b: Uint8Array): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks: { type: string; data: Uint8Array }[] = [];
  let at = 12;
  while (at + 8 <= b.length) {
    const size = v.getUint32(at + 4, true);
    if (at + 8 + size > b.length) return b;
    chunks.push({ type: ascii(b, at, 4), data: b.subarray(at + 8, at + 8 + size) });
    at += 8 + size + (size & 1);
  }
  if (!chunks.some((c) => c.type === "EXIF" || c.type === "XMP ")) return b;
  const orientation = chunks.filter((c) => c.type === "EXIF").map((c) => exifOrientation(c.data))[0] ?? 1;
  const out = chunks.filter((c) => c.type !== "EXIF" && c.type !== "XMP ");
  if (orientation !== 1) out.push({ type: "EXIF", data: orientationTiff(orientation) });
  const parts: Uint8Array[] = [];
  for (const c of out) {
    let data = c.data;
    if (c.type === "VP8X" && data.length >= 1) {
      // The extended header lists what the file holds: clear "has XMP", and "has EXIF" unless the orientation stays.
      data = data.slice();
      data[0] &= orientation !== 1 ? ~0x04 : ~0x0c;
    }
    const head = new Uint8Array(8);
    for (let i = 0; i < 4; i++) head[i] = c.type.charCodeAt(i);
    new DataView(head.buffer).setUint32(4, data.length, true);
    parts.push(head, data);
    if (data.length & 1) parts.push(new Uint8Array(1));
  }
  const body = join(parts);
  const riff = new Uint8Array(12);
  riff.set(b.subarray(0, 4), 0);
  new DataView(riff.buffer).setUint32(4, 4 + body.length, true);
  riff.set(b.subarray(8, 12), 8);
  return join([riff, body]);
}

/** The same photo without its embedded details. `ext` is the checked type: jpg, png or webp. */
export function stripPhotoMetadata(ext: string, bytes: Uint8Array): Uint8Array {
  try {
    if (ext === "jpg") return stripJpeg(bytes);
    if (ext === "png") return stripPng(bytes);
    if (ext === "webp") return stripWebp(bytes);
  } catch {
    // Anything unexpected: keep the photo as it was sent.
  }
  return bytes;
}
