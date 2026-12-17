// Browser-only: point HiGHS at the wasm file Vite bundles. Import this once from the app entry.
// Kept apart from solve.ts so Node tests never import a `?url` module.
import highsWasmUrl from 'highs/runtime?url';
import { setHighsLoader } from './solve';
import type { HighsLike } from './solve';

setHighsLoader(async () => {
  const mod = await import('highs');
  return (await mod.default({ locateFile: () => highsWasmUrl })) as unknown as HighsLike;
});
