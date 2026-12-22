import { expect, it } from "vitest";
import { mountMotionHost } from "../../../shared/motionHostControls";

it("reports a pending mount and restores the host container on teardown", () => {
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = mountMotionHost(root, () => ({ shell: () => null, update() {}, destroy() {} }));
  document.querySelector("button")!.click();
  expect(document.querySelector("output")?.textContent).toBe("等待画布");
  dispose();
  expect(document.body.firstElementChild).toBe(root);
});
