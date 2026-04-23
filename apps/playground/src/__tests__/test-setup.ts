import { afterEach, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (typeof document !== "undefined") {
    document.body.innerHTML = "";
  }
});
