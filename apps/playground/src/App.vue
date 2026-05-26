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
  type EditorAgentResponse,
  type EditorAgentRuntime,
  type EditorAgentStreamEvent,
  type EditorLayoutType,
  type EditorLocaleType,
  type MaterialItem,
  type MaterialMergeStrategyType,
  type RuntimeDatasetVariableValues,
  type EditorModeType,
  type EditorThemeModeType,
} from "@ek-aiot/2d-editor";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  postPlaygroundAgentRequest,
  streamPlaygroundAgentRequest,
} from "./agent/client/agentClient";
import { buildPlaygroundAgentRequest } from "./agent/client/buildPlaygroundAgentRequest";
import { usePlaygroundAgentSession } from "./agent/client/usePlaygroundAgentSession";
import type { PlaygroundAgentRequest } from "./agent/types";

type LayoutControlValue = "auto" | EditorLayoutType;
type MaterialsPreset = "builtin-only" | "brand-complete" | "brand-missing";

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
const tempInInput = ref("12.3");
const tempOutInput = ref("7.1");
const agentPrompt = ref("检查当前画布并指出需要人工复核的问题");
const emptyBindingValues: BindingValues = {};
const mainStoreId = "playground-main";
const leftStoreId = "playground-a";
const rightStoreId = "playground-b";
const playgroundActionButtonClass =
  "min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 transition hover:border-slate-400 hover:bg-slate-50";
const playgroundInputClass =
  "min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const mainEditorStore = createEditorStore(mainStoreId)();
const leftEditorStore = createEditorStore(leftStoreId)();
const rightEditorStore = createEditorStore(rightStoreId)();
const agentSession = usePlaygroundAgentSession();
const editorShellAgentRuntime: EditorAgentRuntime = {
  run: async (request) =>
    (await postPlaygroundAgentRequest(
      request as unknown as PlaygroundAgentRequest,
    )) as EditorAgentResponse,
  stream: async (request, options) =>
    (await streamPlaygroundAgentRequest(request as unknown as PlaygroundAgentRequest, {
      onEvent: (event) => {
        if (event.type !== "reasoning_delta") {
          options?.onEvent?.(event as unknown as EditorAgentStreamEvent);
        }
      },
    })) as EditorAgentResponse,
  respondToApproval: async (request) =>
    (await postPlaygroundAgentRequest(
      request as unknown as PlaygroundAgentRequest,
    )) as EditorAgentResponse,
};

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

function addDemoNodeToMainStore(): void {
  mainEditorStore.addDemoNode();
}

function addDemoDatasetToMainStore(): void {
  const existing = mainEditorStore.runtimeDatasets.find(
    (dataset) => dataset.name === "Playground Runtime API",
  );
  if (existing) {
    mainEditorStore.patchRuntimeHttpDataset({
      dataset: {
        ...existing,
        enabled: true,
        request: {
          ...existing.request,
          method: "POST",
          url: "/api/runtime/${tenant}",
          headers: [
            {
              id: "header-token",
              key: "Authorization",
              value: "Bearer ${token}",
              enabled: true,
            },
          ],
          bodyJson: '{"scope":"playground"}',
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
        },
        mapping: { mode: "v1" },
      },
    });
    return;
  }

  const id = mainEditorStore.addRuntimeHttpDataset({ name: "Playground Runtime API" });
  const dataset = mainEditorStore.runtimeDatasets.find((item) => item.id === id);
  if (!dataset) return;
  mainEditorStore.patchRuntimeHttpDataset({
    dataset: {
      ...dataset,
      request: {
        ...dataset.request,
        method: "POST",
        url: "/api/runtime/${tenant}",
        headers: [
          {
            id: "header-token",
            key: "Authorization",
            value: "Bearer ${token}",
            enabled: true,
          },
        ],
        bodyJson: '{"scope":"playground"}',
        includeRequiredKeys: true,
        requiredKeysParamName: "keys",
      },
      mapping: { mode: "v1" },
    },
  });
}

function addDemoNodeToLeftStore(): void {
  leftEditorStore.addDemoNode();
}

function addDemoNodeToRightStore(): void {
  rightEditorStore.addDemoNode();
}

function runAgentAudit(): void {
  if (multiInstance.value) return;
  void agentSession.run(
    buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: agentPrompt.value,
      document: mainEditorStore.exportDocument(),
      selectedNodeIds: mainEditorStore.selectedNodeIds,
      mode: mode.value,
      materials: runtimeMaterials.value,
      runtimeDatasetVariables: runtimeDatasetVariables.value,
    }),
  );
}

function runAgentProposal(): void {
  if (multiInstance.value) return;
  void agentSession.run(
    buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: agentPrompt.value,
      document: mainEditorStore.exportDocument(),
      selectedNodeIds: mainEditorStore.selectedNodeIds,
      mode: mode.value,
      materials: runtimeMaterials.value,
      runtimeDatasetVariables: runtimeDatasetVariables.value,
    }),
  );
}

const bindingValues = computed<BindingValues>(() => {
  if (!bindingValuesEnabled.value) return emptyBindingValues;

  return {
    "DEMO_1:temp_in": parseDemoBindingValue(tempInInput.value),
    "DEMO_1:temp_out": parseDemoBindingValue(tempOutInput.value),
  };
});

const runtimeDatasetVariables = computed<RuntimeDatasetVariableValues>(() => ({
  tenant: "demo",
  token: "demo-token",
}));

const runtimeMaterials = computed<MaterialItem[]>(() => {
  if (materialsPreset.value === "brand-complete") return brandCompleteMaterials;
  return [];
});

const layout = computed<EditorLayoutType | null>(() => {
  return layoutSelect.value === "auto" ? null : layoutSelect.value;
});

