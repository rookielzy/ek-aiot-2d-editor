import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ClipboardCheck,
  GitBranch,
  Layers,
  ListFilter,
  Lock,
  RefreshCw,
  Square,
} from "lucide-react";
import {
  checkMotionPublish,
  listMotionRules,
  listSequenceOrchestrationItems,
  listTravelMotionRules,
  projectMotionLibraryWorkbench,
  projectMotionManagerSequenceSteps,
  restoreShellFocus,
  selectionMotionNotice,
  summarizeMotionPublishIssues,
  type MaterialItem,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorLocale, ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { ShellPortalProvider } from "../../ui/portal";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ui/tabs";
import { MotionManagerAuditTab } from "./MotionManagerAuditTab";
import { MotionManagerLibraryTab } from "./MotionManagerLibraryTab";
import { MotionManagerOrchestrationTab } from "./MotionManagerOrchestrationTab";
import { MotionManagerRulesTab, type MotionManagerRulesTabHandle } from "./MotionManagerRulesTab";
import type {
  MotionManagerDataAdapter,
  MotionManagerTabId,
  OrchestrationJumpTarget,
} from "./types";

export interface MotionManagerDialogProps {
  open: boolean;
  doc: ReadonlyEditorDocument;
  revision: number;
  selectedNodeIds: readonly string[];
  materials: readonly MaterialItem[];
  editable: boolean;
  locale: ReactEditorLocale;
  messages: ReactEditorMessages;
  adapter: MotionManagerDataAdapter;
  triggerEl?: HTMLElement | null;
  shellEl?: HTMLElement | null;
  onOpenChange: (open: boolean) => void;
  onLocate: (nodeId: string, ruleKey?: string) => void;
}

export function MotionManagerDialog({
  open,
  doc,
  revision,
  selectedNodeIds,
  materials,
  editable,
  locale,
  messages,
  adapter,
  triggerEl,
  shellEl,
  onOpenChange,
  onLocate,
}: MotionManagerDialogProps) {
  const labels = messages.toolbar.motionManager;
  const wb = messages.motionManagerWorkbench;

  const [activeTab, setActiveTab] = useState<MotionManagerTabId>("rules");
  const [refreshTick, setRefreshTick] = useState(0);
  const [jumpTarget, setJumpTarget] = useState<OrchestrationJumpTarget | null>(null);
  const [tracingActive, setTracingActive] = useState(false);
  const [dialogPortalEl, setDialogPortalEl] = useState<HTMLDivElement | null>(null);

  const rulesTabRef = useRef<MotionManagerRulesTabHandle>(null);
  const stopTraceBtnRef = useRef<HTMLButtonElement>(null);
  const cancelActiveTraceRef = useRef<(() => void) | null>(null);
  const suppressTriggerRefocusRef = useRef(false);
  const wasOpenRef = useRef(false);

  const stopActiveTrace = useCallback(() => {
    const stop = cancelActiveTraceRef.current;
    cancelActiveTraceRef.current = null;
    setTracingActive(false);
    stop?.();
  }, []);

  useEffect(() => {
    if (!tracingActive) return;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        stopActiveTrace();
      }
    };
    window.addEventListener("keydown", onKeydown, true);
    return () => {
      window.removeEventListener("keydown", onKeydown, true);
    };
  }, [tracingActive, stopActiveTrace]);

  useEffect(() => stopActiveTrace, [stopActiveTrace]);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setActiveTab("rules");
      setJumpTarget(null);
      setRefreshTick((n) => n + 1);
      queueMicrotask(() => {
        rulesTabRef.current?.focusSearch();
      });
    } else if (!open && wasOpenRef.current) {
      if (!tracingActive) {
        stopActiveTrace();
      }
      if (!suppressTriggerRefocusRef.current && !tracingActive) {
        queueMicrotask(() => {
          restoreShellFocus(triggerEl ?? null, shellEl ?? null);
        });
      }
      suppressTriggerRefocusRef.current = false;
    }
    wasOpenRef.current = open;
  }, [open, tracingActive, stopActiveTrace, triggerEl, shellEl]);

  const rows = useMemo(() => {
    if (!open) return [];
    void revision;
    void refreshTick;
    return listMotionRules(doc, materials, adapter.inspectMotion);
  }, [open, doc, revision, refreshTick, materials, adapter]);

  const sequenceRows = useMemo(() => {
    if (!open) return [];
    void revision;
    void refreshTick;
    return projectMotionManagerSequenceSteps(doc, locale);
  }, [open, doc, revision, refreshTick, locale]);

  const libraryProjection = useMemo(() => {
    if (!open) {
      return { templates: [], presets: [], orphanRefs: [], allRefs: [], issueCount: 0 };
    }
    void revision;
    void refreshTick;
    return projectMotionLibraryWorkbench(doc);
  }, [open, doc, revision, refreshTick]);

  const auditResult = useMemo(() => {
    if (!open) return { issues: [], canPublish: true };
    void revision;
    void refreshTick;
    return checkMotionPublish(doc, {
      materials,
      lookup: adapter.lookupDevice,
    });
  }, [open, doc, revision, refreshTick, materials, adapter]);

  const auditSummary = useMemo(
    () => summarizeMotionPublishIssues(auditResult.issues),
    [auditResult.issues],
  );

  const orchestrationIssueCount = useMemo(() => {
    if (!open) return 0;
    void revision;
    void refreshTick;
    const brokenTravel = listTravelMotionRules(doc).filter((item) => item.pathMissing).length;
    const brokenSeq = listSequenceOrchestrationItems(doc, locale).filter(
      (item) => item.issueSeverity === "error",
    ).length;
    return brokenTravel + brokenSeq;
  }, [open, doc, revision, refreshTick, locale]);

  const selectionNotice = useMemo(() => {
    if (!open) return "";
    void revision;
    return selectionMotionNotice(doc, selectedNodeIds, labels);
  }, [open, doc, revision, selectedNodeIds, labels]);

  const handleLocate = useCallback(
    (nodeId: string, ruleKey?: string) => {
      suppressTriggerRefocusRef.current = true;
      onOpenChange(false);
      onLocate(nodeId, ruleKey);
    },
    [onOpenChange, onLocate],
  );

  const handleJumpOrchestration = useCallback(
    (section: "scene" | "travel" | "sequence", nodeId: string) => {
      setJumpTarget({ section, nodeId, nonce: Date.now() });
      setActiveTab("orchestration");
    },
    [],
  );

  const handleStartTrace = useCallback(
    (connectionIds: string[], dwellMs: number) => {
      const setTrace = adapter.setProcessTrace;
      if (!setTrace) return;
      const onFinished = () => {
        cancelActiveTraceRef.current = null;
        setTracingActive(false);
      };
      const started = setTrace(connectionIds, dwellMs, onFinished);
      if (!started) return;
      cancelActiveTraceRef.current = () => setTrace(null);
      setTracingActive(true);
      suppressTriggerRefocusRef.current = true;
      onOpenChange(false);
      queueMicrotask(() => {
        stopTraceBtnRef.current?.focus();
      });
    },
    [adapter.setProcessTrace, onOpenChange],
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="ek-motion-mgr-dialog"
          data-testid="motion-manager-dialog"
          closeLabel={labels.close}
          onKeyDown={(event) => {
            if (event.key !== "Escape") event.stopPropagation();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!suppressTriggerRefocusRef.current && !tracingActive) {
              restoreShellFocus(triggerEl ?? null, shellEl ?? null);
            }
          }}
        >
          <ShellPortalProvider container={dialogPortalEl}>
            <div className="ek-motion-mgr-header">
              <div className="ek-motion-mgr-header-top">
                <DialogHeader className="ek-motion-mgr-header-copy p-0">
                  <DialogTitle className="flex items-center gap-2">
                    <span>{labels.title}</span>
                    {!editable ? (
                      <Badge variant="outline" data-testid="motion-manager-readonly-badge">
                        <Lock className="size-3" aria-hidden="true" />
                        <span>{wb.readonlyNotice}</span>
                      </Badge>
                    ) : null}
                  </DialogTitle>
                  <DialogDescription>{wb.subtitle}</DialogDescription>
                </DialogHeader>

                <div className="ek-motion-mgr-header-actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="motion-manager-header-refresh"
                    onClick={triggerRefresh}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>{labels.refresh}</span>
                  </Button>
                </div>
              </div>

              {selectionNotice ? (
                <div
                  className="ek-motion-mgr-notice-banner"
                  data-testid="motion-manager-selection-notice"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{selectionNotice}</span>
                </div>
              ) : null}
            </div>

            <Tabs
              value={activeTab}
              className="ek-motion-mgr-tabs"
              onValueChange={(value) => setActiveTab(value as MotionManagerTabId)}
            >
              <div className="ek-motion-mgr-tablist-wrap">
                <TabsList className="ek-motion-mgr-tablist" aria-label={labels.title}>
                  <TabsTrigger
                    value="rules"
                    className="ek-motion-mgr-tab-trigger"
                    data-testid="motion-manager-tab-rules"
                    onClick={() => setActiveTab("rules")}
                  >
                    <ListFilter className="size-3.5" aria-hidden="true" />
                    <span>{wb.tabRules}</span>
                    <Badge variant="secondary">{rows.length + sequenceRows.length}</Badge>
                  </TabsTrigger>

                  <TabsTrigger
                    value="library"
                    className="ek-motion-mgr-tab-trigger"
                    data-testid="motion-manager-tab-library"
                    onClick={() => setActiveTab("library")}
                  >
                    <Layers className="size-3.5" aria-hidden="true" />
                    <span>{wb.tabLibrary}</span>
                    <Badge variant="secondary">
                      {libraryProjection.templates.length + libraryProjection.presets.length}
                    </Badge>
                    {libraryProjection.issueCount > 0 ? (
                      <Badge variant="error">{libraryProjection.issueCount}</Badge>
                    ) : null}
                  </TabsTrigger>

                  <TabsTrigger
                    value="orchestration"
                    className="ek-motion-mgr-tab-trigger"
                    data-testid="motion-manager-tab-orchestration"
                    onClick={() => setActiveTab("orchestration")}
                  >
                    <GitBranch className="size-3.5" aria-hidden="true" />
                    <span>{wb.tabOrchestration}</span>
                    {orchestrationIssueCount > 0 ? (
                      <Badge variant="error">{orchestrationIssueCount}</Badge>
                    ) : null}
                  </TabsTrigger>

                  <TabsTrigger
                    value="audit"
                    className="ek-motion-mgr-tab-trigger"
                    data-testid="motion-manager-tab-audit"
                    onClick={() => setActiveTab("audit")}
                  >
                    <ClipboardCheck className="size-3.5" aria-hidden="true" />
                    <span>{wb.tabAudit}</span>
                    {auditSummary.errorCount > 0 ? (
                      <Badge variant="error" data-testid="motion-manager-audit-error-badge">
                        {auditSummary.errorCount}
                      </Badge>
                    ) : null}
                    {auditSummary.warningCount > 0 ? (
                      <Badge variant="pending" data-testid="motion-manager-audit-warning-badge">
                        {auditSummary.warningCount}
                      </Badge>
                    ) : null}
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="rules" className="ek-motion-mgr-tab-content">
                <MotionManagerRulesTab
                  ref={rulesTabRef}
                  doc={doc}
                  revision={revision}
                  selectedNodeIds={selectedNodeIds}
                  materials={materials}
                  rows={rows}
                  sequenceRows={sequenceRows}
                  editable={editable}
                  locale={locale}
                  messages={messages}
                  adapter={adapter}
                  onRefresh={triggerRefresh}
                  onLocate={handleLocate}
                  onJumpTravel={(nodeId) => handleJumpOrchestration("travel", nodeId)}
                  onJumpSequence={(nodeId) => handleJumpOrchestration("sequence", nodeId)}
                />
              </TabsContent>

              <TabsContent value="library" className="ek-motion-mgr-tab-content">
                <MotionManagerLibraryTab
                  doc={doc}
                  revision={revision}
                  selectedNodeIds={selectedNodeIds}
                  materials={materials}
                  library={libraryProjection}
                  editable={editable}
                  messages={messages}
                  adapter={adapter}
                  onRefresh={triggerRefresh}
                  onLocate={(nodeId) => handleLocate(nodeId)}
                />
              </TabsContent>

              <TabsContent value="orchestration" className="ek-motion-mgr-tab-content">
                <MotionManagerOrchestrationTab
                  doc={doc}
                  revision={revision}
                  editable={editable}
                  locale={locale}
                  messages={messages}
                  adapter={adapter}
                  jumpTarget={jumpTarget}
                  onRefresh={triggerRefresh}
                  onStartTrace={handleStartTrace}
                />
              </TabsContent>

              <TabsContent value="audit" className="ek-motion-mgr-tab-content">
                <MotionManagerAuditTab
                  doc={doc}
                  summary={auditSummary}
                  editable={editable}
                  locale={locale}
                  messages={messages}
                  onRefresh={triggerRefresh}
                  onLocate={handleLocate}
                  onJumpSequence={(nodeId) => handleJumpOrchestration("sequence", nodeId)}
                />
              </TabsContent>
            </Tabs>
          </ShellPortalProvider>
          <div ref={setDialogPortalEl} />
        </DialogContent>
      </Dialog>

      {tracingActive ? (
        <div
          className="ek-motion-mgr-trace-floating"
          role="status"
          data-testid="motion-trace-floating-bar"
        >
          <span>{wb.processTraceTitle}</span>
          <button
            ref={stopTraceBtnRef}
            type="button"
            name="stopTrace"
            data-testid="trace-stop-btn"
            className="ek-ui-button ek-ui-button--destructive ek-ui-button--small"
            onClick={stopActiveTrace}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                stopActiveTrace();
              }
            }}
          >
            <Square className="size-3" aria-hidden="true" />
            <span>{wb.processTraceStop}</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
