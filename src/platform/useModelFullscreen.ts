import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Keeps the same WebGL canvas mounted through native and embedded fullscreen. */
export function useModelFullscreen() {
  const panel = useRef<HTMLElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const fallback = useRef(false);
  const generation = useRef(0);

  const close = useCallback(() => {
    generation.current++;
    const element = panel.current;
    if (element && document.fullscreenElement === element) {
      void document.exitFullscreen().catch(() => {
        if (document.fullscreenElement !== element) setExpanded(false);
      });
      return;
    }
    fallback.current = false;
    setExpanded(false);
  }, []);

  const open = useCallback(() => {
    const element = panel.current;
    if (!element) return;
    const request = ++generation.current;
    const useFallback = () => {
      if (request !== generation.current || !element.isConnected) return;
      fallback.current = true;
      setExpanded(true);
    };
    if (!element.requestFullscreen || !document.fullscreenEnabled) { useFallback(); return; }
    try {
      void element.requestFullscreen().then(() => {
        if (request === generation.current && document.fullscreenElement === element) setExpanded(true);
      }).catch(useFallback);
    } catch { useFallback(); }
  }, []);

  useEffect(() => {
    const change = () => {
      if (document.fullscreenElement === panel.current && panel.current) {
        fallback.current = false;
        setExpanded(true);
      } else if (!fallback.current) setExpanded(false);
    };
    document.addEventListener('fullscreenchange', change);
    return () => { generation.current++; document.removeEventListener('fullscreenchange', change); };
  }, []);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!expanded || !element) return;
    const button = toggleButton.current;
    button?.focus({ preventScroll:true });
    const siblings: HTMLElement[] = [];
    // In an embedded host, exclude everything outside the enlarged viewer from keyboard navigation.
    if (fallback.current) {
      for (let branch: HTMLElement | null = element; branch && branch !== document.body; branch = branch.parentElement) {
        for (const sibling of Array.from(branch.parentElement?.children ?? [])) {
          if (sibling !== branch && sibling instanceof HTMLElement && !sibling.inert) {
            sibling.inert = true;
            siblings.push(sibling);
          }
        }
      }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const available = Array.from(element.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), [tabindex="0"]')).filter(node=>node.getClientRects().length);
      const first = available[0], last = available[available.length-1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || !element.contains(document.activeElement))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !element.contains(document.activeElement))) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      siblings.forEach(sibling=>{sibling.inert=false;});
      if (button?.isConnected) button.focus({preventScroll:true});
    };
  }, [expanded,close]);

  return { panel, toggleButton, expanded, toggle: expanded ? close : open };
}
