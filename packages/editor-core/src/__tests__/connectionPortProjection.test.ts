import { describe, expect, it } from "vitest";

import { projectConnectionPortPose } from "../index";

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
