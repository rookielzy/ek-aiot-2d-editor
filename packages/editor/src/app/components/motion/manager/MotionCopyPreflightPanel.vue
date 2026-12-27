<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { AlertTriangle, CheckCircle2, Copy, RefreshCw, X } from "@lucide/vue";
import {
  areCopyPlanRowsEqual,
  planMotionCopy,
  planMotionEntry,
  type CopyIssue,
  type CopyOptions,
  type CopyWizardRequest,
  type DeviceLookup,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
  type MaterialItem,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Checkbox } from "../../../../components/ui/checkbox";
import { Input } from "../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  request: CopyWizardRequest;
  doc: ReadonlyEditorDocument;
  revision: number;
  materials: readonly MaterialItem[];
  lookupDevice: DeviceLookup;
  editable: boolean;
  executeCommand: (
    command: DocumentCommand,
  ) => DocumentCommandExecutionResult["status"] | undefined;
}>();

const emit = defineEmits<{
  cancel: [];
  completed: [summary: string];
}>();

const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.toolbar.motionManager);
const wb = computed(() => runtime.messages.motionManagerWorkbench);

const mode = ref<NonNullable<CopyOptions["mode"]>>("adapt");
const merge = ref<NonNullable<CopyOptions["merge"]>>("append");
const mapping = ref<Record<string, string>>({});
const appliedMapping = ref<Record<string, string>>({});
const mappingDirty = ref(false);
const completedIds = ref<string[]>([]);
const selectedIds = ref<string[]>([]);
const keepPrevious = ref(false);
const feedbackMessage = ref("");

const isPublish = computed(() => props.request.action === "publish");
const isCopy = computed(() => props.request.action === "copy");

const titleText = computed(() => {
  if (props.request.action === "publish") return wb.value.publishWizardTitle;
  if (props.request.action === "applyEntry") return wb.value.applyWizardTitle;
  return wb.value.copyWizardTitle;
});

function buildCurrentPlan() {
  if (props.request.action !== "copy") {
    return planMotionEntry(
      props.doc,
      props.request.entryId,
      props.materials,
      props.lookupDevice,
      props.request.action === "publish" ? props.request.nodeId : undefined,
    );
  }
  const mapEntries = new Map<string, string>();
  for (const [key, value] of Object.entries(appliedMapping.value)) {
    mapEntries.set(key, value);
  }
  return planMotionCopy(props.doc, props.request.nodeId, props.materials, props.lookupDevice, {
    mode: mode.value,
    merge: merge.value,
    mapping: mapEntries,
  });
}

const planResult = computed(() => {
  void props.revision;
  try {
    return buildCurrentPlan();
  } catch {
    return null;
  }
});

const remainingRows = computed(() => {
  const completedSet = new Set(completedIds.value);
  return (planResult.value?.rows ?? []).filter((row) => !completedSet.has(row.id));
});

const compatibleRows = computed(() => remainingRows.value.filter((row) => row.issues.length === 0));

const repairCount = computed(() => remainingRows.value.length - compatibleRows.value.length);

const skippedCount = computed(() => remainingRows.value.length - selectedIds.value.length);

// Reset wizard state whenever request identity changes
watch(
  () => [
    props.request.action,
    props.request.object,
    "nodeId" in props.request ? props.request.nodeId : "",
    "entryId" in props.request ? props.request.entryId : "",
  ],
  () => {
    mode.value = "adapt";
    merge.value = "append";
    mapping.value = {};
    appliedMapping.value = {};
    mappingDirty.value = false;
    completedIds.value = [];
    keepPrevious.value = false;
    feedbackMessage.value = "";
    syncSelectionDefaults();
  },
  { immediate: true },
);

function syncSelectionDefaults(): void {
  const compatible = compatibleRows.value.map((row) => row.id);
  if (isPublish.value) {
    selectedIds.value = keepPrevious.value
      ? selectedIds.value.filter((id) => compatible.includes(id))
      : [...compatible];
  } else {
    selectedIds.value = selectedIds.value.filter((id) => compatible.includes(id));
  }
}

watch(
  () => [
    remainingRows.value.map((row) => `${row.id}:${row.issues.length}`).join("|"),
    keepPrevious.value,
  ],
  () => {
    syncSelectionDefaults();
  },
  { immediate: true },
);

watch(
  () => planResult.value?.local ?? [],
  (localKeys) => {
    const next: Record<string, string> = { ...mapping.value };
    for (const key of localKeys) {
      if (!(key in next)) next[key] = key;
    }
    mapping.value = next;
  },
  { immediate: true },
);

function toggleTarget(id: string, checked: boolean | "indeterminate"): void {
  if (checked === true) {
    if (!selectedIds.value.includes(id)) selectedIds.value = [...selectedIds.value, id];
  } else {
    selectedIds.value = selectedIds.value.filter((item) => item !== id);
  }
}

