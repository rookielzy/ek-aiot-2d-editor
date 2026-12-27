<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  AlertTriangle,
  ClipboardCheck,
  GitBranch,
  Layers,
  ListFilter,
  Lock,
  RefreshCw,
} from "@lucide/vue";
import {
  checkMotionPublish,
  countMotionOrchestrationIssues,
  listMotionRules,
  projectMotionLibraryWorkbench,
  projectMotionManagerSequenceSteps,
  restoreShellFocus,
  selectionMotionNotice,
  summarizeMotionPublishIssues,
  type MaterialItem,
  type MotionManagerDataAdapter,
  type MotionManagerTabId,
  type OrchestrationJumpTarget,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../../components/ui/tabs";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import MotionManagerAuditTab from "./MotionManagerAuditTab.vue";
import MotionManagerLibraryTab from "./MotionManagerLibraryTab.vue";
import MotionManagerOrchestrationTab from "./MotionManagerOrchestrationTab.vue";
import MotionManagerPortalScope from "./MotionManagerPortalScope.vue";
import MotionManagerRulesTab from "./MotionManagerRulesTab.vue";

const props = defineProps<{
  open: boolean;
  doc: ReadonlyEditorDocument;
  revision: number;
  selectedNodeIds: readonly string[];
  materials: readonly MaterialItem[];
  editable: boolean;
  canProcessTrace?: boolean;
  adapter: MotionManagerDataAdapter;
  triggerEl?: HTMLElement | null;
  shellEl?: HTMLElement | null;
}>();

const emit = defineEmits<{
  "update:open": [open: boolean];
  locate: [nodeId: string, ruleKey?: string];
  launchProcessTrace: [];
}>();

const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.toolbar.motionManager);
const wb = computed(() => runtime.messages.motionManagerWorkbench);

const activeTab = ref<MotionManagerTabId>("rules");
const refreshTick = ref(0);
const jumpTarget = ref<OrchestrationJumpTarget | null>(null);
const rulesTabRef = ref<{ focusSearch(): void } | null>(null);
const suppressTriggerRefocus = ref(false);

function triggerRefresh(): void {
  refreshTick.value += 1;
}

const rows = computed(() => {
  if (!props.open) return [];
  void props.revision;
  void refreshTick.value;
  return listMotionRules(props.doc, props.materials, props.adapter.inspectMotion);
});

const sequenceRows = computed(() => {
  if (!props.open) return [];
  void props.revision;
  void refreshTick.value;
  return projectMotionManagerSequenceSteps(props.doc, runtime.locale);
});

const libraryProjection = computed(() => {
  if (!props.open) {
    return { templates: [], presets: [], orphanRefs: [], allRefs: [], issueCount: 0 };
  }
  void props.revision;
  void refreshTick.value;
  return projectMotionLibraryWorkbench(props.doc);
});

const auditResult = computed(() => {
  if (!props.open) return { issues: [], canPublish: true };
  void props.revision;
  void refreshTick.value;
  return checkMotionPublish(props.doc, {
    materials: props.materials,
    lookup: props.adapter.lookupDevice,
  });
});

const auditSummary = computed(() => summarizeMotionPublishIssues(auditResult.value.issues));

const orchestrationIssueCount = computed(() => {
  if (!props.open) return 0;
  void props.revision;
  void refreshTick.value;
  return countMotionOrchestrationIssues(props.doc, runtime.locale);
});

const selectionNotice = computed(() => {
  if (!props.open) return "";
  void props.revision;
  return selectionMotionNotice(props.doc, props.selectedNodeIds, labels.value);
});

watch(
  () => props.open,
  (isOpen, wasOpen) => {
    if (isOpen) {
      suppressTriggerRefocus.value = false;
      activeTab.value = "rules";
      jumpTarget.value = null;
      refreshTick.value += 1;
      void nextTick(() => {
        rulesTabRef.value?.focusSearch();
      });
    } else if (wasOpen) {
      if (!suppressTriggerRefocus.value) {
        void nextTick(() => {
          restoreShellFocus(props.triggerEl ?? null, props.shellEl ?? null);
        });
      }
    }
  },
);

function selectTab(nextTab: MotionManagerTabId): void {
  activeTab.value = nextTab;
  if (nextTab === "audit") {
    triggerRefresh();
  }
}

function handleDialogOpenChange(nextOpen: boolean): void {
  if (!nextOpen) {
    emit("update:open", false);
  }
}

function handleLocate(nodeId: string, ruleKey?: string): void {
  suppressTriggerRefocus.value = true;
  emit("update:open", false);
  emit("locate", nodeId, ruleKey);
}

function handleJumpOrchestration(section: "scene" | "travel" | "sequence", nodeId: string): void {
  jumpTarget.value = { section, nodeId, nonce: Date.now() };
  activeTab.value = "orchestration";
}

function handleLaunchProcessTrace(): void {
  suppressTriggerRefocus.value = true;
  emit("update:open", false);
  emit("launchProcessTrace");
}

function handleCloseAutoFocus(event: Event): void {
  event.preventDefault();
  if (!suppressTriggerRefocus.value) {
    restoreShellFocus(props.triggerEl ?? null, props.shellEl ?? null);
  }
}

function handleDialogKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") {
    event.stopPropagation();
  }
}
</script>

