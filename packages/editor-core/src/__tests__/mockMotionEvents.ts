import { vi } from "vitest";
import type { MotionEvents } from "../runtime/motionEvents";

export function mockMotionEvents(): MotionEvents {
  return {
    emit: vi.fn(),
    stop: vi.fn(),
    subscribe: vi.fn(),
    skipEntrance: vi.fn(),
    leaveScene: vi.fn(),
  };
}
