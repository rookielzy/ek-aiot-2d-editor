<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from "vue";
import { Activity, AlertCircle, AlertTriangle, Package, Sparkles } from "@lucide/vue";
import {
  createDefaultMotionRule,
  getNodeDeviceBinding,
  mountBitmapEditor,
  mountCustomEffectForm,
  mountSvgPartEditor,
  mountVersionEditor,
  projectNodeMotionSummary,
  resolvePartMaterial,
  type MotionReport,
  type MotionRequest,
  type NodeInstance,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../../../components/ui/tooltip";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { canvasSettingsNavigationKey } from "../../../canvasSettingsNavigation";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { motionNavigationKey } from "../../../rotationEditor";
import MotionPicker from "../MotionPicker.vue";
import BodyTransformPanel from "../node/BodyTransformPanel.vue";
import DataFieldPicker from "../node/DataFieldPicker.vue";
import EmphasisPanel from "../node/EmphasisPanel.vue";
import MechanicalPanel from "../node/MechanicalPanel.vue";
import PathEffectPanel from "../node/PathEffectPanel.vue";
import PipeDataPanel from "../node/PipeDataPanel.vue";
import RangeFillPanel from "../node/RangeFillPanel.vue";
import RotationPanel from "../node/RotationPanel.vue";
import StylePanel from "../node/StylePanel.vue";
import MotionRuleCard from "./MotionRuleCard.vue";
import MotionRuleDetailLayout from "./MotionRuleDetailLayout.vue";
import StyleRulesGroupCard from "./StyleRulesGroupCard.vue";
import {
  applyDefaultMotionRuleToStore,
  applyIndependentSourceBinding,
  buildIsolatedRulePreview,
  deleteMotionRuleInStore,
  getIndependentSourceBinding,
  hasMaterialMotionAssets,
  parseMotionRuleId,
  reorderStyleRules,
  ruleSupportsSampleInput,
  toggleMotionRuleInStore,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "./motionUiHelpers";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
  request?: MotionRequest;
}>();

const emit = defineEmits<{
  bind: [];
  requestConsumed: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const nav = inject(motionNavigationKey, null);
const canvasNav = inject(canvasSettingsNavigationKey, null);

const mp = computed(() => runtime.messages.motionPanel);
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);

const activeRuleId = ref<string | null>(null);
const previewRate = ref<MotionPreviewRate>(1);
const sampleText = ref("");
const assetsDialogOpen = ref(false);

const sourceMaterial = computed(() =>
  store.materials.find((material) => material.type === props.node.type),
);
const resolvedMaterial = computed(() =>
  resolvePartMaterial(props.node, sourceMaterial.value, store.materials),
);

const runtimeReport = shallowRef<MotionReport | undefined>(undefined);
watchEffect((onCleanup) => {
  void store.documentRevision;
  void nav?.diagnosticsRevision?.value;
  const inspect = nav?.inspectMotion;
  const nodeId = props.node.id;
  if (!inspect || (!props.node.motion && !props.node.geometryData)) {
    runtimeReport.value = undefined;
    return;
  }
  let lastKey = "";
  const sample = () => {
    const next = inspect(nodeId);
    const key = next ? JSON.stringify(next) : "";
    if (key !== lastKey) {
      lastKey = key;
      runtimeReport.value = next;
    }
  };
  sample();
  const timer = setInterval(sample, 250);
  onCleanup(() => clearInterval(timer));
});

const summary = computed(() => {
  void store.documentRevision;
  return projectNodeMotionSummary(props.node, {
    document: store.document,
    materials: store.materials,
    report: runtimeReport.value,
    locale: runtime.locale,
  });
});

const hasDeviceBinding = computed(() =>
  Boolean(getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id)),
);

const canInspectDiagnostics = computed(() =>
  Boolean(
    nav?.inspect && (props.node.motion?.rotation || (props.node.motion?.styles?.length ?? 0) > 0),
  ),
);

const hasMaterialAssets = computed(() => hasMaterialMotionAssets(props.node, store.materials));

const activePreviewRuleId = computed(() => {
  const current = nav?.isolatedPreview?.value;
  if (!current || current.nodeId !== props.node.id) return null;
  return current.ruleId;
});

function stopIsolatedPreview(): void {
  if (nav?.isolatedPreview?.value?.nodeId === props.node.id) {
    nav.setIsolatedPreview?.(null);
  }
}

