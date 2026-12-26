import { act } from "react";

export async function settleUi(ms = 0): Promise<void> {
  await act(async () => {
    if (ms > 0) {
      await new Promise((resolve) => setTimeout(resolve, ms));
    } else {
      await Promise.resolve();
    }
  });
}

export async function openShadcnSelect(
  container: HTMLElement,
  trigger: HTMLElement,
): Promise<HTMLElement> {
  await act(async () => {
    trigger.focus();
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
  await settleUi(0);
  let overlay = container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
  if (!overlay) {
    await settleUi(15);
    overlay = container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
  }
  if (!overlay) {
    throw new Error(
      `Select overlay did not open for trigger ${trigger.getAttribute("data-testid") ?? trigger.getAttribute("name") ?? trigger.getAttribute("aria-label")}`,
    );
  }
  return overlay;
}

export async function chooseShadcnSelectOption(
  container: HTMLElement,
  trigger: HTMLElement,
  value: string,
): Promise<void> {
  const overlay = await openShadcnSelect(container, trigger);
  const escaped = value.replace(/["\\]/g, "\\$&");
  const option = overlay.querySelector<HTMLElement>(`[role="option"][data-value="${escaped}"]`);
  if (!option) {
    const available = [...overlay.querySelectorAll<HTMLElement>('[role="option"]')].map((el) => ({
      value: el.getAttribute("data-value"),
      text: el.textContent?.trim(),
    }));
    throw new Error(
      `Missing select option data-value="${value}". Available: ${JSON.stringify(available)}`,
    );
  }
  await act(async () => {
    option.focus();
    option.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
  await settleUi(0);
}

export async function setTextInput(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settleUi(0);
}
