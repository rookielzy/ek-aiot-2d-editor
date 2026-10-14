<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from "vue";
import {
  createDeviceCatalogSession,
  type CatalogDevice,
  type CatalogResolution,
} from "@ek-aiot/2d-editor-core";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";

const props = defineProps<{ deviceId: string; name: string; editable: boolean }>();
const emit = defineEmits<{ select: [item: CatalogDevice] }>();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.deviceBinding);
let session = createDeviceCatalogSession(runtime.bindingCatalog);
const state = shallowRef(session.getSnapshot());
let unsubscribe = session.subscribe(() => {
  state.value = session.getSnapshot();
});
const open = ref(false);
const query = ref("");
const active = ref(0);
const scroll = ref(0);
const resolution = shallowRef<CatalogResolution<CatalogDevice>>({ status: "unknown" });
const trigger = ref<HTMLButtonElement>();
const searchInput = ref<HTMLInputElement>();
const list = ref<HTMLDivElement>();
const id = useId();
let live = true;
let timer: ReturnType<typeof setTimeout> | undefined;
let resolver: AbortController | undefined;
const current = computed(() => state.value.search === query.value.trim());
const items = computed(() => (current.value ? state.value.items : []));
const start = computed(() => Math.max(0, Math.floor(scroll.value / 44) - 2));
const rows = computed(() => items.value.slice(start.value, start.value + 10));
function resolve() {
  resolver?.abort();
  resolver = new AbortController();
  const request = resolver;
  resolution.value = { status: "unknown" };
  if (props.deviceId)
    void session.resolve(props.deviceId, request.signal).then((result) => {
      if (!request.signal.aborted) resolution.value = result;
    });
}
watch(() => props.deviceId, resolve, { immediate: true, flush: "sync" });
watch(
  () => runtime.bindingCatalog,
  () => {
    clearTimeout(timer);
    resolver?.abort();
    unsubscribe();
    session.dispose();
    open.value = false;
    session = createDeviceCatalogSession(runtime.bindingCatalog);
    state.value = session.getSnapshot();
    unsubscribe = session.subscribe(() => {
      state.value = session.getSnapshot();
    });
    resolve();
  },
  { flush: "sync" },
);
watch(
  () => props.editable,
  (editable) => {
    if (!editable) close();
  },
  { flush: "sync" },
);
onBeforeUnmount(() => {
  live = false;
  clearTimeout(timer);
  resolver?.abort();
  unsubscribe();
  session.dispose();
});
function close() {
  clearTimeout(timer);
  session.cancel();
  open.value = false;
  trigger.value?.focus();
}
async function toggle() {
  if (open.value) {
    close();
    return;
  }
  open.value = true;
  query.value = "";
  active.value = 0;
  scroll.value = 0;
  void session.search("");
  await nextTick();
  searchInput.value?.focus();
}
function input(value: string) {
  query.value = value;
  active.value = 0;
  scroll.value = 0;
  if (list.value) list.value.scrollTop = 0;
  session.cancel();
  clearTimeout(timer);
  timer = setTimeout(() => {
    void session.search(value);
  }, 200);
}
function move(index: number) {
  active.value = Math.max(0, Math.min(index, items.value.length - 1));
  if (list.value) {
    const top = active.value * 44;
    if (top < list.value.scrollTop) list.value.scrollTop = top;
    else if (top + 44 > list.value.scrollTop + 220) list.value.scrollTop = top + 44 - 220;
    scroll.value = list.value.scrollTop;
  }
  if (active.value >= items.value.length - 2) void session.next();
}
function select(item: CatalogDevice) {
  if (!live || !props.editable || !current.value || !session.isCurrent(item)) return;
  emit("select", item);
  close();
}
function keydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    close();
  }
  if (event.key === "Tab") close();
}
function searchKey(event: KeyboardEvent) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    event.stopPropagation();
    move(active.value + (event.key === "ArrowDown" ? 1 : -1));
  }
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    const item = items.value[active.value];
    if (item) select(item);
  }
}
function onScroll(event: Event) {
  const element = event.target as HTMLElement;
  scroll.value = element.scrollTop;
  if (active.value * 44 < element.scrollTop || active.value * 44 >= element.scrollTop + 220)
    active.value = Math.floor(element.scrollTop / 44);
  if (element.scrollTop + element.clientHeight >= element.scrollHeight - 44) void session.next();
}
function refresh() {
  clearTimeout(timer);
  active.value = 0;
  scroll.value = 0;
  if (list.value) list.value.scrollTop = 0;
  void session.search(query.value, true);
  resolve();
}
</script>

