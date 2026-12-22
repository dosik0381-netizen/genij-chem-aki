/**
 * Writes one H.264 picture track into an MP4 file. Everything a player needs to
 * start stands in front of the pictures, all pictures lie in one piece.
 */
const MOVIE_SCALE = 1000;

const bytes = (...parts) => {
  const lists = parts.map((part) => (typeof part === 'string' ? Uint8Array.from(part, (letter) => letter.charCodeAt(0)) : part));
  const all = new Uint8Array(lists.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const list of lists) {
    all.set(list, at);
    at += list.length;
  }
  return all;
};
const u8 = (...values) => Uint8Array.from(values);
const u16 = (...values) => Uint8Array.from(values.flatMap((value) => [value >> 8, value]));
const u32 = (...values) => Uint8Array.from(values.flatMap((value) => [value >>> 24, value >>> 16, value >>> 8, value]));
const zeros = (count) => new Uint8Array(count);

function box(type, ...parts) {
  const body = bytes(...parts);
  return bytes(u32(body.length + 8), type, body);
}
const fullBox = (type, version, flags, ...parts) => box(type, u8(version, flags >> 16, flags >> 8, flags), ...parts);

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** Numbers of the standard for the names that a video encoder tells. */
const COLOUR = {
  primaries: { bt709: 1, bt470bg: 5, smpte170m: 6 },
  transfer: { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 },
  matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 },
};

function colourBox(space) {
  const codes = space && [COLOUR.primaries[space.primaries], COLOUR.transfer[space.transfer], COLOUR.matrix[space.matrix]];
  return codes?.every((code) => code !== undefined) ? box('colr', 'nclx', u16(...codes), u8(space.fullRange ? 0x80 : 0)) : zeros(0);
}

/**
 * @param {{width:number, height:number, fps:number, avcC:Uint8Array, colorSpace?:object,
 *   samples:{data:Uint8Array, frame:number, key:boolean}[]}} clip
 *   samples stand in the order in which they are decoded; `frame` is the place of the picture in the clip
 * @returns {Blob}
 */
export function writeMp4({ width, height, fps, avcC, colorSpace, samples }) {
  const step = 512;
  const scale = fps * step;
  const count = samples.length;
  const duration = Math.round((count / fps) * MOVIE_SCALE);
  const offsets = samples.map(({ frame }, index) => (frame - index) * step);

  const entry = box(
    'avc1',
    ...[zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff)],
    ...[box('avcC', avcC), colourBox(colorSpace), box('pasp', u32(1, 1))],
  );
  const table = (dataAt) =>
    box(
      'stbl',
      fullBox('stsd', 0, 0, u32(1), entry),
      fullBox('stts', 0, 0, u32(1, count, step)),
      // Only when the encoder has put pictures in another order than they are shown.
      offsets.some(Boolean) ? fullBox('ctts', 1, 0, u32(count, ...offsets.flatMap((offset) => [1, offset]))) : zeros(0),
      fullBox('stss', 0, 0, u32(samples.filter(({ key }) => key).length, ...samples.flatMap(({ key }, index) => (key ? [index + 1] : [])))),
      fullBox('stsc', 0, 0, u32(1, 1, count, 1)),
      fullBox('stsz', 0, 0, u32(0, count, ...samples.map(({ data }) => data.length))),
      fullBox('stco', 0, 0, u32(1, dataAt)),
    );
  const head = (dataAt) =>
    bytes(
      box('ftyp', 'isom', u32(0x200), 'isom', 'iso2', 'avc1', 'mp41'),
      box(
        'moov',
        fullBox('mvhd', 0, 0, u32(0, 0, MOVIE_SCALE, duration, 0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
        box(
          'trak',
          fullBox('tkhd', 0, 3, u32(0, 0, 1, 0, duration), zeros(8), u16(0, 0, 0, 0), MATRIX, u32(width * 0x10000, height * 0x10000)),
          box(
            'mdia',
            fullBox('mdhd', 0, 0, u32(0, 0, scale, count * step), u16(0x55c4, 0)),
            fullBox('hdlr', 0, 0, u32(0), 'vide', zeros(12), 'VideoHandler\0'),
            box('minf', fullBox('vmhd', 0, 1, zeros(8)), box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))), table(dataAt)),
          ),
        ),
      ),
    );
  // The size of the head does not depend on the number inside it.
  const dataAt = head(0).length + 8;
  const size = samples.reduce((sum, { data }) => sum + data.length, 0);
  return new Blob([head(dataAt), u32(size + 8), 'mdat', ...samples.map(({ data }) => data)], { type: 'video/mp4' });
}
