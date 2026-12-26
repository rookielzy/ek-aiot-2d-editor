<script setup lang="ts">
import { computed } from "vue";
import { ChevronRight, Play, Square, Trash2 } from "@lucide/vue";
import type { NodeMotionItemSummary } from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Switch } from "../../../../components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../../components/ui/tooltip";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { resolveMotionSlotIcon, resolveMotionStatusBadge } from "./motionUiHelpers";

const props = defineProps<{
  item: NodeMotionItemSummary;
  editable: boolean;
  previewing: boolean;
}>();

const emit = defineEmits<{
  open: [ruleId: string];
  toggle: [ruleId: string, enabled: boolean];
  preview: [ruleId: string];
  delete: [ruleId: string];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);

const badge = computed(() =>
  resolveMotionStatusBadge(props.item.status, props.item.statusReasonCode, mp.value),
);
const iconComponent = computed(() => resolveMotionSlotIcon(props.item.slot, props.item.subKind));
</script>

<template>
  <article
    class="ek-motion-card"
    :data-testid="'motion-rule-card-' + props.item.id"
    :data-rule-id="props.item.id"
    :data-rule-status="props.item.status"
    :data-previewing="props.previewing ? 'true' : undefined"
  >
    <div class="ek-motion-card-top">
      <button
        type="button"
        class="ek-motion-card-main"
        :data-testid="'motion-rule-open-' + props.item.id"
        :aria-label="`${mp.openRuleDetail}: ${props.item.title}`"
        @click="emit('open', props.item.id)"
      >
        <span class="ek-motion-card-icon" aria-hidden="true">
          <component :is="iconComponent" :size="14" />
        </span>
        <span class="ek-motion-card-copy">
          <span class="ek-motion-card-title-row">
            <span class="ek-motion-card-title">{{ props.item.title }}</span>
          </span>
          <span class="ek-motion-card-summary">
            <span
              v-if="props.item.colorPreview"
              class="ek-motion-color-dot"
              :style="{ backgroundColor: props.item.colorPreview }"
              aria-hidden="true"
            />
            <span class="truncate">{{ props.item.driveSummary }}</span>
          </span>
        </span>
        <ChevronRight :size="14" class="mt-1 shrink-0 opacity-50" aria-hidden="true" />
      </button>
    </div>

    <div class="ek-motion-card-footer">
      <Badge
        :variant="badge.variant"
        :title="props.item.statusReason"
        :data-testid="'motion-rule-status-' + props.item.id"
      >
        {{ badge.label }}
      </Badge>

      <div class="ek-motion-card-controls">
        <Switch
          v-if="props.item.supportsToggle"
          size="sm"
          :model-value="props.item.enabled"
          :disabled="!props.editable || !props.item.canToggle"
          :aria-label="`${mp.enableRule}: ${props.item.title}`"
          :data-testid="'motion-rule-toggle-' + props.item.id"
          @update:model-value="emit('toggle', props.item.id, $event)"
        />

        <Tooltip v-if="props.item.canPreview">
          <TooltipTrigger as-child>
            <button
              type="button"
              class="ek-motion-icon-btn"
              :data-active="props.previewing ? 'true' : undefined"
              :disabled="!props.editable"
              :aria-label="props.previewing ? mp.stopPreview : mp.previewRule"
              :aria-pressed="props.previewing"
              :data-testid="'motion-rule-preview-' + props.item.id"
              @click="emit('preview', props.item.id)"
            >
              <Square v-if="props.previewing" :size="12" aria-hidden="true" />
              <Play v-else :size="12" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {{ props.previewing ? mp.stopPreview : mp.previewRule }}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="ek-motion-icon-btn ek-motion-icon-btn--danger"
              :disabled="!props.editable"
              :aria-label="`${mp.deleteRule}: ${props.item.title}`"
              :data-testid="'motion-rule-delete-' + props.item.id"
              @click="emit('delete', props.item.id)"
            >
              <Trash2 :size="13" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ mp.deleteRule }}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  </article>
</template>
