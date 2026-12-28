import { describe, expect, it } from "vitest";
import {
  VIEWER_LABELS,
  buildViewerMetricsView,
  isViewerModeBlockedByCanvas,
  parseViewerMode,
  parseViewerQuality,
  parseViewerRate,
  resolveEffectiveViewerControlState,
  resolveViewerMotionStatus,
  toggleViewerPause,
} from "../motionViewer";
import type { MotionMetrics } from "../../stage/createStage/publicTypes";

describe("motionViewer helpers", () => {
  describe("resolveViewerMotionStatus", () => {
    it("returns full when neither viewer, target preference, quality, metrics, nor system reduces motion", () => {
      expect(resolveViewerMotionStatus({}, {}, false)).toBe("full");
      expect(
        resolveViewerMotionStatus(
          { mode: "full", quality: "auto" },
          { mode: "full" },
          false,
          "high",
        ),
      ).toBe("full");
    });

    it("returns reduced when system prefers-reduced-motion is active or viewer/target selects reduced", () => {
      expect(resolveViewerMotionStatus({}, {}, true)).toBe("reduced");
      expect(resolveViewerMotionStatus({ mode: "reduced" }, {}, false)).toBe("reduced");
      expect(resolveViewerMotionStatus({}, { mode: "reduced" }, false)).toBe("reduced");
    });

    it("gives static precedence over reduced, including auto-degraded metrics static level", () => {
      expect(resolveViewerMotionStatus({ quality: "static" }, {}, true)).toBe("static");
      expect(resolveViewerMotionStatus({ mode: "static" }, { mode: "reduced" }, true)).toBe(
        "static",
      );
      expect(resolveViewerMotionStatus({ mode: "reduced" }, { mode: "static" }, false)).toBe(
        "static",
      );
      expect(resolveViewerMotionStatus({ quality: "auto" }, {}, false, "static")).toBe("static");
    });
  });

  describe("resolveEffectiveViewerControlState & toggleViewerPause", () => {
    it("reflects global paused and global mode when switching scope to a specific object", () => {
      const state = resolveEffectiveViewerControlState(
        { paused: true, mode: "reduced", rate: 2 },
        "pump-1",
        false,
      );
      expect(state.effectivePaused).toBe(true);
      expect(state.effectiveMode).toBe("reduced");
      expect(state.effectiveRate).toBe(2);
      expect(state.motionStatus).toBe("reduced");
      expect(isViewerModeBlockedByCanvas({ mode: "reduced" }, "pump-1", "full")).toBe(true);
      expect(isViewerModeBlockedByCanvas({ mode: "reduced" }, "pump-1", "reduced")).toBe(false);
      expect(isViewerModeBlockedByCanvas({ mode: "reduced" }, "pump-1", "static")).toBe(false);
    });

    it("reflects auto-degraded static metrics in motionStatus without altering mode select value", () => {
      const state = resolveEffectiveViewerControlState(
        { quality: "auto", mode: "full" },
        "",
        false,
        {
          level: "static",
          reason: "slow",
          activeCount: 0,
          frameIntervalMs: 120,
          updateLatencyMs: null,
          degradations: 3,
        },
      );
      expect(state.effectiveMode).toBe("full");
      expect(state.motionStatus).toBe("static");
    });

    it("clears global pause when resuming from an object scope while canvas is globally paused", () => {
      const resumed = toggleViewerPause({ paused: true }, "pump-1");
      expect(resumed.paused).toBe(false);
      expect(resumed.objects?.["pump-1"]?.paused).toBe(false);

      const pausedOnlyTarget = toggleViewerPause({}, "pump-1");
      expect(pausedOnlyTarget.paused).toBeUndefined();
      expect(pausedOnlyTarget.objects?.["pump-1"]?.paused).toBe(true);
    });
  });

  describe("parsers", () => {
    it("validates mode, rate, and quality values safely", () => {
      expect(parseViewerMode("reduced")).toBe("reduced");
      expect(parseViewerMode("bogus")).toBeNull();
      expect(parseViewerRate("0.5")).toBe(0.5);
      expect(parseViewerRate(2)).toBe(2);
      expect(parseViewerRate("3")).toBeNull();
      expect(parseViewerQuality("balanced")).toBe("balanced");
      expect(parseViewerQuality("ultra")).toBeNull();
    });
  });

  describe("buildViewerMetricsView", () => {
    it("returns null when metrics have not been reported yet", () => {
      expect(buildViewerMetricsView(VIEWER_LABELS["zh-CN"], undefined)).toBeNull();
    });

    it("computes fps, interval, latency, active count, and degradation flag from metrics", () => {
      const metrics: MotionMetrics = {
        level: "balanced",
        reason: "slow",
        activeCount: 4,
        frameIntervalMs: 18,
        updateLatencyMs: 6.25,
        degradations: 2,
      };
      expect(buildViewerMetricsView(VIEWER_LABELS["zh-CN"], metrics)).toEqual({
        level: "balanced",
        levelLabel: "均衡",
        reason: "slow",
        reasonLabel: "连续慢帧",
        activeCount: 4,
        fps: 56,
        frameIntervalText: "18.0 ms",
        updateLatencyText: "6.3 ms",
        degraded: true,
      });
    });

    it("treats null intervals/latencies and manual level selection cleanly without false degradation", () => {
      const metrics: MotionMetrics = {
        level: "static",
        reason: "manual",
        activeCount: 0,
        frameIntervalMs: null,
        updateLatencyMs: null,
        degradations: 0,
      };
      expect(buildViewerMetricsView(VIEWER_LABELS["en-US"], metrics)).toEqual({
        level: "static",
        levelLabel: "Static",
        reason: "manual",
        reasonLabel: "Manual",
        activeCount: 0,
        fps: null,
        frameIntervalText: "—",
        updateLatencyText: "—",
        degraded: false,
      });
    });

    it("returns null fps when frameIntervalMs is zero or non-finite", () => {
      const metrics: MotionMetrics = {
        level: "high",
        reason: null,
        activeCount: 1,
        frameIntervalMs: 0,
        updateLatencyMs: 0,
        degradations: 0,
      };
      expect(buildViewerMetricsView(VIEWER_LABELS["en-US"], metrics)).toEqual({
        level: "high",
        levelLabel: "High",
        reason: null,
        reasonLabel: null,
        activeCount: 1,
        fps: null,
        frameIntervalText: "0.0 ms",
        updateLatencyText: "0.0 ms",
        degraded: false,
      });
    });
  });
});
