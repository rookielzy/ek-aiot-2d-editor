import type { InjectionKey, Ref } from "vue";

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
  registerItem: (item: RegisteredCommandItem) => void;
  updateItem: (id: string, patch: Partial<Omit<RegisteredCommandItem, "id" | "order">>) => void;
  unregisterItem: (id: string) => void;
  hasVisibleItems: () => boolean;
  hasVisibleItemsInGroup: (groupId: string) => boolean;
  handleKeyDown: (event: KeyboardEvent) => void;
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
