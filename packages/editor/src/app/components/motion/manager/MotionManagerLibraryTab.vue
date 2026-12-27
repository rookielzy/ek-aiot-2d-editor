<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  AlertTriangle,
  Bookmark,
  Crosshair,
  Download,
  Layers,
  Link2,
  Trash2,
  Unlink,
  Upload,
} from "@lucide/vue";
import {
  deleteMotionEntry,
  detachMotionTemplate,
  type MaterialItem,
  type MotionLibraryEntryProjection,
  type MotionLibraryWorkbenchProjection,
  type MotionTemplateReferenceSummary,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import MotionCopyPreflightPanel from "./MotionCopyPreflightPanel.vue";
import {
  formatWorkbenchMessage,
  type CopyWizardRequest,
  type MotionManagerDataAdapter,
} from "./types";

const props = defineProps<{
  doc: ReadonlyEditorDocument;
  revision: number;
  selectedNodeIds: readonly string[];
  materials: readonly MaterialItem[];
  library: MotionLibraryWorkbenchProjection;
  editable: boolean;
  adapter: MotionManagerDataAdapter;
}>();

const emit = defineEmits<{
  refresh: [];
  locate: [nodeId: string];
}>();

const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.toolbar.motionManager);
const wb = computed(() => runtime.messages.motionManagerWorkbench);

const activeWizard = ref<CopyWizardRequest | null>(null);
const pendingDelete = ref<{ readonly id: string; readonly name: string } | null>(null);
const feedback = ref("");

watch(
  () => props.editable,
  (isEditable) => {
    if (!isEditable) {
      activeWizard.value = null;
      pendingDelete.value = null;
    }
  },
);

function shortVersion(version: string): string {
  return version.length > 8 ? version.slice(0, 8) : version;
}

function resolvePublishNodeId(item: MotionLibraryEntryProjection): string | undefined {
  const selectedMatch = props.selectedNodeIds.find((id) =>
    item.publishCandidateNodeIds.includes(id),
  );
  return selectedMatch ?? item.publishCandidateNodeIds[0];
}

function openApplyWizard(entryId: string, name: string): void {
  if (!props.editable) return;
  pendingDelete.value = null;
  feedback.value = "";
  activeWizard.value = { action: "applyEntry", entryId, object: name };
}

function openPublishWizard(entryId: string, nodeId: string, objectName: string): void {
  if (!props.editable) return;
  pendingDelete.value = null;
  feedback.value = "";
  activeWizard.value = { action: "publish", entryId, nodeId, object: objectName };
}

function requestDeleteEntry(id: string, name: string): void {
  if (!props.editable) return;
  activeWizard.value = null;
  feedback.value = "";
  pendingDelete.value = { id, name };
}

function confirmDeleteEntry(): void {
  if (!props.editable || !pendingDelete.value) return;
  const status = props.adapter.executeCommand(deleteMotionEntry(pendingDelete.value.id));
  pendingDelete.value = null;
  if (status !== "changed") {
    feedback.value = labels.value.failed;
  }
  emit("refresh");
}

function handleDetach(nodeId: string): void {
  if (!props.editable) return;
  const status = props.adapter.executeCommand(detachMotionTemplate(nodeId));
  if (status !== "changed") {
    feedback.value = labels.value.failed;
  }
  emit("refresh");
}

function handleWizardCompleted(summaryText: string): void {
  activeWizard.value = null;
  feedback.value = summaryText;
  emit("refresh");
}

function refStatusBadgeVariant(
  status: MotionTemplateReferenceSummary["status"],
): "live" | "pending" | "error" {
  if (status === "linked") return "live";
  if (status === "conflict") return "pending";
  return "error";
}

function refStatusLabel(status: MotionTemplateReferenceSummary["status"]): string {
  if (status === "linked") return labels.value.linked;
  if (status === "conflict") return labels.value.collision;
  return labels.value.broken;
}

function canPublishFromRef(refItem: MotionTemplateReferenceSummary): boolean {
  if (refItem.status !== "linked") return false;
  return props.library.templates.some(
    (tpl) => tpl.entry.id === refItem.id && tpl.publishCandidateNodeIds.includes(refItem.nodeId),
  );
}
</script>

