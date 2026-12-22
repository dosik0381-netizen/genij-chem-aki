/**
 * Writes H.264 pictures, and AAC or Opus sound when there is some, into an MP4
 * file. Everything a player needs to start stands in front of the pictures.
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

/** The description of the sound for the two codecs that browsers can make. */
function soundEntry({ codec, rate, channels, description, bitrate = 128_000 }) {
  const common = [zeros(6), u16(1), zeros(8), u16(channels, 16), zeros(4), u32(rate * 0x10000)];
  if (codec === 'aac') {
    const part = (tag, ...body) => {
      const inside = bytes(...body);
      return bytes(u8(tag, 0x80, 0x80, 0x80, inside.length), inside);
    };
    const decoder = part(4, u8(0x40, 0x15, 0, 0, 0), u32(bitrate, bitrate), part(5, description));
    return box('mp4a', ...common, fullBox('esds', 0, 0, part(3, u16(1), u8(0), decoder, part(6, u8(2)))));
  }
  // The same facts as in the head of an Ogg file, but with the big end first.
  const head = soundHead(description, { rate, channels });
  return box('Opus', ...common, box('dOps', u8(0, head.channels), u16(head.skip), u32(head.rate), u16(0), u8(0)));
}

/** @param {Uint8Array|null} description "OpusHead" of the encoder, when it gives one */
export function soundHead(description, { rate, channels }) {
  if (!description || description.length < 19) return { channels, skip: 312, rate };
  const view = new DataView(description.buffer, description.byteOffset, description.byteLength);
  return { channels: view.getUint8(9), skip: view.getUint16(10, true), rate: view.getUint32(12, true) };
}

const PIECE_S = 1;

/** One moment of the film after another, pictures and sound side by side, so a player never has to jump. */
function piecesOf(tracks) {
  const pieces = tracks.flatMap((track) => {
    const perPiece = Math.max(1, Math.round((PIECE_S * track.scale) / track.step));
    return Array.from({ length: Math.ceil(track.samples.length / perPiece) }, (_, index) => {
      const samples = track.samples.slice(index * perPiece, (index + 1) * perPiece);
      return { track, samples, time: (index * perPiece * track.step) / track.scale, size: samples.reduce((sum, { data }) => sum + data.length, 0) };
    });
  });
  return pieces.toSorted((a, b) => a.time - b.time);
}

/** How the samples of a track lie in its pieces: [first piece, samples in it, kind of samples]. */
function groupsOf(pieces) {
  const groups = [];
  let before = 0;
  pieces.forEach(({ samples: { length } }, index) => {
    if (length !== before) groups.push(index + 1, length, 1);
    before = length;
  });
  return groups;
}

/**
 * @param {{width:number, height:number, fps:number, avcC:Uint8Array, colorSpace?:object,
 *   samples:{data:Uint8Array, frame:number, key:boolean}[],
 *   sound?:{codec:'aac'|'opus', rate:number, channels:number, step:number, description:Uint8Array|null, samples:{data:Uint8Array}[], length:number}}} clip
 *   samples stand in the order in which they are decoded; `frame` is the place of the picture in the clip;
 *   `sound.step` = moments in one sample of the sound, `sound.length` = moments that should be heard
 * @returns {Blob}
 */
export function writeMp4({ width, height, fps, avcC, colorSpace, samples, sound = null }) {
  const step = 512;
  const picture = { id: 1, scale: fps * step, step, samples };
  const voice = sound && { id: 2, scale: sound.rate, step: sound.step, samples: sound.samples };
  const pieces = piecesOf([picture, voice].filter(Boolean));
  const shown = Math.round((samples.length / fps) * MOVIE_SCALE);
  const offsets = samples.map(({ frame }, index) => (frame - index) * step);

  const pictureEntry = box(
    'avc1',
    ...[zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff)],
    ...[box('avcC', avcC), colourBox(colorSpace), box('pasp', u32(1, 1))],
  );
  const pictureExtras = bytes(
    // Only when the encoder has put pictures in another order than they are shown.
    offsets.some(Boolean) ? fullBox('ctts', 1, 0, u32(samples.length, ...offsets.flatMap((offset) => [1, offset]))) : zeros(0),
    fullBox('stss', 0, 0, u32(samples.filter(({ key }) => key).length, ...samples.flatMap(({ key }, index) => (key ? [index + 1] : [])))),
  );
  const track = ({ id, scale, step: each, samples: list }, { entry, extras = zeros(0), handler, name, header, size: [w, h] = [0, 0], loud = 0, edit = zeros(0), length }, places) => {
    const own = pieces.filter((piece) => piece.track.id === id);
    return box(
      'trak',
      fullBox('tkhd', 0, 3, u32(0, 0, id, 0, length), zeros(8), u16(0, 0, loud, 0), MATRIX, u32(w * 0x10000, h * 0x10000)),
      edit,
      box(
        'mdia',
        fullBox('mdhd', 0, 0, u32(0, 0, scale, list.length * each), u16(0x55c4, 0)),
        fullBox('hdlr', 0, 0, u32(0), handler, zeros(12), `${name}\0`),
        box(
          'minf',
          header,
          box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))),
          box(
            'stbl',
            fullBox('stsd', 0, 0, u32(1), entry),
            fullBox('stts', 0, 0, u32(1, list.length, each)),
            extras,
            fullBox('stsc', 0, 0, u32(groupsOf(own).length / 3, ...groupsOf(own))),
            fullBox('stsz', 0, 0, u32(0, list.length, ...list.map(({ data }) => data.length))),
            fullBox('stco', 0, 0, u32(own.length, ...own.map((piece) => places.get(piece)))),
          ),
        ),
      ),
    );
  };
  // Opus starts with a few moments that only warm the decoder up.
  const skip = sound?.codec === 'opus' ? soundHead(sound.description, sound).skip : 0;
  const heard = sound && Math.round((Math.min(sound.length, sound.samples.length * sound.step - skip) / sound.rate) * MOVIE_SCALE);
  const head = (dataAt) => {
    const places = new Map();
    let at = dataAt;
    for (const piece of pieces) {
      places.set(piece, at);
      at += piece.size;
    }
    const film = { entry: pictureEntry, extras: pictureExtras, handler: 'vide', name: 'VideoHandler', header: fullBox('vmhd', 0, 1, zeros(8)), size: [width, height], length: shown };
    const speech = voice && {
      ...{ entry: soundEntry(sound), handler: 'soun', name: 'SoundHandler', header: fullBox('smhd', 0, 0, zeros(4)), loud: 0x100, length: heard },
      edit: box('edts', fullBox('elst', 0, 0, u32(1, heard, skip, 0x10000))),
    };
    return bytes(
      box('ftyp', 'isom', u32(0x200), 'isom', 'iso2', 'avc1', 'mp41'),
      box(
        'moov',
        fullBox('mvhd', 0, 0, u32(0, 0, MOVIE_SCALE, Math.max(shown, heard ?? 0), 0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(voice ? 3 : 2)),
        track(picture, film, places),
        voice ? track(voice, speech, places) : zeros(0),
      ),
    );
  };
  // The size of the head does not depend on the numbers inside it.
  const dataAt = head(0).length + 8;
  const size = pieces.reduce((sum, piece) => sum + piece.size, 0);
  return new Blob([head(dataAt), u32(size + 8), 'mdat', ...pieces.flatMap((piece) => piece.samples.map(({ data }) => data))], { type: 'video/mp4' });
}
