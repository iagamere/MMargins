/**
 * Priority scheduler for page work (rendering, text extraction).
 *
 * A plain FIFO queue serves pages in the order they were requested, so after a fast scroll the page in front of the reader waits
 * behind pages that are already far away. This scheduler picks, every time a slot frees up, the waiting job with the LOWEST
 * priority number *at that moment* (callers pass a function, e.g. "distance of my page from the middle of the screen"), drops jobs
 * whose page has meanwhile been cancelled, and can be gated shut while the reader is flinging through the document.
 */
export interface Scheduler {
  /** Resolves true when a slot is granted (call release() when done) or false when the job was cancelled while waiting. */
  acquire(pri: () => number, alive?: () => boolean): Promise<boolean>;
  release(): void;
  /** While closed no NEW job starts (running ones finish). */
  setGate(open: boolean): void;
}

interface Job {
  pri: () => number;
  alive: () => boolean;
  res: (granted: boolean) => void;
}

export function makeScheduler(max: number): Scheduler {
  let active = 0;
  let open = true;
  const queue: Job[] = [];

  const pump = () => {
    while (open && active < max && queue.length) {
      let best = -1;
      let bestP = Infinity;
      for (let i = 0; i < queue.length; i++) {
        if (!queue[i].alive()) {
          queue.splice(i--, 1)[0]?.res(false);
          continue;
        }
        const p = queue[i].pri();
        if (p < bestP) {
          bestP = p;
          best = i;
        }
      }
      if (best < 0) break;
      active++;
      queue.splice(best, 1)[0].res(true);
    }
  };

  return {
    acquire: (pri, alive = () => true) =>
      new Promise<boolean>((res) => {
        queue.push({ pri, alive, res });
        pump();
      }),
    release: () => {
      active = Math.max(0, active - 1);
      pump();
    },
    setGate: (o) => {
      if (open === o) return;
      open = o;
      if (o) pump();
    },
  };
}
