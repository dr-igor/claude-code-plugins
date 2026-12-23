import RenderWorker from "./worker.ts?worker&inline";
import type { Result } from "./worker.ts";

const LIMIT_MS = 10_000;

export class Renderer {
  private worker = new RenderWorker();
  private busy = false;
  private n = 0;
  private waiting: { text: string; done: (r: Result | null) => void } | null = null;

  run(text: string): Promise<Result | null> {
    return new Promise((done) => {
      this.waiting?.done(null);
      this.waiting = { text, done };
      this.next();
    });
  }

  private next() {
    if (this.busy || !this.waiting) return;
    const { text, done } = this.waiting;
    this.waiting = null;
    this.busy = true;
    const id = ++this.n;
    const finish = (r: Result) => {
      clearTimeout(limit);
      this.busy = false;
      done(r);
      this.next();
    };
    const restart = (why: string) => {
      this.worker.terminate();
      this.worker = new RenderWorker();
      finish({ id, problems: [why] });
    };
    const limit = setTimeout(() => restart(`Rendering took longer than ${LIMIT_MS / 1000} s and was stopped`), LIMIT_MS);
    this.worker.onmessage = (ev: MessageEvent<Result>) => ev.data.id === id && finish(ev.data);
    this.worker.onerror = (ev) => restart(`The renderer stopped: ${ev.message || "it could not start"}`);
    this.worker.postMessage({ id, text });
  }
}
