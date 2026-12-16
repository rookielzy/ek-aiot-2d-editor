<script setup lang="ts">
import {
  createEditorStore,
  EditorLayout,
  EditorLocale,
  EditorMode,
  EditorShell,
  EditorThemeMode,
  MaterialCategory,
  MaterialMergeStrategy,
  type BindingRuntimeValue,
  type BindingValues,
  type ConnectionPortCatalog,
  type EditorLayoutType,
  type EditorStore,
  type EditorLocaleType,
  type MaterialItem,
  type MaterialMergeStrategyType,
  type EditorModeType,
  type EditorThemeModeType,
} from "@ek-aiot/2d-editor";
import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";
import pdfWorkerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";

import {
  PLAYGROUND_CREDENTIAL_SECRETS,
  PLAYGROUND_DATA_CREDENTIALS,
  createFetchDataRequestExecutor,
  resolveLocalDataSourceBaseUrl,
} from "./dataSourceExecutor";
import { createHttpAgentConfig } from "./httpAgentTransport";
import {
  TOPOLOGY_FIXTURE_OPTIONS,
  createProcessTopologyMaterials,
  createTopologyFixtureDocument,
  type TopologyFixtureId,
} from "./topologyFixtures";

import { createPlaygroundAgentConfig } from "../../shared/fakeAgent";
import {
  createCatalogDemoStats,
  createDemoBindingCatalog,
  type CatalogDemoFailure,
  type CatalogDemoMode,
} from "../../shared/bindingCatalogDemo";
import {
  CAD_A0_ROTATED_PDF_SAMPLE,
  CAD_A3_LANDSCAPE_PDF_SAMPLE,
  SAMPLE_FLOORPLAN_FILE_NAME,
  SAMPLE_FLOORPLAN_PDF_URL,
  createBrokenUnderlayDocument,
  createDemoUnderlayHostStorage,
  createSampleFloorplanDocument,
  dispatchDemoUnderlayPdfFile,
  type UnderlayDemoStorageMode,
  type UnderlayPdfSample,
} from "../../shared/underlayDemo";

/** "auto" keeps each mode's deterministic default; the rest override the emulated service policy. */
type CatalogDelayControl = "auto" | "0" | "150" | "800";
type CatalogFailureControl = "auto" | CatalogDemoFailure;

const catalogMode = ref<CatalogDemoMode>("static");
const catalogDelay = ref<CatalogDelayControl>("auto");
const catalogFailure = ref<CatalogFailureControl>("auto");
// Stable across catalog re-creation so the counters describe the whole acceptance session.
const catalogStats = reactive(createCatalogDemoStats());
const bindingCatalog = computed(() =>
  createDemoBindingCatalog(catalogMode.value, {
    delayMs: catalogDelay.value === "auto" ? undefined : Number(catalogDelay.value),
    failure: catalogFailure.value === "auto" ? undefined : catalogFailure.value,
    stats: catalogStats,
  }),
);

type LayoutControlValue = "auto" | EditorLayoutType;
type MaterialsPreset = "builtin-only" | "brand-complete" | "brand-missing" | "process-topology";

const mode = ref<EditorModeType>(EditorMode.EDIT);
const theme = ref<EditorThemeModeType>(EditorThemeMode.SYSTEM);
const locale = ref<EditorLocaleType>(EditorLocale.ZH_CN);
const hotkeys = ref(true);
const layoutSelect = ref<LayoutControlValue>("auto");
const bindingValuesEnabled = ref(true);
const multiInstance = ref(false);
const controlsDrawerOpen = ref(false);
const materialStrategy = ref<MaterialMergeStrategyType>(MaterialMergeStrategy.APPEND);
const materialsPreset = ref<MaterialsPreset>("builtin-only");
const topologyFixtureId = ref<TopologyFixtureId>("pump-tank");
const underlayStorageMode = ref<UnderlayDemoStorageMode>("data-url");
const underlayRenderer = createPdfUnderlayRenderer({ workerSrc: pdfWorkerSrc });
const demoUnderlayStorage = createDemoUnderlayHostStorage();
const uploadUnderlay = computed(() =>
  underlayStorageMode.value === "host-upload" ? demoUnderlayStorage.uploadUnderlay : null,
);
const resolveUnderlaySrc = computed(() =>
  underlayStorageMode.value === "host-upload" ? demoUnderlayStorage.resolveUnderlaySrc : null,
);
const tempInInput = ref("12.3");
const tempOutInput = ref("7.1");
const emptyBindingValues: BindingValues = {};
const mainStoreId = "playground-main";
const leftStoreId = "playground-a";
const rightStoreId = "playground-b";
const agentServerUrl = import.meta.env.VITE_AGENT_SERVER_URL?.trim();
const createAgentConfig = agentServerUrl
  ? (documentRef: string) => createHttpAgentConfig(documentRef, agentServerUrl)
  : createPlaygroundAgentConfig;
