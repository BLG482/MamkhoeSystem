import { useSyncExternalStore } from 'react';

// Match the desktop-only rules in desktop.css, including when a window is resized.
const desktop = window.matchMedia('(min-width: 1024px)');

function subscribe(onChange: () => void) {
  desktop.addEventListener('change', onChange);
  return () => desktop.removeEventListener('change', onChange);
}

export function useDesktop() {
  return useSyncExternalStore(subscribe, () => desktop.matches);
}