const activeDetail = computed<MotionRuleDetailMeta | null>(() => {
  const ruleId = activeRuleId.value;
  if (!ruleId) return null;
  const parsed = parseMotionRuleId(ruleId);
  if (!parsed) return null;

  if (parsed.kind === "styles") {
    const match = summary.value.styleGroup?.rules.find((rule) => rule.id === ruleId);
    if (!match) return null;
    return {
      id: match.id,
      slot: "styles",
      title: match.title,
      status: match.status,
      statusReasonCode: match.statusReasonCode,
      statusReason: match.statusReason,
      enabled: match.enabled,
      supportsToggle: match.supportsToggle,
      canToggle: match.canToggle,
      canPreview: match.canPreview,
      advancedCount: match.advancedCount,
      styleRuleId: match.ruleId,
    };
  }

  const item = summary.value.items.find((entry) => entry.id === ruleId);
  if (!item) return null;
  return {
    id: item.id,
    slot: item.slot,
    subKind: item.subKind,
    title: item.title,
    status: item.status,
    statusReasonCode: item.statusReasonCode,
    statusReason: item.statusReason,
    enabled: item.enabled,
    supportsToggle: item.supportsToggle,
    canToggle: item.canToggle,
    canPreview: item.canPreview,
    advancedCount: item.advancedCount,
    transformIndex: item.slot === "transform" ? item.ruleIndex : undefined,
    eventRuleId: item.slot === "events" ? item.ruleId : undefined,
  };
});

const diagnosticBar = computed<{
  severity: "error" | "warning";
  message: string;
  actionKind: "inspect" | "purpose" | "bind" | null;
} | null>(() => {
  const health = summary.value.health;
  if (health.hasError) {
    return {
      severity: "error",
      message: mp.value.diagnosticsErrorTitle.replace("{count}", String(health.counts.error)),
      actionKind: canInspectDiagnostics.value ? "inspect" : null,
    };
  }
  if (health.hasPending) {
    return {
      severity: "warning",
      message: mp.value.diagnosticsPendingTitle.replace("{count}", String(health.counts.pending)),
      actionKind: canInspectDiagnostics.value
        ? "inspect"
        : health.missingDeviceBinding
          ? "bind"
          : null,
    };
  }
  if (health.illustrationBlockedByPurpose) {
    return {
      severity: "warning",
      message: mp.value.diagnosticsBlockedTitle,
      actionKind: "purpose",
    };
  }
  return null;
});

const independentSourceInfo = computed(() => {
  if (!activeDetail.value) return null;
  return getIndependentSourceBinding(props.node, activeDetail.value.id);
});

const showUnboundGuidance = computed(() => {
  const detail = activeDetail.value;
  if (!detail || detail.status !== "pending" || hasDeviceBinding.value) return false;
  return summary.value.health.guidance.some(
    (item) => item.code === "missing_device_binding" && item.ruleIds.includes(detail.id),
  );
});

const activeEventRule = computed(() => {
  const id = activeDetail.value?.eventRuleId;
  if (!id) return null;
  return props.node.motion?.events?.find((event) => event.id === id) ?? null;
});

// Reset drill-down and preview when switching selected node
watch(
  () => props.node.id,
  () => {
    stopIsolatedPreview();
    activeRuleId.value = null;
    previewRate.value = 1;
    sampleText.value = "";
    assetsDialogOpen.value = false;
  },
);

// Stop isolated preview whenever returning to list or switching rules
watch(activeRuleId, () => {
  stopIsolatedPreview();
  sampleText.value = "";
});

// If the active rule was deleted (or undone via Ctrl+Z), return cleanly to the list
watch(
  () => [activeRuleId.value, activeDetail.value] as const,
  ([id, detail]) => {
    if (id && !detail) {
      stopIsolatedPreview();
      activeRuleId.value = null;
    }
  },
);

// Stop isolated preview if canvas purpose or rule changes make the active preview rule non-previewable
watch(summary, (nextSummary) => {
  const previewRuleId = activePreviewRuleId.value;
  if (!previewRuleId) return;
  const parsed = parseMotionRuleId(previewRuleId);
  if (!parsed) {
    stopIsolatedPreview();
    return;
  }
  const stillPreviewable =
    parsed.kind === "styles"
      ? Boolean(
          nextSummary.styleGroup?.rules.some(
            (rule) => rule.id === previewRuleId && rule.canPreview,
          ),
        )
      : Boolean(nextSummary.items.some((item) => item.id === previewRuleId && item.canPreview));
  if (!stillPreviewable) stopIsolatedPreview();
});

