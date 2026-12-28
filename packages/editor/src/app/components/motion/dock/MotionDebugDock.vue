<script setup lang="ts">
import { computed, ref } from "vue";
import { Activity, ChevronDown, Maximize2, Minimize2, Play, SlidersHorizontal } from "@lucide/vue";
import {
  shouldShellHandleEscape,
  type DocumentCommand,
  type InspectorView,
  type NodeInstance,
  type ReadonlyEditorDocument,
  type ScenarioState,
  type SequenceStep,
  type SimulationRow,
  type SimulationScenario,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../../components/ui/tabs";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import MotionDiagnosticsTab from "./MotionDiagnosticsTab.vue";
import MotionSimulationTab from "./MotionSimulationTab.vue";
import MotionTimelineTab from "./MotionTimelineTab.vue";

export type MotionDebugDockTab = "simulation" | "timeline" | "diagnostics";
export type MotionDebugDockDensity = "compact" | "standard";

const props = defineProps<{
  activeTab: MotionDebugDockTab;
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  locale: "zh-CN" | "en-US";
  canSimulate: boolean;
  canOpenMotion: boolean;
  diagnosticNodes: readonly Pick<NodeInstance, "id" | "name">[];
  diagnosticIssueCount: number;
  inspectId: string;
  diagnosticView: InspectorView | undefined;
  rows: SimulationRow[] | null;
  scenario: ScenarioState;
  scenarios: readonly SimulationScenario[];
  stage: Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null;
  shellEl: HTMLElement | null;
  onTabChange: (tab: MotionDebugDockTab) => void;
  onClose: () => void;
  onToggleSimulation: () => void;
  onUpdateRow: (index: number, kind: SimulationRow["kind"] | "sample", value?: string) => void;
  onLoadScenario: (scenario?: SimulationScenario) => void;
  onConfigureScenario: (patch: Partial<Pick<ScenarioState, "name" | "time" | "rate">>) => void;
  onRecordFrame: () => void;
  onSaveScenario: () => void;
  onPlayScenario: () => void;
  onPauseScenario: () => void;
  onResetScenario: () => void;
  onSeekScenario: (position: number) => void;
  onPlaySequence: () => void;
  onPauseSequence: () => void;
  onResumeSequence: () => void;
  onStopSequence: () => void;
  onEmitSequenceEvent: (name: string) => void;
  onSetSequenceCondition: (name: string, value: boolean) => void;
  onSaveSequenceStep: (id: string, step: SequenceStep | null) => void;
  onExecuteCommand: (command: DocumentCommand) => void;
  onSelectInspectId: (id: string) => void;
  onLocateRotation: () => void;
  onLocateInput: (field: string) => void;
  onLocateStyle: (index: number, focusField?: string) => void;
  onOpenSimulationFromDiag: () => void;
}>();

const runtime = useEditorUiRuntime();
const dockMsg = computed(() => runtime.messages.motionDebugDock);

const dockRef = ref<HTMLElement | null>(null);
const timelineTabRef = ref<{ cancelDrag: () => boolean } | null>(null);
const density = ref<MotionDebugDockDensity>("compact");
const customHeightPx = ref<number | null>(null);

const sequenceStepCount = computed(() => props.doc.nodes.filter((n) => Boolean(n.sequence)).length);

const isSimActive = computed(
  () =>
    props.rows !== null ||
    props.scenario.outcome === "playing" ||
    props.scenario.outcome === "paused",
);

const dockStyle = computed(() =>
  customHeightPx.value !== null ? { height: `${customHeightPx.value}px` } : undefined,
);

function toggleDensity(): void {
  customHeightPx.value = null;
  density.value = density.value === "compact" ? "standard" : "compact";
}

function clampHeight(next: number): number {
  const parentHeight = dockRef.value?.parentElement?.clientHeight ?? 640;
  const maxHeight = Math.max(220, Math.round(parentHeight * 0.65));
  return Math.max(160, Math.min(maxHeight, Math.round(next)));
}

function handleResizePointerDown(event: PointerEvent): void {
  if (event.button !== 0) return;
  const handleEl = event.currentTarget as HTMLElement;
  const startY = event.clientY;
  const startHeight = dockRef.value?.getBoundingClientRect().height ?? 232;
  try {
    handleEl.setPointerCapture?.(event.pointerId);
  } catch {
    // Ignore in synthetic test environments
  }
  const onMove = (moveEvent: PointerEvent) => {
    customHeightPx.value = clampHeight(startHeight + (startY - moveEvent.clientY));
  };
  const onEnd = () => {
    handleEl.onpointermove = null;
    handleEl.onpointerup = null;
    handleEl.onpointercancel = null;
    handleEl.onlostpointercapture = null;
  };
  handleEl.onpointermove = onMove;
  handleEl.onpointerup = onEnd;
  handleEl.onpointercancel = onEnd;
  handleEl.onlostpointercapture = onEnd;
}

function handleResizeKeydown(event: KeyboardEvent): void {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  const current = customHeightPx.value ?? (density.value === "compact" ? 232 : 344);
  customHeightPx.value = clampHeight(current + (event.key === "ArrowUp" ? 24 : -24));
}

function isGlobalUndoRedoShortcut(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase();
  if (event.metaKey) return key === "z";
  if (event.ctrlKey) return key === "z" || (key === "y" && !event.shiftKey);
  return false;
}

function handleDockKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    if (timelineTabRef.value?.cancelDrag()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const shell =
      props.shellEl ?? dockRef.value?.closest<HTMLElement>(".ek-editor, .ek-editor-react") ?? null;
    if (!shouldShellHandleEscape(shell, event)) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
    return;
  }
  if (isGlobalUndoRedoShortcut(event)) return;
  event.stopPropagation();
}
</script>

