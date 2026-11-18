const navigationKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar']);
const editable = target => target?.closest?.('input,textarea,select,button,a,[contenteditable=""],[contenteditable="true"],[role="textbox"]');

/** Listen to user intent, never scroll/layout notifications. Readiness is owned by the controller. */
export function installReadingActivity(container, onActivity) {
  const removers = [];
  let touch = null, pan = null, scrollbar = null;
  const listen = (name, callback) => {
    container.addEventListener(name, callback, {capture: true, passive: true});
    removers.push(() => container.removeEventListener(name, callback, true));
  };
  const trusted = event => event.isTrusted === true && !event.defaultPrevented;
  listen('wheel', event => {
    // Trackpad pinch / browser zoom are not reading movement.
    if (trusted(event) && !event.ctrlKey && !event.metaKey && !editable(event.target) && (event.deltaX || event.deltaY)) onActivity('scroll');
  });
  listen('touchstart', event => {
    const point = event.touches?.length === 1 && event.touches[0];
    touch = trusted(event) && point && !editable(event.target) ? {id: point.identifier, x: point.clientX, y: point.clientY} : null;
  });
  listen('touchmove', event => {
    if (!trusted(event) || !touch || event.touches?.length !== 1) { touch = null; return; }
    const point = event.touches[0];
    if (point.identifier !== touch.id) { touch = null; return; }
    if (Math.hypot(point.clientX - touch.x, point.clientY - touch.y) > 4) {
      onActivity('scroll'); touch = {id: point.identifier, x: point.clientX, y: point.clientY};
    }
  });
  for (const name of ['touchend', 'touchcancel']) listen(name, () => { touch = null; });
  listen('keydown', event => {
    if (trusted(event) && navigationKeys.has(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey &&
      !event.shiftKey && !event.isComposing && !editable(event.target)) onActivity('navigate');
  });
  listen('click', event => {
    if (trusted(event) && event.button === 0 && event.target?.closest?.('.annotationLayer a')) onActivity('navigate');
  });
  listen('pointerdown', event => {
    scrollbar = null;
    if (trusted(event) && event.button === 0 && event.target === container) {
      const box = container.getBoundingClientRect?.();
      if (box) {
        const vertical = container.scrollHeight > container.clientHeight && event.clientX >= box.right - Math.max(14, container.offsetWidth - container.clientWidth);
        const horizontal = container.scrollWidth > container.clientWidth && event.clientY >= box.bottom - Math.max(14, container.offsetHeight - container.clientHeight);
        if (vertical || horizontal) scrollbar = {top: container.scrollTop, left: container.scrollLeft};
      }
    }
    pan = trusted(event) && event.button === 0 && container.classList.contains('pdf-pan-mode') && !editable(event.target)
      ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null;
  });
  listen('pointermove', event => {
    if (!trusted(event) || !pan || pan.id !== event.pointerId || !(event.buttons & 1)) return;
    if (Math.hypot(event.clientX - pan.x, event.clientY - pan.y) > 4) {
      onActivity('scroll'); pan = {id: event.pointerId, x: event.clientX, y: event.clientY};
    }
  });
  // A native scrollbar drag has no wheel event. Require an actual changed
  // viewport during a trusted scrollbar gesture; layout scroll alone is silent.
  listen('scroll', event => {
    if (!trusted(event) || !scrollbar) return;
    if (container.scrollTop !== scrollbar.top || container.scrollLeft !== scrollbar.left) {
      scrollbar = {top: container.scrollTop, left: container.scrollLeft}; onActivity('scroll');
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(name, () => { pan = null; scrollbar = null; });
  const endGesture = () => { pan = null; scrollbar = null; };
  for (const name of ['pointerup', 'pointercancel']) {
    container.ownerDocument?.addEventListener(name, endGesture, true);
    removers.push(() => container.ownerDocument?.removeEventListener(name, endGesture, true));
  }
  return () => { touch = null; pan = null; scrollbar = null; removers.forEach(remove => remove()); };
}
