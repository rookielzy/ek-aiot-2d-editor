import type { ReactNode } from "react";
import {
  exportFrames,
  type FrameSettings,
  parseStillSource,
  stillPngFilename,
  stillPngOptions,
  type ExportPngOptions,
  exportProjectPackage,
  readProjectImage,
  importProjectFile,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { EditorMode, EditorTool, parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";
import type { EditorController } from "../controller/editorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";
import { downloadBlob, downloadJson } from "../utils/download";
import { buildExportFilename, buildPngFilename } from "../utils/filename";

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "./ui/dropdown-menu";

import { ToolbarAvailability } from "./ToolbarAvailability";

const ZOOM_STEP_MULTIPLIER = 1.05;
const FEEDBACK_LIMIT = 160;
const PNG_PIXEL_RATIOS = [1, 2, 3] as const;

export type PngPixelRatio = (typeof PNG_PIXEL_RATIOS)[number];

type IoMessage = {
  kind: "success" | "error";
  text: string;
};

type ToolbarActionResult =
  | ReturnType<EditorController["actions"]["undo"]>
  | ReturnType<EditorController["actions"]["redo"]>
  | ReturnType<EditorController["actions"]["copySelectedNodes"]>
  | ReturnType<EditorController["actions"]["pasteClipboard"]>
  | ReturnType<EditorController["actions"]["deleteSelectedNodes"]>;

export type EditorToolbarProps = {
  allowSimulation?: boolean;
  onProject?: (items: MaterialItem[]) => void;
  children?: ReactNode;
  showViewControls?: boolean;
  className?: string;
  messages?: ReactEditorMessages;
  getPngBlob: (pixelRatio: PngPixelRatio, request?: ExportPngOptions) => Promise<Blob>;
  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
  onOpenDataSources?: () => void;
};

function truncateMessage(text: string): string {
  if (text.length <= FEEDBACK_LIMIT) return text;
  return `${text.slice(0, FEEDBACK_LIMIT - 1)}…`;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function confirmOverwrite(message: string): boolean {
  if (typeof window === "undefined" || typeof window.confirm !== "function") return true;
  return window.confirm(message);
}

function isPngPixelRatio(value: number): value is PngPixelRatio {
  return value === 1 || value === 2 || value === 3;
}

export function EditorToolbar({
  allowSimulation,
  onProject,
  children,
  showViewControls = true,
  className,
  messages = DEFAULT_REACT_EDITOR_MESSAGES,
  getPngBlob,
  zoomBy,
  resetView,
  fitToWorld,
  onOpenDataSources,
}: EditorToolbarProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const projectInput = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [ioMessage, setIoMessage] = useState<IoMessage | null>(null);
  const [pngPixelRatio, setPngPixelRatio] = useState<PngPixelRatio>(2);
  const [pngSource, setPngSource] = useState("current"),
    [pngTime, setPngTime] = useState(0),
    [transparent, setTransparent] = useState(false);
  const [job, setJob] = useState<AbortController>();
  const exportingPng = !!job;
  const scenarios =
    allowSimulation && snapshot.mode !== EditorMode.DISPLAY
      ? (snapshot.document.canvas.motion?.scenarios ?? [])
      : [];
  const simulationSelected = scenarios.some((s) => "simulation:" + s.name === pngSource);
  const choice = parseStillSource(pngSource, pngTime, scenarios);

  const [format, setFormat] = useState<"png" | FrameSettings["format"]>("png");
  const animation = simulationSelected && format !== "png";
  const [end, setEnd] = useState(1000),
    [fps, setFps] = useState(10),
    [loops, setLoops] = useState(1),
    [progress, setProgress] = useState("");
  useEffect(() => () => job?.abort(), [job]);
  useEffect(() => {
    setJob(undefined);
  }, [snapshot.mode, allowSimulation]);
  const readonlyMode = snapshot.mode !== EditorMode.EDIT;
  const selectedCount = snapshot.selectedNodeIds.length;
  const activeTool = snapshot.session.activeTool;

  function clearIoMessage(): void {
    setIoMessage(null);
  }

  function setErrorFeedback(prefix: string, error: unknown, fallback: string): void {
    setIoMessage({
      kind: "error",
      text: truncateMessage(`${prefix}: ${getErrorMessage(error, fallback)}`),
    });
  }

  function onPaste() {
    clearIoMessage();
    const result = controller.actions.pasteClipboard();
    if (result.status === "failed")
      setIoMessage({ kind: "error", text: truncateMessage(result.message) });
    if (result.status !== "changed") return;
    const missing = [
      ...(result.output?.missingMaterialRefs ?? []),
      ...(result.output?.missingTemplateRefs ?? []),
    ];
    if (missing.length)
      setIoMessage({
        kind: "error",
        text: messages.toolbar.missingProject + " · " + missing.join(", "),
      });
  }
  function runEditorAction(action: () => ToolbarActionResult): void {
    clearIoMessage();
    const result = action();
    if (result.status !== "failed") return;
    setIoMessage({
      kind: "error",
      text: truncateMessage(result.message ?? messages.feedback.readFileFailedFallback),
    });
  }

  function onExportJson(): void {
    clearIoMessage();
    try {
      const doc = controller.exportDocument();
      downloadJson(buildExportFilename(), JSON.stringify(doc, null, 2));
      setIoMessage({ kind: "success", text: messages.feedback.exportJsonSuccess });
    } catch (error) {
      setErrorFeedback(
        messages.feedback.exportJsonFailedFallback,
        error,
        messages.feedback.exportJsonUnknownDetail,
      );
    }
  }

  async function onExportProject() {
    try {
      const data = await exportProjectPackage(
        controller.exportDocument(),
        controller.getSnapshot().materials,
        readProjectImage,
      );
      downloadJson(buildExportFilename().replace(/\.json$/, ".ekproject"), data);
      setIoMessage({ kind: "success", text: messages.toolbar.exportProject });
    } catch (error) {
      setIoMessage({
        kind: "error",
        text: truncateMessage(messages.toolbar.exportProject + " · " + String(error)),
      });
    }
  }
  async function onProjectFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const issues = await importProjectFile(
        file,
        controller,
        () => controller.getSnapshot().materials,
        () =>
          projectInput.current?.isConnected === true &&
          controller.getSnapshot().mode === EditorMode.EDIT &&
          window.confirm(messages.feedback.importOverwriteConfirm),
        (items) => onProject?.(items),
        (ids) => controller.actions.setSelectedNodeIds(ids),
      );
      if (issues)
        setIoMessage(
          issues.length
            ? { kind: "error", text: messages.toolbar.missingProject + " · " + issues.join(", ") }
            : { kind: "success", text: messages.feedback.importSuccess },
        );
    } catch (error) {
      setIoMessage({
        kind: "error",
        text: truncateMessage(messages.feedback.importFailedPrefix + " · " + String(error)),
      });
    }
  }
  function onImportJsonClick(): void {
    clearIoMessage();
    importInputRef.current?.click();
  }

  async function onImportFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (!file) return;

    let text = "";
    try {
      text = await file.text();
    } catch (error) {
      setErrorFeedback(
        messages.feedback.importFailedPrefix,
        error,
        messages.feedback.readFileFailedFallback,
      );
      return;
    }

    const parsed = parseEditorDocumentJson(text);
    if (!parsed.ok) {
      setIoMessage({
        kind: "error",
        text: truncateMessage(`${messages.feedback.importFailedPrefix}: ${parsed.error}`),
      });
      return;
    }

    if (!confirmOverwrite(messages.feedback.importOverwriteConfirm)) return;

    const result = controller.importDocument(parsed.value);
    if (result.status !== "failed") {
      setIoMessage({ kind: "success", text: messages.feedback.importSuccess });
      return;
    }
    setErrorFeedback(
      messages.feedback.importFailedPrefix,
      new Error(result.message),
      messages.feedback.readFileFailedFallback,
    );
  }

  function onPngPixelRatioChange(event: ChangeEvent<HTMLSelectElement>): void {
    const value = Number(event.currentTarget.value);
    if (isPngPixelRatio(value)) setPngPixelRatio(value);
  }

  async function onExportPng(): Promise<void> {
    if (!choice) return;
    clearIoMessage();
    const controller = new AbortController();
    setJob(controller);
    try {
      const request = stillPngOptions(
        snapshot.document,
        choice,
        transparent,
        pngPixelRatio,
        controller.signal,
      );

      setProgress("");
      const blob =
        animation && request.source === "simulation"
          ? await exportFrames(
              request,
              { format, end, fps, loops },
              (frame) => getPngBlob(pngPixelRatio, frame),
              (done, total) => setProgress(done + "/" + total),
            )
          : await getPngBlob(pngPixelRatio, request);
      if (controller.signal.aborted) return;
      downloadBlob(
        animation ? "simulation." + format : stillPngFilename(buildPngFilename(), request),
        blob,
      );
      setIoMessage({
        kind: "success",
        text: animation
          ? messages.toolbar.frameSaved
          : request.source === "current"
            ? messages.feedback.exportPngSuccess
            : messages.toolbar.pngSaved,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrorFeedback(
        messages.feedback.exportPngFailedFallback,
        error,
        messages.feedback.exportPngUnknownDetail,
      );
    } finally {
      if (!controller.signal.aborted) setJob(undefined);
    }
  }

  function onViewAction(action: () => void): void {
    clearIoMessage();
    try {
      action();
    } catch (error) {
      setErrorFeedback(
        messages.feedback.exportPngFailedFallback,
        error,
        messages.feedback.exportPngUnknownDetail,
      );
    }
  }

  function toolButtonClass(tool: EditorTool): string {
    return [
      "ek-editor-react__toolbar-button",
      activeTool === tool ? "ek-editor-react__toolbar-button--active" : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  const rootClassName = ["ek-editor-react__toolbar", className].filter(Boolean).join(" ");

  return (
    <header className={rootClassName}>
      <div className="ek-editor-react__toolbar-brand">{messages.shell.brand}</div>

      <div className="ek-editor-react__toolbar-controls">
        <span className="ek-editor-react__toolbar-count">
          {messages.shell.nodesCount}: {snapshot.document.nodes.length}
        </span>

        {!readonlyMode ? (
          <>
            <input
              ref={importInputRef}
              className="ek-editor-react__hidden-input"
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                void onImportFileChange(event);
              }}
            />
            <input
              hidden
              type="file"
              accept=".ekproject"
              ref={projectInput}
              onChange={onProjectFile}
            />

            <button
              type="button"
              className={toolButtonClass(EditorTool.SELECT)}
              title={messages.toolbar.select}
              aria-pressed={activeTool === EditorTool.SELECT}
              onClick={() => {
                controller.actions.setActiveTool(EditorTool.SELECT);
              }}
            >
              {messages.toolbar.select}
            </button>
            <button
              type="button"
              className={toolButtonClass(EditorTool.DRAW_PIPE)}
              title={messages.toolbar.pipeDraw}
              aria-pressed={activeTool === EditorTool.DRAW_PIPE}
              onClick={() => {
                controller.actions.setActiveTool(EditorTool.DRAW_PIPE);
              }}
            >
              {messages.toolbar.pipeDraw}
            </button>
            <button
              type="button"
              className={toolButtonClass(EditorTool.EDIT_PIPE)}
              title={messages.toolbar.pipeEdit}
              aria-pressed={activeTool === EditorTool.EDIT_PIPE}
              onClick={() => {
                controller.actions.setActiveTool(EditorTool.EDIT_PIPE);
              }}
            >
              {messages.toolbar.pipeEdit}
            </button>
            <button
              type="button"
              className={toolButtonClass(EditorTool.CONNECT_TOPOLOGY)}
              title={messages.toolbar.topologyConnect}
              aria-pressed={activeTool === EditorTool.CONNECT_TOPOLOGY}
              onClick={() => {
                controller.actions.setActiveTool(EditorTool.CONNECT_TOPOLOGY);
              }}
            >
              {messages.toolbar.topologyConnect}
            </button>

            {activeTool === EditorTool.DRAW_PIPE ? (
              <span className="ek-editor-react__toolbar-hint">{messages.toolbar.drawPipeHint}</span>
            ) : null}
            {activeTool === EditorTool.EDIT_PIPE ? (
              <span className="ek-editor-react__toolbar-hint">{messages.toolbar.editPipeHint}</span>
            ) : null}
            {activeTool === EditorTool.CONNECT_TOPOLOGY ? (
              <span className="ek-editor-react__toolbar-hint">
                {messages.toolbar.topologyConnectHint}
              </span>
            ) : null}

            <ToolbarAvailability
              disabled={!snapshot.capabilities.canUndo}
              reason={messages.toolbar.noUndo}
            >
              <button
                type="button"
                className="ek-editor-react__toolbar-button"
                title={
                  !snapshot.capabilities.canUndo ? messages.toolbar.noUndo : messages.toolbar.undo
                }
                disabled={!snapshot.capabilities.canUndo}
                onClick={() => runEditorAction(controller.actions.undo)}
              >
                {messages.toolbar.undo}
              </button>
            </ToolbarAvailability>
            <ToolbarAvailability
              disabled={!snapshot.capabilities.canRedo}
              reason={messages.toolbar.noRedo}
            >
              <button
                type="button"
                className="ek-editor-react__toolbar-button"
                title={
                  !snapshot.capabilities.canRedo ? messages.toolbar.noRedo : messages.toolbar.redo
                }
                disabled={!snapshot.capabilities.canRedo}
                onClick={() => runEditorAction(controller.actions.redo)}
              >
                {messages.toolbar.redo}
              </button>
            </ToolbarAvailability>
            <ToolbarAvailability
              disabled={selectedCount === 0}
              reason={messages.toolbar.noSelection}
            >
              <button
                type="button"
                className="ek-editor-react__toolbar-button"
                title={selectedCount === 0 ? messages.toolbar.noSelection : messages.toolbar.copy}
                disabled={selectedCount === 0}
                onClick={() => runEditorAction(controller.actions.copySelectedNodes)}
              >
                {messages.toolbar.copy}
              </button>
            </ToolbarAvailability>
            <ToolbarAvailability
              disabled={!snapshot.capabilities.canPaste}
              reason={messages.toolbar.emptyClipboard}
            >
              <button
                type="button"
                className="ek-editor-react__toolbar-button"
                title={
                  !snapshot.capabilities.canPaste
                    ? messages.toolbar.emptyClipboard
                    : messages.toolbar.paste
                }
                disabled={!snapshot.capabilities.canPaste}
                onClick={onPaste}
              >
                {messages.toolbar.paste}
              </button>
            </ToolbarAvailability>
            <ToolbarAvailability
              disabled={selectedCount === 0}
              reason={messages.toolbar.noSelection}
            >
              <button
                type="button"
                className="ek-editor-react__toolbar-button"
                title={selectedCount === 0 ? messages.toolbar.noSelection : messages.toolbar.delete}
                disabled={selectedCount === 0}
                onClick={() => runEditorAction(controller.actions.deleteSelectedNodes)}
              >
                {messages.toolbar.delete}
              </button>
            </ToolbarAvailability>
            {onOpenDataSources ? (
              <button
                type="button"
                className="ek-editor-react__toolbar-button"
                title={messages.toolbar.dataSources}
                onClick={onOpenDataSources}
              >
                {messages.toolbar.dataSources}
              </button>
            ) : null}
          </>
        ) : null}

        {showViewControls ? (
          <>
            <button
              type="button"
              className="ek-editor-react__toolbar-button"
              title={messages.toolbar.zoomIn}
              onClick={() => onViewAction(() => zoomBy(ZOOM_STEP_MULTIPLIER))}
            >
              {messages.toolbar.zoomIn}
            </button>
            <button
              type="button"
              className="ek-editor-react__toolbar-button"
              title={messages.toolbar.zoomOut}
              onClick={() => onViewAction(() => zoomBy(1 / ZOOM_STEP_MULTIPLIER))}
            >
              {messages.toolbar.zoomOut}
            </button>
            <button
              type="button"
              className="ek-editor-react__toolbar-button"
              title={messages.toolbar.resetView}
              onClick={() => onViewAction(resetView)}
            >
              {messages.toolbar.resetView}
            </button>
            <button
              type="button"
              className="ek-editor-react__toolbar-button"
              title={messages.toolbar.fitToWorld}
              onClick={() => onViewAction(fitToWorld)}
            >
              {messages.toolbar.fitToWorld}
            </button>
          </>
        ) : null}
        {!readonlyMode ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="ek-editor-react__toolbar-button">
                {messages.toolbar.document}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="ek-shell-document-menu" sideOffset={4} align="end">
              <DropdownMenuItem asChild onSelect={onImportJsonClick}>
                <button type="button">{messages.toolbar.importJson}</button>
              </DropdownMenuItem>
              <DropdownMenuItem asChild onSelect={onExportJson}>
                <button type="button">{messages.toolbar.exportJson}</button>
              </DropdownMenuItem>
              <DropdownMenuItem asChild onSelect={() => projectInput.current?.click()}>
                <button type="button">{messages.toolbar.importProject}</button>
              </DropdownMenuItem>
              <DropdownMenuItem asChild onSelect={onExportProject}>
                <button type="button">{messages.toolbar.exportProject}</button>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <label className="ek-editor-react__toolbar-select-label">
          <span className="ek-editor-react__sr-only">{messages.toolbar.pngRatio}</span>
          <select
            className="ek-editor-react__toolbar-select"
            value={pngPixelRatio}
            disabled={exportingPng}
            onChange={onPngPixelRatioChange}
            aria-label={messages.toolbar.pngRatio}
          >
            {PNG_PIXEL_RATIOS.map((ratio) => (
              <option key={ratio} value={ratio}>
                PNG x{ratio}
              </option>
            ))}
          </select>
        </label>
        <select
          className="ek-editor-react__toolbar-select max-w-56"
          value={pngSource}
          onChange={(e) => setPngSource(e.target.value)}
          disabled={exportingPng}
          aria-label={messages.toolbar.pngSource}
        >
          <option value="current">{messages.toolbar.pngCurrent}</option>
          <option value="design">{messages.toolbar.pngDesign}</option>
          {scenarios.map((s) => (
            <option key={s.name} value={"simulation:" + s.name}>
              {messages.toolbar.pngSimulation} · {s.name}
            </option>
          ))}
        </select>
        {simulationSelected && (
          <>
            <select
              value={format}
              onChange={(e) => {
                const value = e.target.value;
                if (
                  value === "webm" ||
                  value === "mp4" ||
                  value === "gif" ||
                  value === "png" ||
                  value === "zip"
                )
                  setFormat(value);
              }}
              aria-label={messages.toolbar.frameFormat}
              disabled={exportingPng}
            >
              <option value="png">PNG</option>
              <option value="zip">PNG ZIP</option>
              <option value="gif">GIF</option>
              <option value="webm">WebM</option>
              <option value="mp4">MP4</option>
            </select>
            <label>
              {format === "png" ? messages.toolbar.pngTime : messages.toolbar.frameStart}{" "}
              <input
                type="number"
                min="0"
                className="w-24"
                value={Number.isFinite(pngTime) ? pngTime : ""}
                onChange={(e) => setPngTime(e.target.valueAsNumber)}
                disabled={exportingPng}
              />
            </label>
            {format !== "png" && (
              <div className="flex flex-wrap items-center gap-2">
                <label>
                  {messages.toolbar.frameEnd}
                  <input
                    value={Number.isFinite(end) ? end : ""}
                    onChange={(e) => setEnd(e.target.valueAsNumber)}
                    className="w-24"
                    type="number"
                    min="1"
                    disabled={exportingPng}
                  />
                </label>
                <label>
                  FPS
                  <input
                    value={Number.isFinite(fps) ? fps : ""}
                    onChange={(e) => setFps(e.target.valueAsNumber)}
                    className="w-14"
                    type="number"
                    min="1"
                    max="50"
                    disabled={exportingPng}
                  />
                </label>
                <label>
                  {messages.toolbar.frameLoops}
                  <input
                    value={Number.isFinite(loops) ? loops : ""}
                    onChange={(e) => setLoops(e.target.valueAsNumber)}
                    className="w-16"
                    type="number"
                    min="1"
                    max="65535"
                    disabled={exportingPng}
                  />
                </label>
                <span>{messages.toolbar.frameHint}</span>
                {exportingPng && <output>{progress}</output>}
              </div>
            )}
          </>
        )}
        {(!animation || format === "zip") && (
          <label className="inline-flex items-center gap-1">
            <input
              type="checkbox"
              checked={transparent}
              onChange={(e) => setTransparent(e.target.checked)}
              disabled={exportingPng}
              aria-label={messages.toolbar.pngTransparent}
            />
            {messages.toolbar.pngTransparent}
          </label>
        )}
        {job && (
          <button
            type="button"
            className="ek-editor-react__toolbar-button"
            onClick={() => {
              job.abort();
              setJob(undefined);
            }}
          >
            {messages.toolbar.pngCancel}
          </button>
        )}
        <button
          type="button"
          className="ek-editor-react__toolbar-button"
          title={pngSource === "current" ? messages.toolbar.pngFrameHint : undefined}
          aria-description={pngSource === "current" ? messages.toolbar.pngFrameHint : undefined}
          disabled={exportingPng || !choice}
          onClick={() => {
            void onExportPng();
          }}
        >
          {animation ? messages.toolbar.frameExport : messages.toolbar.exportPng}
        </button>

        {children}
        {ioMessage ? (
          <span
            className={[
              "ek-editor-react__toolbar-feedback",
              ioMessage.kind === "error"
                ? "ek-editor-react__toolbar-feedback--error"
                : "ek-editor-react__toolbar-feedback--success",
            ].join(" ")}
            role={ioMessage.kind === "error" ? "alert" : "status"}
            title={ioMessage.text}
          >
            {ioMessage.text}
          </span>
        ) : null}
      </div>
    </header>
  );
}