const resolvedLayoutPreview = computed<EditorLayoutType>(() => {
  if (layout.value) return layout.value;
  return mode.value === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});

const agentControlsDisabled = computed(
  () =>
    multiInstance.value ||
    agentSession.status.value === "loading" ||
    agentSession.status.value === "thinking" ||
    agentSession.status.value === "streaming",
);
const mainEditorAgentRuntime = computed<EditorAgentRuntime | null>(() =>
  multiInstance.value ? null : editorShellAgentRuntime,
);

const agentIssues = computed(() => {
  const response = agentSession.response.value;
  return response?.ok ? response.issues : [];
});

const agentToolNames = computed(() => {
  const response = agentSession.response.value;
  if (response?.ok) return response.toolCalls.map((item) => item.name).join(", ");
  return agentSession.streamedToolNames.value.join(", ");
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
  } else {
    hints.push("bindingValues=false；display 下仍回退 `--`");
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
  } else {
    hints.push(
      "materialsPreset=brand-missing；runtime materials 为空，用于复现 missing material warning",
    );
    hints.push("若画布已有 `brand_pump` 节点，此时应出现 Canvas 告警占位与右侧 warning");
  }

  return hints;
});
</script>

<template>
  <div class="relative flex h-screen w-screen flex-col bg-slate-100">
    <button
      v-if="!controlsDrawerOpen"
      type="button"
      class="fixed bottom-4 right-4 z-30 min-h-11 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 shadow-lg transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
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
                  <div class="mb-1">mode</div>
                  <select v-model="mode" :class="playgroundInputClass">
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

            <div class="flex flex-wrap items-center gap-2">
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
                @click="addDemoDatasetToMainStore"
              >
                Add HTTP dataset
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
              <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                <template v-if="multiInstance">
                  当前 demo 控制目标：`{{ leftStoreId }}` / `{{ rightStoreId }}`
                </template>
                <template v-else> 当前 demo 控制目标：`{{ mainStoreId }}` </template>
              </div>
            </div>

            <section class="grid grid-cols-1 gap-3 border-y border-slate-200 py-5">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 class="text-xs font-semibold text-slate-900">Agent runtime</h3>
                  <p class="mt-1 text-xs text-slate-500">
                    playground-only · /api/agent/stream · approval-gated
                  </p>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
                  status: {{ agentSession.status.value }}
                </div>
              </div>

              <label class="block text-xs font-medium text-slate-700">
                <div class="mb-1">prompt</div>
                <textarea
                  v-model="agentPrompt"
                  :class="[playgroundInputClass, 'min-h-24 resize-y']"
                  :disabled="multiInstance"
                />
              </label>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  :class="playgroundActionButtonClass"
                  :disabled="agentControlsDisabled"
                  @click="runAgentAudit"
                >
                  Audit canvas
                </button>
                <button
                  type="button"
                  :class="playgroundActionButtonClass"
                  :disabled="agentControlsDisabled"
                  @click="runAgentProposal"
                >
                  Propose change
                </button>
                <div
                  v-if="multiInstance"
                  class="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600"
                >
                  Agent runtime is scoped to the single main playground store in this unit.
                </div>
              </div>

              <div
                v-if="agentSession.errorMessage.value"
                class="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {{ agentSession.errorMessage.value }}
              </div>

              <div
                v-if="
                  agentSession.currentAnswer.value ||
                  agentSession.response.value?.ok ||
                  agentSession.status.value === 'thinking' ||
                  agentSession.status.value === 'streaming'
                "
                class="grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2"
              >
                <div class="rounded-md bg-slate-100 px-3 py-2" data-testid="agent-answer">
                  <div class="font-medium text-slate-800">answer</div>
                  <div class="mt-1">{{ agentSession.currentAnswer.value || "(empty)" }}</div>
                </div>
                <details
                  v-if="agentSession.currentReasoning.value"
                  class="rounded-md bg-slate-50 px-3 py-2"
                  data-testid="agent-reasoning"
                >
                  <summary class="cursor-pointer font-medium text-slate-700">thinking</summary>
                  <div class="mt-2 whitespace-pre-wrap text-slate-500">
                    {{ agentSession.currentReasoning.value }}
                  </div>
                </details>
                <div class="rounded-md bg-slate-100 px-3 py-2">
                  <div class="font-medium text-slate-800">audit</div>
                  <div class="mt-1">{{ agentSession.latestAuditRecordId.value ?? "(none)" }}</div>
                  <div class="mt-1">tools: {{ agentToolNames || "(none)" }}</div>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2">
                  <div class="font-medium text-slate-800">issues</div>
                  <div class="mt-1">{{ agentIssues.length }}</div>
                </div>
                <div class="rounded-md bg-slate-100 px-3 py-2">
                  <div class="font-medium text-slate-800">proposal</div>
                  <div class="mt-1">
                    {{ agentSession.latestProposal.value?.id ?? "(none)" }}
                  </div>
                </div>
              </div>
            </section>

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
          :runtime-dataset-variables="runtimeDatasetVariables"
          :theme="theme"
          :locale="locale"
          :materials="runtimeMaterials"
          :material-merge-strategy="materialStrategy"
          :store-id="mainStoreId"
          :agent-runtime="mainEditorAgentRuntime"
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
              :runtime-dataset-variables="runtimeDatasetVariables"
              :theme="theme"
              :locale="locale"
              :materials="runtimeMaterials"
              :material-merge-strategy="materialStrategy"
              :store-id="leftStoreId"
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
              :runtime-dataset-variables="runtimeDatasetVariables"
              :theme="theme"
              :locale="locale"
              :materials="runtimeMaterials"
              :material-merge-strategy="materialStrategy"
              :store-id="rightStoreId"
            />
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
