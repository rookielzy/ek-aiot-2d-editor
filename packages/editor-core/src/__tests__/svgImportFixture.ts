import { expect, vi } from "vitest";
import type { MaterialItem } from "../types/schema";
export async function verifySvgImport(
  container: HTMLElement,
  materials: () => readonly MaterialItem[],
  run: (action: () => void) => Promise<void>,
) {
  const input = container.querySelector<HTMLInputElement>("[name=svgFile]")!;
  const file = new File(['<svg><g id="wheel"><path d="M0 0H4V6Z"/></g></svg>'], "fan.svg");
  async function choose() {
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(container.querySelector("[name=svgCandidate]")).toBeTruthy());
    expect(container.querySelector("img")?.src).toContain("data:image/svg+xml");
  }
  const before = materials().length;
  await choose();
  container.querySelector<HTMLButtonElement>("[name=svgCancel]")!.click();
  expect(materials()).toHaveLength(before);
  expect(container.querySelector("[name=svgCandidate]")).toBeNull();
  await choose();
  const candidate = container.querySelector<HTMLSelectElement>("[name=svgCandidate]")!;
  expect(candidate.value).toBe("");
  candidate.selectedIndex = 1;
  candidate.dispatchEvent(new Event("change"));
  const part = container.querySelector<HTMLInputElement>("[name=svgPart]")!;
  part.value = "Rotor";
  part.dispatchEvent(new Event("input"));
  expect(input.disabled).toBe(true);
  input.dispatchEvent(new Event("change"));
  expect(container.querySelector<HTMLInputElement>("[name=svgPart]")?.value).toBe("Rotor");
  await run(() => container.querySelector<HTMLButtonElement>("[name=svgConfirm]")!.click());
  expect(input.disabled).toBe(false);
  expect(materials()).toHaveLength(before + 1);
  expect(materials()[0]?.impeller?.svg?.name).toBe("Rotor");
  await run(() => container.querySelector<HTMLButtonElement>("[name=svgPlace]")!.click());
}

export async function verifySvgAuthoring(
  container: HTMLElement,
  run: (action: () => void) => Promise<void>,
  getNode: () => import("../commands/types").DeepReadonly<import("../types/schema").NodeInstance>,
) {
  const control = (name: string) =>
    container.querySelector<
      HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement
    >('[name="' + name + '"]')!;
  const file = new File(
    [
      '<svg viewBox="0 0 100 60"><rect width="100" height="60"/><path d="M50 30H70V40Z"/><path d="M50 30H30V20Z"/></svg>',
    ],
    "pump.svg",
  );
  const input = control("svgFile");
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  input.dispatchEvent(new Event("change"));
  await vi.waitFor(() => expect(control("svgConfirm")).toBeTruthy());
  await run(() => control("svgConfirm").click());
  await run(() => control("svgPlace").click());
  const id = getNode().id;
  control("editSvgPart").click();
  control("cancelSvgPart").click();
  expect(getNode().svgPart).toBeUndefined();
  control("editSvgPart").click();
  container
    .querySelector("dialog svg path")!
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  control("layer-2").click();
  expect(container.querySelector<HTMLInputElement>("[name=layer-1]")!.checked).toBe(true);
  function change(name: string, value: string) {
    const input = control(name);
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  change("partName", "Draft");
  control("cancelSvgPart").click();
  control("continueSvgPart").click();
  expect(control("partName").value).toBe("Draft");
  change("partName", "Wheel");
  change("partPivotX", "-5");
  change("partInitial", "pending");
  change("partInput", "run");
  control("testSvgPart").click();
  expect(container.querySelector("dialog img")).toBeTruthy();
  expect(getNode().svgPart).toBeUndefined();
  await run(() => control("applySvgPart").click());
  expect(getNode()).toMatchObject({
    id,
    svgPart: { name: "Wheel", layers: [1, 2], pivotX: -5 },
    motion: { rotation: { enabled: false, feedback: { propertyId: "run" } } },
  });
  const target = getNode().motion!.rotation!.target;
  const otherVersion = JSON.stringify({ ...getNode().svgPart, version: "2", partId: "other" });
  control("editSvgPart").click();
  await run(() => control("deleteSvgPart").click());
  expect(getNode().svgPart).toBeNull();
  expect(getNode().motion!.rotation!.target).toEqual(target);
  control("editSvgPart").click();
  change("partJson", otherVersion);
  control("importPart").click();
  await run(() => control("applySvgPart").click());
  expect(getNode().svgPart?.partId).toBe(target && "partId" in target ? target.partId : "");
  expect(getNode().svgPart?.version).toBe("1");
  control("editSvgPart").click();
  await run(() => control("resetSvgPart").click());
  expect(getNode().svgPart).toBeUndefined();
  expect(getNode().motion?.rotation?.target).toEqual(target);
}
