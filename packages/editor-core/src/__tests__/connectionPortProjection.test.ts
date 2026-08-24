import { describe, expect, it } from "vitest";

import {
  connectionPortAngleToOutward,
  connectionPortOutwardToAngle,
  connectionPortPercentToPosition,
  connectionPortPositionToPercent,
  deriveInitialConnectionPortOutward,
  projectConnectionPortPose,
  unprojectConnectionPortPosition,
} from "../index";

describe("connection-port property geometry", () => {
  it.each([
    [0, { x: 1, y: 0 }],
    [90, { x: 0, y: 1 }],
    [180, { x: -1, y: 0 }],
    [270, { x: 0, y: -1 }],
    [450, { x: 0, y: 1 }],
  ] as const)("converts %s local screen degrees to a unit outward vector", (angle, expected) => {
    expect(connectionPortAngleToOutward(angle)).toEqual(expected);
  });

  it("normalizes a finite outward vector to local screen degrees", () => {
    expect(connectionPortOutwardToAngle({ x: 4, y: 4 })).toBeCloseTo(45);
    expect(connectionPortOutwardToAngle({ x: 0, y: -3 })).toBe(270);
    expect(connectionPortOutwardToAngle({ x: 0, y: 0 })).toBeNull();
  });

  it("converts validated local percentages without changing coordinate axes", () => {
    expect(connectionPortPercentToPosition({ x: 25, y: 75 })).toEqual({ x: 0.25, y: 0.75 });
    expect(connectionPortPositionToPercent({ x: 0.25, y: 0.75 })).toEqual({ x: 25, y: 75 });
    expect(connectionPortPercentToPosition({ x: -1, y: 50 })).toBeNull();
    expect(connectionPortPercentToPosition({ x: Number.NaN, y: 50 })).toBeNull();
  });
});

describe("projectConnectionPortPose", () => {
  it("按尺寸、缩放、镜像、旋转和平移投影端口世界姿态", () => {
    const pose = projectConnectionPortPose(
      {
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
      {
        x: 10,
        y: 20,
        width: 100,
        height: 40,
        scaleX: -2,
        scaleY: 0.5,
        rotation: 90,
      },
    );

    expect(pose.position.x).toBeCloseTo(0);
    expect(pose.position.y).toBeCloseTo(-180);
    expect(pose.direction.x).toBeCloseTo(0);
    expect(pose.direction.y).toBeCloseTo(-1);
  });

  it("返回单位方向且不修改输入", () => {
    const port = {
      position: { x: 0.25, y: 0.75 },
      outward: { x: 3, y: 4 },
    };
    const transform = {
      x: 5,
      y: 7,
      width: 80,
      height: 60,
      scaleX: 2,
      scaleY: 3,
      rotation: 0,
    };

    const pose = projectConnectionPortPose(port, transform);

    expect(pose.position).toEqual({ x: 45, y: 142 });
    expect(Math.hypot(pose.direction.x, pose.direction.y)).toBeCloseTo(1);
    expect(port).toEqual({ position: { x: 0.25, y: 0.75 }, outward: { x: 3, y: 4 } });
  });

  it("用归一化局部坐标的完整仿射变换投影斜向量", () => {
    const pose = projectConnectionPortPose(
      { position: { x: 0, y: 0 }, outward: { x: 1, y: 1 } },
      { x: 0, y: 0, width: 100, height: 50, scaleX: 1, scaleY: 1, rotation: 0 },
    );

    expect(pose.direction.x).toBeCloseTo(2 / Math.sqrt(5));
    expect(pose.direction.y).toBeCloseTo(1 / Math.sqrt(5));
  });
});

describe("connection-port placement geometry", () => {
  it("逆转旋转、镜像和缩放得到稳定的归一化局部落点", () => {
    const transform = {
      x: 20,
      y: 30,
      width: 100,
      height: 40,
      scaleX: -2,
      scaleY: 1.5,
      rotation: 90,
    };
    const world = projectConnectionPortPose(
      { position: { x: 0.25, y: 0.75 }, outward: { x: 1, y: 0 } },
      transform,
    ).position;

    expect(unprojectConnectionPortPosition(world, transform)).toEqual({ x: 0.25, y: 0.75 });
    expect(unprojectConnectionPortPosition({ x: 1000, y: 1000 }, transform)).toBeNull();
  });

  it.each([
    [
      { x: 0.1, y: 0.5 },
      { x: -1, y: 0 },
    ],
    [
      { x: 0.9, y: 0.5 },
      { x: 1, y: 0 },
    ],
    [
      { x: 0.5, y: 0.1 },
      { x: 0, y: -1 },
    ],
    [
      { x: 0.5, y: 0.9 },
      { x: 0, y: 1 },
    ],
    [
      { x: 0, y: 0 },
      { x: -1, y: 0 },
    ],
    [
      { x: 0.5, y: 0.5 },
      { x: -1, y: 0 },
    ],
  ] as const)("为局部落点 %j 选择确定性的最近边方向", (position, expected) => {
    expect(deriveInitialConnectionPortOutward(position)).toEqual(expected);
  });
});