// Stop isolated preview when leaving edit mode
watch(
  () => props.editable,
  (isEditable) => {
    if (!isEditable) {
      stopIsolatedPreview();
      assetsDialogOpen.value = false;
    }
  },
);

// When an external "add motion" request arrives while inside a rule detail view, return to list so MotionPicker opens
watch(
  () => props.request,
  (request) => {
    if (request && !request.locate && props.editable && request.nodeId === props.node.id) {
      if (activeRuleId.value !== null) {
        stopIsolatedPreview();
        activeRuleId.value = null;
      }
    }
  },
  { immediate: true },
);

// Support deep-link drill-down from diagnostics locateRule
watch(
  () => nav?.targetRuleId?.value,
  (target) => {
    if (!target) return;
    activeRuleId.value = target;
    if (nav?.targetRuleId) nav.targetRuleId.value = undefined;
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  stopIsolatedPreview();
});

function openRule(ruleId: string): void {
  stopIsolatedPreview();
  activeRuleId.value = ruleId;
}

function goBackToList(): void {
  stopIsolatedPreview();
  activeRuleId.value = null;
}

function handleToggleRule(ruleId: string, enabled: boolean): void {
  if (!props.editable) return;
  toggleMotionRuleInStore(store, props.node, ruleId, enabled);
}

function handleDeleteRule(ruleId: string): void {
  if (!props.editable) return;
  if (activePreviewRuleId.value === ruleId) stopIsolatedPreview();
  deleteMotionRuleInStore(store, props.node, ruleId);
  if (activeRuleId.value === ruleId) activeRuleId.value = null;
}

function handleStyleReorder(fromIndex: number, toIndex: number): void {
  if (!props.editable || !props.node.motion?.styles || !summary.value.styleGroup) return;
  stopIsolatedPreview();
  const displayedIds = summary.value.styleGroup.rules.map((rule) => rule.ruleId);
  const reordered = reorderStyleRules(props.node.motion.styles, displayedIds, fromIndex, toIndex);
  if (reordered) store.setStyleRules(props.node.id, reordered);
}

function handleAddStyleRule(): void {
  if (!props.editable) return;
  const created = createDefaultMotionRule("styles", {
    node: props.node,
    document: store.document,
    materials: store.materials,
    material: resolvedMaterial.value,
    locale: runtime.locale,
  });
  if (!created) return;
  applyDefaultMotionRuleToStore(store, props.node.id, created);
  openRule(created.targetRuleId);
}

function startOrUpdateIsolatedPreview(ruleId: string): void {
  if (!props.editable || !nav?.setIsolatedPreview) return;
  const preview = buildIsolatedRulePreview(props.node, ruleId, {
    rate: previewRate.value,
    sampleText: sampleText.value,
  });
  if (!preview) return;
  nav.setIsolatedPreview({
    nodeId: props.node.id,
    ruleId,
    preview,
  });
}

function handleTogglePreview(ruleId: string): void {
  if (!props.editable) return;
  if (activePreviewRuleId.value === ruleId) {
    stopIsolatedPreview();
    return;
  }
  startOrUpdateIsolatedPreview(ruleId);
}

function handlePreviewRateChange(rate: MotionPreviewRate): void {
  previewRate.value = rate;
  if (activeDetail.value && activePreviewRuleId.value === activeDetail.value.id) {
    startOrUpdateIsolatedPreview(activeDetail.value.id);
  }
}

function handleSampleTextChange(value: string): void {
  sampleText.value = value;
  if (activeDetail.value && activePreviewRuleId.value === activeDetail.value.id) {
    startOrUpdateIsolatedPreview(activeDetail.value.id);
  }
}

function handleIndependentSourceChange(binding: PipeDataFieldBinding | null): void {
  if (!props.editable || !activeDetail.value) return;
  applyIndependentSourceBinding(store, props.node, activeDetail.value.id, binding);
}

function handleDiagnosticAction(): void {
  const bar = diagnosticBar.value;
  if (!bar?.actionKind) return;
  if (bar.actionKind === "inspect") {
    nav?.inspect?.(props.node.id);
  } else if (bar.actionKind === "purpose") {
    canvasNav?.openCanvasSettings();
  } else if (bar.actionKind === "bind") {
    emit("bind");
  }
}

