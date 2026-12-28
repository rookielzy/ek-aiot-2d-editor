import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AlertTriangle,
  ChevronDown,
  Code2,
  Crosshair,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import {
  createInitialSvgPartDraft,
  decodeSvgPreviewMarkup,
  editableSvg,
  inspectSvgPartRepairStatus,
  parseSvgPartJsonImport,
  snapSvgPivotPercent,
  toggleSvgPartLayer,
  validateSvgPartDraft,
  type DeepReadonly,
  type MaterialItem,
  type NodeInstance,
  type SvgPartChange,
  type SvgPartDraft,
  type SvgPartStackSegment,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox, type CheckedState } from "../../ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../ui/collapsible";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";

export interface SvgPartEditorTabProps {
  node: DeepReadonly<NodeInstance>;
  material: DeepReadonly<MaterialItem> | undefined;
  editable: boolean;
  messages: ReactEditorMessages;
  discardPromptNonce?: number;
  onSave: (part: SvgPartChange) => void;
  onDirtyChange: (dirty: boolean) => void;
  onKeepEditing?: () => void;
  onDiscarded?: () => void;
  onClose: () => void;
}

export function SvgPartEditorTab({
  node,
  material,
  editable,
  messages,
  discardPromptNonce,
  onSave,
  onDirtyChange,
  onKeepEditing,
  onDiscarded,
  onClose,
}: SvgPartEditorTabProps) {
  const ma = messages.motionAssets;
  const idPrefix = useId();
  const editableDraft = useMemo(() => editableSvg(material), [material]);
  const repairStatus = useMemo(() => inspectSvgPartRepairStatus(node, material), [node, material]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const svgHostRef = useRef<HTMLDivElement | null>(null);
  const shapeElementsRef = useRef<Element[]>([]);
  const editableRef = useRef(editable);
  editableRef.current = editable;

  const [draft, setDraft] = useState<SvgPartDraft | null>(() =>
    editableDraft
      ? createInitialSvgPartDraft(editableDraft, node, material, ma.svgPartDefaultName)
      : null,
  );
  const [dirty, setDirtyState] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");

  const dirtyRef = useRef(false);
  const setDirty = useCallback(
    (next: boolean) => {
      dirtyRef.current = next;
      setDirtyState(next);
      onDirtyChange(next);
    },
    [onDirtyChange],
  );

  const lastDiscardNonceRef = useRef(discardPromptNonce ?? 0);
  useEffect(() => {
    const nextNonce = discardPromptNonce ?? 0;
    if (nextNonce > lastDiscardNonceRef.current && dirtyRef.current) {
      setSpinning(false);
      setConfirmDiscard(true);
    }
    lastDiscardNonceRef.current = nextNonce;
  }, [discardPromptNonce]);

  useEffect(
    () => () => {
      if (dirtyRef.current) {
        onDirtyChange(false);
      }
    },
    [onDirtyChange],
  );

  // Reinitialize when target node or source artwork changes
  const nodeKey = `${node.id}:${node.type}:${material?.defaultVisual.src ?? ""}`;
  const lastNodeKeyRef = useRef(nodeKey);
  useEffect(() => {
    if (lastNodeKeyRef.current === nodeKey) return;
    lastNodeKeyRef.current = nodeKey;
    if (!editableDraft) {
      setDraft(null);
      setDirty(false);
      return;
    }
    setDraft(createInitialSvgPartDraft(editableDraft, node, material, ma.svgPartDefaultName));
    setSpinning(false);
    setStatusError("");
    setConfirmDiscard(false);
    setDirty(false);
  }, [nodeKey, editableDraft, node, material, ma.svgPartDefaultName, setDirty]);

  const mutateDraft = useCallback(
    (updater: (current: SvgPartDraft) => SvgPartDraft) => {
      setDraft((prev) => (prev ? updater(prev) : prev));
      setSpinning(false);
      setStatusError("");
      setConfirmDiscard(false);
      setDirty(true);
    },
    [setDirty],
  );

  const handleToggleLayer = useCallback(
    (layerIndex: number) => {
      if (!editableRef.current) return;
      mutateDraft((current) => ({
        ...current,
        layers: toggleSvgPartLayer(current.layers, layerIndex),
      }));
    },
    [mutateDraft],
  );

  // Mount interactive sanitized SVG geometry
  useEffect(() => {
    const host = svgHostRef.current;
    if (!host || !editableDraft) return;
    host.replaceChildren();
    shapeElementsRef.current = [];

    const markup = decodeSvgPreviewMarkup(editableDraft.preview);
    if (!markup) return;
    const parsed = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
    const nodes = [parsed, ...parsed.querySelectorAll("*")];
    nodes.forEach((el) => el.removeAttribute("id"));
    if (!parsed.hasAttribute("viewBox")) {
      parsed.setAttribute(
        "viewBox",
        `0 0 ${editableDraft.size.width} ${editableDraft.size.height}`,
      );
    }
    parsed.setAttribute("width", "100%");
    parsed.setAttribute("height", "100%");
    shapeElementsRef.current = nodes;

    editableDraft.layers.forEach((layer, layerIndex) => {
      const target = nodes[layer.element];
      if (!target) return;
      target.addEventListener("click", (event) => {
        event.stopPropagation();
        handleToggleLayer(layerIndex);
      });
    });

    host.append(parsed);
  }, [editableDraft, handleToggleLayer]);

  // Sync shape highlight classes with selected layers
  useEffect(() => {
    if (!editableDraft || !draft || shapeElementsRef.current.length === 0) return;
    editableDraft.layers.forEach((layer, index) => {
      const el = shapeElementsRef.current[layer.element];
      if (el) {
        el.classList.toggle("ek-asset-part-selected", draft.layers.includes(index));
      }
    });
  }, [editableDraft, draft]);

  const validation = useMemo(() => {
    if (!editableDraft || !draft) return null;
    return validateSvgPartDraft(editableDraft, draft);
  }, [editableDraft, draft]);

  const previewStacks = useMemo<readonly SvgPartStackSegment[]>(
    () => (validation?.ok ? validation.stacks : []),
    [validation],
  );

  if (!editableDraft || !draft) return null;

  const isStaticEffect = draft.effect === "static";
  const canvasStyle: CSSProperties = {
    aspectRatio: `${editableDraft.size.width} / ${editableDraft.size.height}`,
    maxWidth: `${(38 * editableDraft.size.width) / editableDraft.size.height}vh`,
  };

  function handleSetLayerChecked(layerIndex: number, checked: CheckedState): void {
    if (!editable || !draft) return;
    const shouldInclude = checked === true;
    const exists = draft.layers.includes(layerIndex);
    if (shouldInclude === exists) return;
    handleToggleLayer(layerIndex);
  }

  function handleNumberField(field: "pivotX" | "pivotY" | "rpm", raw: string): void {
    const num = Number(raw);
    mutateDraft((current) => ({
      ...current,
      [field]: Number.isNaN(num) ? Number.NaN : num,
    }));
  }

  function handleAxisPointerDown(event: ReactPointerEvent<HTMLSpanElement>): void {
    if (!editable) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function handleAxisPointerMove(event: ReactPointerEvent<HTMLSpanElement>): void {
    if (!editable) return;
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId) || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    mutateDraft((current) => ({
      ...current,
      pivotX: snapSvgPivotPercent(event.clientX - rect.left, rect.width),
      pivotY: snapSvgPivotPercent(event.clientY - rect.top, rect.height),
    }));
  }

  function resolveValidationError(code: "max_stacks" | "invalid_part"): string {
    return code === "max_stacks" ? ma.svgPartErrorMaxStacks : ma.svgPartErrorInvalid;
  }

  function handleToggleSpin(): void {
    if (spinning) {
      setSpinning(false);
      return;
    }
    if (!validation || !validation.ok) {
      setStatusError(resolveValidationError(validation ? validation.code : "invalid_part"));
      return;
    }
    setStatusError("");
    setSpinning(true);
  }

  function handleApply(): void {
    if (!editable) return;
    if (!validation || !validation.ok) {
      setStatusError(resolveValidationError(validation ? validation.code : "invalid_part"));
      return;
    }
    setDirty(false);
    onSave(validation.part);
    onClose();
  }

  function handleDeletePart(): void {
    if (!editable) return;
    setDirty(false);
    onSave(null);
    onClose();
  }

  function handleRestoreCatalog(): void {
    if (!editable) return;
    setDirty(false);
    onSave("inherit");
    onClose();
  }

  function handleCancel(): void {
    if (!dirty) {
      onClose();
      return;
    }
    setSpinning(false);
    setConfirmDiscard(true);
  }

  function handleKeepEditing(): void {
    setConfirmDiscard(false);
    onKeepEditing?.();
  }

  function handleDiscardChanges(): void {
    setDirty(false);
    setConfirmDiscard(false);
    if (onDiscarded) onDiscarded();
    else onClose();
  }

  function handleLoadJson(): void {
    if (!editable || !editableDraft) return;
    const parsed = parseSvgPartJsonImport(editableDraft, jsonText, repairStatus);
    if (!parsed.ok) {
      setStatusError(ma.svgPartJsonInvalid);
      return;
    }
    setDraft(parsed.draft);
    setSpinning(false);
    setStatusError("");
    setConfirmDiscard(false);
    setDirty(true);
  }

  function handleGenerateJson(): void {
    if (!validation || !validation.ok) {
      setStatusError(resolveValidationError(validation ? validation.code : "invalid_part"));
      return;
    }
    setStatusError("");
    setJsonText(JSON.stringify(validation.part));
  }

  function stackRoleLabel(role: SvgPartStackSegment["role"]): string {
    switch (role) {
      case "before":
        return ma.svgPartStackBefore;
      case "rotor":
        return ma.svgPartStackRotor;
      case "between":
        return ma.svgPartStackBetween;
      case "after":
        return ma.svgPartStackAfter;
    }
  }

  function spinLayerStyle(segment: SvgPartStackSegment): CSSProperties | undefined {
    if (!segment.rotating || !draft || !(draft.rpm > 0)) return undefined;
    return {
      transformOrigin: `${draft.pivotX}% ${draft.pivotY}%`,
      animation: `ek-asset-part-spin ${60 / draft.rpm}s linear infinite ${
        draft.direction === "clockwise" ? "normal" : "reverse"
      }`,
    };
  }

  return (
    <div className="flex flex-col gap-3" data-testid="svg-part-editor-tab">
      {repairStatus.repairNeeded && repairStatus.targetPartId ? (
        <div
          className="ek-asset-alert ek-asset-alert--warning"
          data-testid="svg-part-repair-banner"
        >
          <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="font-medium break-all">
            {ma.svgPartRepairBanner.replace("{partId}", repairStatus.targetPartId)}
          </span>
        </div>
      ) : null}

      <div className="ek-asset-part-layout">
        {/* Left: Interactive Canvas + Occlusion Order + Layer Tree */}
        <div className="flex flex-col gap-2.5 min-w-0">
          <div
            ref={canvasRef}
            className="ek-asset-part-canvas"
            style={canvasStyle}
            data-testid="svg-part-canvas"
          >
            <div ref={svgHostRef} className={`absolute inset-0 ${spinning ? "hidden" : ""}`} />

            {spinning
              ? previewStacks.map((segment) => (
                  <img
                    key={segment.index}
                    src={segment.src}
                    alt=""
                    data-stack-role={segment.role}
                    style={spinLayerStyle(segment)}
                  />
                ))
              : null}

            <span
              className="ek-asset-part-axis"
              data-testid="svg-part-axis"
              style={{ left: `${draft.pivotX}%`, top: `${draft.pivotY}%` }}
              onPointerDown={handleAxisPointerDown}
              onPointerMove={handleAxisPointerMove}
            >
              +
            </span>
          </div>

          <p className="ek-asset-hint">{ma.svgPartCanvasHint}</p>

          {previewStacks.length > 0 ? (
            <div className="flex flex-col gap-1" data-testid="svg-part-stacks">
              <span className="ek-asset-hint font-medium">{ma.svgPartStacksHeading}</span>
              <div className="ek-asset-stack-strip">
                {previewStacks.map((segment) => (
                  <span
                    key={segment.index}
                    className={`ek-asset-stack-pill ${
                      segment.rotating ? "ek-asset-stack-pill--rotating" : ""
                    }`}
                    data-stack-role={segment.role}
                  >
                    <span>{segment.index + 1}.</span>
                    <span>{stackRoleLabel(segment.role)}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="ek-asset-hint font-medium">{ma.svgPartLayersHeading}</span>
              <Badge variant="secondary" className="tabular-nums">
                {ma.svgPartSelectedCount.replace("{count}", String(draft.layers.length))}
              </Badge>
            </div>
            <div className="ek-asset-part-tree" data-testid="svg-part-layer-tree">
              {editableDraft.layers.map((layer, index) => (
                <label
                  key={index}
                  className="ek-asset-part-tree-row"
                  style={{ paddingInlineStart: `${Math.min(10, layer.depth) * 12 + 6}px` }}
                >
                  <Checkbox
                    checked={draft.layers.includes(index)}
                    disabled={!editable}
                    data-testid={`svg-part-layer-${index}`}
                    onCheckedChange={(checked) => handleSetLayerChecked(index, checked)}
                  />
                  <span className="truncate">{layer.label}</span>
                </label>
              ))}
            </div>
          </div>

          <Collapsible open={jsonOpen} onOpenChange={setJsonOpen} className="ek-asset-card p-2">
            <CollapsibleTrigger
              className="flex w-full items-center justify-between text-xs font-medium cursor-pointer"
              data-testid="svg-part-json-toggle"
            >
              <span className="inline-flex items-center gap-1.5">
                <Code2 className="size-3.5" aria-hidden="true" />
                <span>{ma.svgPartJsonTitle}</span>
              </span>
              <ChevronDown
                className={`size-3.5 transition-transform ${jsonOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-2 pt-2">
              <textarea
                name="partJson"
                aria-label="JSON"
                data-testid="svg-part-json-input"
                value={jsonText}
                disabled={!editable}
                onChange={(event) => setJsonText(event.target.value)}
                className="w-full min-h-20 rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-2 font-mono text-[11px] break-all"
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="svg-part-json-load"
                  disabled={!editable}
                  onClick={handleLoadJson}
                >
                  {ma.svgPartJsonLoad}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="svg-part-json-generate"
                  onClick={handleGenerateJson}
                >
                  {ma.svgPartJsonGenerate}
                </Button>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>

        {/* Right: Part Parameters Form */}
        <div className="ek-asset-card content-start">
          <div className="ek-asset-field-grid">
            <div className="ek-asset-field ek-asset-field--full">
              <Label htmlFor={`${idPrefix}-part-name`}>{ma.svgPartNameLabel}</Label>
              <Input
                id={`${idPrefix}-part-name`}
                name="partName"
                size="sm"
                data-testid="svg-part-name"
                value={draft.name}
                disabled={!editable}
                onChange={(event) => mutateDraft((c) => ({ ...c, name: event.target.value }))}
              />
            </div>

            <div className="ek-asset-field">
              <Label htmlFor={`${idPrefix}-pivot-x`}>{ma.svgPartPivotX}</Label>
              <Input
                id={`${idPrefix}-pivot-x`}
                type="number"
                step="any"
                name="partPivotX"
                size="sm"
                tabularNums
                data-testid="svg-part-pivot-x"
                value={Number.isFinite(draft.pivotX) ? String(draft.pivotX) : ""}
                disabled={!editable}
                onChange={(event) => handleNumberField("pivotX", event.target.value)}
              />
            </div>

            <div className="ek-asset-field">
              <Label htmlFor={`${idPrefix}-pivot-y`}>{ma.svgPartPivotY}</Label>
              <Input
                id={`${idPrefix}-pivot-y`}
                type="number"
                step="any"
                name="partPivotY"
                size="sm"
                tabularNums
                data-testid="svg-part-pivot-y"
                value={Number.isFinite(draft.pivotY) ? String(draft.pivotY) : ""}
                disabled={!editable}
                onChange={(event) => handleNumberField("pivotY", event.target.value)}
              />
            </div>

            <div className="ek-asset-field ek-asset-field--full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="svg-part-center-pivot"
                disabled={!editable}
                onClick={() => mutateDraft((c) => ({ ...c, pivotX: 50, pivotY: 50 }))}
              >
                <Crosshair className="size-3.5" aria-hidden="true" />
                <span>{ma.svgPartCenterPivot}</span>
              </Button>
            </div>

            <div className="ek-asset-field">
              <Label>{ma.svgPartEffectLabel}</Label>
              <Select
                value={draft.effect}
                disabled={!editable}
                onValueChange={(value) =>
                  mutateDraft((c) => ({
                    ...c,
                    effect: value === "static" ? "static" : "rotation",
                  }))
                }
              >
                <SelectTrigger
                  size="sm"
                  data-testid="svg-part-effect"
                  aria-label={ma.svgPartEffectLabel}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rotation">{ma.svgPartEffectRotation}</SelectItem>
                  <SelectItem value="static">{ma.svgPartEffectStatic}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="ek-asset-field">
              <Label htmlFor={`${idPrefix}-rpm`}>{ma.svgPartDefaultRpm}</Label>
              <Input
                id={`${idPrefix}-rpm`}
                type="number"
                min="0"
                step="any"
                name="partSpeed"
                size="sm"
                tabularNums
                data-testid="svg-part-rpm"
                value={Number.isFinite(draft.rpm) ? String(draft.rpm) : ""}
                disabled={!editable || isStaticEffect}
                onChange={(event) => handleNumberField("rpm", event.target.value)}
              />
            </div>

            <div className="ek-asset-field">
              <Label>{ma.svgPartDirectionLabel}</Label>
              <Select
                value={draft.direction}
                disabled={!editable || isStaticEffect}
                onValueChange={(value) =>
                  mutateDraft((c) => ({
                    ...c,
                    direction: value === "counterclockwise" ? "counterclockwise" : "clockwise",
                  }))
                }
              >
                <SelectTrigger
                  size="sm"
                  data-testid="svg-part-direction"
                  aria-label={ma.svgPartDirectionLabel}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="clockwise">{ma.svgPartClockwise}</SelectItem>
                  <SelectItem value="counterclockwise">{ma.svgPartCounterclockwise}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="ek-asset-field">
              <Label>{ma.svgPartInitialLabel}</Label>
              <Select
                value={draft.initial}
                disabled={!editable || isStaticEffect || repairStatus.hasExistingRotation}
                onValueChange={(value) =>
                  mutateDraft((c) => ({
                    ...c,
                    initial: value === "pending" ? "pending" : "stopped",
                  }))
                }
              >
                <SelectTrigger
                  size="sm"
                  data-testid="svg-part-initial"
                  aria-label={ma.svgPartInitialLabel}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="stopped">{ma.svgPartInitialStopped}</SelectItem>
                  <SelectItem value="pending">{ma.svgPartInitialPending}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="ek-asset-field ek-asset-field--full">
              <Label htmlFor={`${idPrefix}-run-field`}>{ma.svgPartRunFieldLabel}</Label>
              <Input
                id={`${idPrefix}-run-field`}
                name="partInput"
                size="sm"
                data-testid="svg-part-run-field"
                value={draft.propertyId}
                disabled={!editable || isStaticEffect}
                onChange={(event) => mutateDraft((c) => ({ ...c, propertyId: event.target.value }))}
              />
            </div>

            {repairStatus.hasExistingRotation ? (
              <p className="ek-asset-field ek-asset-field--full ek-asset-hint">
                {ma.svgPartPreserveRuleHint}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {confirmDiscard ? (
        <div
          role="status"
          className="ek-asset-alert ek-asset-alert--warning items-center justify-between flex-wrap"
          data-testid="svg-part-unsaved-confirm"
        >
          <span>{ma.svgPartUnsavedWarning}</span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="svg-part-keep-editing"
              onClick={handleKeepEditing}
            >
              {ma.svgPartKeepEditing}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              data-testid="svg-part-discard"
              onClick={handleDiscardChanges}
            >
              {ma.svgPartDiscardChanges}
            </Button>
          </div>
        </div>
      ) : statusError ? (
        <div
          role="status"
          className="ek-asset-alert ek-asset-alert--error"
          data-testid="svg-part-status"
        >
          <span>{statusError}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--ek-panel-border)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {repairStatus.canRestoreCatalog ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="svg-part-restore"
              disabled={!editable}
              onClick={handleRestoreCatalog}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{ma.svgPartRestoreCatalog}</span>
            </Button>
          ) : null}
          {repairStatus.hasCurrentPart ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="svg-part-delete"
              disabled={!editable}
              onClick={handleDeletePart}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>{ma.svgPartDelete}</span>
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="svg-part-test-spin"
            disabled={isStaticEffect || draft.layers.length === 0}
            onClick={handleToggleSpin}
          >
            {spinning ? (
              <Square className="size-3.5" aria-hidden="true" />
            ) : (
              <Play className="size-3.5" aria-hidden="true" />
            )}
            <span>{spinning ? ma.svgPartStopSpin : ma.svgPartTestSpin}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="svg-part-cancel"
            onClick={handleCancel}
          >
            {ma.importCancel}
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="svg-part-apply"
            disabled={!editable || draft.layers.length === 0}
            onClick={handleApply}
          >
            {ma.svgPartApply}
          </Button>
        </div>
      </div>
    </div>
  );
}
