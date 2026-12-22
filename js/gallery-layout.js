/** Columns of pictures that keep their proportions. Each one goes to the shortest column, so new pages never move old pictures. */
const RATIO_MIN = 0.5;
const RATIO_MAX = 2.4;

/**
 * @param {{id:string, ratio:number}[]} items
 * @param {{width:number, column:number, gap:number}} box column = wished width of a column; there are always at least two
 * @returns {{height:number, items:{id:string, left:number, top:number, width:number, height:number}[]}}
 */
export function masonry(items, { width, column, gap }) {
  if (width <= 0) return { height: 0, items: [] };
  const count = Math.max(2, Math.floor((width + gap) / (column + gap)));
  const side = (width - gap * (count - 1)) / count;
  const bottoms = Array(count).fill(0);
  const placed = items.map(({ id, ratio }) => {
    const at = bottoms.indexOf(Math.min(...bottoms));
    const height = Math.round(side / Math.min(RATIO_MAX, Math.max(RATIO_MIN, ratio)));
    const top = bottoms[at];
    bottoms[at] += height + gap;
    return { id, left: at * (side + gap), top, width: side, height };
  });
  return { height: Math.max(0, Math.max(...bottoms) - gap), items: placed };
}