<template>
  <div class="space-y-2">
    <button
      ref="trigger"
      type="button"
      :class="ui.input"
      :aria-label="msg.selectDevice"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="id"
      :disabled="!editable"
      @click="toggle"
    >
      {{ deviceId ? `${name || deviceId}${name ? ` · ${deviceId}` : ""}` : msg.selectDevice }}
    </button>
    <div v-if="deviceId" :class="ui.helperText" role="status">
      {{
        resolution.status === "found"
          ? msg.deviceFound
          : resolution.status === "missing"
            ? msg.deviceMissing
            : msg.deviceUnknown
      }}
    </div>
    <div v-if="open" class="space-y-2" @keydown="keydown">
      <input
        ref="searchInput"
        :class="ui.input"
        role="combobox"
        :aria-label="msg.searchDevices"
        :placeholder="msg.searchDevices"
        aria-expanded="true"
        :aria-controls="id"
        aria-autocomplete="list"
        :aria-activedescendant="items[active] ? `${id}-${active}` : undefined"
        :value="query"
        @input="input(($event.target as HTMLInputElement).value)"
        @keydown="searchKey"
      />
      <div v-if="!runtime.bindingCatalog" role="status" :class="ui.helperText">
        {{ msg.noCatalog }}
      </div>
      <template v-else>
        <div v-if="!current || state.status === 'loading'" role="status" :class="ui.helperText">
          {{ msg.loadingDevices }}
        </div>
        <div v-if="current && state.status === 'error'" role="alert" :class="ui.helperText">
          {{ msg.catalogError
          }}<button type="button" :class="ui.buttonSecondaryCompact" @click="session.retry()">
            {{ msg.retryCatalog }}
          </button>
        </div>
        <div
          v-if="current && state.status === 'ready' && !items.length"
          role="status"
          :class="ui.helperText"
        >
          {{ query.trim() ? msg.noMatches : msg.noCandidates }}
        </div>
        <div
          :id="id"
          ref="list"
          role="listbox"
          :aria-label="msg.selectDevice"
          class="relative max-h-[220px] overflow-y-auto"
          @scroll="onScroll"
        >
          <div class="relative" :style="{ height: `${items.length * 44}px` }">
            <div
              v-for="(item, offset) in rows"
              :id="`${id}-${start + offset}`"
              :key="item.deviceId"
              role="option"
              :aria-selected="item.deviceId === deviceId"
              :aria-posinset="start + offset + 1"
              :aria-setsize="items.length"
              class="absolute w-full h-11 cursor-pointer truncate rounded px-2 text-sm hover:bg-[var(--ek-accent-soft)]"
              :class="
                active === start + offset
                  ? 'bg-[var(--ek-accent-soft)] ring-1 ring-inset ring-[var(--ek-accent)]'
                  : ''
              "
              :style="{ top: `${(start + offset) * 44}px` }"
              @mousedown.prevent
              @click="select(item)"
            >
              <div class="truncate">{{ item.name || item.deviceId }}</div>
              <div v-if="item.name" class="truncate" :class="ui.helperText">
                {{ item.deviceId }}
              </div>
            </div>
          </div>
        </div>
        <div v-if="state.status === 'loading-more'" role="status" :class="ui.helperText">
          {{ msg.loadingMore }}
        </div>
        <button
          v-if="state.nextCursor"
          type="button"
          :class="ui.buttonSecondaryCompact"
          :disabled="state.status === 'loading-more' || !current"
          @click="session.next()"
        >
          {{ msg.moreDevices }}
        </button>
        <button type="button" :class="ui.buttonSecondaryCompact" @click="refresh">
          {{ msg.refreshCatalog }}
        </button>
      </template>
      <button type="button" :class="ui.buttonSecondaryCompact" @click="close">
        {{ msg.closeCatalog }}
      </button>
    </div>
  </div>
</template>
