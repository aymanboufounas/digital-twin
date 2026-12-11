// Canvas gestures stay local so telemetry panels keep their normal click and scroll behavior.
export function bindFactoryPointer(
  canvas: HTMLCanvasElement,
  look: (dx: number, dy: number) => void,
  walk: (right: number, forward: number) => void,
) {
  const contacts = new Map<number, { x: number; y: number; startX: number; startY: number }>();
  const dragThreshold = 4;
  let translating = false;
  let dragged = false;
  const previousCursor = canvas.style.cursor;
  const previousTabIndex = canvas.getAttribute('tabindex');
  canvas.tabIndex = 0;
  canvas.style.cursor = 'grab';

  function down(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 2) return;
    if (contacts.size === 0) {
      dragged = false;
      translating = e.button === 2;
    }
    contacts.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
    });
    if (contacts.size > 1) dragged = true;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  }
  function move(e: PointerEvent) {
    const p = contacts.get(e.pointerId);
    if (!p) return;
    if (!dragged && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < dragThreshold) return;
    dragged = true;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (translating || contacts.size > 1) {
      // Each touch contributes to the displacement of the contacts' midpoint.
      const metersPerPixel = 5 / (Math.max(320, canvas.clientHeight) * contacts.size);
      walk(dx * metersPerPixel, -dy * metersPerPixel);
    } else {
      look(dx, dy);
    }
  }
  function up(e: PointerEvent) {
    contacts.delete(e.pointerId);
    if (!contacts.size) canvas.style.cursor = 'grab';
  }
  function stopDragClick(e: MouseEvent) {
    // A drag can finish on its starting pixel and otherwise look like a part selection.
    if (dragged) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  function wheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    const meters = (px: number) => Math.max(-0.5, Math.min(0.5, px * unit * 0.002));
    walk(meters(e.deltaX), -meters(e.deltaY));
  }
  const cancelMenu = (e: Event) => e.preventDefault();
  function cancel() {
    for (const id of contacts.keys()) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    dragged ||= contacts.size > 0;
    contacts.clear();
    canvas.style.cursor = 'grab';
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('click', stopDragClick, true);
  canvas.addEventListener('dblclick', stopDragClick, true);
  canvas.addEventListener('contextmenu', cancelMenu);
  canvas.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('blur', cancel);
  return () => {
    cancel();
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
    canvas.removeEventListener('lostpointercapture', up);
    canvas.removeEventListener('click', stopDragClick, true);
    canvas.removeEventListener('dblclick', stopDragClick, true);
    canvas.removeEventListener('contextmenu', cancelMenu);
    canvas.removeEventListener('wheel', wheel);
    window.removeEventListener('blur', cancel);
    if (previousTabIndex === null) canvas.removeAttribute('tabindex');
    else canvas.setAttribute('tabindex', previousTabIndex);
    canvas.style.cursor = previousCursor;
  };
}
