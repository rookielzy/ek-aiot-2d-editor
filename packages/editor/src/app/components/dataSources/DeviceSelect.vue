<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import type { DataDeviceListItem } from "@ek-aiot/2d-editor-core";

const ROW_HEIGHT = 34;
const FALLBACK_VIEWPORT_HEIGHT = 256;
const OVERSCAN = 6;

const props = defineProps<{
  items: readonly DataDeviceListItem[];
  value: DataDeviceListItem | null;
  label: string;
  empty: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  select: [device: DataDeviceListItem];
}>();

const rootRef = ref<HTMLElement | null>(null);
const viewportRef = ref<HTMLElement | null>(null);
const listboxId = useId();

const search = ref("");
const open = ref(false);
const scrollTop = ref(0);
const viewportHeight = ref(FALLBACK_VIEWPORT_HEIGHT);
const highlightedIndex = ref(-1);

let resizeObserver: ResizeObserver | null = null;

const filtered = computed<readonly DataDeviceListItem[]>(() => {
  const query = search.value.trim().toLocaleLowerCase();
  if (!query) return props.items;
  return props.items.filter(
    (item) =>
      item.deviceName.toLocaleLowerCase().includes(query) ||
      item.deviceId.toLocaleLowerCase().includes(query),
  );
});

const totalHeight = computed(() => filtered.value.length * ROW_HEIGHT);

const visibleItems = computed(() => {
  const list = filtered.value;
  if (list.length === 0) return [];
  const start = Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight.value / ROW_HEIGHT);
  const end = Math.min(list.length, start + visibleCount + OVERSCAN * 2);
  const slice: Array<{ option: DataDeviceListItem; index: number }> = [];
  for (let index = start; index < end; index += 1) {
    slice.push({ option: list[index]!, index });
  }
  return slice;
});

const activeDescendantId = computed(() =>
  open.value && highlightedIndex.value >= 0 && highlightedIndex.value < filtered.value.length
    ? `${listboxId}-opt-${highlightedIndex.value}`
    : undefined,
);

function setScrollTop(nextScrollTop: number): void {
  scrollTop.value = nextScrollTop;
  if (viewportRef.value) {
    viewportRef.value.scrollTop = nextScrollTop;
  }
}

function scrollIndexIntoView(index: number): void {
  const itemTop = index * ROW_HEIGHT;
  const itemBottom = itemTop + ROW_HEIGHT;
  const viewTop = scrollTop.value;
  const viewBottom = viewTop + viewportHeight.value;
  let nextScrollTop = viewTop;
  if (itemTop < viewTop) {
    nextScrollTop = itemTop;
  } else if (itemBottom > viewBottom) {
    nextScrollTop = itemBottom - viewportHeight.value;
  }
  const maxScrollTop = Math.max(0, totalHeight.value - viewportHeight.value);
  nextScrollTop = Math.max(0, Math.min(maxScrollTop, nextScrollTop));
  setScrollTop(nextScrollTop);
}

function openPopup(): void {
  if (props.disabled || open.value) return;
  open.value = true;
  const selectedIndex = props.value
    ? filtered.value.findIndex((item) => item.deviceId === props.value!.deviceId)
    : -1;
  if (selectedIndex >= 0) {
    highlightedIndex.value = selectedIndex;
    scrollIndexIntoView(selectedIndex);
  } else {
    highlightedIndex.value = filtered.value.length > 0 ? 0 : -1;
    setScrollTop(0);
  }
}

function closePopup(): void {
  if (!open.value) return;
  open.value = false;
  search.value = "";
  highlightedIndex.value = -1;
  setScrollTop(0);
}

function handleDocumentOutsideEvent(event: Event): void {
  if (!open.value) return;
  const target = event.target;
  if (target instanceof Node && rootRef.value?.contains(target)) {
    return;
  }
  closePopup();
}

function removeOutsideListeners(): void {
  if (typeof document === "undefined") return;
  document.removeEventListener("pointerdown", handleDocumentOutsideEvent, true);
  document.removeEventListener("mousedown", handleDocumentOutsideEvent, true);
  document.removeEventListener("focusin", handleDocumentOutsideEvent, true);
}

watch(open, (isOpen) => {
  if (typeof document === "undefined") return;
  if (isOpen) {
    document.addEventListener("pointerdown", handleDocumentOutsideEvent, true);
    document.addEventListener("mousedown", handleDocumentOutsideEvent, true);
    document.addEventListener("focusin", handleDocumentOutsideEvent, true);
  } else {
    removeOutsideListeners();
  }
});

