<script setup lang="ts">
import { computed } from "vue";

import type { EditorAgentIssue, EditorAgentIssueSeverity } from "../../../types/agent";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";

const props = defineProps<{
  issues: readonly EditorAgentIssue[];
  nodeNamesById: Readonly<Record<string, string>>;
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.agent);
const severityOrder: EditorAgentIssueSeverity[] = ["error", "warning", "info"];

const groupedIssues = computed(() =>
  severityOrder
    .map((severity) => ({
      severity,
      issues: props.issues.filter((issue) => issue.severity === severity),
    }))
    .filter((group) => group.issues.length > 0),
);

function affectedLabel(issue: EditorAgentIssue): string {
  const labels = issue.affected.map((item: EditorAgentIssue["affected"][number]) => {
    if (item.label) return item.label;
    if (item.kind === "node" && item.id) return props.nodeNamesById[item.id] ?? item.id;
    return item.id ?? item.parentId ?? item.kind;
  });

  return labels.length > 0 ? labels.join(", ") : messages.value.unknownNode;
}

function severityClass(severity: EditorAgentIssueSeverity): string {
  if (severity === "error") return "text-[var(--ek-danger)]";
  if (severity === "warning") return "text-[var(--ek-warning)]";
  return "text-[var(--ek-text-muted)]";
}
</script>

<template>
  <div class="space-y-2">
    <div v-if="issues.length === 0" :class="[ui.card, ui.helperText]">
      {{ messages.noIssues }}
    </div>

    <section v-for="group in groupedIssues" :key="group.severity" class="space-y-2">
      <div class="flex items-center justify-between">
        <div class="text-[11px] font-semibold uppercase" :class="severityClass(group.severity)">
          {{ group.severity }}
        </div>
        <div :class="ui.helperText">{{ group.issues.length }}</div>
      </div>

      <article v-for="issue in group.issues" :key="issue.id" :class="ui.card">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-[var(--ek-text-primary)]">
              {{ issue.message }}
            </div>
            <div class="mt-1 text-[11px] text-[var(--ek-text-muted)]">
              {{ issue.category }} · {{ issue.code }}
            </div>
          </div>
          <div :class="ui.helperText">{{ issue.severity }}</div>
        </div>

        <div class="mt-2 text-[11px] text-[var(--ek-text-muted)]">
          {{ messages.affected }}: {{ affectedLabel(issue) }}
        </div>
        <div v-if="issue.suggestion" class="mt-2 text-[11px] text-[var(--ek-text-primary)]">
          {{ issue.suggestion }}
        </div>
      </article>
    </section>
  </div>
</template>