<template>
  <section
    ref="dockRef"
    tabindex="-1"
    role="region"
    class="ek-debug-dock"
    :class="
      customHeightPx === null
        ? density === 'compact'
          ? 'ek-debug-dock--compact'
          : 'ek-debug-dock--standard'
        : undefined
    "
    :style="dockStyle"
    :data-dock-density="density"
    :aria-label="dockMsg.dockAriaLabel"
    data-testid="motion-debug-dock"
    @keydown="handleDockKeydown"
  >
    <!-- Top Drag Resize Handle -->
    <div
      role="separator"
      tabindex="0"
      aria-orientation="horizontal"
      :aria-label="dockMsg.resizeHandleAria"
      class="ek-debug-dock-resize"
      data-testid="debug-dock-resize-handle"
      @pointerdown="handleResizePointerDown"
      @keydown="handleResizeKeydown"
    >
      <span class="ek-debug-dock-resize-pill" aria-hidden="true" />
    </div>

    <Tabs
      :model-value="props.activeTab"
      class="ek-debug-dock-tabs"
      @update:model-value="props.onTabChange(String($event) as MotionDebugDockTab)"
    >
      <header class="ek-debug-dock-header">
        <div class="ek-debug-dock-header-left">
          <TabsList class="ek-debug-dock-tablist" :aria-label="dockMsg.dockAriaLabel">
            <TabsTrigger
              v-if="props.canSimulate"
              value="simulation"
              class="ek-debug-dock-tab"
              data-testid="debug-dock-tab-simulation"
              @click="props.onTabChange('simulation')"
            >
              <Play class="size-3.5" aria-hidden="true" />
              <span>{{ dockMsg.tabSimulation }}</span>
              <Badge v-if="isSimActive" variant="simulated" class="px-1 py-0 text-[10px]">
                ●
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              v-if="props.canSimulate"
              value="timeline"
              class="ek-debug-dock-tab"
              data-testid="debug-dock-tab-timeline"
              @click="props.onTabChange('timeline')"
            >
              <SlidersHorizontal class="size-3.5" aria-hidden="true" />
              <span>{{ dockMsg.tabTimeline }}</span>
              <Badge v-if="sequenceStepCount > 0" variant="secondary" class="px-1 py-0 text-[10px]">
                {{ sequenceStepCount }}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              v-if="props.diagnosticNodes.length > 0"
              value="diagnostics"
              class="ek-debug-dock-tab"
              data-testid="debug-dock-tab-diagnostics"
              @click="props.onTabChange('diagnostics')"
            >
              <Activity class="size-3.5" aria-hidden="true" />
              <span>{{ dockMsg.tabDiagnostics }}</span>
              <Badge
                v-if="props.diagnosticIssueCount > 0"
                variant="error"
                class="px-1 py-0 text-[10px]"
              >
                {{ props.diagnosticIssueCount }}
              </Badge>
            </TabsTrigger>
          </TabsList>
        </div>

        <div class="ek-debug-dock-header-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="debug-dock-height-toggle"
            :title="density === 'compact' ? dockMsg.densityStandard : dockMsg.densityCompact"
            :aria-label="density === 'compact' ? dockMsg.densityStandard : dockMsg.densityCompact"
            @click="toggleDensity"
          >
            <Maximize2 v-if="density === 'compact'" class="size-3.5" aria-hidden="true" />
            <Minimize2 v-else class="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="debug-dock-close"
            :title="dockMsg.collapseDock"
            :aria-label="dockMsg.collapseDock"
            @click="props.onClose"
          >
            <ChevronDown class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <TabsContent v-if="props.canSimulate" value="simulation" class="ek-debug-dock-content">
        <MotionSimulationTab
          v-if="props.activeTab === 'simulation'"
          :doc="props.doc"
          :revision="props.revision"
          :editable="props.editable"
          :rows="props.rows"
          :scenario="props.scenario"
          :scenarios="props.scenarios"
          :locale="props.locale"
          :on-toggle-simulation="props.onToggleSimulation"
          :on-update-row="props.onUpdateRow"
          :on-load-scenario="props.onLoadScenario"
          :on-configure-scenario="props.onConfigureScenario"
          :on-record-frame="props.onRecordFrame"
          :on-save-scenario="props.onSaveScenario"
          :on-play-scenario="props.onPlayScenario"
          :on-pause-scenario="props.onPauseScenario"
          :on-reset-scenario="props.onResetScenario"
          :on-seek-scenario="props.onSeekScenario"
          :on-play-sequence="props.onPlaySequence"
          :on-pause-sequence="props.onPauseSequence"
          :on-resume-sequence="props.onResumeSequence"
          :on-stop-sequence="props.onStopSequence"
          :on-emit-sequence-event="props.onEmitSequenceEvent"
          :on-set-sequence-condition="props.onSetSequenceCondition"
          :on-save-sequence-step="props.onSaveSequenceStep"
        />
      </TabsContent>

      <TabsContent v-if="props.canSimulate" value="timeline" class="ek-debug-dock-content">
        <MotionTimelineTab
          v-if="props.activeTab === 'timeline'"
          ref="timelineTabRef"
          :doc="props.doc"
          :revision="props.revision"
          :editable="props.editable"
          :locale="props.locale"
          :stage="props.stage"
          :on-save-step="props.onSaveSequenceStep"
          :on-execute-command="props.onExecuteCommand"
          :on-switch-to-simulation="() => props.onTabChange('simulation')"
        />
      </TabsContent>

      <TabsContent
        v-if="props.diagnosticNodes.length > 0"
        value="diagnostics"
        class="ek-debug-dock-content"
      >
        <MotionDiagnosticsTab
          v-if="props.activeTab === 'diagnostics'"
          :diagnostic-nodes="props.diagnosticNodes"
          :inspect-id="props.inspectId"
          :view="props.diagnosticView"
          :locale="props.locale"
          :can-open-motion="props.canOpenMotion"
          :can-simulate="props.canSimulate"
          :sim-active="isSimActive"
          :on-select-node-id="props.onSelectInspectId"
          :on-locate-rotation="props.onLocateRotation"
          :on-locate-input="props.onLocateInput"
          :on-locate-style="props.onLocateStyle"
          :on-open-simulation="props.onOpenSimulationFromDiag"
        />
      </TabsContent>
    </Tabs>
  </section>
</template>
