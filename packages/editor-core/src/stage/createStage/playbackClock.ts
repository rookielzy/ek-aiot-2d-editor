/** One animation frame per Stage. The first frame after idle establishes the time origin. */
export function createPlaybackClock(advance: (seconds: number) => void) {
  let frame: number | null = null;
  let previous: number | null = null;
  let running = false;

  function tick(now: number): void {
    if (frame === null) return;
    const elapsed = previous === null ? 0 : now - previous;
    previous = now;
    frame = requestAnimationFrame(tick);
    if (elapsed > 0) advance(elapsed / 1000);
  }

  function syncVisibility(): void {
    if (running && !document.hidden) {
      if (frame === null) frame = requestAnimationFrame(tick);
    } else if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
      previous = null;
    }
  }

  function setRunning(next: boolean): void {
    if (running === next) return;
    running = next;
    if (running) document.addEventListener("visibilitychange", syncVisibility);
    else document.removeEventListener("visibilitychange", syncVisibility);
    syncVisibility();
  }

  return { setRunning };
}
