<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { AlertCircle, CheckCircle2, GitBranch, PackagePlus, RefreshCw } from "@lucide/vue";
import {
  assessMaterialAdoptNodes,
  buildMaterialVersionOverview,
  createAdoptMaterialCommand,
  createBatchAdoptMaterialCommand,
  prepareMaterialReleasePreview,
  type BatchAdoptNodeAssessment,
  type DeepReadonly,
  type DocumentCommand,
  type MaterialItem,
  type MaterialOverride,
  type MaterialPublisher,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Checkbox } from "../../../../components/ui/checkbox";
import { Input } from "../../../../components/ui/input";
import { Label } from "../../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { Separator } from "../../../../components/ui/separator";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  node: DeepReadonly<NodeInstance>;
  nodes: readonly DeepReadonly<NodeInstance>[];
  materials: readonly DeepReadonly<MaterialItem>[];
  publisher?: MaterialPublisher;
  editable: boolean;
}>();

const emit = defineEmits<{
  executeCommand: [command: DocumentCommand];
}>();

const runtime = useEditorUiRuntime();
const ma = computed(() => runtime.messages.motionAssets);
const idPrefix = useId();

const overview = computed(() =>
  buildMaterialVersionOverview(props.node, props.nodes, props.materials),
);

const familyNodes = computed(() => {
  const allowed = new Set(overview.value.familyNodeIds);
  return props.nodes.filter((candidate) => allowed.has(candidate.id));
});

const selectedTargetType = ref("");
const scopeMode = ref<"single" | "batch">("single");
const selectedBatchNodeIds = ref<string[]>([]);
const resetOverrides = ref(false);
const relinkConfirmations = ref<Record<string, boolean>>({});

const releaseFamily = ref("");
const releaseVersion = ref("");
const releaseName = ref("");
const releasePreview = ref<{
  fork: boolean;
  plan: ReturnType<typeof import("@ek-aiot/2d-editor-core").prepareMaterialRelease>;
} | null>(null);
const releaseError = ref("");
const releaseSuccess = ref("");

const canUseBatchUpgrade = computed(
  () => familyNodes.value.length > 1 && overview.value.batchTargetOptions.length > 0,
);

const hasAnyUpgradeTarget = computed(
  () => overview.value.switchableOptions.length > 0 || canUseBatchUpgrade.value,
);

const targetVersionOptions = computed(() =>
  scopeMode.value === "batch"
    ? overview.value.batchTargetOptions
    : overview.value.switchableOptions,
);

const targetVersionOptionsKey = computed(() =>
  targetVersionOptions.value.map((item) => item.type).join("\0"),
);

// Reset scope & selection only when switching target node or node version
watch(
  () => [props.node.id, props.node.type] as const,
  () => {
    const startBatch = overview.value.switchableOptions.length === 0 && canUseBatchUpgrade.value;
    scopeMode.value = startBatch ? "batch" : "single";
    const initialOptions = startBatch
      ? overview.value.batchTargetOptions
      : overview.value.switchableOptions;
    const initialTarget = initialOptions[0]?.type ?? "";
    selectedTargetType.value = initialTarget;
    selectedBatchNodeIds.value = startBatch
      ? familyNodes.value
          .filter((candidate) => candidate.type !== initialTarget)
          .map((candidate) => candidate.id)
      : [props.node.id];
    resetOverrides.value = false;
    relinkConfirmations.value = {};
  },
  { immediate: true },
);

// Reconcile selected target version without clobbering user batch selection
watch(targetVersionOptionsKey, () => {
  const options = targetVersionOptions.value;
  if (!options.some((item) => item.type === selectedTargetType.value)) {
    selectedTargetType.value = options[0]?.type ?? "";
  }
});

watch(
  () =>
    [props.node.id, props.node.type, overview.value.family, overview.value.currentName] as const,
  () => {
    releaseFamily.value = overview.value.family;
    releaseVersion.value = "";
    releaseName.value = overview.value.currentName;
    releasePreview.value = null;
    releaseError.value = "";
    releaseSuccess.value = "";
  },
  { immediate: true },
);

watch(selectedTargetType, () => {
  resetOverrides.value = false;
  relinkConfirmations.value = {};
});

