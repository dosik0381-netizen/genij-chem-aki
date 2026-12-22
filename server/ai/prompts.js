/**
 * Turns what a person asked for, the chosen style, characters, examples and
 * frames into one clear request for the photo or video model. Pure functions:
 * nothing here touches the network or the database.
 *
 * The models see pictures as "Image 1, Image 2, ..." in the order in which they
 * were sent, so choosing the pictures and describing them belongs together.
 */
import { LIMITS } from '../../shared/options.js';

const PHOTOS_PER_CHARACTER = 3;
const STYLE_EXAMPLES = 3;
/** The photo model keeps the likeness from four pictures of people or animals at most. */
const LIVING_PHOTOS = 4;
/** The video model keeps the likeness of two characters at most. */
const VIDEO_CHARACTERS = 2;

const ROLE_ORDER = ['source', 'first_frame', 'last_frame', 'reference'];

const CHARACTER_NOUN = { person: 'a person', pet: 'a pet', object: 'an object', brand: 'a logo or brand mark' };
const CHARACTER_KEEP = {
  person: 'keep exactly the same face, age, hair, skin tone and body proportions',
  pet: 'keep exactly the same breed, coat colour, markings and proportions',
  object: 'keep exactly the same shape, colours, materials, label and proportions',
  brand: 'reproduce it exactly: the same shapes, letters and colours, no redesign',
};

export function isVideo(type) {
  return type.startsWith('video');
}

/** How many pictures one request of this type may carry. */
export function picturesMax(type) {
  return isVideo(type) ? LIMITS.videoRefsMax : LIMITS.imageRefsMax;
}

/**
 * Chooses the pictures for one request within the limits of the model. The
 * person's own files always stay; characters share the free places evenly, and
 * style examples take what is left. A mask is not listed here: it travels
 * separately and only takes one place (`reserved`).
 * @param {{type:string, own?:{role:string}[], characters?:{kind:string, photos:object[]}[], examples?:object[], reserved?:number}} input
 * @returns {{role:'source'|'reference'|'first_frame'|'last_frame'|'character'|'style', item:object, character?:number}[]}
 */
export function pickPictures({ type, own = [], characters = [], examples = [], reserved = 0 }) {
  const picked = own
    .map((item) => ({ role: item.role, item }))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  // With frames the model takes every picture for a frame, so the rest is described in words.
  if (picked.some(({ role }) => role === 'first_frame')) return picked;

  const free = () => picturesMax(type) - reserved - picked.length;
  picked.push(...characterPhotos(type, characters, free()));
  picked.push(...examples.slice(0, Math.max(0, Math.min(STYLE_EXAMPLES, free()))).map((item) => ({ role: 'style', item })));
  return picked;
}

function characterPhotos(type, characters, free) {
  const photos = [];
  let places = free;
  let living = isVideo(type) ? free : LIVING_PHOTOS;
  // One photo for everybody first, then the second and the third ones.
  for (let round = 0; round < PHOTOS_PER_CHARACTER; round += 1) {
    characters.forEach(({ kind, photos: own = [] }, index) => {
      if (isVideo(type) && index >= VIDEO_CHARACTERS) return;
      const isLiving = kind === 'person' || kind === 'pet';
      if (!own[round] || places <= 0 || (isLiving && living <= 0)) return;
      photos.push({ role: 'character', item: own[round], character: index });
      places -= 1;
      if (isLiving) living -= 1;
    });
  }
  return photos.sort((a, b) => a.character - b.character);
}

/**
 * @param {{type:string, wish:string, params?:{transparent?:boolean}, hasMask?:boolean, style?:{prompt:string}|null,
 *   characters?:{name:string, kind:string, description:string, notes?:string}[],
 *   pictures?:{role:string, character?:number}[]}} input
 *   `pictures` is the result of `pickPictures`; `wish` is the request in any language.
 */
export function buildPrompt({ type, wish, params = {}, hasMask = false, style = null, characters = [], pictures = [] }) {
  const roles = new Set(pictures.map(({ role }) => role));
  const paragraphs = [
    opening(type, wish.trim(), roles),
    picturesList(pictures, characters),
    ...characters.map(characterLine),
    style?.prompt ? styleLine(style, type) : '',
    ...closingLines({ type, wish, params, hasMask, roles, style }),
  ];
  return paragraphs.filter(Boolean).join('\n\n');
}

