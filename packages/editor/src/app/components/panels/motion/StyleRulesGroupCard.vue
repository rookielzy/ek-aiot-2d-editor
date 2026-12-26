<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowDown, ArrowUp, GripVertical, Palette, Play, Plus, Square } from "@lucide/vue";
import type { NodeStyleGroupSummary, NodeStyleRuleSummary } from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../../components/ui/tooltip";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { resolveMotionStatusBadge } from "./motionUiHelpers";

const props = defineProps<{
  group: NodeStyleGroupSummary;
  editable: boolean;
  previewingRuleId: string | null;
}>();

const emit = defineEmits<{
  openRule: [ruleId: string];
  reorder: [fromIndex: number, toIndex: number];
  soloPreview: [ruleId: string];
  addRule: [];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);

const groupBadge = computed(() =>
  resolveMotionStatusBadge(props.group.status, props.group.statusReasonCode, mp.value),
);

const dragIndex = ref<number | null>(null);
const dragOverIndex = ref<number | null>(null);

function onDragStart(event: DragEvent, index: number, rule: NodeStyleRuleSummary): void {
  if (!props.editable) {
    event.preventDefault();
    return;
  }
  dragIndex.value = index;
  event.dataTransfer?.setData("text/plain", rule.id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onDragOver(index: number): void {
  if (!props.editable || dragIndex.value === null) return;
  dragOverIndex.value = index;
}

function onDragLeave(index: number): void {
  if (dragOverIndex.value === index) dragOverIndex.value = null;
}

function onDrop(index: number): void {
  if (!props.editable || dragIndex.value === null) {
    dragIndex.value = null;
    dragOverIndex.value = null;
    return;
  }
  const from = dragIndex.value;
  dragIndex.value = null;
  dragOverIndex.value = null;
  if (from !== index) emit("reorder", from, index);
}

function onDragEnd(): void {
  dragIndex.value = null;
  dragOverIndex.value = null;
}

function rowStatusBadge(rule: NodeStyleRuleSummary) {
  if (rule.status === "live" || rule.status === "simulated") return null;
  return resolveMotionStatusBadge(rule.status, rule.statusReasonCode, mp.value);
}
</script>

<template>
  <section
    class="ek-motion-style-group"
    data-testid="style-rules-group-card"
    :aria-label="`${props.group.title} · ${props.group.count}`"
  >
    <header class="ek-motion-style-group-head">
      <div class="ek-motion-style-group-title">
        <Palette :size="14" class="shrink-0" aria-hidden="true" />
        <span class="truncate">{{ props.group.title }} · {{ props.group.count }}</span>
        <Badge :variant="groupBadge.variant" :title="props.group.statusReason">
          {{ groupBadge.label }}
        </Badge>
      </div>
      <span class="ek-motion-style-priority-hint" data-testid="style-priority-hint">
        {{ mp.topPriorityHint }}
      </span>
    </header>

    <div class="ek-motion-style-rows" role="list">
      <div
        v-for="(rule, index) in props.group.rules"
        :key="rule.id"
        role="listitem"
        class="ek-motion-style-row"
        :data-testid="'style-rule-row-' + rule.ruleId"
        :data-style-index="index"
        :data-drag-over="dragOverIndex === index && dragIndex !== index ? 'true' : undefined"
        :data-previewing="props.previewingRuleId === rule.id ? 'true' : undefined"
        @dragover.prevent="onDragOver(index)"
        @dragleave="onDragLeave(index)"
        @drop.prevent="onDrop(index)"
      >
        <span
          class="ek-motion-style-drag-handle"
          :draggable="props.editable"
          :data-disabled="!props.editable ? 'true' : undefined"
          :data-testid="'style-drag-handle-' + rule.ruleId"
          :title="mp.dragToReorder"
          :aria-label="`${mp.dragToReorder}: ${rule.title}`"
          @dragstart="onDragStart($event, index, rule)"
          @dragend="onDragEnd"
        >
          <GripVertical :size="13" aria-hidden="true" />
        </span>

        <button
          type="button"
          class="ek-motion-style-row-main"
          :data-testid="'style-rule-open-' + rule.ruleId"
          :aria-label="`${mp.openRuleDetail}: ${rule.title}`"
          @click="emit('openRule', rule.id)"
        >
          <span class="ek-motion-style-row-head">
            <span
              v-if="rule.colorPreview"
              class="ek-motion-color-dot"
              :style="{ backgroundColor: rule.colorPreview }"
              aria-hidden="true"
            />
            <span
              v-if="rule.secondaryColor"
              class="ek-motion-color-dot"
              :style="{ backgroundColor: rule.secondaryColor }"
              aria-hidden="true"
            />
            <span class="ek-motion-style-row-name">{{ rule.title }}</span>
            <Badge
              v-if="rowStatusBadge(rule)"
              :variant="rowStatusBadge(rule)!.variant"
              :title="rule.statusReason"
            >
              {{ rowStatusBadge(rule)!.label }}
            </Badge>
          </span>
          <span class="ek-motion-style-row-cond">{{ rule.conditionSummary }}</span>
        </button>

        <div class="ek-motion-style-row-actions">
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="ek-motion-icon-btn"
                :disabled="!props.editable || index === 0"
                :aria-label="`${mp.moveUp}: ${rule.title}`"
                :data-testid="'style-move-up-' + rule.ruleId"
                @click="emit('reorder', index, index - 1)"
              >
                <ArrowUp :size="12" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ mp.moveUp }}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="ek-motion-icon-btn"
                :disabled="!props.editable || index === props.group.rules.length - 1"
                :aria-label="`${mp.moveDown}: ${rule.title}`"
                :data-testid="'style-move-down-' + rule.ruleId"
                @click="emit('reorder', index, index + 1)"
              >
                <ArrowDown :size="12" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ mp.moveDown }}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="ek-motion-icon-btn"
                :disabled="!props.editable"
                :data-active="props.previewingRuleId === rule.id ? 'true' : undefined"
                :aria-pressed="props.previewingRuleId === rule.id"
                :aria-label="
                  props.previewingRuleId === rule.id
                    ? `${mp.stopSoloPreview}: ${rule.title}`
                    : `${mp.soloPreview}: ${rule.title}`
                "
                :data-testid="'style-solo-preview-' + rule.ruleId"
                @click="emit('soloPreview', rule.id)"
              >
                <Square v-if="props.previewingRuleId === rule.id" :size="12" aria-hidden="true" />
                <Play v-else :size="12" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {{ props.previewingRuleId === rule.id ? mp.stopSoloPreview : mp.soloPreview }}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>

    <Button
      type="button"
      size="sm"
      variant="outline"
      data-ek-ui-control=""
      class="w-full"
      :disabled="!props.editable"
      data-testid="style-group-add-rule"
      @click="emit('addRule')"
    >
      <Plus :size="13" aria-hidden="true" />
      <span>{{ mp.addStyleRule }}</span>
    </Button>
  </section>
</template>
