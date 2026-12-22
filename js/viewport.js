/**
 * Height of the part of the page that is really visible. Phones cover the page
 * with the keyboard in different ways; the message box must stay above it.
 */
const KEYBOARD_MIN = 140;

export function startViewport() {
  const root = document.documentElement;
  const view = window.visualViewport;
  const touch = matchMedia('(pointer: coarse)');
  let width = 0;
  let tallest = 0;

  const update = () => {
    // During a pinch zoom the visible part shrinks, but the page must not.
    const height = view ? view.height * view.scale : innerHeight;
    if (width !== innerWidth) {
      width = innerWidth;
      tallest = 0;
    }
    tallest = Math.max(tallest, height, innerHeight);
    const keyboard = touch.matches && isTyping() && tallest - height > KEYBOARD_MIN;
    root.style.setProperty('--app-height', `${Math.round(height)}px`);
    root.toggleAttribute('data-keyboard', keyboard);
    // Safari moves the page up to show the field, although it is already visible.
    if (keyboard) window.scrollTo(0, 0);
  };

  (view ?? window).addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  document.addEventListener('focusin', update);
  document.addEventListener('focusout', update);
  update();
}

function isTyping() {
  return document.activeElement?.matches('input:not([type=checkbox], [type=radio], [type=range], [type=file]), textarea') ?? false;
}
