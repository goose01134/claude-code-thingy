import initJolt from 'jolt-physics';
import type JoltNS from 'jolt-physics';

/**
 * Lazily initialised handle to the Jolt WASM module.
 *
 * Jolt objects live in WASM memory and are not garbage collected, so the rest of
 * the code base goes through the wrappers in this folder instead of calling Jolt
 * directly. Values that cross the boundary every step reuse the temps below.
 */
export type JoltModule = typeof JoltNS;
export let J: JoltModule;

let loading: Promise<JoltModule> | null = null;

export function loadJolt(): Promise<JoltModule> {
  loading ??= (initJolt() as Promise<JoltModule>).then((m) => (J = m));
  return loading;
}

export type { JoltNS as Jolt };