function selectAllCompatible(): void {
  selectedIds.value = compatibleRows.value.map((row) => row.id);
}

function updateMappingInput(key: string, value: string): void {
  mapping.value = { ...mapping.value, [key]: value.trim() };
  mappingDirty.value = true;
}

function applyRemap(): void {
  appliedMapping.value = { ...mapping.value };
  mappingDirty.value = false;
  feedbackMessage.value = "";
}

function handleKeepPreviousChange(checked: boolean | "indeterminate"): void {
  keepPrevious.value = checked === true;
  if (!keepPrevious.value) {
    selectedIds.value = compatibleRows.value.map((row) => row.id);
  }
}

watch(mode, () => {
  mappingDirty.value = false;
  feedbackMessage.value = "";
});

const canConfirm = computed(() => {
  if (!props.editable || !planResult.value) return false;
  const remapPending =
    isCopy.value &&
    mode.value === "adapt" &&
    planResult.value.local.length > 0 &&
    mappingDirty.value;
  if (remapPending) return false;
  if (selectedIds.value.length === 0) return false;
  if (
    isPublish.value &&
    !keepPrevious.value &&
    compatibleRows.value.length !== remainingRows.value.length
  ) {
    return false;
  }
  return true;
});

function formatIssue(issue: CopyIssue): string {
  let label: string;
  switch (issue.code) {
    case "type":
      label = labels.value.mismatch;
      break;
    case "conflict":
      label = labels.value.conflict;
      break;
    case "part":
      label = labels.value.part;
      break;
    case "invalid":
      label = labels.value.invalid;
      break;
    case "missing":
      label = labels.value.missing;
      break;
    case "pending":
      label = labels.value.pending;
      break;
    case "unit":
      label = labels.value.unit;
      break;
    case "enum":
      label = labels.value.enum;
      break;
  }
  return [label, issue.detail].filter(Boolean).join(" ");
}

function handleConfirm(): void {
  if (!canConfirm.value || !planResult.value) return;
  const ids = [...selectedIds.value];
  const freshPlan = buildCurrentPlan();
  if (!areCopyPlanRowsEqual(freshPlan.rows, planResult.value.rows)) {
    feedbackMessage.value = labels.value.failed;
    return;
  }
  const status = props.executeCommand(
    freshPlan.command(ids, keepPrevious.value ? "keepPrevious" : undefined),
  );
  if (status !== "changed") {
    feedbackMessage.value = labels.value.failed;
    return;
  }
  if (!isPublish.value && ids.length < remainingRows.value.length) {
    completedIds.value = [...completedIds.value, ...ids];
    selectedIds.value = [];
    feedbackMessage.value = `${labels.value.applied} ${completedIds.value.length}`;
    return;
  }
  const totalApplied = completedIds.value.length + ids.length;
  const totalSkipped = remainingRows.value.length - ids.length;
  emit(
    "completed",
    `${labels.value.applied} ${totalApplied} · ${labels.value.skipped} ${totalSkipped}`,
  );
}
</script>

