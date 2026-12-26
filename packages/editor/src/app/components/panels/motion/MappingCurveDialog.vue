<script setup lang="ts">
import { computed } from "vue";
import { parseMappingTable } from "@ek-aiot/2d-editor-core";
import { AlertCircle, AlertTriangle, CheckCircle2, Plus, Trash2 } from "@lucide/vue";

import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Input } from "../../../../components/ui/input";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  open: boolean;
  editable: boolean;
  source: "piecewise" | "curve" | "linear";
  points: string;
  unitLabel: string;
  title?: string;
}>();

const emit = defineEmits<{
  "update:open": [open: boolean];
  "update:points": [points: string];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);

const isPiecewise = computed(() => props.source === "piecewise");
const colsPerRow = computed(() => (isPiecewise.value ? 3 : 2));

const rows = computed<string[][]>(() => {
  const raw = props.points.trim();
  if (!raw) return [];
  return raw.split(";").map((entry) => {
    const cells = entry.split(",").map((cell) => cell.trim());
    while (cells.length < colsPerRow.value) cells.push("");
    return cells.slice(0, colsPerRow.value);
  });
});

const parsed = computed(() => parseMappingTable({ source: props.source, points: props.points }));
const parseError = computed(() =>
  typeof parsed.value === "string"
    ? `${labels.value.repairMapping} · ${labels.value[parsed.value]}`
    : null,
);
const reversedWarning = computed(() => {
  const spans = parsed.value;
  if (typeof spans === "string") return false;
  return spans.some(
    (span, index) => span.from > span.to || (index > 0 && spans[index - 1]!.to > span.from),
  );
});

const chartPoints = computed(() => {
  if (typeof parsed.value === "string" || !parsed.value.length) return null;
  const spans = parsed.value;
  const minX = spans[0]!.start;
  const maxX = spans[spans.length - 1]!.end;
  const allY = spans.flatMap((span) => [span.from, span.to]);
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;

  const toX = (x: number) => ((x - minX) / spanX) * 100;
  const toY = (y: number) => (maxY === minY ? 20 : 40 - ((y - minY) / spanY) * 40);

  if (isPiecewise.value) {
    const segs: string[] = [];
    for (const span of spans) {
      segs.push(`${toX(span.start).toFixed(2)},${toY(span.from).toFixed(2)}`);
      segs.push(`${toX(span.end).toFixed(2)},${toY(span.to).toFixed(2)}`);
    }
    return { polyline: segs.join(" "), minX, maxX, minY, maxY };
  }
  const coords: string[] = [
    `${toX(spans[0]!.start).toFixed(2)},${toY(spans[0]!.from).toFixed(2)}`,
    ...spans.map((span) => `${toX(span.end).toFixed(2)},${toY(span.to).toFixed(2)}`),
  ];
  return { polyline: coords.join(" "), minX, maxX, minY, maxY };
});

function serializeRows(nextRows: string[][]): void {
  emit("update:points", nextRows.map((cells) => cells.join(",")).join(";"));
}

function updateCell(rowIndex: number, colIndex: number, value: string): void {
  if (!props.editable) return;
  const next = rows.value.map((cells, index) =>
    index === rowIndex ? cells.map((cell, cIdx) => (cIdx === colIndex ? value : cell)) : [...cells],
  );
  serializeRows(next);
}

function addRow(): void {
  if (!props.editable || props.source === "linear") return;
  const current = rows.value.map((cells) => [...cells]);
  const last = current[current.length - 1];
  if (isPiecewise.value) {
    const prevEnd = Number(last?.[1] ?? 0);
    const nextStart = Number.isFinite(prevEnd) ? prevEnd : 0;
    const prevOut = last?.[2] ?? "0";
    current.push([String(nextStart), String(nextStart + 50), prevOut]);
  } else {
    const prevIn = Number(last?.[0] ?? 0);
    const nextIn = Number.isFinite(prevIn) ? prevIn + 50 : 50;
    const prevOut = last?.[1] ?? "0";
    current.push([String(nextIn), prevOut]);
  }
  serializeRows(current);
}

function removeRow(rowIndex: number): void {
  if (!props.editable || props.source === "linear") return;
  const minRows = isPiecewise.value ? 1 : 2;
  if (rows.value.length <= minRows) return;
  serializeRows(rows.value.filter((_, index) => index !== rowIndex));
}
</script>

