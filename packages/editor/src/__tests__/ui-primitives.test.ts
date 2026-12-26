import { createApp, defineComponent, h, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createShellHotkeyScope } from "@ek-aiot/2d-editor-core";

import { provideShellPortalContainer } from "../components/ui/portal";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Label } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Switch } from "../components/ui/switch";
import { Checkbox } from "../components/ui/checkbox";
import { Slider } from "../components/ui/slider";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../components/ui/collapsible";
import { Badge, type BadgeVariants } from "../components/ui/badge";
import { Separator } from "../components/ui/separator";
import { ScrollArea } from "../components/ui/scroll-area";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "../components/ui/command";
import { ColorSwatchInput, INDUSTRIAL_COLOR_PRESETS } from "../components/ui/color-swatch-input";

function installJsdomUiPolyfills() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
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

async function flushUi() {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 25));
  await nextTick();
}

function mountInShell(
  renderContent: () => ReturnType<typeof h>,
  options: { theme?: "light" | "dark"; usePortalProvider?: boolean } = {},
) {
  installJsdomUiPolyfills();
  const host = document.createElement("div");
  document.body.append(host);
  const shellEl = ref<HTMLElement | null>(null);
  const theme = options.theme ?? "dark";
  const usePortalProvider = options.usePortalProvider ?? true;

  const Root = defineComponent({
    setup() {
      if (usePortalProvider) {
        provideShellPortalContainer(shellEl);
      }
      return () =>
        h(
          "div",
          {
            ref: shellEl,
            class: "ek-editor ek-shell",
            "data-ek-theme": theme,
            style: {
              "--ek-panel-bg": theme === "dark" ? "#1a1e28" : "#ffffff",
              "--ek-text-primary": theme === "dark" ? "#edf0f6" : "#17191d",
              "--ek-accent": theme === "dark" ? "#60a5fa" : "#3155ff",
            },
          },
          [h("div", { class: "ek-shell-panel-body" }, [renderContent()])],
        );
    },
  });

  const app = createApp(Root);
  app.mount(host);
  const shell = host.querySelector<HTMLElement>(".ek-editor")!;
  return {
    host,
    shell,
    dispose: () => {
      app.unmount();
      host.remove();
    },
  };
}