watch([resetOverrides, scopeMode], () => {
  relinkConfirmations.value = {};
});

const effectiveTargetNodeIds = computed(() =>
  scopeMode.value === "single" ? [props.node.id] : selectedBatchNodeIds.value,
);

const assessments = computed<BatchAdoptNodeAssessment[]>(() => {
  if (!selectedTargetType.value) return [];
  return assessMaterialAdoptNodes(
    props.nodes,
    effectiveTargetNodeIds.value,
    props.materials,
    selectedTargetType.value,
    resetOverrides.value,
  );
});

const switchableAssessments = computed(() =>
  assessments.value.filter((item) => !item.alreadyTarget),
);

const canAdopt = computed(() => {
  if (!props.editable || !selectedTargetType.value || switchableAssessments.value.length === 0) {
    return false;
  }
  return switchableAssessments.value.every(
    (item) => !item.blocked && (!item.repair || Boolean(relinkConfirmations.value[item.nodeId])),
  );
});

const canPublish = computed(() =>
  Boolean(props.editable && props.publisher?.canPublish(overview.value.family)),
);

const canFork = computed(() => Boolean(props.editable && props.publisher));

function formatVersionLabel(version: string): string {
  return version || ma.value.versionOriginal;
}

function formatOverrides(overrides: readonly MaterialOverride[]): string {
  if (overrides.length === 0) return "—";
  const labels: Record<MaterialOverride, string> = {
    pivot: ma.value.versionOverridePivot,
    bitmapLayers: ma.value.versionOverrideBitmap,
    svgPart: ma.value.versionOverrideSvgPart,
    frameAsset: ma.value.versionOverrideFrame,
  };
  return overrides.map((key) => labels[key]).join(", ");
}

function toggleBatchNode(nodeId: string, checked: boolean | "indeterminate"): void {
  const include = checked === true;
  if (include) {
    if (!selectedBatchNodeIds.value.includes(nodeId)) {
      selectedBatchNodeIds.value = [...selectedBatchNodeIds.value, nodeId];
    }
  } else {
    selectedBatchNodeIds.value = selectedBatchNodeIds.value.filter((id) => id !== nodeId);
  }
}

function handleSelectAllBatchNodes(): void {
  selectedBatchNodeIds.value = familyNodes.value
    .filter((candidate) => candidate.type !== selectedTargetType.value)
    .map((candidate) => candidate.id);
}

function toggleRelinkConfirm(nodeId: string, checked: boolean | "indeterminate"): void {
  relinkConfirmations.value = {
    ...relinkConfirmations.value,
    [nodeId]: checked === true,
  };
}

function handleAdopt(): void {
  if (!canAdopt.value || !selectedTargetType.value) return;
  const pending = switchableAssessments.value;
  if (pending.length === 1) {
    const first = pending[0]!;
    const targetNode = props.nodes.find((item) => item.id === first.nodeId);
    if (!targetNode) return;
    const command = createAdoptMaterialCommand(
      targetNode,
      props.materials,
      selectedTargetType.value,
      first.repair,
      resetOverrides.value,
    );
    resetOverrides.value = false;
    relinkConfirmations.value = {};
    emit("executeCommand", command);
    return;
  }
  const command = createBatchAdoptMaterialCommand(
    props.nodes,
    pending.map((item) => ({
      nodeId: item.nodeId,
      ...(item.repair ? { repair: item.repair } : {}),
    })),
    props.materials,
    selectedTargetType.value,
    resetOverrides.value,
  );
  resetOverrides.value = false;
  relinkConfirmations.value = {};
  emit("executeCommand", command);
}

function clearReleaseTransient(): void {
  releasePreview.value = null;
  releaseError.value = "";
  releaseSuccess.value = "";
}

function handlePreviewRelease(fork: boolean): void {
  releaseError.value = "";
  releaseSuccess.value = "";
  const result = prepareMaterialReleasePreview(
    props.nodes,
    props.node,
    props.materials,
    props.publisher,
    {
      family: releaseFamily.value,
      version: releaseVersion.value,
      name: releaseName.value,
      fork,
    },
  );
  if (!result.ok) {
    releasePreview.value = null;
    releaseError.value = ma.value.versionReleaseError;
    return;
  }
  releasePreview.value = { fork, plan: result.plan };
}

