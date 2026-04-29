import { afterEach, vi } from "vitest";

if (typeof globalThis !== "undefined") {
  // React 对 act(...) 的运行环境检测开关（避免测试时的告警噪音）。
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (typeof document !== "undefined") {
    document.body.innerHTML = "";
  }
});