<template>
  <section class="ek-motion-mgr-subpanel" data-testid="motion-copy-preflight-panel">
    <div class="ek-motion-mgr-subpanel-head">
      <div class="ek-motion-mgr-subpanel-title">
        <Copy class="size-3.5" aria-hidden="true" />
        <span>{{ titleText }} · {{ props.request.object }}</span>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="motion-copy-cancel"
        :aria-label="labels.cancel"
        @click="emit('cancel')"
      >
        <X class="size-3.5" aria-hidden="true" />
        <span>{{ labels.cancel }}</span>
      </Button>
    </div>

    <div v-if="isCopy" class="ek-motion-mgr-form-grid">
      <div class="ek-motion-field">
        <label class="ek-motion-field-label">{{ labels.mode }}</label>
        <Select
          :model-value="mode"
          :disabled="!props.editable"
          @update:model-value="mode = String($event) as NonNullable<CopyOptions['mode']>"
        >
          <SelectTrigger
            size="sm"
            name="copyMode"
            data-testid="motion-copy-mode-select"
            :aria-label="labels.mode"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="adapt">{{ labels.adapt }}</SelectItem>
            <SelectItem value="visual">{{ labels.visual }}</SelectItem>
            <SelectItem value="full">{{ labels.full }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="ek-motion-field">
        <label class="ek-motion-field-label">{{ labels.merge }}</label>
        <Select
          :model-value="merge"
          :disabled="!props.editable"
          @update:model-value="merge = String($event) as NonNullable<CopyOptions['merge']>"
        >
          <SelectTrigger
            size="sm"
            name="copyMerge"
            data-testid="motion-copy-merge-select"
            :aria-label="labels.merge"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="append">{{ labels.append }}</SelectItem>
            <SelectItem value="replace">{{ labels.replace }}</SelectItem>
            <SelectItem value="overwrite">{{ labels.overwrite }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    <div
      v-if="planResult?.external.length"
      class="ek-motion-mgr-notice-banner"
      data-testid="motion-copy-external-warning"
    >
      <AlertTriangle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
      <span>{{ labels.external }} · {{ planResult.external.join(", ") }}</span>
    </div>

    <div
      v-if="isCopy && planResult?.local.length"
      class="flex flex-col gap-2 rounded-md border p-2.5"
      style="border-color: var(--ek-panel-border); background: var(--ek-panel-bg)"
      data-testid="motion-copy-remap-section"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-semibold">{{ wb.fieldRemapTitle }}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-copy-remap-apply"
          :disabled="!props.editable"
          @click="applyRemap"
        >
          <RefreshCw class="size-3" aria-hidden="true" />
          <span>{{ labels.remap }}</span>
        </Button>
      </div>
      <div class="ek-motion-mgr-form-grid">
        <div v-for="key in planResult.local" :key="key" class="ek-motion-field">
          <label class="ek-motion-field-label">{{ key }} →</label>
          <Input
            size="sm"
            :model-value="mapping[key] ?? key"
            :disabled="!props.editable"
            :data-testid="`motion-copy-remap-${key}`"
            @update:model-value="updateMappingInput(key, $event)"
          />
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
      <div class="flex flex-wrap items-center gap-2" role="status" data-testid="motion-copy-stats">
        <Badge variant="live">{{ labels.compatible }} {{ compatibleRows.length }}</Badge>
        <Badge :variant="repairCount > 0 ? 'error' : 'outline'">
          {{ labels.repair }} {{ repairCount }}
        </Badge>
        <Badge variant="secondary">{{ labels.skipped }} {{ skippedCount }}</Badge>
        <Badge v-if="completedIds.length > 0" variant="live">
          {{ labels.applied }} {{ completedIds.length }}
        </Badge>
      </div>
      <div class="flex items-center gap-2">
        <label v-if="isPublish" class="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
          <Checkbox
            :model-value="keepPrevious"
            :disabled="!props.editable"
            data-testid="motion-publish-keep-previous"
            @update:model-value="handleKeepPreviousChange"
          />
          <span>{{ labels.keepPrevious }}</span>
        </label>
        <Button
          v-else
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-copy-select-compatible"
          :disabled="!props.editable || compatibleRows.length === 0"
          @click="selectAllCompatible"
        >
          <CheckCircle2 class="size-3.5" aria-hidden="true" />
          <span>{{ labels.selectAll }}</span>
        </Button>
      </div>
    </div>

    <div v-if="remainingRows.length === 0" class="ek-motion-mgr-empty">
      {{ wb.copyEmptyTargets }}
    </div>
    <div v-else class="ek-motion-mgr-checklist" data-testid="motion-copy-checklist">
      <div
        v-for="item in remainingRows"
        :key="item.id"
        class="ek-motion-mgr-checklist-row"
        :data-testid="`motion-copy-target-row-${item.id}`"
      >
        <label class="ek-motion-mgr-checklist-main">
          <Checkbox
            :model-value="selectedIds.includes(item.id)"
            :disabled="!props.editable || item.issues.length > 0 || (isPublish && !keepPrevious)"
            :data-testid="`motion-copy-target-${item.id}`"
            @update:model-value="toggleTarget(item.id, $event)"
          />
          <span class="truncate font-medium">
            {{ [item.name, item.id, item.device].filter(Boolean).join(" · ") }}
          </span>
        </label>
        <Badge
          v-if="item.issues.length === 0"
          variant="live"
          :data-testid="`motion-copy-status-${item.id}`"
        >
          {{ labels.compatible }}
        </Badge>
        <Badge v-else variant="error" :data-testid="`motion-copy-status-${item.id}`">
          {{ item.issues.map(formatIssue).join(", ") }}
        </Badge>
      </div>
    </div>

    <p v-if="feedbackMessage" class="ek-motion-inline-alert" role="status">
      {{ feedbackMessage }}
    </p>

    <div class="ek-motion-mgr-subpanel-actions">
      <Button type="button" variant="outline" size="sm" @click="emit('cancel')">
        {{ labels.cancel }}
      </Button>
      <Button
        type="button"
        variant="default"
        size="sm"
        data-testid="motion-copy-confirm"
        :disabled="!canConfirm"
        @click="handleConfirm"
      >
        {{ labels.confirm }}
      </Button>
    </div>
  </section>
</template>
