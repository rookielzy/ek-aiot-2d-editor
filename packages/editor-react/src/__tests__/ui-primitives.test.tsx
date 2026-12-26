import { readFileSync } from "node:fs";
import path from "node:path";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { createShellHotkeyScope } from "@ek-aiot/2d-editor-core";

import { ShellPortalProvider } from "../components/ui/portal";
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
import { Checkbox, type CheckedState } from "../components/ui/checkbox";
import { Slider } from "../components/ui/slider";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../components/ui/collapsible";
import { Badge, type BadgeProps } from "../components/ui/badge";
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
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

async function mountInShell(
  ui: ReactNode,
  options: { theme?: "light" | "dark"; usePortalProvider?: boolean } = {},
): Promise<{
  host: HTMLDivElement;
  shell: HTMLDivElement;
  root: Root;
  dispose: () => Promise<void>;
}> {
  installJsdomUiPolyfills();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const theme = options.theme ?? "dark";
  const usePortalProvider = options.usePortalProvider ?? true;

  function Harness() {
    const [shellNode, setShellNode] = useState<HTMLDivElement | null>(null);
    const content = <div className="ek-shell-panel-body">{ui}</div>;
    return (
      <div
        ref={setShellNode}
        className="ek-editor-react ek-shell"
        data-ek-theme={theme}
        style={
          {
            "--ek-panel-bg": theme === "dark" ? "#1a1e28" : "#ffffff",
            "--ek-text-primary": theme === "dark" ? "#edf0f6" : "#17191d",
            "--ek-accent": theme === "dark" ? "#60a5fa" : "#3155ff",
          } as React.CSSProperties
        }
      >
        {usePortalProvider ? (
          <ShellPortalProvider container={shellNode}>{content}</ShellPortalProvider>
        ) : (
          content
        )}
      </div>
    );
  }

  await act(async () => {
    root.render(<Harness />);
  });
  await flushUi();
  const shell = host.querySelector<HTMLDivElement>(".ek-editor-react")!;
  return {
    host,
    shell,
    root,
    dispose: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("React UI primitives — Slice 1: Dialog, Popover, Select", () => {
  it("Dialog mounts inside shell DOM, inherits dark tokens, isolates hotkeys, and closes with Escape restoring focus", async () => {
    function DemoDialog() {
      const [open, setOpen] = useState(false);
      return (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button type="button" data-testid="open-dialog">
              打开弹窗
            </button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>规则编辑器</DialogTitle>
              <DialogDescription>配置动效触发条件</DialogDescription>
            </DialogHeader>
            <input data-testid="dialog-input" type="text" />
            <DialogFooter>
              <DialogClose asChild>
                <button type="button" data-testid="cancel-dialog">
                  取消
                </button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    }

    const { shell, dispose } = await mountInShell(<DemoDialog />);
    const hotkeyScope = createShellHotkeyScope(shell);
    try {
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="open-dialog"]')!;
      await act(async () => {
        trigger.focus();
        trigger.click();
      });
      await flushUi();

      const dialog = shell.querySelector<HTMLElement>('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(dialog!.getAttribute("aria-modal")).toBe("true");
      expect(shell.contains(dialog!)).toBe(true);
      expect(document.body.querySelectorAll('[role="dialog"]').length).toBe(1);
      expect(dialog!.closest(".ek-editor-react")?.getAttribute("data-ek-theme")).toBe("dark");
      expect(
        dialog!.closest<HTMLElement>(".ek-editor-react")?.style.getPropertyValue("--ek-panel-bg"),
      ).toBe("#1a1e28");
      expect(dialog!.textContent).toContain("规则编辑器");
      expect(dialog!.textContent).toContain("配置动效触发条件");
      expect(dialog!.contains(document.activeElement)).toBe(true);
      expect(hotkeyScope.enabled()).toBe(false);

      // Even if focus moves out while modal dialog is open, aria-modal keeps hotkeys isolated
      await act(async () => {
        (document.activeElement as HTMLElement).blur();
      });
      expect(hotkeyScope.enabled()).toBe(false);

      const dialogInput = shell.querySelector<HTMLInputElement>('[data-testid="dialog-input"]')!;
      await act(async () => {
        dialogInput.focus();
        dialogInput.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(shell.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(hotkeyScope.enabled()).toBe(true);

      // Reopen and close via DialogClose button
      await act(async () => {
        trigger.click();
      });
      await flushUi();
      expect(shell.querySelector('[role="dialog"]')).not.toBeNull();
      await act(async () => {
        shell.querySelector<HTMLButtonElement>('[data-testid="cancel-dialog"]')!.click();
      });
      await flushUi();
      expect(shell.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      hotkeyScope.dispose();
      await dispose();
    }
  });

  it("Popover mounts inside shell DOM (even without provider), inherits dark theme, isolates hotkeys, and closes on Escape", async () => {
    const { shell, dispose } = await mountInShell(
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" data-testid="open-popover">
            添加动效
          </button>
        </PopoverTrigger>
        <PopoverContent data-testid="popover-body">
          <button type="button" data-testid="popover-action">
            旋转动效
          </button>
        </PopoverContent>
      </Popover>,
      { usePortalProvider: false, theme: "dark" },
    );
    const hotkeyScope = createShellHotkeyScope(shell);
    try {
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="open-popover"]')!;
      await act(async () => {
        trigger.focus();
        trigger.click();
      });
      await flushUi();

      const popover = shell.querySelector<HTMLElement>('[data-testid="popover-body"]');
      expect(popover).not.toBeNull();
      expect(shell.contains(popover!)).toBe(true);
      expect(popover!.closest(".ek-editor-react")?.getAttribute("data-ek-theme")).toBe("dark");

      const action = shell.querySelector<HTMLButtonElement>('[data-testid="popover-action"]')!;
      await act(async () => {
        action.focus();
      });
      expect(hotkeyScope.enabled()).toBe(false);

      await act(async () => {
        action.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(shell.querySelector('[data-testid="popover-body"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      hotkeyScope.dispose();
      await dispose();
    }
  });

  it("Select mounts options inside shell DOM, supports keyboard selection, and honors disabled states", async () => {
    let latestValue = "running";
    let setDisabledOuter: ((value: boolean) => void) | undefined;

    function DemoSelect() {
      const [value, setValue] = useState("running");
      const [disabled, setDisabled] = useState(false);
      setDisabledOuter = setDisabled;
      return (
        <Select
          value={value}
          disabled={disabled}
          onValueChange={(next) => {
            latestValue = next;
            setValue(next);
          }}
        >
          <SelectTrigger aria-label="运行状态" data-testid="select-trigger">
            <SelectValue placeholder="请选择状态" />
          </SelectTrigger>
          <SelectContent data-testid="select-content">
            <SelectGroup>
              <SelectLabel>设备工况</SelectLabel>
              <SelectItem value="running">运行中</SelectItem>
              <SelectItem value="stopped">已停机</SelectItem>
              <SelectSeparator />
              <SelectItem value="fault" disabled>
                故障禁用
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      );
    }

    const { shell, dispose } = await mountInShell(<DemoSelect />);
    try {
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="select-trigger"]')!;
      expect(trigger.textContent).toContain("运行中");

      await act(async () => {
        trigger.focus();
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();

      const content = shell.querySelector<HTMLElement>('[data-testid="select-content"]');
      expect(content).not.toBeNull();
      expect(shell.contains(content!)).toBe(true);

      const options = [...shell.querySelectorAll<HTMLElement>('[role="option"]')];
      expect(options.map((el) => el.textContent?.trim())).toEqual(["运行中", "已停机", "故障禁用"]);
      const disabledOption = options.find((el) => el.textContent?.includes("故障禁用"))!;
      expect(disabledOption.getAttribute("data-disabled")).not.toBeNull();

      // Keyboard ArrowDown + Enter selects next enabled option
      await act(async () => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      await act(async () => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(latestValue).toBe("stopped");

      // Reopen and close via Escape restoring focus to trigger
      await act(async () => {
        trigger.focus();
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(shell.querySelector('[data-testid="select-content"]')).not.toBeNull();
      await act(async () => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(shell.querySelector('[data-testid="select-content"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);

      await act(async () => {
        setDisabledOuter?.(true);
      });
      await flushUi();
      expect(trigger.disabled).toBe(true);
    } finally {
      await dispose();
    }
  });
});

describe("React UI primitives — Slice 2: Form & Control Primitives", () => {
  it("Input supports compact sizing, tabular-nums, prefix/suffix affixes, invalid and disabled states", async () => {
    let latest = "120";
    let setDisabledOuter: ((value: boolean) => void) | undefined;

    function DemoInput() {
      const [val, setVal] = useState("120");
      const [disabled, setDisabled] = useState(false);
      setDisabledOuter = setDisabled;
      return (
        <div>
          <Label htmlFor="speed-input">转速</Label>
          <Input
            id="speed-input"
            value={val}
            size="sm"
            tabularNums
            invalid
            disabled={disabled}
            prefix="MAX"
            suffix="rpm"
            onChange={(event) => {
              latest = event.target.value;
              setVal(event.target.value);
            }}
          />
        </div>
      );
    }

    const { shell, dispose } = await mountInShell(<DemoInput />);
    try {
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

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          "180",
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(latest).toBe("180");

      await act(async () => {
        setDisabledOuter?.(true);
      });
      await flushUi();
      expect(input.disabled).toBe(true);
    } finally {
      await dispose();
    }
  });

  it("Switch and Checkbox toggle interactively and block updates when disabled", async () => {
    let enabledValue = false;
    let checkedValue: CheckedState = false;
    let setDisabledOuter: ((value: boolean) => void) | undefined;

    function DemoToggles() {
      const [enabled, setEnabled] = useState(false);
      const [checked, setChecked] = useState<CheckedState>(false);
      const [disabled, setDisabled] = useState(false);
      setDisabledOuter = setDisabled;
      return (
        <div>
          <Switch
            aria-label="启用动效"
            checked={enabled}
            disabled={disabled}
            onCheckedChange={(next) => {
              enabledValue = next;
              setEnabled(next);
            }}
          />
          <Checkbox
            aria-label="批量选择"
            checked={checked}
            disabled={disabled}
            onCheckedChange={(next) => {
              checkedValue = next;
              setChecked(next);
            }}
          />
        </div>
      );
    }

    const { shell, dispose } = await mountInShell(<DemoToggles />);
    try {
      const sw = shell.querySelector<HTMLButtonElement>('[role="switch"]')!;
      const cb = shell.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
      expect(sw.getAttribute("aria-checked")).toBe("false");
      expect(cb.getAttribute("aria-checked")).toBe("false");

      await act(async () => {
        sw.click();
        cb.click();
      });
      await flushUi();
      expect(enabledValue).toBe(true);
      expect(sw.getAttribute("data-state")).toBe("checked");
      expect(checkedValue).toBe(true);
      expect(cb.getAttribute("data-state")).toBe("checked");

      await act(async () => {
        setDisabledOuter?.(true);
      });
      await flushUi();
      expect(sw.disabled).toBe(true);
      expect(cb.disabled).toBe(true);
      await act(async () => {
        sw.click();
        cb.click();
      });
      await flushUi();
      expect(enabledValue).toBe(true);
      expect(checkedValue).toBe(true);
    } finally {
      await dispose();
    }
  });

  it("uncontrolled Checkbox renders indeterminate state", async () => {
    const { shell, dispose } = await mountInShell(
      <Checkbox aria-label="半选复选框" defaultChecked="indeterminate" />,
    );
    try {
      const cb = shell.querySelector<HTMLButtonElement>('[aria-label="半选复选框"]')!;
      expect(cb.getAttribute("data-state")).toBe("indeterminate");
      const indicator = cb.querySelector(".ek-ui-checkbox-indicator");
      expect(indicator?.getAttribute("data-state")).toBe("indeterminate");
      expect(indicator?.querySelector(".ek-ui-checkbox-icon--indeterminate")).not.toBeNull();
    } finally {
      await dispose();
    }
  });

  it("Slider adjusts via keyboard, isolates shell hotkeys, and honors disabled state", async () => {
    let latestValue = [40];
    let setDisabledOuter: ((value: boolean) => void) | undefined;

    function DemoSlider() {
      const [value, setValue] = useState([40]);
      const [disabled, setDisabled] = useState(false);
      setDisabledOuter = setDisabled;
      return (
        <Slider
          value={value}
          min={0}
          max={100}
          step={10}
          disabled={disabled}
          ariaLabel="强度"
          onValueChange={(next) => {
            latestValue = next;
            setValue(next);
          }}
        />
      );
    }

    const { shell, dispose } = await mountInShell(<DemoSlider />);
    const hotkeyScope = createShellHotkeyScope(shell);
    try {
      const thumb = shell.querySelector<HTMLElement>('[role="slider"]')!;
      expect(thumb.getAttribute("aria-valuenow")).toBe("40");
      await act(async () => {
        thumb.focus();
      });
      expect(hotkeyScope.enabled()).toBe(false);

      await act(async () => {
        thumb.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(latestValue).toEqual([50]);

      await act(async () => {
        thumb.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(latestValue).toEqual([0]);

      await act(async () => {
        setDisabledOuter?.(true);
      });
      await flushUi();
      await act(async () => {
        thumb.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(latestValue).toEqual([0]);
    } finally {
      hotkeyScope.dispose();
      await dispose();
    }
  });

  it("Collapsible toggles visibility and honors disabled state", async () => {
    let openValue = false;
    let setDisabledOuter: ((value: boolean) => void) | undefined;

    function DemoCollapsible() {
      const [open, setOpen] = useState(false);
      const [disabled, setDisabled] = useState(false);
      setDisabledOuter = setDisabled;
      return (
        <Collapsible
          open={open}
          disabled={disabled}
          onOpenChange={(next) => {
            openValue = next;
            setOpen(next);
          }}
        >
          <CollapsibleTrigger data-testid="coll-trigger">高级设置</CollapsibleTrigger>
          <CollapsibleContent data-testid="coll-content">降级策略面板</CollapsibleContent>
        </Collapsible>
      );
    }

    const { shell, dispose } = await mountInShell(<DemoCollapsible />);
    try {
      const trigger = shell.querySelector<HTMLButtonElement>('[data-testid="coll-trigger"]')!;
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(shell.textContent).not.toContain("降级策略面板");

      await act(async () => {
        trigger.click();
      });
      await flushUi();
      expect(openValue).toBe(true);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      expect(shell.textContent).toContain("降级策略面板");

      await act(async () => {
        setDisabledOuter?.(true);
      });
      await flushUi();
      await act(async () => {
        trigger.click();
      });
      await flushUi();
      expect(openValue).toBe(true);
    } finally {
      await dispose();
    }
  });

  it("Badge renders all semantic variants and Separator/ScrollArea render expected structures", async () => {
    const variants: Array<NonNullable<BadgeProps["variant"]>> = [
      "default",
      "secondary",
      "outline",
      "live",
      "simulated",
      "pending",
      "error",
    ];
    const { shell, dispose } = await mountInShell(
      <div>
        {variants.map((variant) => (
          <Badge key={variant} variant={variant} data-variant={variant}>
            {variant}
          </Badge>
        ))}
        <Separator orientation="horizontal" data-testid="sep-h" />
        <Separator orientation="vertical" data-testid="sep-v" />
        <ScrollArea data-testid="scroll-area" className="h-24">
          <div>scrollable-body</div>
        </ScrollArea>
      </div>,
    );
    try {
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
      await dispose();
    }
  });
});

describe("React UI primitives — Slice 3: Command, ColorSwatchInput & Style Source Contract", () => {
  it("Command filters grouped items, navigates with arrows skipping disabled items, selects with Enter, handles Escape and empty state", async () => {
    const selected: string[] = [];
    const escaped = vi.fn();
    const { shell, dispose } = await mountInShell(
      <Command onEscape={escaped}>
        <CommandInput placeholder="搜索动效..." aria-label="搜索动效" />
        <CommandList>
          <CommandEmpty>未找到匹配动效</CommandEmpty>
          <CommandGroup heading="推荐预设">
            <CommandItem
              value="rotation"
              keywords={["spin", "pump"]}
              onSelect={(val) => selected.push(val)}
            >
              旋转动效
            </CommandItem>
            <CommandItem value="disabled-item" disabled onSelect={(val) => selected.push(val)}>
              禁用动效
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="全部效果">
            <CommandItem
              value="flow"
              keywords={["pipe", "fluid"]}
              onSelect={(val) => selected.push(val)}
            >
              管道流动
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>,
    );
    try {
      const input = shell.querySelector<HTMLInputElement>('[aria-label="搜索动效"]')!;
      const options = () => [...shell.querySelectorAll<HTMLElement>('[role="option"]')];
      expect(options().map((el) => el.dataset.value)).toEqual([
        "rotation",
        "disabled-item",
        "flow",
      ]);
      expect(options()[0]!.dataset.highlighted).toBe("true");

      await act(async () => {
        input.focus();
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(options()[2]!.dataset.highlighted).toBe("true");

      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(selected).toEqual(["flow"]);

      // IME composing Enter does not prematurely select
      await act(async () => {
        const composingEnter = new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        });
        Object.defineProperty(composingEnter, "isComposing", { value: true });
        input.dispatchEvent(composingEnter);
      });
      await flushUi();
      expect(selected).toEqual(["flow"]);

      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(options()[0]!.dataset.highlighted).toBe("true");

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          "pump",
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(options().map((el) => el.dataset.value)).toEqual(["rotation"]);
      expect(shell.textContent).toContain("推荐预设");
      expect(shell.textContent).not.toContain("全部效果");

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          "管道",
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(options().map((el) => el.dataset.value)).toEqual(["flow"]);
      expect(shell.textContent).toContain("全部效果");
      expect(shell.textContent).not.toContain("推荐预设");

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          "zzz-unmatched",
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(options()).toHaveLength(0);
      expect(shell.textContent).toContain("未找到匹配动效");

      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(escaped).toHaveBeenCalledOnce();
    } finally {
      await dispose();
    }
  });

  it("ColorSwatchInput opens preset popover in shell DOM, commits presets and normalized hex, validates invalid input, and honors disabled", async () => {
    let latestColor = "#2563eb";
    const committed: string[] = [];
    let setDisabledOuter: ((value: boolean) => void) | undefined;

    function DemoColor() {
      const [color, setColor] = useState("#2563eb");
      const [disabled, setDisabled] = useState(false);
      setDisabledOuter = setDisabled;
      return (
        <ColorSwatchInput
          value={color}
          disabled={disabled}
          size="sm"
          ariaLabel="状态颜色"
          onChange={(next) => {
            latestColor = next;
            setColor(next);
          }}
          onCommit={(next) => committed.push(next)}
        />
      );
    }

    const { shell, dispose } = await mountInShell(<DemoColor />);
    try {
      const trigger = shell.querySelector<HTMLButtonElement>(".ek-ui-color-trigger")!;
      const hexInput = shell.querySelector<HTMLInputElement>('input[aria-label="状态颜色"]')!;
      expect(hexInput.value).toBe("#2563eb");

      // Blur without changing value must not emit spurious commit
      await act(async () => {
        hexInput.focus();
        hexInput.blur();
      });
      await flushUi();
      expect(committed).toEqual([]);

      await act(async () => {
        trigger.click();
      });
      await flushUi();
      const popover = shell.querySelector<HTMLElement>(".ek-ui-color-popover");
      expect(popover).not.toBeNull();
      expect(shell.contains(popover!)).toBe(true);
      expect(shell.querySelectorAll(".ek-ui-color-swatch").length).toBe(
        INDUSTRIAL_COLOR_PRESETS.length,
      );

      const redSwatch = shell.querySelector<HTMLButtonElement>('[data-color="#dc2626"]')!;
      await act(async () => {
        redSwatch.click();
      });
      await flushUi();
      expect(latestColor).toBe("#dc2626");
      expect(hexInput.value).toBe("#dc2626");
      expect(committed).toContain("#dc2626");
      expect(shell.querySelector(".ek-ui-color-popover")).toBeNull();

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          hexInput,
          "#0F9",
        );
        hexInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(latestColor).toBe("#00ff99");
      expect(hexInput.getAttribute("aria-invalid")).toBeNull();

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          hexInput,
          "not-a-color",
        );
        hexInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(latestColor).toBe("#00ff99");
      expect(hexInput.getAttribute("aria-invalid")).toBe("true");

      await act(async () => {
        hexInput.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(hexInput.value).toBe("#00ff99");
      expect(hexInput.getAttribute("aria-invalid")).toBeNull();

      await act(async () => {
        setDisabledOuter?.(true);
      });
      await flushUi();
      expect(trigger.disabled).toBe(true);
      expect(hexInput.disabled).toBe(true);
    } finally {
      await dispose();
    }
  });

  it("packages/editor-react/style.css scans ./src/**/*.{ts,tsx} for Tailwind utilities", () => {
    const reactStyleCssText = readFileSync(path.resolve(__dirname, "../../style.css"), "utf8");
    expect(reactStyleCssText).toContain('@source "./src/**/*.{ts,tsx}";');
  });
});