<template>
  <div class="ek-motion-mgr-stack" data-testid="motion-manager-library-tab">
    <!-- Active Preflight Wizard (Apply Entry / Publish Template) -->
    <MotionCopyPreflightPanel
      v-if="activeWizard"
      :request="activeWizard"
      :doc="props.doc"
      :revision="props.revision"
      :materials="props.materials"
      :lookup-device="props.adapter.lookupDevice"
      :editable="props.editable"
      :execute-command="props.adapter.executeCommand"
      @cancel="activeWizard = null"
      @completed="handleWizardCompleted"
    />

    <!-- Delete Confirmation Bar -->
    <section
      v-if="pendingDelete"
      class="ek-motion-mgr-subpanel"
      data-testid="motion-library-delete-confirm-panel"
    >
      <div class="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--error">
        <AlertTriangle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          {{ formatWorkbenchMessage(wb.deleteEntryConfirm, { name: pendingDelete.name }) }}
        </span>
      </div>
      <div class="ek-motion-mgr-subpanel-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-library-delete-cancel"
          @click="pendingDelete = null"
        >
          {{ labels.cancel }}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          data-testid="motion-library-delete-confirm"
          @click="confirmDeleteEntry"
        >
          {{ labels.confirm }}
        </Button>
      </div>
    </section>

    <div
      v-if="feedback"
      class="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--info"
      role="status"
      data-testid="motion-library-feedback"
    >
      {{ feedback }}
    </div>

    <!-- Section 1: Shared Templates -->
    <section class="ek-motion-mgr-section" data-testid="motion-library-templates-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <Layers class="size-3.5" aria-hidden="true" />
          <span>{{ wb.sharedTemplatesTitle }}</span>
          <Badge variant="secondary">{{ props.library.templates.length }}</Badge>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.sharedTemplatesDesc }}</p>

      <div v-if="props.library.templates.length === 0" class="ek-motion-mgr-empty">
        {{ wb.emptyTemplates }}
      </div>
      <div v-else class="ek-motion-mgr-card-list">
        <article
          v-for="item in props.library.templates"
          :key="item.entry.id"
          class="ek-motion-mgr-card"
          :class="item.hasConflict && 'ek-motion-mgr-card--warning'"
          :data-testid="`motion-library-template-${item.entry.id}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ item.entry.name }}</span>
              <Badge variant="outline">{{ wb.entryTypeLabel }}: {{ item.entry.type }}</Badge>
              <Badge variant="secondary" :title="item.entry.version">
                {{ wb.entryVersionLabel }} {{ shortVersion(item.entry.version) }}
              </Badge>
              <Badge variant="live">
                {{ formatWorkbenchMessage(wb.entryRefsCount, { count: item.linkedRefs.length }) }}
              </Badge>
              <Badge v-if="item.conflictRefs.length > 0" variant="pending">
                {{
                  formatWorkbenchMessage(wb.entryConflictCount, {
                    count: item.conflictRefs.length,
                  })
                }}
              </Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">
              <span>ID: {{ item.entry.id }}</span>
            </div>
          </div>

          <div v-if="props.editable" class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-library-apply-${item.entry.id}`"
              @click="openApplyWizard(item.entry.id, item.entry.name)"
            >
              <Download class="size-3.5" aria-hidden="true" />
              <span>{{ labels.applyEntry }}</span>
            </Button>
            <Button
              v-if="resolvePublishNodeId(item)"
              type="button"
              variant="default"
              size="sm"
              :data-testid="`motion-library-publish-${item.entry.id}`"
              @click="
                openPublishWizard(item.entry.id, resolvePublishNodeId(item)!, item.entry.name)
              "
            >
              <Upload class="size-3.5" aria-hidden="true" />
              <span>{{ wb.publishFromNode }}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :data-testid="`motion-library-delete-${item.entry.id}`"
              @click="requestDeleteEntry(item.entry.id, item.entry.name)"
            >
              <Trash2 class="size-3.5" aria-hidden="true" />
              <span>{{ wb.deleteEntry }}</span>
            </Button>
          </div>
        </article>
      </div>
    </section>

    <!-- Section 2: Independent Presets -->
    <section class="ek-motion-mgr-section" data-testid="motion-library-presets-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <Bookmark class="size-3.5" aria-hidden="true" />
          <span>{{ wb.presetsTitle }}</span>
          <Badge variant="secondary">{{ props.library.presets.length }}</Badge>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.presetsDesc }}</p>

      <div v-if="props.library.presets.length === 0" class="ek-motion-mgr-empty">
        {{ wb.emptyPresets }}
      </div>
      <div v-else class="ek-motion-mgr-card-list">
        <article
          v-for="item in props.library.presets"
          :key="item.entry.id"
          class="ek-motion-mgr-card"
          :data-testid="`motion-library-preset-${item.entry.id}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ item.entry.name }}</span>
              <Badge variant="outline">{{ wb.entryTypeLabel }}: {{ item.entry.type }}</Badge>
              <Badge variant="secondary" :title="item.entry.version">
                {{ wb.entryVersionLabel }} {{ shortVersion(item.entry.version) }}
              </Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">
              <span>ID: {{ item.entry.id }}</span>
            </div>
          </div>

          <div v-if="props.editable" class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-library-apply-${item.entry.id}`"
              @click="openApplyWizard(item.entry.id, item.entry.name)"
            >
              <Download class="size-3.5" aria-hidden="true" />
              <span>{{ labels.applyEntry }}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :data-testid="`motion-library-delete-${item.entry.id}`"
              @click="requestDeleteEntry(item.entry.id, item.entry.name)"
            >
              <Trash2 class="size-3.5" aria-hidden="true" />
              <span>{{ wb.deleteEntry }}</span>
            </Button>
          </div>
        </article>
      </div>
    </section>

    <!-- Section 3: Canvas Template References (Linked, Conflict & Missing) -->
    <section class="ek-motion-mgr-section" data-testid="motion-library-references-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <Link2 class="size-3.5" aria-hidden="true" />
          <span>{{ wb.referencesTitle }}</span>
          <Badge variant="secondary">{{ props.library.allRefs.length }}</Badge>
          <Badge v-if="props.library.issueCount > 0" variant="error">
            {{ props.library.issueCount }}
          </Badge>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.referencesDesc }}</p>

      <div v-if="props.library.allRefs.length === 0" class="ek-motion-mgr-empty">
        {{ wb.emptyReferences }}
      </div>
      <div v-else class="ek-motion-mgr-card-list">
        <article
          v-for="refItem in props.library.allRefs"
          :key="`${refItem.nodeId}:${refItem.id}`"
          class="ek-motion-mgr-card"
          :class="
            refItem.status === 'missing'
              ? 'ek-motion-mgr-card--error'
              : refItem.status === 'conflict'
                ? 'ek-motion-mgr-card--warning'
                : undefined
          "
          :data-testid="`motion-library-ref-${refItem.nodeId}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ refItem.object }} · {{ refItem.nodeId }}</span>
              <Badge :variant="refStatusBadgeVariant(refItem.status)">
                {{ refStatusLabel(refItem.status) }}
              </Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">
              <span>{{ labels.template }}: {{ refItem.name }} ({{ refItem.id }})</span>
            </div>
          </div>

          <div v-if="props.editable" class="ek-motion-mgr-card-actions">
            <Button
              v-if="canPublishFromRef(refItem)"
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-library-ref-publish-${refItem.nodeId}`"
              @click="openPublishWizard(refItem.id, refItem.nodeId, refItem.object)"
            >
              <Upload class="size-3.5" aria-hidden="true" />
              <span>{{ labels.publish }}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-library-ref-detach-${refItem.nodeId}`"
              @click="handleDetach(refItem.nodeId)"
            >
              <Unlink class="size-3.5" aria-hidden="true" />
              <span>{{ labels.detach }}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :data-testid="`motion-library-ref-locate-${refItem.nodeId}`"
              @click="emit('locate', refItem.nodeId)"
            >
              <Crosshair class="size-3.5" aria-hidden="true" />
              <span>{{ labels.locate }}</span>
            </Button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