watch(search, () => {
  if (!open.value && search.value.length > 0) {
    open.value = true;
  }
  highlightedIndex.value = filtered.value.length > 0 ? 0 : -1;
  setScrollTop(0);
});

watch(viewportRef, (element) => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (!element) {
    viewportHeight.value = FALLBACK_VIEWPORT_HEIGHT;
    return;
  }
  const measure = () => {
    viewportHeight.value =
      element.clientHeight > 0 ? element.clientHeight : FALLBACK_VIEWPORT_HEIGHT;
  };
  measure();
  element.scrollTop = scrollTop.value;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(element);
  }
});

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) closePopup();
  },
);

onBeforeUnmount(() => {
  removeOutsideListeners();
  resizeObserver?.disconnect();
  resizeObserver = null;
});

function onScroll(event: Event): void {
  const target = event.target as HTMLElement | null;
  scrollTop.value = target?.scrollTop ?? 0;
}

function onInput(event: Event): void {
  search.value = (event.target as HTMLInputElement).value;
  if (!open.value) openPopup();
}

function selectDevice(device: DataDeviceListItem): void {
  if (props.disabled) return;
  closePopup();
  emit("select", device);
}

function onKeydown(event: KeyboardEvent): void {
  if (
    event.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  ) {
    return;
  }
  if (event.key === "Escape") {
    if (open.value) {
      event.preventDefault();
      event.stopPropagation();
      closePopup();
    }
    return;
  }
  const list = filtered.value;
  if (
    event.key === "ArrowDown" ||
    event.key === "ArrowUp" ||
    event.key === "Home" ||
    event.key === "End"
  ) {
    event.preventDefault();
    event.stopPropagation();
    if (!open.value) {
      openPopup();
    }
    if (list.length === 0) return;
    let nextIndex = highlightedIndex.value;
    if (event.key === "ArrowDown") {
      nextIndex = nextIndex < 0 ? 0 : Math.min(list.length - 1, nextIndex + 1);
    } else if (event.key === "ArrowUp") {
      nextIndex = nextIndex < 0 ? list.length - 1 : Math.max(0, nextIndex - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = list.length - 1;
    }
    highlightedIndex.value = nextIndex;
    scrollIndexIntoView(nextIndex);
    return;
  }
  if (event.key === "Tab" && open.value) {
    closePopup();
    return;
  }
  if (event.key === "Enter" && open.value) {
    const candidate =
      highlightedIndex.value >= 0 ? filtered.value[highlightedIndex.value] : filtered.value[0];
    if (candidate) {
      event.preventDefault();
      event.stopPropagation();
      selectDevice(candidate);
    }
  }
}
</script>

<template>
  <div ref="rootRef" class="ek-ds-device-select">
    <input
      type="text"
      class="ek-ds-input"
      role="combobox"
      :aria-label="label"
      :placeholder="value ? `${value.deviceName} (${value.deviceId})` : label"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="listboxId"
      aria-autocomplete="list"
      :aria-activedescendant="activeDescendantId"
      :disabled="disabled"
      :value="search"
      @focus="openPopup"
      @click="openPopup"
      @input="onInput"
      @keydown="onKeydown"
    />

    <div v-if="open" class="ek-ds-device-select-popup">
      <div v-if="filtered.length === 0" class="ek-ds-device-select-empty" role="status">
        {{ empty }}
      </div>
      <div
        v-else
        :id="listboxId"
        ref="viewportRef"
        role="listbox"
        :aria-label="label"
        class="ek-ds-device-select-scroll"
        @scroll="onScroll"
      >
        <div
          role="presentation"
          class="ek-ds-device-select-spacer"
          :style="{ height: `${totalHeight}px` }"
        >
          <div
            v-for="row in visibleItems"
            :id="`${listboxId}-opt-${row.index}`"
            :key="row.option.deviceId"
            role="option"
            class="ek-ds-device-select-option"
            :data-highlighted="highlightedIndex === row.index ? 'true' : undefined"
            :aria-selected="value?.deviceId === row.option.deviceId ? 'true' : 'false'"
            :aria-posinset="row.index + 1"
            :aria-setsize="filtered.length"
            :style="{ transform: `translateY(${row.index * ROW_HEIGHT}px)` }"
            @mousedown.prevent
            @mouseenter="highlightedIndex = row.index"
            @click="selectDevice(row.option)"
          >
            <span class="ek-ds-device-select-check" aria-hidden="true">
              {{ value?.deviceId === row.option.deviceId ? "✓" : "" }}
            </span>
            <span class="ek-ds-device-select-name">{{ row.option.deviceName }}</span>
            <small class="ek-ds-device-select-id">{{ row.option.deviceId }}</small>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