const mainAgentConfig = createAgentConfig("playground-document-main");
const leftAgentConfig = createAgentConfig("playground-document-a");
const rightAgentConfig = createAgentConfig("playground-document-b");
const playgroundActionButtonClass =
  "min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 transition hover:border-slate-400 hover:bg-slate-50";
const playgroundInputClass =
  "min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const connectionPortCatalog = {
  categories: [{ id: "process-piping", label: "工艺管道" }],
  media: [
    { id: "water", label: "水" },
    { id: "steam", label: "蒸汽" },
  ],
} satisfies ConnectionPortCatalog;
const mainEditorStore = createEditorStore(mainStoreId)();
const leftEditorStore = createEditorStore(leftStoreId)();
const rightEditorStore = createEditorStore(rightStoreId)();

function openControlsDrawer(): void {
  controlsDrawerOpen.value = true;
}

function closeControlsDrawer(): void {
  controlsDrawerOpen.value = false;
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") closeControlsDrawer();
}

onMounted(() => {
  window.addEventListener("keydown", handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleGlobalKeydown);
});

function createSvgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const brandPumpSvg = createSvgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120">
    <rect width="160" height="120" rx="20" fill="#f8fafc"/>
    <rect x="22" y="34" width="76" height="52" rx="14" fill="#0f172a"/>
    <circle cx="60" cy="60" r="18" fill="#f97316"/>
    <circle cx="60" cy="60" r="8" fill="#fff7ed"/>
    <rect x="98" y="46" width="34" height="28" rx="10" fill="#f97316"/>
    <rect x="128" y="52" width="20" height="16" rx="7" fill="#0f172a"/>
    <path d="M12 60h20M148 60h-12" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>
    <path d="M42 26c14-10 36-10 50 0" fill="none" stroke="#38bdf8" stroke-width="8" stroke-linecap="round"/>
  </svg>
