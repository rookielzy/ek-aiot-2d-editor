<script setup lang="ts">
import { computed, onMounted, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from "vue";
import {
  createBindingCatalogPickerSession,
  projectCatalogResolution,
  type CatalogPickerItem,
  type CatalogResolution,
  type DeviceRealtimeCatalogProperty,
} from "@ek-aiot/2d-editor-core";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";

type PickerRowItem = CatalogPickerItem & {
  readonly realtime?: boolean;
  readonly valueType?: DeviceRealtimeCatalogProperty["valueType"];
  readonly enumSummary?: string;
};

const props = defineProps<{
  selectedId: string;
  name: string;
  editable: boolean;
  propertyDeviceId?: string;
  label?: string;
  autoOpen?: boolean;
  realtimeProperties?: readonly DeviceRealtimeCatalogProperty[];
  hasRealtimeSource?: boolean;
  realtimeLoading?: boolean;
  realtimeError?: string | null;
  realtimeNotice?: string | null;
}>();

const emit = defineEmits<{
  select: [item: CatalogPickerItem];
  open: [];
  refresh: [];
}>();

const runtime = useEditorUiRuntime();
const msg = computed(() => {
  if (props.propertyDeviceId === undefined) return runtime.messages.deviceBinding;
  const property = runtime.messages.dataBindings;
  return {
    ...runtime.messages.deviceBinding,
    ...property,
    selectDevice: property.selectProperty,
    searchDevices: property.searchProperties,
    loadingDevices: property.loadingProperties,
    moreDevices: property.moreProperties,
    deviceFound: property.propertyFound,
    deviceMissing: property.propertyMissing,
    deviceUnknown: property.propertyUnknown,
  };
});
const dsMessages = computed(() => runtime.messages.dataSources);

let session = createBindingCatalogPickerSession(
  runtime.bindingCatalog,
  props.propertyDeviceId,
  runtime.observedBindingIndex,
);
const state = shallowRef(session.getSnapshot());
const hasCatalogQuery = shallowRef(session.hasQuery);
const observedCount = shallowRef(session.observedCount());
let unsubscribe = session.subscribe(() => {
  state.value = session.getSnapshot();
});
const open = ref(false);
const query = ref("");
const active = ref(0);
const scroll = ref(0);
const resolution = shallowRef<CatalogResolution<CatalogPickerItem>>({ status: "unknown" });
const trigger = ref<HTMLButtonElement>();
const searchInput = ref<HTMLInputElement>();
const list = ref<HTMLDivElement>();
const id = useId();
let live = true;
let timer: ReturnType<typeof setTimeout> | undefined;
let resolver: AbortController | undefined;

onMounted(() => {
  if (props.autoOpen && props.editable) void toggle();
});

const hasAnySource = computed(() => Boolean(props.hasRealtimeSource || hasCatalogQuery.value));
const current = computed(() => !hasCatalogQuery.value || state.value.search === query.value.trim());

const filteredRealtimeItems = computed<PickerRowItem[]>(() => {
  const source = props.realtimeProperties ?? [];
  if (source.length === 0) return [];
  const trimmed = query.value.trim().toLocaleLowerCase();
  const matched = trimmed
    ? source.filter(
        (item) =>
          item.propertyId.toLocaleLowerCase().includes(trimmed) ||
          (item.name?.toLocaleLowerCase().includes(trimmed) ?? false) ||
          (item.unit?.toLocaleLowerCase().includes(trimmed) ?? false) ||
          item.valueType.toLocaleLowerCase().includes(trimmed),
      )
    : source;
  return matched.map((item) => ({
    id: item.propertyId,
    name: item.name,
    unit: item.unit,
    source: "catalog",
    realtime: true,
    valueType: item.valueType,
    enumSummary:
      item.enumEntries.length > 0
        ? item.enumEntries.map((entry) => `${entry.value}=${entry.desc}`).join(", ")
        : undefined,
  }));
});

const items = computed<readonly PickerRowItem[]>(() => {
  const leading = filteredRealtimeItems.value;
  const catalogItems = current.value && hasCatalogQuery.value ? state.value.items : [];
  if (leading.length === 0) return catalogItems;
  if (catalogItems.length === 0) return leading;
  const seen = new Set(leading.map((item) => item.id));
  return [...leading, ...catalogItems.filter((item) => !seen.has(item.id))];
});

const effectiveResolution = computed<CatalogResolution<CatalogPickerItem>>(() => {
  if (props.selectedId && props.realtimeProperties?.length) {
    const matched = props.realtimeProperties.find((item) => item.propertyId === props.selectedId);
    if (matched) {
      return {
        status: "found",
        item: {
          id: matched.propertyId,
          name: matched.name,
          unit: matched.unit,
          source: "catalog",
        },
      };
    }
  }
  return resolution.value;
});

const start = computed(() => Math.max(0, Math.floor(scroll.value / 44) - 2));
const rows = computed(() => items.value.slice(start.value, start.value + 10));

function resolve() {
  resolver?.abort();
  resolver = new AbortController();
  const request = resolver;
  resolution.value = { status: "unknown" };
  if (!props.selectedId) return;
  const validation = props.propertyDeviceId === undefined ? undefined : runtime.bindingValidation;
  const pending = validation
    ? validation
        .resolve({ deviceId: props.propertyDeviceId!, propertyId: props.selectedId })
        .then(projectCatalogResolution)
    : session.resolve(props.selectedId, request.signal);
  void pending.then((result) => {
    if (!request.signal.aborted) resolution.value = result;
  });
}

watch(() => props.selectedId, resolve, { immediate: true, flush: "sync" });
watch(
  () => [runtime.bindingCatalog, props.propertyDeviceId, runtime.observedBindingIndex],
  () => {
    clearTimeout(timer);
    resolver?.abort();
    unsubscribe();
    session.dispose();
    open.value = false;
    session = createBindingCatalogPickerSession(
      runtime.bindingCatalog,
      props.propertyDeviceId,
      runtime.observedBindingIndex,
    );
    hasCatalogQuery.value = session.hasQuery;
    observedCount.value = session.observedCount();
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
  emit("open");
  if (hasCatalogQuery.value) {
    void session.search("");
  }
  resolve();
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
  if (hasCatalogQuery.value) {
    timer = setTimeout(() => {
      void session.search(value);
    }, 200);
  }
}

function move(index: number) {
  active.value = Math.max(0, Math.min(index, items.value.length - 1));
  if (list.value) {
    const top = active.value * 44;
    if (top < list.value.scrollTop) list.value.scrollTop = top;
    else if (top + 44 > list.value.scrollTop + 220) list.value.scrollTop = top + 44 - 220;
    scroll.value = list.value.scrollTop;
  }
  if (hasCatalogQuery.value && active.value >= items.value.length - 2) void session.next();
}

function select(item: PickerRowItem) {
  if (!live || !props.editable) return;
  if (!item.realtime && (!current.value || !session.isCurrent(item))) return;
  emit("select", { id: item.id, name: item.name, unit: item.unit, source: item.source });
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
  if (
    hasCatalogQuery.value &&
    element.scrollTop + element.clientHeight >= element.scrollHeight - 44
  )
    void session.next();
}

function refresh() {
  clearTimeout(timer);
  active.value = 0;
  scroll.value = 0;
  if (list.value) list.value.scrollTop = 0;
  emit("refresh");
  if (props.propertyDeviceId !== undefined)
    runtime.bindingValidation?.invalidate(props.propertyDeviceId);
  if (hasCatalogQuery.value) {
    void session.search(query.value, true);
  }
  resolve();
}
</script>

<template>
  <div class="space-y-2">
    <button
      ref="trigger"
      type="button"
      :class="ui.input"
      :aria-label="label || msg.selectDevice"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="id"
      :disabled="!editable"
      @click="toggle"
    >
      {{
        selectedId
          ? `${name || selectedId}${name ? ` · ${selectedId}` : ""}`
          : label || msg.selectDevice
      }}
    </button>
    <div v-if="selectedId" :class="ui.helperText" role="status">
      {{
        effectiveResolution.status === "found"
          ? msg.deviceFound
          : effectiveResolution.status === "missing"
            ? msg.deviceMissing
            : msg.deviceUnknown
      }}
    </div>
    <div v-if="realtimeNotice" :class="ui.helperText" role="status" data-realtime-notice>
      {{ realtimeNotice }}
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
      <div v-if="!hasAnySource" role="status" :class="ui.helperText">
        {{ msg.noCatalog }}
      </div>
      <template v-else>
        <div
          v-if="realtimeLoading || (hasCatalogQuery && (!current || state.status === 'loading'))"
          role="status"
          :class="ui.helperText"
        >
          {{ realtimeLoading ? dsMessages.realtimeFieldsLoading : msg.loadingDevices }}
        </div>
        <div v-if="realtimeError" role="alert" :class="ui.helperText" data-realtime-error>
          {{ realtimeError }}
          <button type="button" :class="ui.buttonSecondaryCompact" @click="refresh">
            {{ dsMessages.bindingDeviceRetry }}
          </button>
        </div>
        <div
          v-if="hasCatalogQuery && current && state.status === 'error'"
          role="alert"
          :class="ui.helperText"
        >
          {{ msg.catalogError
          }}<button type="button" :class="ui.buttonSecondaryCompact" @click="session.retry()">
            {{ msg.retryCatalog }}
          </button>
        </div>
        <div
          v-if="
            !realtimeLoading &&
            (!hasCatalogQuery || (current && state.status === 'ready')) &&
            !items.length
          "
          role="status"
          :class="ui.helperText"
        >
          {{ query.trim() ? msg.noMatches : msg.noCandidates }}
        </div>
        <div
          v-if="
            !realtimeLoading &&
            hasCatalogQuery &&
            current &&
            state.status === 'ready' &&
            !items.length &&
            !query.trim()
          "
          role="status"
          :class="ui.helperText"
          data-no-candidates-hint
        >
          {{ msg.noCandidatesHint }}
        </div>
        <div
          v-if="hasCatalogQuery && current && observedCount > 0"
          role="status"
          :class="ui.helperText"
          data-observed-notice
        >
          {{ msg.observedIncomplete }}
        </div>
        <div
          :id="id"
          ref="list"
          role="listbox"
          :aria-label="label || msg.selectDevice"
          class="relative max-h-[220px] overflow-y-auto"
          @scroll="onScroll"
        >
          <div class="relative" :style="{ height: `${items.length * 44}px` }">
            <div
              v-for="(item, offset) in rows"
              :id="`${id}-${start + offset}`"
              :key="item.id"
              role="option"
              :aria-selected="item.id === selectedId"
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
              <div class="flex items-center justify-between gap-1">
                <span class="truncate">{{ item.name || item.id }}</span>
                <span
                  v-if="item.realtime"
                  class="shrink-0 text-[10px] text-[var(--ek-accent)]"
                  data-realtime-badge
                >
                  {{ dsMessages.realtimeFieldsBadge }}
                </span>
              </div>
              <div
                v-if="item.name || item.unit || item.valueType"
                class="truncate"
                :class="ui.helperText"
              >
                {{
                  [item.id, item.unit, item.valueType, item.enumSummary]
                    .filter((part) => Boolean(part))
                    .join(" · ")
                }}
              </div>
              <div
                v-if="item.source === 'observed'"
                class="truncate"
                :class="ui.helperText"
                data-observed-badge
              >
                {{ msg.observedBadge }}
              </div>
            </div>
          </div>
        </div>
        <div
          v-if="hasCatalogQuery && state.status === 'loading-more'"
          role="status"
          :class="ui.helperText"
        >
          {{ msg.loadingMore }}
        </div>
        <button
          v-if="hasCatalogQuery && state.nextCursor"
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