function opening(type, wish, roles) {
  if (type === 'video_extend') {
    if (!wish) return 'Extend this video: the scene continues naturally with the same characters, place, light, camera style and sound.';
    return /^(extend|continue) this video/i.test(wish) ? wish : `Extend this video: ${wish}`;
  }
  // Short edits work best for video: long descriptions change what should stay.
  if (type === 'video_edit') return `${sentence(wish)} Keep everything else the same.`;
  if (roles.has('last_frame')) {
    return `The first image is the exact first frame of the video and the second image is the exact last frame. Move from one to the other in a smooth, believable way without jumps.\n\n${wish}`;
  }
  if (roles.has('first_frame')) {
    return `The image is the exact first frame of the video. Start from it and keep the same people, faces, objects, colours, framing and visual style through the whole clip.\n\n${wish}`;
  }
  return wish;
}

/** Says in words what each attached picture is for. One source picture or frames need no list. */
function picturesList(pictures, characters) {
  if (!pictures.some(({ role }) => ['reference', 'character', 'style'].includes(role))) return '';
  const groups = [];
  pictures.forEach(({ role, character }, index) => {
    const last = groups.at(-1);
    const sameGroup = last && last.role === role && last.character === character && role !== 'reference';
    if (sameGroup) last.numbers.push(index + 1);
    else groups.push({ role, character, numbers: [index + 1] });
  });
  return ['The attached images, in order:', ...groups.map((group) => `- ${imageNumbers(group.numbers)}: ${roleText(group, characters)}`)].join('\n');
}

function imageNumbers(numbers) {
  if (numbers.length === 1) return `Image ${numbers[0]}`;
  return `Images ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

function roleText({ role, character, numbers }, characters) {
  const several = numbers.length > 1;
  if (role === 'source') return 'the original to change.';
  if (role === 'character') {
    const { name, kind } = characters[character];
    return `${name}, ${CHARACTER_NOUN[kind]}${several ? ', from different angles' : ''}; ${CHARACTER_KEEP[kind]}.`;
  }
  if (role === 'style') {
    return `${several ? 'examples' : 'an example'} of the visual style. Take only the colours, light, texture and mood; do not copy the subjects, text or layout.`;
  }
  return 'a reference from the person; use it the way the request describes.';
}

function characterLine({ name, kind, description, notes }) {
  const facts = [description?.trim(), notes?.trim() && `Notes: ${notes.trim()}`].filter(Boolean).join(' ');
  // The name stands without quotes: quoted words are text to draw or to say.
  return facts ? `${name} is ${CHARACTER_NOUN[kind]}: ${facts}` : '';
}

function styleLine({ prompt }, type) {
  if (type === 'video_edit') return `Restyle the whole clip: ${prompt}`;
  if (type === 'image_edit') return `Redraw the picture in this visual style, but keep its content and composition recognisable: ${prompt}`;
  return `Visual style: ${prompt}`;
}

function closingLines({ type, wish, params, hasMask, roles, style }) {
  const lines = [];
  if (hasMask) {
    lines.push('Change only the marked area and blend it with the rest of the picture: the same light, perspective, grain and sharpness.');
  } else if (type === 'image_edit') {
    const kept = style ? 'objects and composition' : 'background, light, colours and framing';
    lines.push(`Everything the request does not mention stays exactly as in the original: people and faces, proportions, ${kept}.`);
  }
  if (params.transparent) {
    lines.push('Isolated subject on a fully transparent background, crisp silhouette edges, zero white outline, zero outer glow, zero drop shadow.');
  }
  if (hasQuotedText(wish)) {
    lines.push(
      isVideo(type)
        ? 'Words in quotes are exact: spoken lines are said in their own language, written words appear letter by letter.'
        : 'Write the text in quotes exactly as given, letter by letter, in its own alphabet, and add no other text.',
    );
  }
  if (type === 'video' && ['reference', 'character', 'style'].some((role) => roles.has(role))) {
    lines.push('Use the attached images only as references; never show them as still pictures in the clip.');
  }
  return lines;
}

/** Text in «», “”, „“ or "" is meant to be written or said word for word. */
export function hasQuotedText(text) {
  return /«[^»]+»|“[^”]+”|„[^“”]+[“”]|"[^"\n]+"/.test(text);
}

function sentence(text) {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}
