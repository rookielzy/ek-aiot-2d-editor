"use client";

import * as React from "react";
import { Search } from "lucide-react";

import { cn } from "./utils";

export interface CommandFilterItem {
  value: string;
  text: string;
  keywords: readonly string[];
}

export type CommandFilterFn = (item: CommandFilterItem, query: string) => boolean;

export function defaultCommandFilter(item: CommandFilterItem, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const haystack = [item.value, item.text, ...item.keywords].join(" ").toLowerCase();
  return haystack.includes(normalized);
}

function extractReactNodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractReactNodeText).filter(Boolean).join(" ").trim();
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractReactNodeText(node.props.children);
  }
  return "";
}

interface RegisteredCommandItem {
  id: string;
  value: string;
  groupId: string | null;
  order: number;
  disabled: boolean;
  visible: boolean;
  onSelectRef: React.RefObject<(() => void) | undefined>;
  elementRef: React.RefObject<HTMLButtonElement | null>;
}

interface CommandContextValue {
  listId: string;
  search: string;
  activeId: string | null;
  setSearch: (value: string) => void;
  setActiveId: (id: string | null) => void;
  matches: (item: CommandFilterItem) => boolean;
  upsertItem: (item: Omit<RegisteredCommandItem, "order">) => void;
  unregisterItem: (id: string) => void;
  hasVisibleItems: boolean;
  hasVisibleItemsInGroup: (groupId: string) => boolean;
  selectItem: (id: string) => void;
}

const CommandContext = React.createContext<CommandContextValue | null>(null);
const CommandGroupContext = React.createContext<string | null>(null);

function compareCommandItems(a: RegisteredCommandItem, b: RegisteredCommandItem): number {
  const elA = a.elementRef.current;
  const elB = b.elementRef.current;
  if (elA && elB && elA !== elB) {
    const pos = elA.compareDocumentPosition(elB);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
  }
  return a.order - b.order;
}

export interface CommandProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  filter?: CommandFilterFn;
  onEscape?: () => void;
}