function handleConfirmRelease(): void {
  if (!props.editable || !props.publisher || !releasePreview.value) return;
  const { plan } = releasePreview.value;
  const ok = plan.publish(props.publisher);
  if (!ok) {
    releaseError.value = ma.value.versionReleaseError;
    return;
  }
  const publishedType = plan.type;
  releasePreview.value = null;
  releaseError.value = "";
  releaseVersion.value = "";
  releaseSuccess.value = ma.value.versionReleaseSuccess.replace("{type}", publishedType);
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="material-version-editor-tab">
    <!-- Version Overview Summary -->
    <div class="ek-asset-version-summary" data-testid="version-overview-summary">
      <div class="ek-asset-version-kv">
        <span class="ek-asset-hint">{{ ma.versionFamilyLabel }}</span>
        <span class="font-semibold break-all">{{ overview.family }}</span>
      </div>
      <div class="ek-asset-version-kv">
        <span class="ek-asset-hint">{{ ma.versionCurrentLabel }}</span>
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="font-semibold tabular-nums">
            {{ formatVersionLabel(overview.currentVersion) }}
          </span>
          <Badge v-if="overview.currentMaterialMissing" variant="error">
            {{ ma.versionCurrentMissing }}
          </Badge>
          <Badge v-else-if="overview.isUpToDate" variant="live">
            {{ ma.versionUpToDate }}
          </Badge>
          <Badge v-else variant="pending">
            {{ ma.versionUpdateAvailable }}
          </Badge>
        </div>
      </div>
      <div class="ek-asset-version-kv">
        <span class="ek-asset-hint">{{ ma.versionLatestLabel }}</span>
        <span class="font-semibold tabular-nums">
          {{ overview.latestOption ? formatVersionLabel(overview.latestOption.version) : "—" }}
        </span>
      </div>
    </div>

    <p class="ek-asset-hint">{{ ma.versionAdrHint }}</p>

    <!-- Section 1: Version Diff & Upgrade / Restore -->
    <section class="ek-asset-card" data-testid="version-upgrade-section">
      <div class="ek-asset-card-head">
        <h3 class="ek-asset-card-title">
          <GitBranch class="size-3.5" aria-hidden="true" />
          <span>{{ ma.versionUpgradeTitle }}</span>
        </h3>
      </div>

      <p v-if="!hasAnyUpgradeTarget" class="ek-asset-hint">
        {{ ma.versionNoOtherVersions }}
      </p>

      <template v-else>
        <div class="ek-asset-field-grid">
          <div class="ek-asset-field ek-asset-field--full">
            <Label>{{ ma.versionTargetLabel }}</Label>
            <Select
              :model-value="selectedTargetType"
              :disabled="!props.editable || targetVersionOptions.length === 0"
              @update:model-value="selectedTargetType = String($event ?? '')"
            >
              <SelectTrigger
                size="sm"
                name="versionTarget"
                data-testid="version-target-select"
                :aria-label="ma.versionTargetLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="option in targetVersionOptions"
                  :key="option.type"
                  :value="option.type"
                >
                  {{ option.name }} · {{ formatVersionLabel(option.version)
                  }}{{ option.isLatest ? ` (${ma.versionLatestTag})` : "" }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <!-- Single vs Batch Instance Selector -->
          <div v-if="familyNodes.length > 1" class="ek-asset-field ek-asset-field--full">
            <Label>{{ ma.versionScopeLabel }}</Label>
            <div class="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                :variant="scopeMode === 'single' ? 'default' : 'outline'"
                :disabled="overview.switchableOptions.length === 0"
                data-testid="version-scope-single"
                @click="scopeMode = 'single'"
              >
                {{ ma.versionScopeSingle }}
              </Button>
              <Button
                type="button"
                size="sm"
                :variant="scopeMode === 'batch' ? 'default' : 'outline'"
                :disabled="overview.batchTargetOptions.length === 0"
                data-testid="version-scope-batch"
                @click="scopeMode = 'batch'"
              >
                {{ ma.versionScopeBatch.replace("{count}", String(familyNodes.length)) }}
              </Button>
              <Button
                v-if="scopeMode === 'batch'"
                type="button"
                size="sm"
                variant="ghost"
                data-testid="version-select-all"
                @click="handleSelectAllBatchNodes"
              >
                {{ ma.versionSelectAll }}
              </Button>
            </div>

            <div
              v-if="scopeMode === 'batch'"
              class="ek-asset-version-instance-list mt-1"
              data-testid="version-batch-list"
            >
              <label
                v-for="candidate in familyNodes"
                :key="candidate.id"
                class="flex items-center justify-between gap-2 text-xs cursor-pointer py-0.5"
              >
                <span class="flex items-center gap-2 min-w-0">
                  <Checkbox
                    :model-value="selectedBatchNodeIds.includes(candidate.id)"
                    :disabled="!props.editable || candidate.type === selectedTargetType"
                    :data-testid="`version-instance-checkbox-${candidate.id}`"
                    @update:model-value="toggleBatchNode(candidate.id, $event)"
                  />
                  <span class="truncate font-medium">{{ candidate.name || candidate.id }}</span>
                  <Badge v-if="candidate.id === props.node.id" variant="secondary">
                    {{ ma.versionCurrentTag }}
                  </Badge>
                </span>
                <Badge v-if="candidate.type === selectedTargetType" variant="live" class="shrink-0">
                  {{ ma.versionAlreadyTarget }}
                </Badge>
              </label>
            </div>
          </div>

          <div class="ek-asset-field ek-asset-field--full">
            <label class="inline-flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                :model-value="resetOverrides"
                :disabled="!props.editable"
                data-testid="version-reset-overrides"
                @update:model-value="resetOverrides = $event === true"
              />
              <span>{{ ma.versionResetOverrides }}</span>
            </label>
          </div>
        </div>

        <!-- Per-instance Diff & Explicit Relink Confirmation -->
        <div
          v-if="switchableAssessments.length > 0"
          class="flex flex-col gap-2"
          data-testid="version-diff-panel"
        >
          <div
            v-for="item in switchableAssessments"
            :key="item.nodeId"
            class="ek-asset-version-instance-row"
            :data-testid="`version-diff-item-${item.nodeId}`"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold truncate">{{ item.nodeName || item.nodeId }}</span>
              <Badge variant="outline" class="tabular-nums">
                {{ formatVersionLabel(item.currentVersion) }}
              </Badge>
            </div>

            <div class="ek-asset-version-diff-grid text-[11px]">
              <div>
                <span class="ek-asset-hint">{{ ma.versionDiffAdded }}: </span>
                <span>{{ item.added.join(", ") || "—" }}</span>
              </div>
              <div>
                <span class="ek-asset-hint">{{ ma.versionDiffRemoved }}: </span>
                <span>{{ item.removed.join(", ") || "—" }}</span>
              </div>
              <div>
                <span class="ek-asset-hint">{{ ma.versionDiffRenamed }}: </span>
                <span>{{ item.renamed.join(", ") || "—" }}</span>
              </div>
              <div>
                <span class="ek-asset-hint">{{ ma.versionDiffOverrides }}: </span>
                <span>{{ formatOverrides(item.overrides) }}</span>
              </div>
            </div>

            <div v-if="item.blocked" class="ek-asset-alert ek-asset-alert--error" role="alert">
              <AlertCircle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{{ ma.versionBlocked }}</span>
            </div>

            <label
              v-else-if="item.repair"
              class="ek-asset-alert ek-asset-alert--warning items-center cursor-pointer"
            >
              <Checkbox
                :model-value="Boolean(relinkConfirmations[item.nodeId])"
                :disabled="!props.editable"
                :data-testid="`version-relink-confirm-${item.nodeId}`"
                @update:model-value="toggleRelinkConfirm(item.nodeId, $event)"
              />
              <span>
                {{
                  ma.versionConfirmRelink
                    .replace("{node}", item.nodeName || item.nodeId)
                    .replace("{partId}", item.repair)
                }}
              </span>
            </label>
          </div>
        </div>

        <div class="flex justify-end pt-1">
          <Button
            type="button"
            size="sm"
            name="versionAdopt"
            data-testid="version-adopt-btn"
            :disabled="!canAdopt"
            @click="handleAdopt"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>
              {{
                switchableAssessments.length > 1
                  ? ma.versionApplyBatch.replace("{count}", String(switchableAssessments.length))
                  : ma.versionApplySwitch
              }}
            </span>
          </Button>
        </div>
      </template>
    </section>

    <Separator />

    <!-- Section 2: Publish New Version / Save as New Material -->
    <section class="ek-asset-card" data-testid="version-release-section">
      <div class="ek-asset-card-head">
        <h3 class="ek-asset-card-title">
          <PackagePlus class="size-3.5" aria-hidden="true" />
          <span>{{ ma.versionReleaseTitle }}</span>
        </h3>
      </div>

      <div
        v-if="overview.currentMaterialMissing"
        class="ek-asset-alert ek-asset-alert--error"
        role="alert"
      >
        <AlertCircle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{{ ma.versionCurrentMissing }}</span>
      </div>

      <template v-else>
        <div class="ek-asset-field-grid ek-asset-field-grid--3">
          <div class="ek-asset-field">
            <Label :for="`${idPrefix}-family`">{{ ma.versionMaterialId }}</Label>
            <Input
              :id="`${idPrefix}-family`"
              size="sm"
              data-testid="version-release-family"
              :model-value="releaseFamily"
              :disabled="!props.editable"
              @update:model-value="
                releaseFamily = $event;
                clearReleaseTransient();
              "
            />
          </div>
          <div class="ek-asset-field">
            <Label :for="`${idPrefix}-tag`">{{ ma.versionReleaseTag }}</Label>
            <Input
              :id="`${idPrefix}-tag`"
              size="sm"
              data-testid="version-release-tag"
              :model-value="releaseVersion"
              :disabled="!props.editable"
              @update:model-value="
                releaseVersion = $event;
                clearReleaseTransient();
              "
            />
          </div>
          <div class="ek-asset-field">
            <Label :for="`${idPrefix}-name`">{{ ma.versionReleaseName }}</Label>
            <Input
              :id="`${idPrefix}-name`"
              size="sm"
              data-testid="version-release-name"
              :model-value="releaseName"
              :disabled="!props.editable"
              @update:model-value="
                releaseName = $event;
                clearReleaseTransient();
              "
            />
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            name="versionPublish"
            data-testid="version-preview-publish"
            :disabled="!canPublish"
            @click="handlePreviewRelease(false)"
          >
            {{ ma.versionPreviewPublish }}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            name="versionSave"
            data-testid="version-preview-save"
            :disabled="!canFork"
            @click="handlePreviewRelease(true)"
          >
            {{ ma.versionSaveAsNew }}
          </Button>
        </div>

        <div
          v-if="releaseError"
          role="alert"
          class="ek-asset-alert ek-asset-alert--error"
          data-testid="version-release-error"
        >
          <AlertCircle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{{ releaseError }}</span>
        </div>

        <div
          v-if="releaseSuccess"
          role="status"
          class="ek-asset-alert ek-asset-alert--success"
          data-testid="version-release-success"
        >
          <CheckCircle2 class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{{ releaseSuccess }}</span>
        </div>

        <div
          v-if="releasePreview"
          class="ek-asset-alert ek-asset-alert--warning flex-col gap-2"
          data-testid="version-release-preview"
        >
          <div class="break-all font-medium">
            {{
              ma.versionAffectedSummary
                .replace("{type}", releasePreview.plan.type)
                .replace("{count}", String(releasePreview.plan.affected.length))
            }}
            <span v-if="releasePreview.plan.affected.length > 0">
              ({{ releasePreview.plan.affected.join(", ") }})
            </span>
          </div>
          <div class="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              name="versionConfirm"
              data-testid="version-confirm-release"
              :disabled="!props.editable"
              @click="handleConfirmRelease"
            >
              {{ releasePreview.fork ? ma.versionConfirmSave : ma.versionConfirmPublish }}
            </Button>
            <Button type="button" variant="ghost" size="sm" @click="releasePreview = null">
              {{ ma.importCancel }}
            </Button>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>
