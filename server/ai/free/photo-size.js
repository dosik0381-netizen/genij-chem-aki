const PHOTO_PIXELS = 1024 * 1024;

/** About one megapixel of the wanted shape; the service makes the picture somewhat smaller. */
export function photoSize(aspectRatio) {
  const [wide, high] = aspectRatio.split(':').map(Number);
  const side = (part, other) => Math.round(Math.sqrt((PHOTO_PIXELS * part) / other) / 8) * 8;
  return { width: side(wide, high), height: side(high, wide) };
}
