import { expect } from "vitest";
import { MaterialCategory } from "../types/schema";
export const fanImages = ["fan", "back", "wheel", "front"].map((type) => ({
  type,
  name: type,
  category: MaterialCategory.HVAC,
  thumbnail: type + ".png",
  defaultVisual: {
    renderType: "image" as const,
    width: 100,
    height: 60,
    src: type + (type === "front" ? ".webp" : ".gif"),
  },
}));
export async function verifyBitmap(
  container: HTMLElement,
  click: (el: HTMLElement) => Promise<void>,
) {
  const control = (name: string) =>
    container.querySelector<HTMLButtonElement>("[name=" + name + "]")!;
  await click(
    [...container.querySelectorAll<HTMLElement>("[role=tab]")].find(
      (el) => el.textContent?.trim() === "动效",
    )!,
  );
  await click(control("addMotion"));
  expect(container.textContent).toContain("GIF / 动态 WebP 仅显示静态封面");
  expect(control("motion-marker")).toBeTruthy();
  expect(control("motion-bitmapRotation")).toBeNull();
  await click(control("versionOpen"));
  expect(control("versionPublish").disabled).toBe(true);
  await click(control("versionCancel"));
  await click(control("bitmapOpen"));
  expect(control("bitmapApply").disabled).toBe(true);
  await click(control("bitmapCancel"));
  expect(control("bitmapApply")).toBeNull();
  await click(control("bitmapOpen"));
  for (const [role, type] of Object.entries({ base: "back", blade: "wheel", cover: "front" })) {
    const select = control("bitmap-" + role);
    select.value = type;
    select.dispatchEvent(new Event("change"));
  }
  const blade = control("bitmap-blade");
  blade.value = "fan";
  blade.dispatchEvent(new Event("change"));
  expect(control("bitmapApply").disabled).toBe(true);
  blade.value = "wheel";
  blade.dispatchEvent(new Event("change"));
  await click(control("bitmapUp-cover"));
  await click(control("bitmapApply"));
  expect(control("motion-bitmapRotation")).toBeTruthy();
  await click(control("frameOpen"));
  expect(control("frameApply").disabled).toBe(true);
  for (const type of ["front", "back"]) {
    control("frameSource").value = type;
    await click(control("frameAdd"));
  }
  await click(control("frameApply"));
}