`);

const brandCompleteMaterials: MaterialItem[] = [
  {
    type: "brand_pump",
    name: "Brand Pump",
    category: MaterialCategory.HVAC,
    thumbnail: brandPumpSvg,
    defaultVisual: {
      width: 160,
      height: 120,
      renderType: "svg",
      src: brandPumpSvg,
    },
  },
];

function parseDemoBindingValue(rawValue: string): BindingRuntimeValue {
  const trimmed = rawValue.trim();
  if (trimmed === "null") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  const numberValue = Number(trimmed);
  if (trimmed.length > 0 && Number.isFinite(numberValue)) return numberValue;

  return rawValue;
}

function addDemoNode(store: EditorStore): void {
  const result = store.addNodeFromMaterial({
    materialType: "rect",
    dropWorld: { x: 160, y: 120 },
  });
  if (result.status !== "changed") return;
}

function addDemoNodeToMainStore(): void {
  addDemoNode(mainEditorStore);
}

const dataRequestExecutor = createFetchDataRequestExecutor({
  credentials: PLAYGROUND_CREDENTIAL_SECRETS,
});
const dataCredentials = ref([...PLAYGROUND_DATA_CREDENTIALS]);
const dataAuthRevision = ref(0);

function bumpDataAuthRevision(): void {
  dataAuthRevision.value += 1;
}

function addDemoDataSourceToMainStore(): void {
  const baseUrl = resolveLocalDataSourceBaseUrl();
  const existing = Object.values(mainEditorStore.dataSources.connections).find(
    (connection) => connection.name === "Local IoT Mock",
  );

  let connectionId = existing?.id;
  if (existing) {
    mainEditorStore.updateDataConnection({
      connectionId: existing.id,
      connection: {
        name: existing.name,
        baseUrl,
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000,
      },
    });
  } else {
    const result = mainEditorStore.createDataConnection({
      connection: {
        name: "Local IoT Mock",
        baseUrl,
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000,
      },
    });
    connectionId = result.status === "changed" ? result.output?.connectionId : undefined;
  }

  if (!connectionId) return;

  mainEditorStore.saveDataDeviceEndpoint({
    connectionId,
    kind: "deviceList",
    request: {
      method: "GET",
      readOnly: true,
      path: "/api/devices",
      parameters: [],
    },
  });
  mainEditorStore.saveDataDeviceEndpoint({
    connectionId,
    kind: "deviceRealtime",
    request: {
      method: "GET",
      readOnly: true,
      path: "/api/devices/realtime",
      parameters: [],
    },
  });
}

function loadTopologyFixture(): void {
  mode.value = EditorMode.EDIT;
  multiInstance.value = false;
  materialStrategy.value = MaterialMergeStrategy.APPEND;
  materialsPreset.value = "process-topology";
  mainEditorStore.resetDocument(
    createTopologyFixtureDocument(topologyFixtureId.value),
    `playground-topology-fixture:${topologyFixtureId.value}`,
    "replace",
  );
}

function loadSampleFloorplanFixture(): void {
  mode.value = EditorMode.EDIT;
  multiInstance.value = false;
  materialStrategy.value = MaterialMergeStrategy.APPEND;
  materialsPreset.value = "builtin-only";
  mainEditorStore.resetDocument(
    createSampleFloorplanDocument({
      deviceId: "DEMO_1",
      deviceName: "1# 冷水主机",
      tempInPropertyId: "temp_in",
      tempOutPropertyId: "temp_out",
    }),
    "playground-sample-floorplan",
    "replace",
  );
}

function loadBrokenUnderlayFixture(): void {
  mode.value = EditorMode.EDIT;
  multiInstance.value = false;
  controlsDrawerOpen.value = false;
  mainEditorStore.resetDocument(
    createBrokenUnderlayDocument({
      deviceId: "DEMO_1",
      deviceName: "1# 冷水主机",
    }),
    "playground-broken-underlay",
    "replace",
  );
}

async function importAcceptanceCadPdf(sample: UnderlayPdfSample): Promise<void> {
  mode.value = EditorMode.EDIT;
  multiInstance.value = false;
  controlsDrawerOpen.value = false;
  await dispatchDemoUnderlayPdfFile(sample);
}

function addDemoNodeToLeftStore(): void {
  addDemoNode(leftEditorStore);
}

function addDemoNodeToRightStore(): void {
  addDemoNode(rightEditorStore);
}

const bindingValues = computed<BindingValues>(() => {
  if (!bindingValuesEnabled.value) return emptyBindingValues;

  return {
    "DEMO_1:temp_in": parseDemoBindingValue(tempInInput.value),
    "DEMO_1:temp_out": parseDemoBindingValue(tempOutInput.value),
    // Observed-only identity: not in the demo catalog, so it shows up as an unverified candidate.
    "FIELD_01:pressure": 42,
  };
});

const runtimeMaterials = computed<MaterialItem[]>(() => {
  if (materialsPreset.value === "brand-complete") return brandCompleteMaterials;
  if (materialsPreset.value === "process-topology") return createProcessTopologyMaterials();
  return [];
});

const layout = computed<EditorLayoutType | null>(() => {
  return layoutSelect.value === "auto" ? null : layoutSelect.value;
});

const resolvedLayoutPreview = computed<EditorLayoutType>(() => {
  if (layout.value) return layout.value;
  return mode.value === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});

const behaviorHints = computed<string[]>(() => {
  const hints: string[] = [];

  if (mode.value === EditorMode.EDIT) {
    hints.push("编辑态；物料拖拽、属性编辑、写型快捷键可用");
  } else if (mode.value === EditorMode.PREVIEW) {
    hints.push("预览态；只读，不产生 store 写入");
    hints.push("保留 pan / zoom / export PNG");
  } else {
    hints.push("展示态；只读，不显示 selection UI");
    hints.push("layout=auto 时默认解析为 canvas-only");
  }

  hints.push(
    resolvedLayoutPreview.value === EditorLayout.CANVAS_ONLY
      ? "当前结构：toolbar + canvas"
      : "当前结构：toolbar + material + canvas + sidebar",
  );

  hints.push(
    theme.value === EditorThemeMode.SYSTEM
      ? "theme=system；EditorShell 将跟随浏览器 prefers-color-scheme"
      : `theme=${theme.value}；只影响 editor chrome 与 canvas 辅助 UI`,
  );

  hints.push(
    locale.value === EditorLocale.ZH_CN
      ? "locale=zh-CN；toolbar、sidebar、builtin materials 名称与默认命名使用中文"
      : "locale=en-US；toolbar、sidebar、builtin materials 名称与默认命名使用英文",
  );

  hints.push(hotkeys.value ? "hotkeys=true；仅 edit 生效" : "hotkeys=false；写型全局快捷键关闭");

  if (resolvedLayoutPreview.value === EditorLayout.CANVAS_ONLY) {
    hints.push("想更明显观察 locale 效果，建议切回 full 查看 toolbar、物料区与右侧栏文案");
  }

  if (bindingValuesEnabled.value) {
    hints.push(
      "bindingValues=true；通过抽屉里的 demo 按钮创建首个节点后，display 下会吃 `DEMO_1:*` 实时值",
    );
    hints.push(
      "观测候选：`FIELD_01:pressure` 不在目录中，设备/测点候选里会以“数据源观测”标注，且提示列表可能不完整",
    );
  } else {
    hints.push("bindingValues=false；display 下仍回退 `--`");
    hints.push("观测候选：无宿主值且目录为空时可观察“完全无候选”提示");
  }

  if (catalogMode.value === "validation") {
    hints.push(
      "切换设备验证：加载“切换设备绑定验证”fixture，把设备改成 `SWITCH_1`，可见 `temp_in` 目录已确认、`temp_out` 需重新选择、`alarm` 未验证；自定义名称/单位/布局与规则配置保持不变",
    );
  }

  if (catalogMode.value === "remote" || catalogMode.value === "failure") {
    hints.push(
      "远程目录：用“远程延迟（模拟）”“目录错误”切换模拟延迟与失败重试；本抽屉里的“设备请求 / 测点请求 / 模拟远程等待”统计显示请求量受页大小与操作范围约束，不会为了本地过滤下载全部目录",
    );
  }

  if (multiInstance.value) {
    hints.push(
      `multi-instance=true；左右实例使用 \`${leftStoreId}\` / \`${rightStoreId}\` 独立 store`,
    );
    hints.push("multi-instance=true；`Add demo node A / B` 只会写入对应实例的 store");
  } else {
    hints.push(`single-instance=true；当前实例 store-id = \`${mainStoreId}\``);
  }

  hints.push(
    materialStrategy.value === MaterialMergeStrategy.REPLACE
      ? "materials=replace；左侧物料与节点渲染仅使用宿主 runtime materials"
      : "materials=append；内置物料保留，宿主 runtime materials 追加/覆盖",
  );

  if (materialsPreset.value === "builtin-only") {
    hints.push("materialsPreset=builtin-only；runtime materials 为空");
  } else if (materialsPreset.value === "brand-complete") {
    hints.push("materialsPreset=brand-complete；提供 `brand_pump` 自定义 svg 物料");
    hints.push("演示步骤：切到 replace，拖入 `Brand Pump`，再把 preset 改成 brand-missing");
  } else if (materialsPreset.value === "brand-missing") {
    hints.push(
      "materialsPreset=brand-missing；runtime materials 为空，用于复现 missing material warning",
    );
    hints.push("若画布已有 `brand_pump` 节点，此时应出现 Canvas 告警占位与右侧 warning");
  } else {
    hints.push(
      `materialsPreset=process-topology；fixture=${topologyFixtureId.value}；仅启用 process-piping`,
    );
  }

  return hints;
});
</script>

