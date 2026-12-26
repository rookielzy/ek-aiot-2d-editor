import { nextTick } from "vue";

export async function settleUi(ms = 0): Promise<void> {
  await nextTick();
  if (ms > 0) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  await nextTick();
}

export async function openShadcnSelect(
  container: HTMLElement,
  trigger: HTMLElement,
): Promise<HTMLElement> {
  trigger.focus();
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
  );
  await nextTick();
  await nextTick();
  let overlay = container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
  if (!overlay) {
    await settleUi(10);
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
  option.focus();
  option.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
  );
  await nextTick();
  await nextTick();
}

export async function setTextInput(input: HTMLInputElement, value: string): Promise<void> {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
  await nextTick();
}