// Temporary bridge for custom effect inside detail slot (replaced by Ticket 05)
const customDetailRoot = ref<HTMLElement>();
watchEffect((cleanup) => {
  const root = customDetailRoot.value;
  if (root && activeDetail.value?.slot === "custom") {
    cleanup(
      mountCustomEffectForm(
        root,
        props.node.type,
        props.node.motion?.custom,
        labels.value,
        props.editable,
        (rule) => {
          if (props.editable) store.setCustomEffect(props.node.id, rule);
        },
      ),
    );
  }
});

// Temporary bridge for material asset editors inside secondary Dialog (replaced by Ticket 11)
const versionAssetRoot = ref<HTMLElement>();
const bitmapAssetRoot = ref<HTMLElement>();
const partAssetRoot = ref<HTMLElement>();

watchEffect((cleanup) => {
  const root = versionAssetRoot.value;
  if (assetsDialogOpen.value && root) {
    cleanup(
      mountVersionEditor(
        root,
        runtime.locale === "en-US",
        props.node,
        store.nodes,
        store.materials,
        nav?.publisher,
        (command) => {
          if (props.editable) store.copyMotion(command);
        },
      ),
    );
  }
});

watchEffect((cleanup) => {
  const root = bitmapAssetRoot.value;
  if (assetsDialogOpen.value && root) {
    cleanup(
      mountBitmapEditor(
        root,
        runtime.locale === "en-US",
        props.node,
        store.materials,
        (layers) => {
          if (props.editable) store.setBitmapLayers(props.node.id, layers);
        },
        (asset) => {
          if (props.editable) store.setFrameAsset(props.node.id, asset);
        },
      ),
    );
  }
});

