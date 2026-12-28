import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Activity, ChevronDown, Maximize2, Minimize2, Play, SlidersHorizontal } from "lucide-react";
import {
  shouldShellHandleEscape,
  type DocumentCommand,
  type InspectorView,
  type NodeInstance,
  type ReadonlyEditorDocument,
  type ScenarioState,
  type SequenceStep,
  type SimulationRow,
  type SimulationScenario,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ui/tabs";
import { MotionDiagnosticsTab } from "./MotionDiagnosticsTab";
import { MotionSimulationTab } from "./MotionSimulationTab";
import { MotionTimelineTab, type MotionTimelineTabHandle } from "./MotionTimelineTab";

export type MotionDebugDockTab = "simulation" | "timeline" | "diagnostics";
export type MotionDebugDockDensity = "compact" | "standard";

export interface MotionDebugDockProps {
  activeTab: MotionDebugDockTab;
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  locale: "zh-CN" | "en-US";
  messages: ReactEditorMessages["motionDebugDock"];
  canSimulate: boolean;
  canOpenMotion: boolean;
  diagnosticNodes: readonly Pick<NodeInstance, "id" | "name">[];
  diagnosticIssueCount: number;
  inspectId: string;
  diagnosticView: InspectorView | undefined;
  rows: SimulationRow[] | null;
  scenario: ScenarioState;
  scenarios: readonly SimulationScenario[];
  stage: Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null;
  shellEl: HTMLElement | null;
  onTabChange: (tab: MotionDebugDockTab) => void;
  onClose: () => void;
  onToggleSimulation: () => void;
  onUpdateRow: (index: number, kind: SimulationRow["kind"] | "sample", value?: string) => void;
  onLoadScenario: (scenario?: SimulationScenario) => void;
  onConfigureScenario: (patch: Partial<Pick<ScenarioState, "name" | "time" | "rate">>) => void;
  onRecordFrame: () => void;
  onSaveScenario: () => void;
  onPlayScenario: () => void;
  onPauseScenario: () => void;
  onResetScenario: () => void;
  onSeekScenario: (position: number) => void;
  onPlaySequence: () => void;
  onPauseSequence: () => void;
  onResumeSequence: () => void;
  onStopSequence: () => void;
  onEmitSequenceEvent: (name: string) => void;
  onSetSequenceCondition: (name: string, value: boolean) => void;
  onSaveSequenceStep: (id: string, step: SequenceStep | null) => void;
  onExecuteCommand: (command: DocumentCommand) => void;
  onSelectInspectId: (id: string) => void;
  onLocateRotation: () => void;
  onLocateInput: (field: string) => void;
  onLocateStyle: (index: number, focusField?: string) => void;
  onOpenSimulationFromDiag: () => void;
}

export function MotionDebugDock({
  activeTab,
  doc,
  revision,
  editable,
  locale,
  messages: dockMsg,
  canSimulate,
  canOpenMotion,
  diagnosticNodes,
  diagnosticIssueCount,
  inspectId,
  diagnosticView,
  rows,
  scenario,
  scenarios,
  stage,
  shellEl,
  onTabChange,
  onClose,
  onToggleSimulation,
  onUpdateRow,
  onLoadScenario,
  onConfigureScenario,
  onRecordFrame,
  onSaveScenario,
  onPlayScenario,
  onPauseScenario,
  onResetScenario,
  onSeekScenario,
  onPlaySequence,
  onPauseSequence,
  onResumeSequence,
  onStopSequence,
  onEmitSequenceEvent,
  onSetSequenceCondition,
  onSaveSequenceStep,
  onExecuteCommand,
  onSelectInspectId,
  onLocateRotation,
  onLocateInput,
  onLocateStyle,
  onOpenSimulationFromDiag,
}: MotionDebugDockProps) {
  const dockRef = useRef<HTMLElement | null>(null);
  const timelineTabRef = useRef<MotionTimelineTabHandle | null>(null);
  const [density, setDensity] = useState<MotionDebugDockDensity>("compact");
  const [customHeightPx, setCustomHeightPx] = useState<number | null>(null);

  const sequenceStepCount = doc.nodes.filter((n) => Boolean(n.sequence)).length;
  const isSimActive =
    rows !== null || scenario.outcome === "playing" || scenario.outcome === "paused";

  function clampHeight(next: number): number {
    const parentHeight = dockRef.current?.parentElement?.clientHeight ?? 640;
    const maxHeight = Math.max(220, Math.round(parentHeight * 0.65));
    return Math.max(160, Math.min(maxHeight, Math.round(next)));
  }

  function toggleDensity(): void {
    setCustomHeightPx(null);
    setDensity((prev) => (prev === "compact" ? "standard" : "compact"));
  }

  function handleResizePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    const handleEl = event.currentTarget;
    const startY = event.clientY;
    const startHeight = dockRef.current?.getBoundingClientRect().height ?? 232;
    try {
      handleEl.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore in synthetic test environments
    }
    const onMove = (moveEvent: PointerEvent) => {
      setCustomHeightPx(clampHeight(startHeight + (startY - moveEvent.clientY)));
    };
    const onEnd = () => {
      handleEl.onpointermove = null;
      handleEl.onpointerup = null;
      handleEl.onpointercancel = null;
      handleEl.onlostpointercapture = null;
    };
    handleEl.onpointermove = onMove;
    handleEl.onpointerup = onEnd;
    handleEl.onpointercancel = onEnd;
    handleEl.onlostpointercapture = onEnd;
  }

  function handleResizeKeydown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const current = customHeightPx ?? (density === "compact" ? 232 : 344);
    setCustomHeightPx(clampHeight(current + (event.key === "ArrowUp" ? 24 : -24)));
  }

  function isGlobalUndoRedoShortcut(event: KeyboardEvent): boolean {
    const key = event.key.toLowerCase();
    if (event.metaKey) return key === "z";
    if (event.ctrlKey) return key === "z" || (key === "y" && !event.shiftKey);
    return false;
  }

  function handleDockKeydown(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      if (timelineTabRef.current?.cancelDrag()) {
        event.preventDefault();
        event.stopPropagation();
        event.nativeEvent.stopPropagation();
        return;
      }
      const shell =
        shellEl ?? dockRef.current?.closest<HTMLElement>(".ek-editor, .ek-editor-react") ?? null;
      if (!shouldShellHandleEscape(shell, event.nativeEvent)) return;
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopPropagation();
      onClose();
      return;
    }
    if (isGlobalUndoRedoShortcut(event.nativeEvent)) return;
    event.stopPropagation();
    event.nativeEvent.stopPropagation();
  }

  const densityClass =
    customHeightPx === null
      ? density === "compact"
        ? "ek-debug-dock--compact"
        : "ek-debug-dock--standard"
      : "";

  return (
    <section
      ref={dockRef}
      tabIndex={-1}
      role="region"
      className={`ek-debug-dock ${densityClass}`.trim()}
      style={customHeightPx !== null ? { height: `${customHeightPx}px` } : undefined}
      data-dock-density={density}
      aria-label={dockMsg.dockAriaLabel}
      data-testid="motion-debug-dock"
      onKeyDown={handleDockKeydown}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label={dockMsg.resizeHandleAria}
        className="ek-debug-dock-resize"
        data-testid="debug-dock-resize-handle"
        onPointerDown={handleResizePointerDown}
        onKeyDown={handleResizeKeydown}
      >
        <span className="ek-debug-dock-resize-pill" aria-hidden="true" />
      </div>

      <Tabs
        value={activeTab}
        className="ek-debug-dock-tabs"
        onValueChange={(value) => onTabChange(value as MotionDebugDockTab)}
      >
        <header className="ek-debug-dock-header">
          <div className="ek-debug-dock-header-left">
            <TabsList className="ek-debug-dock-tablist" aria-label={dockMsg.dockAriaLabel}>
              {canSimulate ? (
                <TabsTrigger
                  value="simulation"
                  className="ek-debug-dock-tab"
                  data-testid="debug-dock-tab-simulation"
                  onClick={() => onTabChange("simulation")}
                >
                  <Play className="size-3.5" aria-hidden="true" />
                  <span>{dockMsg.tabSimulation}</span>
                  {isSimActive ? (
                    <Badge variant="simulated" className="px-1 py-0 text-[10px]">
                      ●
                    </Badge>
                  ) : null}
                </TabsTrigger>
              ) : null}
              {canSimulate ? (
                <TabsTrigger
                  value="timeline"
                  className="ek-debug-dock-tab"
                  data-testid="debug-dock-tab-timeline"
                  onClick={() => onTabChange("timeline")}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  <span>{dockMsg.tabTimeline}</span>
                  {sequenceStepCount > 0 ? (
                    <Badge variant="secondary" className="px-1 py-0 text-[10px]">
                      {sequenceStepCount}
                    </Badge>
                  ) : null}
                </TabsTrigger>
              ) : null}
              {diagnosticNodes.length > 0 ? (
                <TabsTrigger
                  value="diagnostics"
                  className="ek-debug-dock-tab"
                  data-testid="debug-dock-tab-diagnostics"
                  onClick={() => onTabChange("diagnostics")}
                >
                  <Activity className="size-3.5" aria-hidden="true" />
                  <span>{dockMsg.tabDiagnostics}</span>
                  {diagnosticIssueCount > 0 ? (
                    <Badge variant="error" className="px-1 py-0 text-[10px]">
                      {diagnosticIssueCount}
                    </Badge>
                  ) : null}
                </TabsTrigger>
              ) : null}
            </TabsList>
          </div>

          <div className="ek-debug-dock-header-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="debug-dock-height-toggle"
              title={density === "compact" ? dockMsg.densityStandard : dockMsg.densityCompact}
              aria-label={density === "compact" ? dockMsg.densityStandard : dockMsg.densityCompact}
              onClick={toggleDensity}
            >
              {density === "compact" ? (
                <Maximize2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Minimize2 className="size-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="debug-dock-close"
              title={dockMsg.collapseDock}
              aria-label={dockMsg.collapseDock}
              onClick={onClose}
            >
              <ChevronDown className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {canSimulate ? (
          <TabsContent value="simulation" className="ek-debug-dock-content">
            {activeTab === "simulation" ? (
              <MotionSimulationTab
                doc={doc}
                revision={revision}
                editable={editable}
                rows={rows}
                scenario={scenario}
                scenarios={scenarios}
                locale={locale}
                messages={dockMsg}
                onToggleSimulation={onToggleSimulation}
                onUpdateRow={onUpdateRow}
                onLoadScenario={onLoadScenario}
                onConfigureScenario={onConfigureScenario}
                onRecordFrame={onRecordFrame}
                onSaveScenario={onSaveScenario}
                onPlayScenario={onPlayScenario}
                onPauseScenario={onPauseScenario}
                onResetScenario={onResetScenario}
                onSeekScenario={onSeekScenario}
                onPlaySequence={onPlaySequence}
                onPauseSequence={onPauseSequence}
                onResumeSequence={onResumeSequence}
                onStopSequence={onStopSequence}
                onEmitSequenceEvent={onEmitSequenceEvent}
                onSetSequenceCondition={onSetSequenceCondition}
                onSaveSequenceStep={onSaveSequenceStep}
              />
            ) : null}
          </TabsContent>
        ) : null}

        {canSimulate ? (
          <TabsContent value="timeline" className="ek-debug-dock-content">
            {activeTab === "timeline" ? (
              <MotionTimelineTab
                ref={timelineTabRef}
                doc={doc}
                revision={revision}
                editable={editable}
                locale={locale}
                messages={dockMsg}
                stage={stage}
                onSaveStep={onSaveSequenceStep}
                onExecuteCommand={onExecuteCommand}
                onSwitchToSimulation={() => onTabChange("simulation")}
              />
            ) : null}
          </TabsContent>
        ) : null}

        {diagnosticNodes.length > 0 ? (
          <TabsContent value="diagnostics" className="ek-debug-dock-content">
            {activeTab === "diagnostics" ? (
              <MotionDiagnosticsTab
                diagnosticNodes={diagnosticNodes}
                inspectId={inspectId}
                view={diagnosticView}
                locale={locale}
                messages={dockMsg}
                canOpenMotion={canOpenMotion}
                canSimulate={canSimulate}
                simActive={isSimActive}
                onSelectNodeId={onSelectInspectId}
                onLocateRotation={onLocateRotation}
                onLocateInput={onLocateInput}
                onLocateStyle={onLocateStyle}
                onOpenSimulation={onOpenSimulationFromDiag}
              />
            ) : null}
          </TabsContent>
        ) : null}
      </Tabs>
    </section>
  );
}
