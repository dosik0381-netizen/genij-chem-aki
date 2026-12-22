/** Small text helpers for prompts, titles and logs of a conversation. */

/** One line, cut at a word boundary. */
export function shorten(text, max) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}

/**
 * Text of a person or of a file inside our tagged blocks. Without angle
 * brackets it cannot close a tag and pretend to be a rule of the app.
 */
export function asData(text) {
  return String(text ?? '').replaceAll('<', '‹').replaceAll('>', '›').trim();
}

/** The same on one line and not longer than `max`. */
export function asDataLine(text, max) {
  return asData(shorten(text, max));
}
