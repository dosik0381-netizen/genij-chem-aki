/** Limits of the image model that depend on the size of a picture. It counts squares of 32×32 pixels. */
const SQUARE = 32;
const MASK_MIN = 256; // 512 × 512
const MASK_MAX = 4096; // the "2K" size
const UPSCALE_8K_MIN = 2048;
const RATIO_MAX = 8;

const squares = (width, height) => Math.ceil(width / SQUARE) * Math.ceil(height / SQUARE);

/** 8K needs a source of the 2K size; smaller ones have to be enlarged to 2K first. */
export const fits8K = ({ width, height }) => !width || squares(width, height) > UPSCALE_8K_MIN || Math.max(width, height) >= 4096;

/** Can an area of this picture be repainted precisely? 'ok' | 'small' | 'large' | 'narrow' */
export function maskProblem({ width, height }) {
  if (Math.max(width, height) / Math.min(width, height) > RATIO_MAX) return 'narrow';
  const total = squares(width, height);
  if (total < MASK_MIN) return 'small';
  return total > MASK_MAX ? 'large' : 'ok';
}

/** The largest size with the same shape that fits the limit. */
export function maskSize({ width, height }) {
  let scale = Math.min(1, Math.sqrt((MASK_MAX * SQUARE * SQUARE) / (width * height)));
  while (squares(Math.round(width * scale), Math.round(height * scale)) > MASK_MAX) scale *= 0.995;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
