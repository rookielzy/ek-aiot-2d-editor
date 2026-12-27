import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  AlertTriangle,
  ChevronRight,
  Play,
  Plus,
  Route,
  Square,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  evaluateProcessTraceState,
  parseProcessTraceDwell,
  shouldShellHandleEscape,
  traceLimits,
  type EditorModeType,
  type ReadonlyEditorDocument,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { formatMessage, type ReactEditorMessages } from "../../i18n/messages";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

export interface ProcessTraceBarProps {
  doc: ReadonlyEditorDocument;
  steps: readonly string[];
  onStepsChange: (steps: string[]) => void;
  mode?: EditorModeType;
  shellEl?: HTMLElement | null;
  messages: ReactEditorMessages;
  setProcessTrace?: StageHandle["setProcessTrace"];
  onClose: () => void;
  onPlayingChange?: (playing: boolean) => void;
}

export interface ProcessTraceBarHandle {
  focus: () => void;
  stop: () => void;
}

export const ProcessTraceBar = forwardRef<ProcessTraceBarHandle, ProcessTraceBarProps>(
  function ProcessTraceBar(
    {
      doc,
      steps,
      onStepsChange,
      mode,
      shellEl,
      messages,
      setProcessTrace,
      onClose,
      onPlayingChange,
    },
    ref,
  ) {
    const wb = messages.motionManagerWorkbench;
    const dwellInputId = useId();

    const barRef = useRef<HTMLElement | null>(null);
    const selectTriggerRef = useRef<HTMLButtonElement | null>(null);
    const playBtnRef = useRef<HTMLButtonElement | null>(null);
    const stopBtnRef = useRef<HTMLButtonElement | null>(null);

    const [selectedConnectionId, setSelectedConnectionId] = useState("");
    const [dwellInput, setDwellInput] = useState<string>(String(traceLimits.defaultMs));
    const [playing, setPlaying] = useState(false);
    const [runtimeError, setRuntimeError] = useState("");

    const playTokenRef = useRef(0);
    const playingRef = useRef(false);
    const shellElRef = useRef(shellEl);
    shellElRef.current = shellEl;
    const setProcessTraceRef = useRef(setProcessTrace);
    setProcessTraceRef.current = setProcessTrace;
    const onPlayingChangeRef = useRef(onPlayingChange);
    onPlayingChangeRef.current = onPlayingChange;

    const resolveShellElement = useCallback((): HTMLElement | null => {
      return (
        shellElRef.current ??
        barRef.current?.closest<HTMLElement>(".ek-editor, .ek-editor-react") ??
        barRef.current
      );
    }, []);

    const dwellMs = useMemo(() => parseProcessTraceDwell(dwellInput), [dwellInput]);
    const viewModel = useMemo(
      () => evaluateProcessTraceState(doc, steps, dwellMs),
      [doc, steps, dwellMs],
    );
    const canPlay = Boolean(setProcessTrace) && viewModel.canPlay;

    const statusBanner = useMemo<{ kind: "error" | "warning"; text: string } | null>(() => {
      if (runtimeError) {
        return { kind: "error", text: runtimeError };
      }
      if (viewModel.status === "broken" && viewModel.brokenAt !== null) {
        return {
          kind: "error",
          text: formatMessage(wb.processTraceBroken, { step: viewModel.brokenAt + 1 }),
        };
      }
      if (viewModel.status === "at_limit" || viewModel.status === "over_limit") {
        return {
          kind: viewModel.status === "over_limit" ? "error" : "warning",
          text: formatMessage(wb.processTraceLimit, { limit: traceLimits.steps }),
        };
      }
      if (viewModel.status === "invalid_dwell") {
        return {
          kind: "error",
          text: formatMessage(wb.processTraceDwellRangeError, {
            min: traceLimits.minMs,
            max: traceLimits.maxMs,
          }),
        };
      }
      return null;
    }, [
      runtimeError,
      viewModel.status,
      viewModel.brokenAt,
      wb.processTraceBroken,
      wb.processTraceLimit,
      wb.processTraceDwellRangeError,
    ]);

    const stopTrace = useCallback((focusPlay = false) => {
      playTokenRef.current += 1;
      if (!playingRef.current) return;
      playingRef.current = false;
      setPlaying(false);
      onPlayingChangeRef.current?.(false);
      setProcessTraceRef.current?.(null);
      if (focusPlay) {
        queueMicrotask(() => {
          playBtnRef.current?.focus();
        });
      }
    }, []);

    const startTrace = useCallback(() => {
      const invoke = setProcessTraceRef.current;
      if (!canPlay || !invoke) return;
      setRuntimeError("");
      const token = ++playTokenRef.current;
      const started = invoke([...steps], dwellMs, () => {
        if (playTokenRef.current !== token) return;
        playingRef.current = false;
        setPlaying(false);
        onPlayingChangeRef.current?.(false);
      });
      if (!started) {
        setRuntimeError(wb.processTraceStartFailed);
        return;
      }
      playingRef.current = true;
      setPlaying(true);
      onPlayingChangeRef.current?.(true);
      queueMicrotask(() => {
        stopBtnRef.current?.focus();
      });
    }, [canPlay, steps, dwellMs, wb.processTraceStartFailed]);

    const appendStep = useCallback(() => {
      if (!selectedConnectionId || viewModel.atStepLimit) return;
      stopTrace();
      setRuntimeError("");
      onStepsChange([...steps, selectedConnectionId]);
      setSelectedConnectionId("");
    }, [selectedConnectionId, viewModel.atStepLimit, stopTrace, onStepsChange, steps]);

    const undoStep = useCallback(() => {
      if (steps.length === 0) return;
      stopTrace();
      setRuntimeError("");
      onStepsChange(steps.slice(0, -1));
    }, [steps, stopTrace, onStepsChange]);

    const clearSteps = useCallback(() => {
      if (steps.length === 0) return;
      stopTrace();
      setRuntimeError("");
      onStepsChange([]);
    }, [steps.length, stopTrace, onStepsChange]);

    const handleDwellChange = useCallback(
      (raw: string) => {
        stopTrace();
        setRuntimeError("");
        setDwellInput(raw);
      },
      [stopTrace],
    );

    const handleClose = useCallback(() => {
      stopTrace();
      onClose();
    }, [stopTrace, onClose]);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          if (selectTriggerRef.current) {
            selectTriggerRef.current.focus();
          } else {
            barRef.current?.focus();
          }
        },
        stop: () => stopTrace(),
      }),
      [stopTrace],
    );

    useEffect(() => {
      if (!playing) return;
      const onWindowKeydown = (event: KeyboardEvent) => {
        if (!shouldShellHandleEscape(resolveShellElement(), event)) return;
        event.preventDefault();
        event.stopPropagation();
        stopTrace(true);
      };
      window.addEventListener("keydown", onWindowKeydown, true);
      return () => {
        window.removeEventListener("keydown", onWindowKeydown, true);
      };
    }, [playing, resolveShellElement, stopTrace]);

    useEffect(() => {
      if (playingRef.current) stopTrace();
    }, [mode, stopTrace]);

    useEffect(() => {
      if (
        selectedConnectionId &&
        !viewModel.options.some((opt) => opt.id === selectedConnectionId)
      ) {
        setSelectedConnectionId("");
      }
    }, [selectedConnectionId, viewModel.options]);

    useEffect(() => {
      if (!canPlay && playingRef.current) {
        stopTrace();
      }
    }, [canPlay, stopTrace]);

    useEffect(() => {
      return () => {
        stopTrace();
      };
    }, [stopTrace]);

    const handleBarKeydown = (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === "Escape") {
        if (playingRef.current) return;
        if (!shouldShellHandleEscape(resolveShellElement(), event.nativeEvent)) return;
        event.preventDefault();
        event.stopPropagation();
        handleClose();
        return;
      }
      event.stopPropagation();
    };

    return (
      <section
        ref={barRef}
        tabIndex={-1}
        role="region"
        className="ek-trace-bar"
        aria-label={wb.processTraceTitle}
        data-playing={playing ? "true" : "false"}
        data-testid="process-trace-bar"
        onKeyDown={handleBarKeydown}
      >
        <div className="ek-trace-bar-row">
          <div className="ek-trace-bar-brand">
            <Route className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{wb.processTraceTitle}</span>
            {playing ? (
              <Badge variant="simulated" data-testid="trace-playing-badge">
                {wb.processTracePlaying}
              </Badge>
            ) : null}
          </div>

          <div className="ek-trace-bar-select">
            <Select
              value={encodeSelectValue(selectedConnectionId)}
              onValueChange={(value) => setSelectedConnectionId(decodeSelectValue(value))}
            >
              <SelectTrigger
                ref={selectTriggerRef}
                size="sm"
                name="traceConnection"
                data-testid="trace-connection-select"
                aria-label={wb.processTraceChoose}
              >
                <SelectValue placeholder={wb.processTraceChoose} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EMPTY_SELECT_VALUE}>{wb.processTraceChoose}</SelectItem>
                {viewModel.options.map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="ek-trace-bar-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              name="appendTrace"
              data-testid="trace-append-btn"
              disabled={!selectedConnectionId || viewModel.atStepLimit}
              onClick={appendStep}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>{wb.processTraceAdd}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              name="undoTrace"
              data-testid="trace-undo-btn"
              disabled={steps.length === 0}
              onClick={undoStep}
            >
              <Undo2 className="size-3.5" aria-hidden="true" />
              <span>{wb.processTraceUndo}</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              name="clearTrace"
              data-testid="trace-clear-btn"
              disabled={steps.length === 0}
              onClick={clearSteps}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>{wb.processTraceClear}</span>
            </Button>
          </div>

          <div className="ek-trace-bar-dwell">
            <label className="ek-trace-bar-dwell-label" htmlFor={dwellInputId}>
              {wb.processTraceDwellLabel}
            </label>
            <Input
              id={dwellInputId}
              type="number"
              size="sm"
              tabularNums
              name="traceDwell"
              data-testid="trace-dwell-input"
              wrapperClassName="ek-trace-bar-dwell-input"
              aria-label={wb.processTraceDwell}
              min={traceLimits.minMs}
              max={traceLimits.maxMs}
              step={100}
              invalid={!viewModel.dwellValid}
              value={dwellInput}
              suffix="ms"
              onChange={(event) => handleDwellChange(event.target.value)}
            />
          </div>

          <div className="ek-trace-bar-actions">
            {playing ? (
              <Button
                ref={stopBtnRef}
                type="button"
                variant="destructive"
                size="sm"
                name="stopTrace"
                data-testid="trace-stop-btn"
                onClick={() => stopTrace(true)}
              >
                <Square className="size-3" aria-hidden="true" />
                <span>{wb.processTraceStop}</span>
              </Button>
            ) : (
              <Button
                ref={playBtnRef}
                type="button"
                variant="default"
                size="sm"
                name="playTrace"
                data-testid="trace-play-btn"
                disabled={!canPlay}
                onClick={startTrace}
              >
                <Play className="size-3.5" aria-hidden="true" />
                <span>{wb.processTracePlay}</span>
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="trace-close-btn"
              aria-label={wb.processTraceClose}
              title={wb.processTraceClose}
              onClick={handleClose}
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="ek-trace-bar-steps-wrap">
          {viewModel.steps.length > 0 ? (
            <ol className="ek-trace-bar-steps" data-testid="trace-steps-list">
              {viewModel.steps.map((step) => (
                <li key={`${step.connectionId}-${step.index}`} className="ek-trace-step-item">
                  {step.index > 0 ? (
                    <ChevronRight className="ek-trace-step-sep" aria-hidden="true" />
                  ) : null}
                  <span
                    className={[
                      "ek-trace-step-chip",
                      step.broken ? "ek-trace-step-chip--broken" : "",
                      step.afterBreak ? "ek-trace-step-chip--unreachable" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    title={step.label}
                    data-broken={step.broken ? "true" : undefined}
                    data-testid={`trace-step-chip-${step.index}`}
                  >
                    <span className="ek-trace-step-num">{step.index + 1}</span>
                    {step.broken ? (
                      <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                    ) : null}
                    <span>{step.shortLabel}</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <span className="ek-trace-bar-hint">{wb.processTraceDesc}</span>
          )}
        </div>

        {statusBanner ? (
          <div
            role="status"
            data-testid="trace-status"
            className={[
              "ek-trace-bar-status",
              statusBanner.kind === "error" ? "ek-trace-bar-status--error" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{statusBanner.text}</span>
          </div>
        ) : null}
      </section>
    );
  },
);
