// Module Web Worker: runs the solver off the main thread. The HiGHS wasm URL is set up here (highsBrowser),
// since the main thread's loader setup does not reach the worker.
import './highsBrowser';
import { readyReply, solveReply, type SolveReply, type SolveRequest } from './workerProtocol';

// The project compiles against the DOM lib, not the webworker lib; this is the part of the worker scope used here.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<SolveRequest>) => void) | null;
  postMessage(m: SolveReply): void;
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Load the wasm right away and say when it is ready: the main thread only starts its solve watchdog then.
// A request that arrives earlier waits for the same load inside solve(), and its reply always comes after `ready`.
void readyReply().then((r) => { try { scope.postMessage(r); } catch { /* the main-thread load timeout takes over */ } });

scope.onmessage = async (e) => {
  // Always answer: a failure to solve or to post the result (e.g. DataCloneError) becomes an error reply.
  try {
    scope.postMessage(await solveReply(e.data.problem));
  } catch (err) {
    try { scope.postMessage({ type: 'error', message: message(err) }); } catch { /* the main-thread watchdog takes over */ }
  }
};