<template>
  <Dialog :open="props.open" @update:open="handleDialogOpenChange">
    <DialogContent
      class="ek-motion-mgr-dialog"
      data-testid="motion-manager-dialog"
      :close-label="labels.close"
      @keydown="handleDialogKeydown"
      @close-auto-focus="handleCloseAutoFocus"
    >
      <MotionManagerPortalScope>
        <div class="ek-motion-mgr-header">
          <div class="ek-motion-mgr-header-top">
            <DialogHeader class="ek-motion-mgr-header-copy p-0">
              <DialogTitle class="flex items-center gap-2">
                <span>{{ labels.title }}</span>
                <Badge
                  v-if="!props.editable"
                  variant="outline"
                  data-testid="motion-manager-readonly-badge"
                >
                  <Lock class="size-3" aria-hidden="true" />
                  <span>{{ wb.readonlyNotice }}</span>
                </Badge>
              </DialogTitle>
              <DialogDescription>{{ wb.subtitle }}</DialogDescription>
            </DialogHeader>

            <div class="ek-motion-mgr-header-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="motion-manager-header-refresh"
                @click="triggerRefresh"
              >
                <RefreshCw class="size-3.5" aria-hidden="true" />
                <span>{{ labels.refresh }}</span>
              </Button>
            </div>
          </div>

          <div
            v-if="selectionNotice"
            class="ek-motion-mgr-notice-banner"
            data-testid="motion-manager-selection-notice"
          >
            <AlertTriangle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{{ selectionNotice }}</span>
          </div>
        </div>

        <Tabs
          :model-value="activeTab"
          class="ek-motion-mgr-tabs"
          @update:model-value="selectTab(String($event) as MotionManagerTabId)"
        >
          <div class="ek-motion-mgr-tablist-wrap">
            <TabsList class="ek-motion-mgr-tablist" :aria-label="labels.title">
              <TabsTrigger
                value="rules"
                class="ek-motion-mgr-tab-trigger"
                data-testid="motion-manager-tab-rules"
                @click="selectTab('rules')"
              >
                <ListFilter class="size-3.5" aria-hidden="true" />
                <span>{{ wb.tabRules }}</span>
                <Badge variant="secondary">{{ rows.length + sequenceRows.length }}</Badge>
              </TabsTrigger>

              <TabsTrigger
                value="library"
                class="ek-motion-mgr-tab-trigger"
                data-testid="motion-manager-tab-library"
                @click="selectTab('library')"
              >
                <Layers class="size-3.5" aria-hidden="true" />
                <span>{{ wb.tabLibrary }}</span>
                <Badge variant="secondary">
                  {{ libraryProjection.templates.length + libraryProjection.presets.length }}
                </Badge>
                <Badge v-if="libraryProjection.issueCount > 0" variant="error">
                  {{ libraryProjection.issueCount }}
                </Badge>
              </TabsTrigger>

              <TabsTrigger
                value="orchestration"
                class="ek-motion-mgr-tab-trigger"
                data-testid="motion-manager-tab-orchestration"
                @click="selectTab('orchestration')"
              >
                <GitBranch class="size-3.5" aria-hidden="true" />
                <span>{{ wb.tabOrchestration }}</span>
                <Badge v-if="orchestrationIssueCount > 0" variant="error">
                  {{ orchestrationIssueCount }}
                </Badge>
              </TabsTrigger>

              <TabsTrigger
                value="audit"
                class="ek-motion-mgr-tab-trigger"
                data-testid="motion-manager-tab-audit"
                @click="selectTab('audit')"
              >
                <ClipboardCheck class="size-3.5" aria-hidden="true" />
                <span>{{ wb.tabAudit }}</span>
                <Badge
                  v-if="auditSummary.errorCount > 0"
                  variant="error"
                  data-testid="motion-manager-audit-error-badge"
                >
                  {{ auditSummary.errorCount }}
                </Badge>
                <Badge
                  v-if="auditSummary.warningCount > 0"
                  variant="pending"
                  data-testid="motion-manager-audit-warning-badge"
                >
                  {{ auditSummary.warningCount }}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="rules" class="ek-motion-mgr-tab-content">
            <MotionManagerRulesTab
              ref="rulesTabRef"
              :doc="props.doc"
              :revision="props.revision"
              :selected-node-ids="props.selectedNodeIds"
              :materials="props.materials"
              :rows="rows"
              :sequence-rows="sequenceRows"
              :editable="props.editable"
              :adapter="props.adapter"
              @refresh="triggerRefresh"
              @locate="handleLocate"
              @jump-travel="handleJumpOrchestration('travel', $event)"
              @jump-sequence="handleJumpOrchestration('sequence', $event)"
            />
          </TabsContent>

          <TabsContent value="library" class="ek-motion-mgr-tab-content">
            <MotionManagerLibraryTab
              :doc="props.doc"
              :revision="props.revision"
              :selected-node-ids="props.selectedNodeIds"
              :materials="props.materials"
              :library="libraryProjection"
              :editable="props.editable"
              :adapter="props.adapter"
              @refresh="triggerRefresh"
              @locate="handleLocate($event)"
            />
          </TabsContent>

          <TabsContent value="orchestration" class="ek-motion-mgr-tab-content">
            <MotionManagerOrchestrationTab
              :doc="props.doc"
              :revision="props.revision"
              :editable="props.editable"
              :can-process-trace="props.canProcessTrace"
              :adapter="props.adapter"
              :jump-target="jumpTarget"
              @refresh="triggerRefresh"
              @launch-process-trace="handleLaunchProcessTrace"
            />
          </TabsContent>

          <TabsContent value="audit" class="ek-motion-mgr-tab-content">
            <MotionManagerAuditTab
              :doc="props.doc"
              :summary="auditSummary"
              :editable="props.editable"
              @refresh="triggerRefresh"
              @locate="handleLocate"
              @jump-sequence="handleJumpOrchestration('sequence', $event)"
            />
          </TabsContent>
        </Tabs>
      </MotionManagerPortalScope>
    </DialogContent>
  </Dialog>
</template>
