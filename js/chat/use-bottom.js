import { useCallback, useEffect, useRef, useState } from '../../vendor/preact-hooks.js';

const NEAR = 60;
const FAR = 240;

/**
 * Keeps a scrolling list at its end while the person is there, and leaves it
 * alone when they have scrolled up to read.
 * @returns {{ref:object, onScroll:() => void, away:boolean, toBottom:(smooth?:boolean) => void, keepPlace:() => void}}
 *   keepPlace = call before older items are added above
 */
export function useBottom() {
  const ref = useRef(null);
  const stick = useRef(true);
  const lastTop = useRef(0);
  const fromBottom = useRef(null);
  const [away, setAway] = useState(false);

  const onScroll = useCallback(() => {
    const box = ref.current;
    const gap = box.scrollHeight - box.scrollTop - box.clientHeight;
    // Growing content also changes the gap, but only a person moves the list up.
    if (gap < NEAR) stick.current = true;
    else if (box.scrollTop < lastTop.current - 2) stick.current = false;
    lastTop.current = box.scrollTop;
    setAway(!stick.current && gap > FAR);
  }, []);

  const toBottom = useCallback((smooth = false) => {
    stick.current = true;
    setAway(false);
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: smooth ? 'smooth' : 'instant' });
  }, []);

  const toTop = useCallback(() => {
    stick.current = false;
    setAway(false);
    ref.current.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const keepPlace = useCallback(() => {
    fromBottom.current = ref.current.scrollHeight - ref.current.scrollTop;
  }, []);

  useEffect(() => {
    const box = ref.current;
    const settle = () => {
      if (fromBottom.current !== null) {
        box.scrollTop = box.scrollHeight - fromBottom.current;
        fromBottom.current = null;
      } else if (stick.current) {
        box.scrollTop = box.scrollHeight;
      }
    };
    const observer = new ResizeObserver(settle);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  return { ref, onScroll, away, toBottom, toTop, keepPlace };
}
