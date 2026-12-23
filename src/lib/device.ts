interface NavigatorHints extends Navigator {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/** The visitor asked to save data: heavy extras wait for a click. */
export function saveData(): boolean {
  return !!(navigator as NavigatorHints).connection?.saveData;
}

/** Little memory or few cores: skip the WebGL magnifier and draw it flat. */
export function weakDevice(): boolean {
  const n = navigator as NavigatorHints;
  return saveData() || (n.deviceMemory ?? 8) <= 2 || (n.hardwareConcurrency ?? 8) <= 2;
}

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
export const coarsePointer = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
