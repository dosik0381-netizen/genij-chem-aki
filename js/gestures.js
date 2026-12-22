/** Distance and middle of two fingers. @param {Map<number, PointerEvent>} pointers */
export function pinchOf(pointers) {
  const [a, b] = [...pointers.values()];
  return {
    distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

/** How strongly one step of the wheel (or a pinch on a touchpad) enlarges the picture. */
export const wheelZoom = (event) => Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015));
