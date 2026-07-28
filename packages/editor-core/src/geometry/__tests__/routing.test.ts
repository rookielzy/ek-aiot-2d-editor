import { describe, expect, it } from "vitest";

import { routeOrthogonalPath } from "../routing";

describe("orthogonal routing", () => {
  it("produces the same compact obstacle-avoiding path with exact endpoints", () => {
    const input = {
      source: { point: { x: 20, y: 60 }, exitDirection: "right" as const },
      target: { point: { x: 180, y: 60 }, exitDirection: "left" as const },
      obstacles: [{ x: 80, y: 40, width: 40, height: 40 }],
      envelope: { x: 0, y: 0, width: 200, height: 120 },
      spacing: "compact" as const,
    };

    const first = routeOrthogonalPath(input);
    const second = routeOrthogonalPath(input);

    expect(first).toEqual(second);
    expect(first).toEqual({
      status: "routed",
      algorithmRevision: "orthogonal-visibility-v1",
      points: [
        { x: 20, y: 60 },
        { x: 72, y: 60 },
        { x: 72, y: 88 },
        { x: 172, y: 88 },
        { x: 172, y: 60 },
        { x: 180, y: 60 },
      ],
    });
  });

  it("fails within a closed envelope instead of returning an intersecting route", () => {
    expect(
      routeOrthogonalPath({
        source: { point: { x: 20, y: 20 }, exitDirection: "right" },
        target: { point: { x: 80, y: 20 }, exitDirection: "left" },
        obstacles: [{ x: 40, y: 0, width: 20, height: 40 }],
        envelope: { x: 0, y: 0, width: 100, height: 40 },
        spacing: "compact",
      }),
    ).toEqual({ status: "failed", code: "ROUTE_NOT_FOUND" });
  });
});
