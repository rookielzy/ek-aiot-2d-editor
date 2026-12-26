import type { InjectionKey, Ref, VNode } from "vue";

export interface CommandFilterItem {
  value: string;
  text: string;
  keywords: readonly string[];
}

export type CommandFilterFn = (item: CommandFilterItem, query: string) => boolean;

export interface RegisteredCommandItem {
  id: string;
  value: string;
  groupId: string | null;
  order: number;
  disabled: boolean;
  visible: boolean;
  onSelect: () => void;
  getElement: () => HTMLElement | null;
}

export interface CommandContext {
  listId: string;
  search: Ref<string>;
  activeId: Ref<string | null>;
  setSearch: (value: string) => void;
  setActiveId: (id: string | null) => void;
  matches: (item: CommandFilterItem) => boolean;
  registerItem: (item: Omit<RegisteredCommandItem, "order">) => void;
  updateItem: (id: string, patch: Partial<Omit<RegisteredCommandItem, "id" | "order">>) => void;
  unregisterItem: (id: string) => void;
  hasVisibleItems: () => boolean;
  hasVisibleItemsInGroup: (groupId: string) => boolean;
  selectItem: (id: string) => void;
}

export const commandContextKey: InjectionKey<CommandContext> = Symbol("EkCommandContext");
export const commandGroupContextKey: InjectionKey<string> = Symbol("EkCommandGroupContext");

export function defaultCommandFilter(item: CommandFilterItem, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const haystack = [item.value, item.text, ...item.keywords].join(" ").toLowerCase();
  return haystack.includes(normalized);
}

export function extractVNodeText(nodes: readonly VNode[] | undefined): string {
  if (!nodes) return "";
  const parts: string[] = [];
  for (const node of nodes) {
    if (typeof node.children === "string") {
      parts.push(node.children);
    } else if (Array.isArray(node.children)) {
      for (const child of node.children) {
        if (typeof child === "string" || typeof child === "number") {
          parts.push(String(child));
        } else if (typeof child === "object" && child !== null && "type" in child) {
          parts.push(extractVNodeText([child as VNode]));
        }
      }
    }
  }
  return parts.join(" ").trim();
}
