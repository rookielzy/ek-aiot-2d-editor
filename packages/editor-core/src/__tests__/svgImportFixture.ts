import { expect, vi } from "vitest";
import type { DeepReadonly } from "../commands/types";
import type { MaterialItem, NodeInstance } from "../types/schema";

function ensureJsdomPolyfills() {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => {};
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => {};
  }
}

async function selectOption(
  root: HTMLElement,
  trigger: HTMLElement,
  value: string,
  run: (action: () => void) => Promise<void>,
) {
  await run(() => {
    trigger.focus();
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
  let overlay: HTMLElement | null = null;
  await vi.waitFor(() => {
    overlay = root.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
    expect(overlay).not.toBeNull();
  });
  const escaped = value.replace(/["\\]/g, "\\$&");
  const option = overlay!.querySelector<HTMLElement>(`[role="option"][data-value="${escaped}"]`);
  if (!option) {
    throw new Error(`Missing select option data-value="${value}"`);
  }
  await run(() => {
    option.focus();
    option.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
}

async function setInputValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
  run: (action: () => void) => Promise<void>,
) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await run(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export async function verifySvgImport(
  container: HTMLElement,
  materials: () => readonly MaterialItem[],
  run: (action: () => void) => Promise<void>,
) {
  ensureJsdomPolyfills();
  const trigger = container.querySelector<HTMLButtonElement>('[data-testid="svg-import-trigger"]')!;
  expect(trigger).not.toBeNull();
  await run(() => trigger.click());

  let dialog: HTMLElement | null = null;
  await vi.waitFor(() => {
    dialog = container.querySelector<HTMLElement>('[data-testid="svg-import-dialog"]');
    expect(dialog).not.toBeNull();
  });

  const file = new File(['<svg><g id="wheel"><path d="M0 0H4V6Z"/></g></svg>'], "fan.svg");
  const getInput = () => dialog!.querySelector<HTMLInputElement>('input[name="svgFile"]')!;

  async function choose() {
    const input = getInput();
    await run(() => {
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() =>
      expect(dialog!.querySelector('[data-testid="svg-import-candidate"]')).not.toBeNull(),
    );
    expect(
      dialog!.querySelector<HTMLImageElement>('[data-testid="svg-import-static-preview"]')?.src,
    ).toContain("data:image/svg+xml");
  }

  const before = materials().length;
  await choose();
  await run(() =>
    dialog!.querySelector<HTMLButtonElement>('[data-testid="svg-import-cancel"]')!.click(),
  );
  expect(materials()).toHaveLength(before);
  expect(dialog!.querySelector('[data-testid="svg-import-candidate"]')).toBeNull();

  await choose();
  await selectOption(
    dialog!,
    dialog!.querySelector<HTMLElement>('[data-testid="svg-import-candidate"]')!,
    "0",
    run,
  );
  const partInput = dialog!.querySelector<HTMLInputElement>(
    '[data-testid="svg-import-part-name"]',
  )!;
  await setInputValue(partInput, "Rotor", run);
  expect(getInput().disabled).toBe(true);
  await run(() => {
    getInput().dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(
    dialog!.querySelector<HTMLInputElement>('[data-testid="svg-import-part-name"]')?.value,
  ).toBe("Rotor");

  await run(() =>
    dialog!.querySelector<HTMLButtonElement>('[data-testid="svg-import-confirm"]')!.click(),
  );
  expect(getInput().disabled).toBe(false);
  expect(materials()).toHaveLength(before + 1);
  expect(materials()[0]?.impeller?.svg?.name).toBe("Rotor");

  await run(() =>
    dialog!.querySelector<HTMLButtonElement>('[data-testid="svg-import-place"]')!.click(),
  );
}

export async function verifySvgAuthoring(
  container: HTMLElement,
  run: (action: () => void) => Promise<void>,
  getNode: () => DeepReadonly<NodeInstance>,
) {
  ensureJsdomPolyfills();
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    container.querySelector<T>(`[data-testid="${id}"]`)!;

  // Import and place flat pump SVG via the shadcn dialog
  await run(() => byTestId<HTMLButtonElement>("svg-import-trigger").click());
  await vi.waitFor(() => expect(byTestId("svg-import-dialog")).not.toBeNull());

  const file = new File(
    [
      '<svg viewBox="0 0 100 60"><rect width="100" height="60"/><path d="M50 30H70V40Z"/><path d="M50 30H30V20Z"/></svg>',
    ],
    "pump.svg",
  );
  const input = container.querySelector<HTMLInputElement>('input[name="svgFile"]')!;
  await run(() => {
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await vi.waitFor(() => expect(byTestId("svg-import-confirm")).not.toBeNull());
  await run(() => byTestId<HTMLButtonElement>("svg-import-confirm").click());
  await run(() => byTestId<HTMLButtonElement>("svg-import-place").click());

  const id = getNode().id;

  // Open unified Material Assets dialog from MaterialPanel
  await run(() => byTestId<HTMLButtonElement>("material-panel-assets-trigger").click());
  await vi.waitFor(() => expect(byTestId("motion-material-assets-dialog")).not.toBeNull());
  await run(() => byTestId<HTMLButtonElement>("svg-part-cancel").click());
  expect(getNode().svgPart).toBeUndefined();

  await run(() => byTestId<HTMLButtonElement>("material-panel-assets-trigger").click());
  await vi.waitFor(() => expect(byTestId("svg-part-canvas")).not.toBeNull());
  const dialog = byTestId("motion-material-assets-dialog");

  await run(() => {
    dialog
      .querySelector('[data-testid="svg-part-canvas"] svg path')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await run(() => byTestId("svg-part-layer-2").click());
  expect(byTestId("svg-part-layer-1").getAttribute("aria-checked")).toBe("true");

  await setInputValue(byTestId<HTMLInputElement>("svg-part-name"), "Draft", run);
  await run(() => byTestId<HTMLButtonElement>("svg-part-cancel").click());
  await run(() => byTestId<HTMLButtonElement>("svg-part-keep-editing").click());
  expect(byTestId<HTMLInputElement>("svg-part-name").value).toBe("Draft");

  await setInputValue(byTestId<HTMLInputElement>("svg-part-name"), "Wheel", run);
  await setInputValue(byTestId<HTMLInputElement>("svg-part-pivot-x"), "-5", run);
  await selectOption(dialog, byTestId("svg-part-initial"), "pending", run);
  await setInputValue(byTestId<HTMLInputElement>("svg-part-run-field"), "run", run);

  await run(() => byTestId<HTMLButtonElement>("svg-part-test-spin").click());
  expect(dialog.querySelector('[data-testid="svg-part-canvas"] img')).toBeTruthy();
  expect(getNode().svgPart).toBeUndefined();

  await run(() => byTestId<HTMLButtonElement>("svg-part-apply").click());
  expect(getNode()).toMatchObject({
    id,
    svgPart: { name: "Wheel", layers: [1, 2], pivotX: -5 },
    motion: { rotation: { enabled: false, feedback: { propertyId: "run" } } },
  });

  const target = getNode().motion!.rotation!.target;
  const otherVersion = JSON.stringify({ ...getNode().svgPart, version: "2", partId: "other" });

  await run(() => byTestId<HTMLButtonElement>("material-panel-assets-trigger").click());
  await vi.waitFor(() => expect(byTestId("svg-part-delete")).not.toBeNull());
  await run(() => byTestId<HTMLButtonElement>("svg-part-delete").click());
  expect(getNode().svgPart).toBeNull();
  expect(getNode().motion!.rotation!.target).toEqual(target);

  await run(() => byTestId<HTMLButtonElement>("material-panel-assets-trigger").click());
  await vi.waitFor(() => expect(byTestId("svg-part-json-toggle")).not.toBeNull());
  await run(() => byTestId("svg-part-json-toggle").click());
  await vi.waitFor(() => expect(byTestId("svg-part-json-input")).not.toBeNull());
  await setInputValue(byTestId<HTMLTextAreaElement>("svg-part-json-input"), otherVersion, run);
  await run(() => byTestId<HTMLButtonElement>("svg-part-json-load").click());
  await run(() => byTestId<HTMLButtonElement>("svg-part-apply").click());
  expect(getNode().svgPart?.partId).toBe(target && "partId" in target ? target.partId : "");
  expect(getNode().svgPart?.version).toBe("1");

  await run(() => byTestId<HTMLButtonElement>("material-panel-assets-trigger").click());
  await vi.waitFor(() => expect(byTestId("svg-part-restore")).not.toBeNull());
  await run(() => byTestId<HTMLButtonElement>("svg-part-restore").click());
  expect(getNode().svgPart).toBeUndefined();
  expect(getNode().motion?.rotation?.target).toEqual(target);
}