const Command = React.forwardRef<HTMLDivElement, CommandProps>(
  (
    {
      className,
      value,
      defaultValue = "",
      onValueChange,
      filter,
      onEscape,
      onKeyDown,
      children,
      ...props
    },
    ref,
  ) => {
    const listId = `ek-command-list-${React.useId()}`;
    const [internalSearch, setInternalSearch] = React.useState(defaultValue);
    const search = value !== undefined ? value : internalSearch;
    const [items, setItems] = React.useState<RegisteredCommandItem[]>([]);
    const [activeId, setActiveId] = React.useState<string | null>(null);
    const nextOrderRef = React.useRef(0);

    const setSearch = React.useCallback(
      (next: string) => {
        if (value === undefined) {
          setInternalSearch(next);
        }
        onValueChange?.(next);
      },
      [value, onValueChange],
    );

    const matches = React.useCallback(
      (item: CommandFilterItem) => (filter ?? defaultCommandFilter)(item, search),
      [filter, search],
    );

    const upsertItem = React.useCallback((incoming: Omit<RegisteredCommandItem, "order">) => {
      setItems((prev) => {
        const index = prev.findIndex((entry) => entry.id === incoming.id);
        if (index >= 0) {
          const current = prev[index]!;
          if (
            current.value === incoming.value &&
            current.groupId === incoming.groupId &&
            current.disabled === incoming.disabled &&
            current.visible === incoming.visible
          ) {
            return prev;
          }
          const next = [...prev];
          next[index] = { ...incoming, order: current.order };
          return next;
        }
        return [...prev, { ...incoming, order: nextOrderRef.current++ }];
      });
    }, []);

    const unregisterItem = React.useCallback((id: string) => {
      setItems((prev) => {
        if (!prev.some((entry) => entry.id === id)) return prev;
        return prev.filter((entry) => entry.id !== id);
      });
    }, []);

    const enabledVisibleItems = React.useMemo(
      () => items.filter((item) => item.visible && !item.disabled).sort(compareCommandItems),
      [items],
    );

    React.useLayoutEffect(() => {
      if (enabledVisibleItems.length === 0) {
        setActiveId((prev) => (prev === null ? prev : null));
        return;
      }
      setActiveId((prev) =>
        prev && enabledVisibleItems.some((item) => item.id === prev)
          ? prev
          : enabledVisibleItems[0]!.id,
      );
    }, [enabledVisibleItems]);

    const selectItem = React.useCallback(
      (id: string) => {
        const target = items.find((item) => item.id === id && item.visible && !item.disabled);
        if (!target) return;
        setActiveId(target.id);
        target.onSelectRef.current?.();
      },
      [items],
    );

    const activateAndScroll = (target: RegisteredCommandItem) => {
      setActiveId(target.id);
      target.elementRef.current?.scrollIntoView?.({ block: "nearest" });
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;

      if (event.key === "Escape") {
        onEscape?.();
        return;
      }

      if (enabledVisibleItems.length === 0) return;
      const currentIndex = enabledVisibleItems.findIndex((item) => item.id === activeId);

      if (event.key === "ArrowDown") {
        event.preventDefault();
        const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % enabledVisibleItems.length;
        activateAndScroll(enabledVisibleItems[nextIndex]!);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        const nextIndex =
          currentIndex <= 0
            ? enabledVisibleItems.length - 1
            : (currentIndex - 1) % enabledVisibleItems.length;
        activateAndScroll(enabledVisibleItems[nextIndex]!);
        return;
      }
      if (event.key === "Home") {
        event.preventDefault();
        activateAndScroll(enabledVisibleItems[0]!);
        return;
      }
      if (event.key === "End") {
        event.preventDefault();
        activateAndScroll(enabledVisibleItems[enabledVisibleItems.length - 1]!);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const active = enabledVisibleItems[currentIndex >= 0 ? currentIndex : 0];
        active?.onSelectRef.current?.();
      }
    };

    const hasVisibleItems = React.useMemo(() => items.some((item) => item.visible), [items]);
    const hasVisibleItemsInGroup = React.useCallback(
      (groupId: string) => items.some((item) => item.groupId === groupId && item.visible),
      [items],
    );

    const contextValue = React.useMemo<CommandContextValue>(
      () => ({
        listId,
        search,
        activeId,
        setSearch,
        setActiveId,
        matches,
        upsertItem,
        unregisterItem,
        hasVisibleItems,
        hasVisibleItemsInGroup,
        selectItem,
      }),
      [
        listId,
        search,
        activeId,
        setSearch,
        matches,
        upsertItem,
        unregisterItem,
        hasVisibleItems,
        hasVisibleItemsInGroup,
        selectItem,
      ],
    );

    return (
      <CommandContext.Provider value={contextValue}>
        <div
          ref={ref}
          data-ek-ui-overlay="command"
          className={cn("ek-ui-command", className)}
          onKeyDown={handleKeyDown}
          {...props}
        >
          {children}
        </div>
      </CommandContext.Provider>
    );
  },
);
Command.displayName = "Command";

export interface CommandInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  wrapperClassName?: string;
}

const CommandInput = React.forwardRef<HTMLInputElement, CommandInputProps>(
  ({ className, wrapperClassName, onChange, ...props }, ref) => {
    const context = React.useContext(CommandContext);
    return (
      <div className={cn("ek-ui-command-input-wrap", wrapperClassName)}>
        <Search className="ek-ui-command-input-icon" aria-hidden="true" />
        <input
          ref={ref}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={context?.listId}
          aria-activedescendant={context?.activeId ?? undefined}
          data-ek-ui-control=""
          value={context?.search ?? ""}
          onChange={(event) => {
            context?.setSearch(event.target.value);
            onChange?.(event);
          }}
          className={cn("ek-ui-command-input", className)}
          {...props}
        />
      </div>
    );
  },
);
CommandInput.displayName = "CommandInput";

const CommandList = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const context = React.useContext(CommandContext);
    return (
      <div
        ref={ref}
        id={context?.listId}
        role="listbox"
        className={cn("ek-ui-command-list", className)}
        {...props}
      />
    );
  },
);
CommandList.displayName = "CommandList";

