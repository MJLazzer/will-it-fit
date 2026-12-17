// Module Web Worker: runs the solver off the main thread. The HiGHS wasm URL is set up here (highsBrowser),
// since the main thread's loader setup does not reach the worker.
import './highsBrowser';
import { solveReply, type SolveReply, type SolveRequest } from './workerProtocol';

// The project compiles against the DOM lib, not the webworker lib; this is the part of the worker scope used here.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<SolveRequest>) => void) | null;
  postMessage(m: SolveReply): void;
};
scope.onmessage = (e) => {
  void solveReply(e.data.problem).then((r) => scope.postMessage(r));
};
