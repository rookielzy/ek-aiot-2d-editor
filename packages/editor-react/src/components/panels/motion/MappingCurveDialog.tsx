import { useMemo } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { parseMappingTable } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";

export interface MappingCurveDialogProps {
  open: boolean;
  editable: boolean;
  source: "piecewise" | "curve" | "linear";
  points: string;
  unitLabel: string;
  title?: string;
  messages: ReactEditorMessages;
  onOpenChange: (open: boolean) => void;
  onPointsChange: (points: string) => void;
}

export function MappingCurveDialog({
  open,
  editable,
  source,
  points,
  unitLabel,
  title,
  messages,
  onOpenChange,
  onPointsChange,
}: MappingCurveDialogProps) {
  const mp = messages.motionPanel;
  const labels = messages.sidebar.rotationFeedback;
  const isPiecewise = source === "piecewise";
  const colsPerRow = isPiecewise ? 3 : 2;

  const rows = useMemo<string[][]>(() => {
    const raw = points.trim();
    if (!raw) return [];
    return raw.split(";").map((entry) => {
      const cells = entry.split(",").map((cell) => cell.trim());
      while (cells.length < colsPerRow) cells.push("");
      return cells.slice(0, colsPerRow);
    });
  }, [points, colsPerRow]);

  const parsed = useMemo(() => parseMappingTable({ source, points }), [source, points]);
  const parseError =
    typeof parsed === "string" ? `${labels.repairMapping} · ${labels[parsed]}` : null;
  const reversedWarning =
    typeof parsed !== "string" &&
    parsed.some(
      (span, index) => span.from > span.to || (index > 0 && parsed[index - 1]!.to > span.from),
    );

  const chartPoints = useMemo(() => {
    if (typeof parsed === "string" || !parsed.length) return null;
    const minX = parsed[0]!.start;
    const maxX = parsed[parsed.length - 1]!.end;
    const allY = parsed.flatMap((span) => [span.from, span.to]);
    const minY = Math.min(...allY);
    const maxY = Math.max(...allY);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;

    const toX = (x: number) => ((x - minX) / spanX) * 100;
    const toY = (y: number) => (maxY === minY ? 20 : 40 - ((y - minY) / spanY) * 40);

    if (isPiecewise) {
      const segs: string[] = [];
      for (const span of parsed) {
        segs.push(`${toX(span.start).toFixed(2)},${toY(span.from).toFixed(2)}`);
        segs.push(`${toX(span.end).toFixed(2)},${toY(span.to).toFixed(2)}`);
      }
      return { polyline: segs.join(" "), minX, maxX, minY, maxY };
    }
    const coords: string[] = [
      `${toX(parsed[0]!.start).toFixed(2)},${toY(parsed[0]!.from).toFixed(2)}`,
      ...parsed.map((span) => `${toX(span.end).toFixed(2)},${toY(span.to).toFixed(2)}`),
    ];
    return { polyline: coords.join(" "), minX, maxX, minY, maxY };
  }, [parsed, isPiecewise]);

  function serializeRows(nextRows: string[][]): void {
    onPointsChange(nextRows.map((cells) => cells.join(",")).join(";"));
  }

  function updateCell(rowIndex: number, colIndex: number, value: string): void {
    if (!editable) return;
    const next = rows.map((cells, index) =>
      index === rowIndex
        ? cells.map((cell, cIdx) => (cIdx === colIndex ? value : cell))
        : [...cells],
    );
    serializeRows(next);
  }

  function addRow(): void {
    if (!editable || source === "linear") return;
    const current = rows.map((cells) => [...cells]);
    const last = current[current.length - 1];
    if (isPiecewise) {
      const prevEnd = Number(last?.[1] ?? 0);
      const nextStart = Number.isFinite(prevEnd) ? prevEnd : 0;
      const prevOut = last?.[2] ?? "0";
      current.push([String(nextStart), String(nextStart + 50), prevOut]);
    } else {
      const prevIn = Number(last?.[0] ?? 0);
      const nextIn = Number.isFinite(prevIn) ? prevIn + 50 : 50;
      const prevOut = last?.[1] ?? "0";
      current.push([String(nextIn), prevOut]);
    }
    serializeRows(current);
  }

  function removeRow(rowIndex: number): void {
    if (!editable || source === "linear") return;
    const minRows = isPiecewise ? 1 : 2;
    if (rows.length <= minRows) return;
    serializeRows(rows.filter((_, index) => index !== rowIndex));
  }

  const gridClass = isPiecewise ? "grid-cols-[1fr_1fr_1fr_auto]" : "grid-cols-[1fr_1fr_auto]";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="ek-motion-wide-dialog"
        data-testid="mapping-curve-dialog"
        closeLabel={mp.closeDialog}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>{title || mp.mappingDialogTitle}</DialogTitle>
          <DialogDescription>{mp.mappingDialogDesc}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
          <section className="ek-motion-section">
            <div className="ek-motion-section-title">
              <span>{mp.mappingPreviewTitle}</span>
              {chartPoints ? (
                <span className="tabular-nums">
                  X: {chartPoints.minX}–{chartPoints.maxX} · Y: {chartPoints.minY}–
                  {chartPoints.maxY} {unitLabel}
                </span>
              ) : null}
            </div>
            {chartPoints ? (
              <svg
                viewBox="-3 -3 106 46"
                className="ek-motion-curve-svg h-28"
                role="img"
                aria-label={mp.mappingPreviewTitle}
              >
                <path d="M0 0 V40 H100" stroke="currentColor" opacity="0.25" fill="none" />
                <polyline
                  points={chartPoints.polyline}
                  stroke="currentColor"
                  strokeWidth="1.75"
                  fill="none"
                />
              </svg>
            ) : (
              <div className="ek-motion-inline-alert" role="alert">
                <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{parseError}</span>
              </div>
            )}
            {reversedWarning ? (
              <div className="ek-motion-inline-warn" role="status">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{labels.reversed}</span>
              </div>
            ) : null}
          </section>

          <section className="ek-motion-section">
            <div
              className={`grid gap-1.5 text-[11px] font-medium text-[var(--ek-text-muted)] ${gridClass}`}
            >
              <span>{isPiecewise ? mp.mappingStartCol : mp.mappingInputCol}</span>
              {isPiecewise ? <span>{mp.mappingEndCol}</span> : null}
              <span>
                {mp.mappingOutputCol} {unitLabel}
              </span>
              <span className="w-7" />
            </div>

            {rows.map((cells, rowIndex) => (
              <div
                key={rowIndex}
                className={`grid items-center gap-1.5 ${gridClass}`}
                data-testid={`mapping-row-${rowIndex}`}
              >
                {cells.map((cell, colIndex) => (
                  <Input
                    key={colIndex}
                    size="sm"
                    type="number"
                    step="any"
                    tabularNums
                    disabled={!editable}
                    invalid={!cell.trim() || !Number.isFinite(Number(cell))}
                    aria-label={`${rowIndex + 1}-${colIndex + 1}`}
                    value={cell}
                    onChange={(event) => updateCell(rowIndex, colIndex, event.target.value)}
                  />
                ))}
                {source !== "linear" ? (
                  <button
                    type="button"
                    className="ek-motion-icon-btn ek-motion-icon-btn--danger"
                    disabled={!editable || rows.length <= (isPiecewise ? 1 : 2)}
                    aria-label={mp.mappingRemoveRow}
                    data-testid={`mapping-remove-${rowIndex}`}
                    onClick={() => removeRow(rowIndex)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                ) : (
                  <span className="w-7" />
                )}
              </div>
            ))}

            {source !== "linear" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="self-start"
                disabled={!editable}
                data-testid="mapping-add-row"
                onClick={addRow}
              >
                <Plus size={13} aria-hidden="true" />
                <span>{mp.mappingAddRow}</span>
              </Button>
            ) : null}
          </section>

          <div className="ek-motion-field">
            <label className="ek-motion-field-label" htmlFor="ek-mapping-raw">
              {mp.mappingRawTableLabel}
            </label>
            <Input
              id="ek-mapping-raw"
              size="sm"
              tabularNums
              maxLength={2048}
              disabled={!editable}
              invalid={Boolean(parseError)}
              data-testid="mapping-raw-input"
              value={points}
              onChange={(event) => onPointsChange(event.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="justify-between">
          <div
            className={`flex items-center gap-1.5 text-[11px] ${
              !parseError ? "text-[var(--ek-text-muted)]" : "text-[var(--ek-warning)]"
            }`}
            role="status"
          >
            {!parseError ? (
              <CheckCircle2 size={13} className="shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
            )}
            <span>{!parseError ? mp.syncActiveNotice : mp.syncPendingNotice}</span>
          </div>
          <Button
            type="button"
            size="sm"
            data-testid="mapping-dialog-close"
            onClick={() => onOpenChange(false)}
          >
            {mp.closeDialog}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