<template>
  <Dialog :open="props.open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="ek-motion-wide-dialog"
      data-testid="mapping-curve-dialog"
      :close-label="mp.closeDialog"
      @keydown.stop
    >
      <DialogHeader>
        <DialogTitle>{{ props.title || mp.mappingDialogTitle }}</DialogTitle>
        <DialogDescription>{{ mp.mappingDialogDesc }}</DialogDescription>
      </DialogHeader>

      <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        <!-- Transfer Curve Preview -->
        <section class="ek-motion-section">
          <div class="ek-motion-section-title">
            <span>{{ mp.mappingPreviewTitle }}</span>
            <span v-if="chartPoints" class="tabular-nums">
              X: {{ chartPoints.minX }}–{{ chartPoints.maxX }} · Y: {{ chartPoints.minY }}–{{
                chartPoints.maxY
              }}
              {{ props.unitLabel }}
            </span>
          </div>
          <svg
            v-if="chartPoints"
            viewBox="-3 -3 106 46"
            class="ek-motion-curve-svg h-28"
            role="img"
            :aria-label="mp.mappingPreviewTitle"
          >
            <path d="M0 0 V40 H100" stroke="currentColor" opacity="0.25" fill="none" />
            <polyline
              :points="chartPoints.polyline"
              stroke="currentColor"
              stroke-width="1.75"
              fill="none"
            />
          </svg>
          <div v-else class="ek-motion-inline-alert" role="alert">
            <AlertCircle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{{ parseError }}</span>
          </div>
          <div v-if="reversedWarning" class="ek-motion-inline-warn" role="status">
            <AlertTriangle :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{{ labels.reversed }}</span>
          </div>
        </section>

        <!-- Structured Mapping Rows -->
        <section class="ek-motion-section">
          <div
            class="grid gap-1.5 text-[11px] font-medium text-[var(--ek-text-muted)]"
            :class="isPiecewise ? 'grid-cols-[1fr_1fr_1fr_auto]' : 'grid-cols-[1fr_1fr_auto]'"
          >
            <span>{{ isPiecewise ? mp.mappingStartCol : mp.mappingInputCol }}</span>
            <span v-if="isPiecewise">{{ mp.mappingEndCol }}</span>
            <span>{{ mp.mappingOutputCol }} {{ props.unitLabel }}</span>
            <span class="w-7" />
          </div>

          <div
            v-for="(cells, rowIndex) in rows"
            :key="rowIndex"
            class="grid items-center gap-1.5"
            :class="isPiecewise ? 'grid-cols-[1fr_1fr_1fr_auto]' : 'grid-cols-[1fr_1fr_auto]'"
            :data-testid="'mapping-row-' + rowIndex"
          >
            <Input
              v-for="(cell, colIndex) in cells"
              :key="colIndex"
              size="sm"
              type="number"
              step="any"
              tabular-nums
              :disabled="!props.editable"
              :invalid="!cell.trim() || !Number.isFinite(Number(cell))"
              :aria-label="`${rowIndex + 1}-${colIndex + 1}`"
              :model-value="cell"
              @update:model-value="updateCell(rowIndex, colIndex, $event)"
            />
            <button
              v-if="props.source !== 'linear'"
              type="button"
              class="ek-motion-icon-btn ek-motion-icon-btn--danger"
              :disabled="!props.editable || rows.length <= (isPiecewise ? 1 : 2)"
              :aria-label="mp.mappingRemoveRow"
              :data-testid="'mapping-remove-' + rowIndex"
              @click="removeRow(rowIndex)"
            >
              <Trash2 :size="13" aria-hidden="true" />
            </button>
            <span v-else class="w-7" />
          </div>

          <Button
            v-if="props.source !== 'linear'"
            type="button"
            size="sm"
            variant="outline"
            class="self-start"
            :disabled="!props.editable"
            data-testid="mapping-add-row"
            @click="addRow"
          >
            <Plus :size="13" aria-hidden="true" />
            <span>{{ mp.mappingAddRow }}</span>
          </Button>
        </section>

        <!-- Raw Expression Input for Fast Paste -->
        <div class="ek-motion-field">
          <label class="ek-motion-field-label" for="ek-mapping-raw">
            {{ mp.mappingRawTableLabel }}
          </label>
          <Input
            id="ek-mapping-raw"
            size="sm"
            tabular-nums
            maxlength="2048"
            :disabled="!props.editable"
            :invalid="Boolean(parseError)"
            data-testid="mapping-raw-input"
            :model-value="props.points"
            @update:model-value="emit('update:points', $event)"
          />
        </div>
      </div>

      <DialogFooter class="justify-between">
        <div
          class="flex items-center gap-1.5 text-[11px]"
          :class="!parseError ? 'text-[var(--ek-text-muted)]' : 'text-[var(--ek-warning)]'"
          role="status"
        >
          <CheckCircle2 v-if="!parseError" :size="13" class="shrink-0" aria-hidden="true" />
          <AlertTriangle v-else :size="13" class="shrink-0" aria-hidden="true" />
          <span>{{ !parseError ? mp.syncActiveNotice : mp.syncPendingNotice }}</span>
        </div>
        <Button
          type="button"
          size="sm"
          data-testid="mapping-dialog-close"
          @click="emit('update:open', false)"
        >
          {{ mp.closeDialog }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
