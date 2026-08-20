import { describe, expect, it } from "vitest";

import { connectionRouter } from "../index";
import type { ConnectionRouteInput } from "../index";

function createInput(overrides: Partial<ConnectionRouteInput> = {}): ConnectionRouteInput {
  return {
    source: {
      position: { x: 0, y: 0 },
      direction: { x: 1, y: 0 },
    },
    target: {
      position: { x: 100, y: 40 },
      direction: { x: -1, y: 0 },
    },
    mode: "orthogonal",
    waypoints: [],
    hardObstacles: [],
    softRoutes: [],
    ...overrides,
  };
}

describe("connectionRouter", () => {
  it("生成带固定端点和默认引出段的确定性正交路线", () => {
    const input = createInput({ mode: undefined });

    const first = connectionRouter.route(input);
    const second = connectionRouter.route(input);

    expect(first).toEqual(second);
    expect(first).toEqual({
      ok: true,
      points: [
        { x: 0, y: 0 },
        { x: 16, y: 0 },
        { x: 16, y: 40 },
        { x: 84, y: 40 },
        { x: 100, y: 40 },
      ],
      diagnostics: {
        length: 140,
        bendCount: 2,
        crossings: [],
      },
    });
  });

  it.each([
    [
      "非有限端点",
      createInput({
        source: { position: { x: Number.NaN, y: 0 }, direction: { x: 1, y: 0 } },
      }),
    ],
    [
      "零方向",
      createInput({
        target: { position: { x: 100, y: 40 }, direction: { x: 0, y: 0 } },
      }),
    ],
    ["负安全间距", createInput({ options: { clearance: -1 } })],
    ["非正引出长度", createInput({ options: { leadLength: 0 } })],
  ])("拒绝%s", (_label, input) => {
    expect(connectionRouter.route(input)).toMatchObject({
      ok: false,
      error: {
        code: "invalid_route_input",
        details: {
          blockingObstacleIds: [],
          conflictingWaypointIds: [],
        },
      },
    });
  });

  it("拒绝位于扩张硬障碍内部的途经点并指出其 ID", () => {
    const result = connectionRouter.route(
      createInput({
        waypoints: [{ id: "waypoint-a", position: { x: 35, y: 50 } }],
        hardObstacles: [{ id: "machine-a", bounds: { x: 40, y: 40, width: 20, height: 20 } }],
      }),
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: "invalid_route_input",
        message: "Routing waypoint lies inside an expanded hard obstacle",
        details: {
          blockingObstacleIds: ["machine-a"],
          conflictingWaypointIds: ["waypoint-a"],
        },
      },
    });
  });

  it("沿扩张硬障碍边界生成 canonical 正交绕行路线", () => {
    const result = connectionRouter.route(
      createInput({
        source: { position: { x: 0, y: 50 }, direction: { x: 1, y: 0 } },
        target: { position: { x: 120, y: 50 }, direction: { x: -1, y: 0 } },
        hardObstacles: [{ id: "machine-a", bounds: { x: 50, y: 30, width: 20, height: 40 } }],
      }),
    );

    expect(result).toEqual({
      ok: true,
      points: [
        { x: 0, y: 50 },
        { x: 16, y: 50 },
        { x: 16, y: 22 },
        { x: 104, y: 22 },
        { x: 104, y: 50 },
        { x: 120, y: 50 },
      ],
      diagnostics: {
        length: 176,
        bendCount: 4,
        crossings: [],
      },
    });
  });

  it("优先选择不与软路线交叉的可行路线", () => {
    const result = connectionRouter.route(
      createInput({
        source: { position: { x: 0, y: 50 }, direction: { x: 1, y: 0 } },
        target: { position: { x: 120, y: 50 }, direction: { x: -1, y: 0 } },
        hardObstacles: [{ id: "machine-a", bounds: { x: 50, y: 30, width: 20, height: 40 } }],
        softRoutes: [
          {
            connectionId: "existing-top-route",
            points: [
              { x: 60, y: 0 },
              { x: 60, y: 50 },
            ],
          },
        ],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      points: [
        { x: 0, y: 50 },
        { x: 16, y: 50 },
        { x: 16, y: 78 },
        { x: 104, y: 78 },
        { x: 104, y: 50 },
        { x: 120, y: 50 },
      ],
      diagnostics: { crossings: [] },
    });
  });

  it("为不可避免的软路线交叉返回 renderer 可复用的诊断", () => {
    const result = connectionRouter.route(
      createInput({
        source: { position: { x: 0, y: 50 }, direction: { x: 1, y: 0 } },
        target: { position: { x: 100, y: 50 }, direction: { x: -1, y: 0 } },
        softRoutes: [
          {
            connectionId: "existing-route",
            points: [
              { x: 50, y: 0 },
              { x: 50, y: 100 },
            ],
          },
        ],
      }),
    );

    expect(result).toEqual({
      ok: true,
      points: [
        { x: 0, y: 50 },
        { x: 16, y: 50 },
        { x: 84, y: 50 },
        { x: 100, y: 50 },
      ],
      diagnostics: {
        length: 100,
        bendCount: 0,
        crossings: [
          {
            connectionId: "existing-route",
            point: { x: 50, y: 50 },
            routeSegmentIndex: 1,
            softRouteSegmentIndex: 0,
          },
        ],
      },
    });
  });

  it("为既有路线稳定诊断多交叉和端点附近交叉", () => {
    const points = [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ];
    const softRoutes = [
      {
        connectionId: "connection-z",
        points: [
          { x: 99, y: 0 },
          { x: 99, y: 100 },
        ],
      },
      {
        connectionId: "connection-a",
        points: [
          { x: 25, y: 0 },
          { x: 25, y: 50 },
          { x: 25, y: 100 },
        ],
      },
    ];

    const first = connectionRouter.diagnoseCrossings({ points, softRoutes });
    const second = connectionRouter.diagnoseCrossings({
      points,
      softRoutes: [...softRoutes].reverse(),
    });

    expect(first).toEqual(second);
    expect(first).toEqual([
      {
        connectionId: "connection-a",
        point: { x: 25, y: 50 },
        routeSegmentIndex: 0,
        softRouteSegmentIndex: 0,
      },
      {
        connectionId: "connection-z",
        point: { x: 99, y: 50 },
        routeSegmentIndex: 0,
        softRouteSegmentIndex: 0,
      },
    ]);
  });

  it.each([
    ["orthogonal" as const, true],
    ["free" as const, false],
  ])("%s 模式固定旋转端口引出段并按序经过途经点", (mode, bodyIsOrthogonal) => {
    const waypoints = [
      { id: "waypoint-a", position: { x: 45, y: 20 } },
      { id: "waypoint-b", position: { x: 75, y: 45 } },
    ];
    const result = connectionRouter.route(
      createInput({
        mode,
        source: { position: { x: 0, y: 0 }, direction: { x: 1, y: 1 } },
        target: { position: { x: 120, y: 60 }, direction: { x: -1, y: -1 } },
        waypoints,
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.points[0]).toEqual({ x: 0, y: 0 });
    expect(result.points.at(-1)).toEqual({ x: 120, y: 60 });
    expect(Math.hypot(result.points[1]!.x, result.points[1]!.y)).toBeCloseTo(16);
    expect(Math.hypot(result.points.at(-2)!.x - 120, result.points.at(-2)!.y - 60)).toBeCloseTo(16);

    const waypointIndexes = waypoints.map((waypoint) =>
      result.points.findIndex(
        (point) => point.x === waypoint.position.x && point.y === waypoint.position.y,
      ),
    );
    expect(waypointIndexes[0]).toBeGreaterThan(0);
    expect(waypointIndexes[1]).toBeGreaterThan(waypointIndexes[0]!);

    const bodySegments = result.points
      .slice(1, -1)
      .slice(1)
      .map((point, index) => ({
        start: result.points.slice(1, -1)[index]!,
        end: point,
      }));
    const allBodySegmentsAreOrthogonal = bodySegments.every(
      ({ start, end }) => start.x === end.x || start.y === end.y,
    );
    expect(allBodySegmentsAreOrthogonal).toBe(bodyIsOrthogonal);
  });

  it("无可行路线时返回阻塞对象和冲突途经点而不降级穿越", () => {
    const result = connectionRouter.route(
      createInput({
        source: { position: { x: 0, y: 50 }, direction: { x: 1, y: 0 } },
        target: { position: { x: 120, y: 50 }, direction: { x: -1, y: 0 } },
        waypoints: [{ id: "enclosed-waypoint", position: { x: 60, y: 50 } }],
        hardObstacles: [
          { id: "wall-top", bounds: { x: 35, y: 20, width: 60, height: 15 } },
          { id: "wall-bottom", bounds: { x: 35, y: 65, width: 60, height: 15 } },
          { id: "wall-left", bounds: { x: 30, y: 20, width: 20, height: 60 } },
          { id: "wall-right", bounds: { x: 80, y: 20, width: 20, height: 60 } },
          { id: "unrelated-machine", bounds: { x: 300, y: 300, width: 20, height: 20 } },
        ],
        options: { clearance: 0 },
      }),
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: "route_not_found",
        message: "No feasible connection route was found",
        details: {
          blockingObstacleIds: ["wall-bottom", "wall-left", "wall-right", "wall-top"],
          conflictingWaypointIds: ["enclosed-waypoint"],
        },
      },
    });
  });

  it("canonical 输出保留共线途经点并移除非固定共线点", () => {
    const result = connectionRouter.route(
      createInput({
        source: { position: { x: 0, y: 0 }, direction: { x: 1, y: 0 } },
        target: { position: { x: 100, y: 0 }, direction: { x: -1, y: 0 } },
        waypoints: [{ id: "inline-waypoint", position: { x: 40, y: 0 } }],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      points: [
        { x: 0, y: 0 },
        { x: 16, y: 0 },
        { x: 40, y: 0 },
        { x: 84, y: 0 },
        { x: 100, y: 0 },
      ],
      diagnostics: { length: 100, bendCount: 0 },
    });
  });

  it("仅允许端点引出段离开各自所属的扩张障碍", () => {
    const result = connectionRouter.route(
      createInput({
        source: {
          position: { x: 0, y: 50 },
          direction: { x: 1, y: 0 },
          ownerObstacleId: "source-device",
        },
        target: {
          position: { x: 120, y: 50 },
          direction: { x: -1, y: 0 },
          ownerObstacleId: "target-device",
        },
        hardObstacles: [
          { id: "source-device", bounds: { x: -20, y: 40, width: 20, height: 20 } },
          { id: "target-device", bounds: { x: 120, y: 40, width: 20, height: 20 } },
        ],
      }),
    );

    expect(result).toEqual({
      ok: true,
      points: [
        { x: 0, y: 50 },
        { x: 16, y: 50 },
        { x: 104, y: 50 },
        { x: 120, y: 50 },
      ],
      diagnostics: { length: 120, bendCount: 0, crossings: [] },
    });
  });

  it.each([
    createInput({
      waypoints: [
        { id: "duplicate", position: { x: 30, y: 20 } },
        { id: "duplicate", position: { x: 60, y: 20 } },
      ],
    }),
    createInput({
      hardObstacles: [
        { id: "duplicate", bounds: { x: 30, y: 20, width: 10, height: 10 } },
        { id: "duplicate", bounds: { x: 60, y: 20, width: 10, height: 10 } },
      ],
    }),
    createInput({
      softRoutes: [
        {
          connectionId: "duplicate",
          points: [
            { x: 30, y: 0 },
            { x: 30, y: 100 },
          ],
        },
        {
          connectionId: "duplicate",
          points: [
            { x: 60, y: 0 },
            { x: 60, y: 100 },
          ],
        },
      ],
    }),
  ])("拒绝重复的持久路由输入 ID", (input) => {
    expect(connectionRouter.route(input)).toMatchObject({
      ok: false,
      error: { code: "invalid_route_input" },
    });
  });

  it("对多组端口姿态保持有限、约束有序且可重复的几何不变量", () => {
    const angles = [0, 37, 90, 143, 225];
    for (const mode of ["orthogonal", "free"] as const) {
      for (const angle of angles) {
        const radians = (angle * Math.PI) / 180;
        const direction = { x: Math.cos(radians), y: Math.sin(radians) };
        const input = createInput({
          mode,
          source: { position: { x: -20, y: 10 }, direction },
          target: {
            position: { x: 160, y: 90 },
            direction: { x: -direction.x, y: -direction.y },
          },
          waypoints: [
            { id: "waypoint-a", position: { x: 45, y: 35 } },
            { id: "waypoint-b", position: { x: 105, y: 70 } },
          ],
        });

        const first = connectionRouter.route(input);
        expect(first).toEqual(connectionRouter.route(input));
        expect(first.ok).toBe(true);
        if (!first.ok) continue;
        expect(
          first.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
        ).toBe(true);
        expect(first.points[0]).toEqual(input.source.position);
        expect(first.points.at(-1)).toEqual(input.target.position);
        expect(
          Math.hypot(
            first.points[1]!.x - input.source.position.x,
            first.points[1]!.y - input.source.position.y,
          ),
        ).toBeCloseTo(16);
        expect(
          Math.hypot(
            first.points.at(-2)!.x - input.target.position.x,
            first.points.at(-2)!.y - input.target.position.y,
          ),
        ).toBeCloseTo(16);

        const waypointIndexes = input.waypoints.map((waypoint) =>
          first.points.findIndex(
            (point) => point.x === waypoint.position.x && point.y === waypoint.position.y,
          ),
        );
        expect(waypointIndexes[0]).toBeGreaterThan(0);
        expect(waypointIndexes[1]).toBeGreaterThan(waypointIndexes[0]!);

        if (mode === "orthogonal") {
          for (let index = 2; index < first.points.length - 1; index += 1) {
            const start = first.points[index - 1];
            const end = first.points[index];
            expect(start!.x === end!.x || start!.y === end!.y).toBe(true);
          }
        }
      }
    }
  });
});