describe("Vue UI primitives — Slice 1: Dialog, Popover, Select", () => {
  it("Dialog mounts inside shell DOM, inherits dark tokens, isolates hotkeys, and closes with Escape restoring focus", async () => {
    const open = ref(false);
    const { shell, dispose } = mountInShell(() =>
      h(
        Dialog,
        {
          open: open.value,
          "onUpdate:open": (value: boolean) => {
            open.value = value;
          },
        },
        {
          default: () => [
            h(DialogTrigger, { asChild: true }, () =>
              h("button", { type: "button", "data-testid": "open-dialog" }, "打开弹窗"),
            ),
            h(DialogContent, null, () => [
              h(DialogHeader, null, () => [
                h(DialogTitle, null, () => "规则编辑器"),
                h(DialogDescription, null, () => "配置动效触发条件"),
              ]),
              h("input", { "data-testid": "dialog-input", type: "text" }),
              h(DialogFooter, null, () => [
                h(DialogClose, { asChild: true }, () =>
                  h("button", { type: "button", "data-testid": "cancel-dialog" }, "取消"),
                ),
              ]),
            ]),
          ],
        },
      ),
    );
    const hotkeyScope = createShellHotkeyScope(shell);
    try {
      await flushUi();
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="open-dialog"]')!;
      trigger.focus();
      trigger.click();
      await flushUi();

      const dialog = shell.querySelector<HTMLElement>('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(dialog!.getAttribute("aria-modal")).toBe("true");
      expect(shell.contains(dialog!)).toBe(true);
      expect(document.body.querySelectorAll('[role="dialog"]').length).toBe(1);
      expect(dialog!.closest(".ek-editor")?.getAttribute("data-ek-theme")).toBe("dark");
      expect(
        dialog!.closest<HTMLElement>(".ek-editor")?.style.getPropertyValue("--ek-panel-bg"),
      ).toBe("#1a1e28");
      expect(dialog!.textContent).toContain("规则编辑器");
      expect(dialog!.textContent).toContain("配置动效触发条件");
      expect(dialog!.contains(document.activeElement)).toBe(true);
      expect(hotkeyScope.enabled()).toBe(false);

      // Even if focus moves out to body while modal dialog is open, aria-modal keeps hotkeys isolated
      (document.activeElement as HTMLElement).blur();
      expect(hotkeyScope.enabled()).toBe(false);

      const input = shell.querySelector<HTMLInputElement>('[data-testid="dialog-input"]')!;
      input.focus();
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(shell.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(hotkeyScope.enabled()).toBe(true);

      // Reopen and close via DialogClose button
      trigger.click();
      await flushUi();
      expect(shell.querySelector('[role="dialog"]')).not.toBeNull();
      shell.querySelector<HTMLButtonElement>('[data-testid="cancel-dialog"]')!.click();
      await flushUi();
      expect(shell.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      hotkeyScope.dispose();
      dispose();
    }
  });

  it("Popover mounts inside shell DOM (even without provider), inherits dark theme, isolates hotkeys, and closes on Escape", async () => {
    const { shell, dispose } = mountInShell(
      () =>
        h(Popover, null, () => [
          h(PopoverTrigger, { asChild: true }, () =>
            h("button", { type: "button", "data-testid": "open-popover" }, "添加动效"),
          ),
          h(PopoverContent, { "data-testid": "popover-body" }, () => [
            h("button", { type: "button", "data-testid": "popover-action" }, "旋转动效"),
          ]),
        ]),
      { usePortalProvider: false, theme: "dark" },
    );
    const hotkeyScope = createShellHotkeyScope(shell);
    try {
      await flushUi();
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="open-popover"]')!;
      trigger.focus();
      trigger.click();
      await flushUi();

      const popover = shell.querySelector<HTMLElement>('[data-testid="popover-body"]');
      expect(popover).not.toBeNull();
      expect(shell.contains(popover!)).toBe(true);
      expect(popover!.closest(".ek-editor")?.getAttribute("data-ek-theme")).toBe("dark");

      const action = shell.querySelector<HTMLButtonElement>('[data-testid="popover-action"]')!;
      action.focus();
      expect(hotkeyScope.enabled()).toBe(false);

      action.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(shell.querySelector('[data-testid="popover-body"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      hotkeyScope.dispose();
      dispose();
    }
  });

  it("Select mounts options inside shell DOM, supports keyboard selection, and honors disabled states", async () => {
    const selected = ref("running");
    const disabled = ref(false);
    const { shell, dispose } = mountInShell(() =>
      h(
        Select,
        {
          modelValue: selected.value,
          disabled: disabled.value,
          "onUpdate:modelValue": (value: unknown) => {
            if (typeof value === "string") selected.value = value;
          },
        },
        () => [
          h(SelectTrigger, { "aria-label": "运行状态", "data-testid": "select-trigger" }, () =>
            h(SelectValue, { placeholder: "请选择状态" }),
          ),
          h(SelectContent, { "data-testid": "select-content" }, () => [
            h(SelectGroup, null, () => [
              h(SelectLabel, null, () => "设备工况"),
              h(SelectItem, { value: "running" }, () => "运行中"),
              h(SelectItem, { value: "stopped" }, () => "已停机"),
              h(SelectSeparator),
              h(SelectItem, { value: "fault", disabled: true }, () => "故障禁用"),
            ]),
          ]),
        ],
      ),
    );
    try {
      await flushUi();
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="select-trigger"]')!;
      expect(trigger.textContent).toContain("运行中");

      trigger.focus();
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await flushUi();

      const content = shell.querySelector<HTMLElement>('[data-testid="select-content"]');
      expect(content).not.toBeNull();
      expect(shell.contains(content!)).toBe(true);

      const options = [...shell.querySelectorAll<HTMLElement>('[role="option"]')];
      expect(options.map((el) => el.textContent?.trim())).toEqual(["运行中", "已停机", "故障禁用"]);
      const disabledOption = options.find((el) => el.textContent?.includes("故障禁用"))!;
      expect(disabledOption.getAttribute("aria-disabled")).toBe("true");

      // Keyboard ArrowDown + Enter selects next enabled option
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
      await flushUi();
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(selected.value).toBe("stopped");

      // Reopen and dismiss via Escape restoring focus to trigger
      trigger.focus();
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(shell.querySelector('[data-testid="select-content"]')).not.toBeNull();
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(shell.querySelector('[data-testid="select-content"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);

      disabled.value = true;
      await flushUi();
      expect(trigger.disabled).toBe(true);
    } finally {
      dispose();
    }
  });
});

describe("Vue UI primitives — Slice 2: Form & Control Primitives", () => {
  it("Input supports compact sizing, tabular-nums, prefix/suffix slots, invalid and disabled states", async () => {
    const speed = ref("120");
    const disabled = ref(false);
    const { shell, dispose } = mountInShell(() =>
      h("div", [
        h(Label, { for: "speed-input" }, () => "转速"),
        h(
          Input,
          {
            id: "speed-input",
            modelValue: speed.value,
            size: "sm",
            tabularNums: true,
            invalid: true,
            disabled: disabled.value,
            "onUpdate:modelValue": (value: string | number) => {
              speed.value = String(value);
            },
          },
          {
            prefix: () => "MAX",
            suffix: () => "rpm",
          },
        ),
      ]),
    );
    try {
      await flushUi();
      const label = shell.querySelector<HTMLLabelElement>("label.ek-ui-label");
      expect(label?.getAttribute("for")).toBe("speed-input");
      const group = shell.querySelector<HTMLElement>(".ek-ui-input-group");
      expect(group?.classList.contains("ek-ui-input-group--sm")).toBe(true);
      expect(group?.classList.contains("ek-ui-input-group--invalid")).toBe(true);
      expect(group?.textContent).toContain("MAX");
      expect(group?.textContent).toContain("rpm");

      const input = shell.querySelector<HTMLInputElement>("#speed-input")!;
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(input.classList.contains("ek-ui-input--tabular")).toBe(true);
      input.value = "180";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await flushUi();
      expect(speed.value).toBe("180");

      disabled.value = true;
      await flushUi();
      expect(input.disabled).toBe(true);
    } finally {
      dispose();
    }
  });

  it("uncontrolled Input preserves typed value across parent re-renders", async () => {
    const tick = ref(0);
    const { shell, dispose } = mountInShell(() =>
      h("div", { "data-tick": tick.value }, [
        h(Input, {
          defaultValue: "init",
          "aria-label": "非受控输入",
        }),
      ]),
    );
    try {
      await flushUi();
      const input = shell.querySelector<HTMLInputElement>('[aria-label="非受控输入"]')!;
      expect(input.value).toBe("init");
      input.value = "typed";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      tick.value += 1;
      await flushUi();
      expect(input.value).toBe("typed");
    } finally {
      dispose();
    }
  });

  it("Switch and Checkbox toggle interactively and block updates when disabled", async () => {
    const enabled = ref(false);
    const checked = ref<boolean | "indeterminate">(false);
    const disabled = ref(false);
    const { shell, dispose } = mountInShell(() =>
      h("div", [
        h(Switch, {
          "aria-label": "启用动效",
          modelValue: enabled.value,
          disabled: disabled.value,
          "onUpdate:modelValue": (value: boolean) => {
            enabled.value = value;
          },
        }),
        h(Checkbox, {
          "aria-label": "批量选择",
          modelValue: checked.value,
          disabled: disabled.value,
          "onUpdate:modelValue": (value: boolean | "indeterminate") => {
            checked.value = value;
          },
        }),
      ]),
    );
    try {
      await flushUi();
      const sw = shell.querySelector<HTMLButtonElement>('[role="switch"]')!;
      const cb = shell.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
      expect(sw.getAttribute("aria-checked")).toBe("false");
      expect(cb.getAttribute("aria-checked")).toBe("false");

      sw.click();
      cb.click();
      await flushUi();
      expect(enabled.value).toBe(true);
      expect(sw.getAttribute("data-state")).toBe("checked");
      expect(checked.value).toBe(true);
      expect(cb.getAttribute("data-state")).toBe("checked");

      disabled.value = true;
      await flushUi();
      expect(sw.disabled).toBe(true);
      expect(cb.disabled).toBe(true);
      sw.click();
      cb.click();
      await flushUi();
      expect(enabled.value).toBe(true);
      expect(checked.value).toBe(true);
    } finally {
      dispose();
    }
  });

  it("Slider adjusts via keyboard, isolates shell hotkeys, and honors disabled state", async () => {
    const value = ref([40]);
    const disabled = ref(false);
    const { shell, dispose } = mountInShell(() =>
      h(Slider, {
        modelValue: value.value,
        min: 0,
        max: 100,
        step: 10,
        disabled: disabled.value,
        ariaLabel: "强度",
        "onUpdate:modelValue": (next: number[] | undefined) => {
          if (next) value.value = next;
        },
      }),
    );
    const hotkeyScope = createShellHotkeyScope(shell);
    try {
      await flushUi();
      const thumb = shell.querySelector<HTMLElement>('[role="slider"]')!;
      expect(thumb.getAttribute("aria-valuenow")).toBe("40");
      thumb.focus();
      expect(hotkeyScope.enabled()).toBe(false);

      thumb.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(value.value).toEqual([50]);

      thumb.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(value.value).toEqual([0]);

      disabled.value = true;
      await flushUi();
      thumb.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(value.value).toEqual([0]);
    } finally {
      hotkeyScope.dispose();
      dispose();
    }
  });

  it("Collapsible toggles visibility and honors disabled state", async () => {
    const open = ref(false);
    const disabled = ref(false);
    const { shell, dispose } = mountInShell(() =>
      h(
        Collapsible,
        {
          open: open.value,
          disabled: disabled.value,
          "onUpdate:open": (next: boolean) => {
            open.value = next;
          },
        },
        () => [
          h(CollapsibleTrigger, { "data-testid": "coll-trigger" }, () => "高级设置"),
          h(CollapsibleContent, { "data-testid": "coll-content" }, () => "降级策略面板"),
        ],
      ),
    );
    try {
      await flushUi();
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="coll-trigger"]')!;
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(shell.textContent).not.toContain("降级策略面板");

      trigger.click();
      await flushUi();
      expect(open.value).toBe(true);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      expect(shell.textContent).toContain("降级策略面板");

      disabled.value = true;
      await flushUi();
      trigger.click();
      await flushUi();
      expect(open.value).toBe(true);
    } finally {
      dispose();
    }
  });

  it("Badge renders all semantic variants and Separator/ScrollArea render expected structures", async () => {
    const variants: Array<NonNullable<BadgeVariants["variant"]>> = [
      "default",
      "secondary",
      "outline",
      "live",
      "simulated",
      "pending",
      "error",
    ];
    const { shell, dispose } = mountInShell(() =>
      h("div", [
        ...variants.map((variant) =>
          h(Badge, { key: variant, variant, "data-variant": variant }, () => variant),
        ),
        h(Separator, { orientation: "horizontal", "data-testid": "sep-h" }),
        h(Separator, { orientation: "vertical", "data-testid": "sep-v" }),
        h(ScrollArea, { "data-testid": "scroll-area", class: "h-24" }, () =>
          h("div", "scrollable-body"),
        ),
      ]),
    );
    try {
      await flushUi();
      for (const variant of variants) {
        const badge = shell.querySelector<HTMLElement>(`[data-variant="${variant}"]`);
        expect(badge?.classList.contains("ek-ui-badge")).toBe(true);
        expect(badge?.classList.contains(`ek-ui-badge--${variant}`)).toBe(true);
      }
      expect(
        shell
          .querySelector('[data-testid="sep-h"]')
          ?.classList.contains("ek-ui-separator--horizontal"),
      ).toBe(true);
      expect(
        shell
          .querySelector('[data-testid="sep-v"]')
          ?.classList.contains("ek-ui-separator--vertical"),
      ).toBe(true);
      expect(shell.querySelector('[data-testid="scroll-area"]')?.textContent).toContain(
        "scrollable-body",
      );
    } finally {
      dispose();
    }
  });
});

describe("Vue UI primitives — Slice 3: Command & ColorSwatchInput", () => {
  it("Command filters grouped items, navigates with arrows skipping disabled items, selects with Enter, handles Escape and empty state", async () => {
    const selected: string[] = [];
    const escaped = vi.fn();
    const { shell, dispose } = mountInShell(() =>
      h(Command, { onEscape: escaped }, () => [
        h(CommandInput, { placeholder: "搜索动效...", "aria-label": "搜索动效" }),
        h(CommandList, null, () => [
          h(CommandEmpty, null, () => "未找到匹配动效"),
          h(CommandGroup, { heading: "推荐预设" }, () => [
            h(
              CommandItem,
              {
                value: "rotation",
                keywords: ["spin", "pump"],
                onSelect: (val: string) => selected.push(val),
              },
              () => "旋转动效",
            ),
            h(
              CommandItem,
              {
                value: "disabled-item",
                disabled: true,
                onSelect: (val: string) => selected.push(val),
              },
              () => "禁用动效",
            ),
          ]),
          h(CommandSeparator),
          h(CommandGroup, { heading: "全部效果" }, () => [
            h(
              CommandItem,
              {
                value: "flow",
                keywords: ["pipe", "fluid"],
                onSelect: (val: string) => selected.push(val),
              },
              () => "管道流动",
            ),
          ]),
        ]),
      ]),
    );
    try {
      await flushUi();
      const input = shell.querySelector<HTMLInputElement>('[aria-label="搜索动效"]')!;
      const options = () => [...shell.querySelectorAll<HTMLElement>('[role="option"]')];
      expect(options().map((el) => el.dataset.value)).toEqual([
        "rotation",
        "disabled-item",
        "flow",
      ]);
      expect(options()[0]!.dataset.highlighted).toBe("true");

      // ArrowDown skips disabled item and lands on flow
      input.focus();
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(options()[2]!.dataset.highlighted).toBe("true");

      // Enter selects highlighted item
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(selected).toEqual(["flow"]);

      // IME composing Enter does not trigger premature selection
      const composingEnter = new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(composingEnter, "isComposing", { value: true });
      input.dispatchEvent(composingEnter);
      await flushUi();
      expect(selected).toEqual(["flow"]);

      // ArrowUp returns to rotation
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(options()[0]!.dataset.highlighted).toBe("true");

      // Filter by English keyword matches only rotation and hides empty group
      input.value = "pump";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await flushUi();
      expect(options().map((el) => el.dataset.value)).toEqual(["rotation"]);
      expect(shell.textContent).toContain("推荐预设");
      expect(shell.textContent).not.toContain("全部效果");

      // Filter by Chinese text matches only flow
      input.value = "管道";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await flushUi();
      expect(options().map((el) => el.dataset.value)).toEqual(["flow"]);
      expect(shell.textContent).toContain("全部效果");
      expect(shell.textContent).not.toContain("推荐预设");

      // Unmatched query displays empty state
      input.value = "zzz-unmatched";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await flushUi();
      expect(options()).toHaveLength(0);
      expect(shell.textContent).toContain("未找到匹配动效");

      // Escape triggers escape handler
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(escaped).toHaveBeenCalledOnce();
    } finally {
      dispose();
    }
  });

  it("Command matches slot text even when mounted with a non-empty initial search", async () => {
    const { shell, dispose } = mountInShell(() =>
      h(Command, { modelValue: "管道" }, () => [
        h(CommandInput, { "aria-label": "初始搜索" }),
        h(CommandList, null, () => [
          h(CommandEmpty, null, () => "无结果"),
          h(CommandGroup, { heading: "效果" }, () => [
            h(CommandItem, { value: "rotation" }, () => "旋转动效"),
            h(CommandItem, { value: "flow" }, () => "管道流动"),
          ]),
        ]),
      ]),
    );
    try {
      await flushUi();
      const options = [...shell.querySelectorAll<HTMLElement>('[role="option"]')];
      expect(options.map((el) => el.dataset.value)).toEqual(["flow"]);
      expect(shell.textContent).not.toContain("无结果");
    } finally {
      dispose();
    }
  });

  it("ColorSwatchInput opens preset popover in shell DOM, commits presets and normalized hex, validates invalid input, and honors disabled", async () => {
    const color = ref("#2563eb");
    const disabled = ref(false);
    const committed: string[] = [];
    const { shell, dispose } = mountInShell(() =>
      h(ColorSwatchInput, {
        modelValue: color.value,
        disabled: disabled.value,
        size: "sm",
        ariaLabel: "状态颜色",
        "onUpdate:modelValue": (next: string) => {
          color.value = next;
        },
        onCommit: (next: string) => {
          committed.push(next);
        },
      }),
    );
    try {
      await flushUi();
      const trigger = shell.querySelector<HTMLButtonElement>(".ek-ui-color-trigger")!;
      const hexInput = shell.querySelector<HTMLInputElement>('input[aria-label="状态颜色"]')!;
      expect(hexInput.value).toBe("#2563eb");

      // Blur without changing value must not emit spurious commit
      hexInput.focus();
      hexInput.blur();
      await flushUi();
      expect(committed).toEqual([]);

      // Open color palette popover inside shell DOM
      trigger.click();
      await flushUi();
      const popover = shell.querySelector<HTMLElement>(".ek-ui-color-popover");
      expect(popover).not.toBeNull();
      expect(shell.contains(popover!)).toBe(true);
      expect(shell.querySelectorAll(".ek-ui-color-swatch").length).toBe(
        INDUSTRIAL_COLOR_PRESETS.length,
      );

      // Select Fault Red preset
      const redSwatch = shell.querySelector<HTMLButtonElement>('[data-color="#dc2626"]')!;
      redSwatch.click();
      await flushUi();
      expect(color.value).toBe("#dc2626");
      expect(hexInput.value).toBe("#dc2626");
      expect(committed).toContain("#dc2626");
      expect(shell.querySelector(".ek-ui-color-popover")).toBeNull();

      // Valid shorthand hex normalizes to #rrggbb
      hexInput.value = "#0F9";
      hexInput.dispatchEvent(new Event("input", { bubbles: true }));
      await flushUi();
      expect(color.value).toBe("#00ff99");
      expect(hexInput.getAttribute("aria-invalid")).toBeNull();

      // Invalid hex marks aria-invalid without overwriting valid modelValue; Escape reverts draft
      hexInput.value = "not-a-color";
      hexInput.dispatchEvent(new Event("input", { bubbles: true }));
      await flushUi();
      expect(color.value).toBe("#00ff99");
      expect(hexInput.getAttribute("aria-invalid")).toBe("true");

      hexInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(hexInput.value).toBe("#00ff99");
      expect(hexInput.getAttribute("aria-invalid")).toBeNull();

      // Disabled locks both trigger and input
      disabled.value = true;
      await flushUi();
      expect(trigger.disabled).toBe(true);
      expect(hexInput.disabled).toBe(true);
    } finally {
      dispose();
    }
  });
});