const CommandEmpty = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const context = React.useContext(CommandContext);
    if (context && context.hasVisibleItems) return null;
    return (
      <div ref={ref} role="status" className={cn("ek-ui-command-empty", className)} {...props} />
    );
  },
);
CommandEmpty.displayName = "CommandEmpty";

export interface CommandGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  heading?: string;
}

const CommandGroup = React.forwardRef<HTMLDivElement, CommandGroupProps>(
  ({ className, heading, children, ...props }, ref) => {
    const groupId = `ek-command-group-${React.useId()}`;
    const headingId = `${groupId}-heading`;
    const context = React.useContext(CommandContext);
    const hasVisibleItems = context ? context.hasVisibleItemsInGroup(groupId) : true;

    return (
      <CommandGroupContext.Provider value={groupId}>
        <div
          ref={ref}
          role="group"
          aria-labelledby={heading && hasVisibleItems ? headingId : undefined}
          hidden={!hasVisibleItems}
          className={cn("ek-ui-command-group", className)}
          {...props}
        >
          {heading && hasVisibleItems ? (
            <div id={headingId} className="ek-ui-command-group-heading">
              {heading}
            </div>
          ) : null}
          {children}
        </div>
      </CommandGroupContext.Provider>
    );
  },
);
CommandGroup.displayName = "CommandGroup";

export interface CommandItemProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "onSelect"
> {
  value: string;
  label?: string;
  keywords?: readonly string[];
  onSelect?: (value: string) => void;
}

const EMPTY_KEYWORDS: readonly string[] = [];

const CommandItem = React.forwardRef<HTMLButtonElement, CommandItemProps>(
  (
    {
      className,
      value,
      label,
      keywords = EMPTY_KEYWORDS,
      disabled = false,
      onSelect,
      onClick,
      onMouseEnter,
      children,
      ...props
    },
    ref,
  ) => {
    const itemId = `ek-command-item-${React.useId()}`;
    const context = React.useContext(CommandContext);
    const groupId = React.useContext(CommandGroupContext);
    const innerRef = React.useRef<HTMLButtonElement | null>(null);
    const onSelectRef = React.useRef<(() => void) | undefined>(undefined);
    onSelectRef.current = () => {
      if (!disabled) onSelect?.(value);
    };

    const setRefs = React.useCallback(
      (node: HTMLButtonElement | null) => {
        innerRef.current = node;
        if (typeof ref === "function") {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref],
    );

    const text = React.useMemo(() => label ?? extractReactNodeText(children), [label, children]);
    const visible = context ? context.matches({ value, text, keywords }) : true;
    const isActive = context?.activeId === itemId;

    const upsertItem = context?.upsertItem;
    const unregisterItem = context?.unregisterItem;

    React.useLayoutEffect(() => {
      upsertItem?.({
        id: itemId,
        value,
        groupId,
        disabled,
        visible,
        onSelectRef,
        elementRef: innerRef,
      });
    }, [upsertItem, itemId, value, groupId, disabled, visible]);

    React.useLayoutEffect(() => {
      return () => {
        unregisterItem?.(itemId);
      };
    }, [unregisterItem, itemId]);

    if (!visible) return null;

    return (
      <button
        ref={setRefs}
        id={itemId}
        type="button"
        role="option"
        tabIndex={-1}
        data-ek-ui-control=""
        data-value={value}
        data-highlighted={isActive ? "true" : undefined}
        data-disabled={disabled ? "true" : undefined}
        aria-selected={isActive ? "true" : "false"}
        aria-disabled={disabled ? "true" : undefined}
        disabled={disabled}
        className={cn("ek-ui-command-item", className)}
        onMouseEnter={(event) => {
          if (!disabled) context?.setActiveId(itemId);
          onMouseEnter?.(event);
        }}
        onClick={(event) => {
          if (!disabled) context?.selectItem(itemId);
          onClick?.(event);
        }}
        {...props}
      >
        {children}
      </button>
    );
  },
);
CommandItem.displayName = "CommandItem";

const CommandSeparator = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      role="separator"
      className={cn("ek-ui-command-separator", className)}
      {...props}
    />
  ),
);
CommandSeparator.displayName = "CommandSeparator";

export {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
};
