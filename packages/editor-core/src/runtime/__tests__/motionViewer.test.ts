import { describe, expect, it } from "vitest";
import { VIEWER_LABELS, buildViewerMetricsView, resolveViewerMotionStatus } from "../motionViewer";
import type { MotionMetrics } from "../../stage/createStage/publicTypes";

describe("motionViewer helpers", () => {
  describe("resolveViewerMotionStatus", () => {
    it("returns full when neither viewer, target preference, quality, nor system reduces motion", () => {
      expect(resolveViewerMotionStatus({}, {}, false)).toBe("full");
      expect(
        resolveViewerMotionStatus({ mode: "full", quality: "auto" }, { mode: "full" }, false),
      ).toBe("full");
    });

    it("returns reduced when system prefers-reduced-motion is active or viewer/target selects reduced", () => {
      expect(resolveViewerMotionStatus({}, {}, true)).toBe("reduced");
      expect(resolveViewerMotionStatus({ mode: "reduced" }, {}, false)).toBe("reduced");
      expect(resolveViewerMotionStatus({}, { mode: "reduced" }, false)).toBe("reduced");
    });

    it("gives static precedence over reduced and system reduced motion", () => {
      expect(resolveViewerMotionStatus({ quality: "static" }, {}, true)).toBe("static");
      expect(resolveViewerMotionStatus({ mode: "static" }, { mode: "reduced" }, true)).toBe(
        "static",
      );
      expect(resolveViewerMotionStatus({ mode: "reduced" }, { mode: "static" }, false)).toBe(
        "static",
      );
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