watchEffect((cleanup) => {
  const root = partAssetRoot.value;
  if (assetsDialogOpen.value && root && !resolvedMaterial.value?.impeller) {
    cleanup(
      mountSvgPartEditor(
        root,
        runtime.locale === "en-US",
        props.node,
        sourceMaterial.value,
        (part) => {
          if (props.editable) store.setSvgPart(props.node.id, part);
        },
      ),
    );
  }
});
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="ek-motion-panel" data-testid="node-motion-panel">
      <!-- Secondary Drill-down 4-Section Detail View -->
      <MotionRuleDetailLayout
        v-if="activeDetail"
        :key="activeDetail.id"
        :detail="activeDetail"
        :editable="props.editable"
        :show-unbound-guidance="showUnboundGuidance"
        :can-use-independent-source="Boolean(independentSourceInfo)"
        :previewing="activePreviewRuleId === activeDetail.id"
        :preview-rate="previewRate"
        :show-sample-input="ruleSupportsSampleInput(props.node, activeDetail.id)"
        :sample-text="sampleText"
        @back="goBackToList"
        @toggle="handleToggleRule(activeDetail.id, $event)"
        @delete="handleDeleteRule(activeDetail.id)"
        @bind-device="emit('bind')"
        @toggle-preview="handleTogglePreview(activeDetail.id)"
        @update:preview-rate="handlePreviewRateChange"
        @update:sample-text="handleSampleTextChange"
      >
        <!-- Core Rule Body (Ticket 05 replaces individual forms with shadcn editors) -->
        <RotationPanel
          v-if="activeDetail.slot === 'rotation'"
          :key="props.node.id"
          :node="props.node"
          :editable="props.editable"
          rotation-only
        />
        <StylePanel
          v-else-if="activeDetail.slot === 'styles'"
          :key="
            JSON.stringify([
              props.node.id,
              props.editable,
              activeDetail.styleRuleId,
              props.node.motion?.styles,
              store.dataSources.bindings[props.node.id],
            ])
          "
          :node="props.node"
          :editable="props.editable"
          :focused-rule-id="activeDetail.styleRuleId"
        />
        <PipeDataPanel
          v-else-if="activeDetail.slot === 'flow'"
          :key="props.node.id"
          :node="props.node"
          :editable="props.editable"
        />
        <RangeFillPanel
          v-else-if="activeDetail.slot === 'rangeFill'"
          :key="
            JSON.stringify([
              props.node.id,
              props.node.type,
              props.node.motion?.rangeFill,
              props.editable,
            ])
          "
          :node="props.node"
          :editable="props.editable"
        />
        <MechanicalPanel
          v-else-if="activeDetail.slot === 'mechanical'"
          :key="
            JSON.stringify([
              'mechanical',
              props.node.id,
              props.node.type,
              props.node.motion?.mechanical,
              props.editable,
            ])
          "
          :node="props.node"
          :editable="props.editable"
        />
        <BodyTransformPanel
          v-else-if="activeDetail.slot === 'transform'"
          :key="
            JSON.stringify([
              props.node.id,
              props.editable,
              activeDetail.transformIndex,
              props.node.motion?.transform,
              store.canvas.motion?.purpose,
            ])
          "
          :node="props.node"
          :editable="props.editable"
          :initial-index="activeDetail.transformIndex"
        />
        <EmphasisPanel
          v-else-if="activeDetail.slot === 'emphasis'"
          :node="props.node"
          :editable="props.editable"
        />
        <PathEffectPanel
          v-else-if="activeDetail.slot === 'trace'"
          :key="'trace-' + props.node.id"
          :node="props.node"
          :editable="props.editable"
          trace
        />
        <div v-else-if="activeDetail.slot === 'custom'" ref="customDetailRoot" />
        <section
          v-else-if="activeDetail.slot === 'travel' && props.node.motion?.travel"
          :class="[ui.card, 'ek-property-stack']"
          data-testid="motion-detail-travel-summary"
        >
          <div class="font-medium">
            {{
              props.node.motion.travel.mode === "measured"
                ? mp.travelModeMeasured
                : mp.travelModeDemo
            }}
          </div>
          <div :class="ui.helperText">
            {{ mp.travelPathLabel }}: {{ props.node.motion.travel.pathId }}
          </div>
          <div v-if="props.node.motion.travel.mode === 'measured'" :class="ui.helperText">
            {{ mp.travelFieldLabel }}: {{ props.node.motion.travel.propertyId || "—" }}
          </div>
          <div v-else :class="ui.helperText">
            {{ mp.travelDurationLabel }}: {{ props.node.motion.travel.durationMs }} ms
          </div>
          <p :class="ui.helperText">{{ mp.openMotionManagerHint }}</p>
        </section>
        <section
          v-else-if="activeDetail.slot === 'events' && activeEventRule"
          :class="[ui.card, 'ek-property-stack']"
          data-testid="motion-detail-event-summary"
        >
          <div :class="ui.helperText">{{ mp.eventTriggerLabel }}: {{ activeEventRule.event }}</div>
          <div v-if="activeEventRule.effect" :class="ui.helperText">
            {{ mp.eventEffectLabel }}: {{ activeEventRule.effect }}
          </div>
          <div v-if="activeEventRule.sourceId" :class="ui.helperText">
            {{ mp.eventSourceLabel }}: {{ activeEventRule.sourceId }}
          </div>
          <p :class="ui.helperText">{{ mp.openMotionManagerHint }}</p>
        </section>

        <!-- Collapsible Advanced Settings Slot -->
        <template #advanced>
          <template v-if="independentSourceInfo">
            <div class="text-xs font-medium text-[var(--ek-text-primary)]">
              {{ mp.independentSourceLabel }}
            </div>
            <p :class="ui.helperText">{{ mp.independentSourceHint }}</p>
            <DataFieldPicker
              :key="JSON.stringify([activeDetail.id, independentSourceInfo.binding])"
              :binding="independentSourceInfo.binding"
              :editable="props.editable"
              :motion-slot="independentSourceInfo.slot"
              @change="handleIndependentSourceChange"
            />
          </template>
          <p v-else :class="ui.helperText">{{ activeDetail.statusReason }}</p>
        </template>
      </MotionRuleDetailLayout>

      <!-- Main List View -->
      <template v-else>
        <!-- Diagnostics / Issues Compact Status Bar -->
        <div
          v-if="diagnosticBar"
          :class="[
            'ek-motion-diag-bar',
            diagnosticBar.severity === 'error'
              ? 'ek-motion-diag-bar--error'
              : 'ek-motion-diag-bar--warning',
          ]"
          role="status"
          data-testid="motion-diagnostics-bar"
        >
          <div class="ek-motion-diag-bar-main">
            <AlertCircle
              v-if="diagnosticBar.severity === 'error'"
              :size="14"
              class="shrink-0"
              aria-hidden="true"
            />
            <AlertTriangle v-else :size="14" class="shrink-0" aria-hidden="true" />
            <span class="ek-motion-diag-bar-text">{{ diagnosticBar.message }}</span>
          </div>
          <button
            v-if="diagnosticBar.actionKind"
            type="button"
            class="ek-motion-diag-bar-btn"
            :name="diagnosticBar.actionKind === 'inspect' ? 'inspectRule' : undefined"
            :data-testid="
              diagnosticBar.actionKind === 'inspect'
                ? 'motion-diagnostics-inspect'
                : diagnosticBar.actionKind === 'purpose'
                  ? 'motion-diagnostics-purpose'
                  : 'motion-diagnostics-bind'
            "
            @click="handleDiagnosticAction"
          >
            {{
              diagnosticBar.actionKind === "inspect"
                ? mp.inspectDiagnostics
                : diagnosticBar.actionKind === "purpose"
                  ? mp.openCanvasPurpose
                  : mp.goBindDevice
            }}
          </button>
        </div>

        <!-- Empty State (no form wall!) -->
        <section v-if="!summary.hasMotion" class="ek-motion-empty" data-testid="motion-empty-state">
          <span class="ek-motion-empty-icon" aria-hidden="true">
            <Sparkles :size="18" />
          </span>
          <div class="ek-motion-empty-title">{{ mp.emptyTitle }}</div>
          <p class="ek-motion-empty-desc">{{ mp.emptyDescription }}</p>
          <MotionPicker
            :key="'picker-empty-' + props.node.id"
            :node="props.node"
            :editable="props.editable"
            :request="props.request"
            variant="primary"
            @select-rule="openRule"
            @request-consumed="emit('requestConsumed')"
          />
        </section>

        <!-- Configured Motion Rules List -->
        <template v-else>
          <div class="ek-motion-list-header">
            <div class="ek-motion-list-heading">
              <span>{{ mp.rulesHeading }}</span>
              <span class="tabular-nums">· {{ summary.totalCount }}</span>
            </div>
            <div class="ek-motion-list-actions">
              <Tooltip v-if="canInspectDiagnostics && !diagnosticBar">
                <TooltipTrigger as-child>
                  <button
                    type="button"
                    class="ek-motion-icon-btn"
                    name="inspectRule"
                    data-testid="motion-header-inspect"
                    :aria-label="mp.inspectDiagnostics"
                    @click="nav?.inspect?.(props.node.id)"
                  >
                    <Activity :size="14" aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{{ mp.inspectDiagnostics }}</TooltipContent>
              </Tooltip>

              <MotionPicker
                :key="'picker-list-' + props.node.id"
                :node="props.node"
                :editable="props.editable"
                :request="props.request"
                variant="compact"
                @select-rule="openRule"
                @request-consumed="emit('requestConsumed')"
              />
            </div>
          </div>

          <div class="ek-motion-rule-list" data-testid="motion-rules-list">
            <template v-for="entry in summary.entries" :key="entry.id">
              <StyleRulesGroupCard
                v-if="entry.entryType === 'style-group'"
                :group="entry"
                :editable="props.editable"
                :previewing-rule-id="activePreviewRuleId"
                @open-rule="openRule"
                @reorder="handleStyleReorder"
                @solo-preview="handleTogglePreview"
                @add-rule="handleAddStyleRule"
              />
              <MotionRuleCard
                v-else
                :item="entry"
                :editable="props.editable"
                :previewing="activePreviewRuleId === entry.id"
                @open="openRule"
                @toggle="handleToggleRule"
                @preview="handleTogglePreview"
                @delete="handleDeleteRule"
              />
            </template>
          </div>
        </template>

        <!-- Discreet Secondary Material Resources Entry (Ticket 11 replaces dialog contents) -->
        <footer v-if="hasMaterialAssets" class="ek-motion-assets-footer">
          <button
            type="button"
            class="ek-motion-assets-trigger"
            :disabled="!props.editable"
            data-testid="motion-material-assets-trigger"
            @click="assetsDialogOpen = true"
          >
            <Package :size="13" aria-hidden="true" />
            <span>{{ mp.materialAssetsTrigger }}</span>
          </button>

          <Dialog v-model:open="assetsDialogOpen">
            <DialogContent
              data-testid="motion-material-assets-dialog"
              :close-label="runtime.messages.dataSources.formCancel"
            >
              <DialogHeader>
                <DialogTitle>{{ mp.materialAssetsTitle }}</DialogTitle>
                <DialogDescription>{{ mp.materialAssetsDescription }}</DialogDescription>
              </DialogHeader>
              <div class="flex flex-col gap-2">
                <div ref="versionAssetRoot" class="ek-svg-import break-all" />
                <div ref="bitmapAssetRoot" class="ek-svg-import" />
                <div v-if="!resolvedMaterial?.impeller" ref="partAssetRoot" class="ek-svg-import" />
              </div>
            </DialogContent>
          </Dialog>
        </footer>
      </template>
    </div>
  </TooltipProvider>
</template>
