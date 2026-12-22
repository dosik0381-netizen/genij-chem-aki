/**
 * Stands for server/lib/sniff.js in the browser: what a file really is, from
 * its first bytes. The size of a picture is read by the browser itself later.
 */
const text = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));

/** @param {Uint8Array} bytes */
export function sniffImage(bytes) {
  const mime =
    text(bytes, 1, 4) === 'PNG'
      ? 'image/png'
      : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        ? 'image/jpeg'
        : text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 12) === 'WEBP'
          ? 'image/webp'
          : null;
  return mime && { mime, width: null, height: null };
}

/** The type of any supported file, or null. */
export async function sniffBlob(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const image = sniffImage(bytes);
  if (image) return image.mime;
  if (text(bytes, 4, 8) === 'ftyp') return text(bytes, 8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 ? 'video/webm' : null;
}