<template>
  <div class="relative flex h-screen w-screen flex-col bg-slate-100">
    <button
      v-if="!controlsDrawerOpen"
      type="button"
      class="fixed bottom-4 left-4 z-30 min-h-11 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 shadow-lg transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      aria-controls="playground-controls-drawer"
      :aria-expanded="controlsDrawerOpen"
      @click="openControlsDrawer"
    >
      Playground 控制
    </button>

    <Transition
      enter-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="controlsDrawerOpen"
        class="fixed inset-0 z-40 bg-slate-950/35"
        aria-hidden="true"
        @click="closeControlsDrawer"
      />
    </Transition>

    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-x-full"
      enter-to-class="translate-x-0"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-x-0"
      leave-to-class="translate-x-full"
    >
      <aside
        v-if="controlsDrawerOpen"
        id="playground-controls-drawer"
        class="fixed inset-y-0 right-0 z-50 flex w-full max-w-[calc(100vw-1rem)] flex-col border-l border-slate-200 bg-white shadow-2xl sm:max-w-[44rem]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="playground-controls-title"
      >
        <header
          class="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-5"
        >
          <div>
            <h2 id="playground-controls-title" class="text-sm font-semibold text-slate-950">
              Playground 控制
            </h2>
            <p class="mt-1 text-xs text-slate-500">EditorShell props、演示数据与行为说明</p>
          </div>
          <button
            type="button"
            class="min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            @click="closeControlsDrawer"
          >
            关闭
          </button>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <div class="flex flex-col gap-5">
            <div class="grid grid-cols-1 gap-4 border-b border-slate-200 pb-5">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">设备目录</div>
                  <select v-model="catalogMode" :class="playgroundInputClass">
                    <option value="static">静态完整目录</option>
                    <option value="remote">远程分页 · 100,000 设备</option>
                    <option value="failure">远程首次失败（可重试）</option>
                    <option value="validation">切换设备验证（存在 / 缺失 / 未验证）</option>
                    <option value="none">无目录</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">远程延迟（模拟）</div>
                  <select v-model="catalogDelay" :class="playgroundInputClass">
                    <option value="auto">auto（默认 150ms）</option>
                    <option value="0">0ms（本地即时）</option>
                    <option value="150">150ms</option>
                    <option value="800">800ms（慢速网络）</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">目录错误</div>
                  <select v-model="catalogFailure" :class="playgroundInputClass">
                    <option value="auto">auto（failure 模式首次失败）</option>
                    <option value="none">不注入错误</option>
                    <option value="first">首次请求失败（可重试）</option>
                    <option value="always">每次请求都失败</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">mode</div>
                  <select v-model="mode" aria-label="mode" :class="playgroundInputClass">
                    <option :value="EditorMode.EDIT">edit</option>
                    <option :value="EditorMode.PREVIEW">preview</option>
                    <option :value="EditorMode.DISPLAY">display</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">layout</div>
                  <select v-model="layoutSelect" :class="playgroundInputClass">
                    <option value="auto">auto</option>
                    <option :value="EditorLayout.FULL">full</option>
                    <option :value="EditorLayout.CANVAS_ONLY">canvas-only</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">materialMergeStrategy</div>
                  <select v-model="materialStrategy" :class="playgroundInputClass">
                    <option :value="MaterialMergeStrategy.APPEND">append</option>
                    <option :value="MaterialMergeStrategy.REPLACE">replace</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">theme</div>
                  <select v-model="theme" :class="playgroundInputClass">
                    <option :value="EditorThemeMode.SYSTEM">system</option>
                    <option :value="EditorThemeMode.LIGHT">light</option>
                    <option :value="EditorThemeMode.DARK">dark</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">locale</div>
                  <select v-model="locale" :class="playgroundInputClass">
                    <option :value="EditorLocale.ZH_CN">zh-CN</option>
                    <option :value="EditorLocale.EN_US">en-US</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">materialsPreset</div>
                  <select v-model="materialsPreset" :class="playgroundInputClass">
                    <option value="builtin-only">builtin-only</option>
                    <option value="brand-complete">brand-complete</option>
                    <option value="brand-missing">brand-missing</option>
                    <option value="process-topology">process-topology</option>
                  </select>
                </label>

                <label class="block text-xs font-medium text-slate-700">
                  <div class="mb-1">底图存储模式</div>
                  <select
                    v-model="underlayStorageMode"
                    data-testid="underlay-storage-mode"
                    :class="playgroundInputClass"
                  >
                    <option value="data-url">内嵌 dataURL（无 uploadUnderlay）</option>
                    <option value="host-upload">模拟宿主上传（uploadUnderlay + resolve）</option>
                  </select>
                </label>

                <label
                  class="flex min-h-11 items-center gap-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <input v-model="hotkeys" class="h-4 w-4" type="checkbox" />
                  <span>hotkeys</span>
                </label>

                <label
                  class="flex min-h-11 items-center gap-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <input v-model="bindingValuesEnabled" class="h-4 w-4" type="checkbox" />
                  <span>bindingValues</span>
                </label>

                <label
                  class="flex min-h-11 items-center gap-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <input v-model="multiInstance" class="h-4 w-4" type="checkbox" />
                  <span>multi-instance</span>
                </label>
              </div>

              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">resolvedLayout：</span>
                  <span>{{ resolvedLayoutPreview }}</span>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">layout prop：</span>
                  <span>{{ layout ?? "null(auto)" }}</span>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">theme：</span>
                  <span>{{ theme }}</span>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">locale：</span>
                  <span>{{ locale }}</span>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">设备请求：</span>
                  <span data-catalog-stats="device">
                    {{ catalogStats.deviceRequests }} 次 / {{ catalogStats.devicePages }} 页 /
                    {{ catalogStats.deviceItems }} 项
                  </span>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">测点请求：</span>
                  <span data-catalog-stats="property">
                    {{ catalogStats.propertyRequests }} 次 / {{ catalogStats.propertyPages }} 页 /
                    {{ catalogStats.propertyItems }} 项
                  </span>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span class="font-medium text-slate-800">模拟远程等待 / 错误：</span>
                  <span data-catalog-stats="remote">
                    {{ catalogStats.emulatedWaitMs }}ms / {{ catalogStats.errors }} 次
                  </span>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-2 text-xs text-slate-600 lg:grid-cols-2">
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `auto` = 不传 `layout`
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `display + auto` 预期 = `canvas-only`
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `canvas-only` 当前口径 = toolbar + canvas
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `hotkeys` 仅 `edit` 生效
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `theme` 仅影响 editor chrome / canvas 辅助 UI；不自动改图纸颜色
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `locale` 会影响 toolbar / sidebar / builtin materials / 默认命名
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `system` 主题由浏览器 `prefers-color-scheme` 决定
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                通过 playground 的 demo 按钮创建首个节点后，首个 key = `DEMO_1:temp_in/out`
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                输入支持：数字 / true / false / null / 任意文本
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `multi-instance=true` 时渲染 `playground-a / playground-b`
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `replace + brand-complete`：先拖入 `Brand Pump`
              </div>
              <div class="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                `replace + brand-missing`：已有 `brand_pump` 节点应显示 missing material warning
              </div>
            </div>

            <div v-if="!multiInstance" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label class="block text-xs font-medium text-slate-700">
                <div class="mb-1">topology fixture</div>
                <select v-model="topologyFixtureId" :class="playgroundInputClass">
                  <option
                    v-for="fixture in TOPOLOGY_FIXTURE_OPTIONS"
                    :key="fixture.id"
                    :value="fixture.id"
                  >
                    {{ fixture.label }}
                  </option>
                </select>
              </label>
              <button
                type="button"
                :class="playgroundActionButtonClass"
                @click="loadTopologyFixture"
              >
                Load topology fixture
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                v-if="!multiInstance"
                type="button"
                :class="playgroundActionButtonClass"
                data-testid="load-sample-floorplan"
                @click="loadSampleFloorplanFixture"
              >
                Load sample floorplan
              </button>
              <a
                :href="SAMPLE_FLOORPLAN_PDF_URL"
                :download="SAMPLE_FLOORPLAN_FILE_NAME"
                :class="playgroundActionButtonClass"
                data-testid="download-sample-floorplan"
              >
                下载示例平面图 PDF
              </a>
              <button
                v-if="!multiInstance"
                type="button"
                :class="playgroundActionButtonClass"
                data-testid="import-cad-a3-pdf"
                @click="void importAcceptanceCadPdf(CAD_A3_LANDSCAPE_PDF_SAMPLE)"
              >
                导入 A3 横向 CAD
              </button>
              <button
                v-if="!multiInstance"
                type="button"
                :class="playgroundActionButtonClass"
                data-testid="import-cad-a0-pdf"
                @click="void importAcceptanceCadPdf(CAD_A0_ROTATED_PDF_SAMPLE)"
              >
                导入 A0 旋转 CAD
              </button>
              <button
                v-if="!multiInstance"
                type="button"
                :class="playgroundActionButtonClass"
                data-testid="load-broken-underlay"
                @click="loadBrokenUnderlayFixture"
              >
                加载失效底图样本
              </button>
              <button
                v-if="!multiInstance"
                type="button"
                :class="playgroundActionButtonClass"
                @click="addDemoNodeToMainStore"
              >
                Add demo node
              </button>
              <button
                v-if="!multiInstance"
                type="button"
                :class="playgroundActionButtonClass"
                data-testid="add-demo-data-source"
                @click="addDemoDataSourceToMainStore"
              >
                Add demo data source
              </button>
              <template v-else>
                <button
                  type="button"
                  :class="playgroundActionButtonClass"
                  @click="addDemoNodeToLeftStore"
                >
                  Add demo node A
                </button>
                <button
                  type="button"
                  :class="playgroundActionButtonClass"
                  @click="addDemoNodeToRightStore"
                >
                  Add demo node B
                </button>
              </template>
              <button
                type="button"
                :class="playgroundActionButtonClass"
                data-testid="bump-auth-revision"
                @click="bumpDataAuthRevision"
              >
                Bump authRevision ({{ dataAuthRevision }})
              </button>
              <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                <template v-if="multiInstance">
                  当前 demo 控制目标：`{{ leftStoreId }}` / `{{ rightStoreId }}`
                </template>
                <template v-else> 当前 demo 控制目标：`{{ mainStoreId }}` </template>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs font-medium text-slate-700">
                <div class="mb-1">DEMO_1:temp_in</div>
                <input v-model="tempInInput" :class="playgroundInputClass" type="text" />
              </label>

              <label class="block text-xs font-medium text-slate-700">
                <div class="mb-1">DEMO_1:temp_out</div>
                <input v-model="tempOutInput" :class="playgroundInputClass" type="text" />
              </label>

              <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                <div class="font-medium text-slate-800">bindingValues</div>
                <div class="mt-1 break-all">
                  {{ bindingValuesEnabled ? JSON.stringify(bindingValues) : "{}" }}
                </div>
              </div>

              <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                <div class="font-medium text-slate-800">演示提示</div>
                <div class="mt-1">
                  主题演示：切 `light / dark / system`，观察 editor chrome 与 canvas 辅助 UI。
                </div>
                <div class="mt-1">
                  语言演示：切 `zh-CN / en-US`，观察 toolbar、sidebar 与 builtin materials 名称。
                </div>
                <div class="mt-1">
                  运行态值演示：先用 playground demo 按钮创建节点，再切 `display` 看实时值。
                </div>
                <div class="mt-1">
                  replace 演示：先 `replace + brand-complete` 拖入 `Brand Pump`，再切
                  `brand-missing` 看告警占位。
                </div>
                <div v-if="multiInstance" class="mt-1">
                  多实例时，`Add demo node A / B` 只会影响对应实例的 store。
                </div>
              </div>

              <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                <div class="font-medium text-slate-800">runtime materials</div>
                <div class="mt-1">strategy: {{ materialStrategy }}</div>
                <div class="mt-1">preset: {{ materialsPreset }}</div>
                <div class="mt-1 break-all">
                  count: {{ runtimeMaterials.length }} / types:
                  {{ runtimeMaterials.map((item) => item.type).join(", ") || "(empty)" }}
                </div>
              </div>
            </div>

            <ul class="grid grid-cols-1 gap-2 text-xs text-slate-600 xl:grid-cols-2">
              <li
                v-for="hint in behaviorHints"
                :key="hint"
                class="rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
              >
                {{ hint }}
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </Transition>

    <main class="min-h-0 flex-1 p-3 sm:p-4">
      <div
        v-if="!multiInstance"
        class="h-full min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <EditorShell
          :mode="mode"
          :layout="layout"
          :hotkeys="hotkeys"
          :binding-values="bindingValues"
          :data-request-executor="dataRequestExecutor"
          :data-credentials="dataCredentials"
          :data-auth-revision="dataAuthRevision"
          :theme="theme"
          :locale="locale"
          :materials="runtimeMaterials"
          :binding-catalog="bindingCatalog"
          :connection-port-catalog="connectionPortCatalog"
          :material-merge-strategy="materialStrategy"
          :store-id="mainStoreId"
          :agent="mainAgentConfig"
          :underlay-renderer="underlayRenderer"
          :upload-underlay="uploadUnderlay"
          :resolve-underlay-src="resolveUnderlaySrc"
        />
      </div>

      <div v-else class="grid h-full min-h-0 gap-3 xl:grid-cols-2">
        <section
          class="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          <div class="border-b border-slate-200 px-3 py-2 text-xs font-medium text-slate-700">
            实例 A · store-id = {{ leftStoreId }}
          </div>
          <div class="min-h-0 flex-1">
            <EditorShell
              class="h-full w-full"
              :mode="mode"
              :layout="layout"
              :hotkeys="hotkeys"
              :binding-values="bindingValues"
              :data-request-executor="dataRequestExecutor"
              :data-credentials="dataCredentials"
              :data-auth-revision="dataAuthRevision"
              :theme="theme"
              :locale="locale"
              :materials="runtimeMaterials"
              :binding-catalog="bindingCatalog"
              :connection-port-catalog="connectionPortCatalog"
              :material-merge-strategy="materialStrategy"
              :store-id="leftStoreId"
              :agent="leftAgentConfig"
              :underlay-renderer="underlayRenderer"
              :upload-underlay="uploadUnderlay"
              :resolve-underlay-src="resolveUnderlaySrc"
            />
          </div>
        </section>

        <section
          class="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          <div class="border-b border-slate-200 px-3 py-2 text-xs font-medium text-slate-700">
            实例 B · store-id = {{ rightStoreId }}
          </div>
          <div class="min-h-0 flex-1">
            <EditorShell
              class="h-full w-full"
              :mode="mode"
              :layout="layout"
              :hotkeys="hotkeys"
              :binding-values="bindingValues"
              :data-request-executor="dataRequestExecutor"
              :data-credentials="dataCredentials"
              :data-auth-revision="dataAuthRevision"
              :theme="theme"
              :locale="locale"
              :materials="runtimeMaterials"
              :binding-catalog="bindingCatalog"
              :connection-port-catalog="connectionPortCatalog"
              :material-merge-strategy="materialStrategy"
              :store-id="rightStoreId"
              :agent="rightAgentConfig"
              :underlay-renderer="underlayRenderer"
              :upload-underlay="uploadUnderlay"
              :resolve-underlay-src="resolveUnderlaySrc"
            />
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
