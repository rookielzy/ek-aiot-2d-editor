import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Palette, Play, Plus, Square } from "lucide-react";
import type { NodeStyleGroupSummary, NodeStyleRuleSummary } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { resolveMotionStatusBadge } from "./motionUiHelpers";

export interface StyleRulesGroupCardProps {
  group: NodeStyleGroupSummary;
  editable: boolean;
  previewingRuleId: string | null;
  messages: ReactEditorMessages;
  onOpenRule: (ruleId: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onSoloPreview: (ruleId: string) => void;
  onAddRule: () => void;
}

export function StyleRulesGroupCard({
  group,
  editable,
  previewingRuleId,
  messages,
  onOpenRule,
  onReorder,
  onSoloPreview,
  onAddRule,
}: StyleRulesGroupCardProps) {
  const mp = messages.motionPanel;
  const groupBadge = resolveMotionStatusBadge(group.status, group.statusReasonCode, mp);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  function onDragStart(
    event: React.DragEvent<HTMLSpanElement>,
    index: number,
    rule: NodeStyleRuleSummary,
  ): void {
    if (!editable) {
      event.preventDefault();
      return;
    }
    setDragIndex(index);
    event.dataTransfer?.setData("text/plain", rule.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  }

  function onDragOver(event: React.DragEvent<HTMLDivElement>, index: number): void {
    event.preventDefault();
    if (!editable || dragIndex === null) return;
    setDragOverIndex(index);
  }

  function onDragLeave(index: number): void {
    if (dragOverIndex === index) setDragOverIndex(null);
  }

  function onDrop(event: React.DragEvent<HTMLDivElement>, index: number): void {
    event.preventDefault();
    if (!editable || dragIndex === null) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const from = dragIndex;
    setDragIndex(null);
    setDragOverIndex(null);
    if (from !== index) onReorder(from, index);
  }

  function onDragEnd(): void {
    setDragIndex(null);
    setDragOverIndex(null);
  }

  function rowStatusBadge(rule: NodeStyleRuleSummary) {
    if (rule.status === "live" || rule.status === "simulated") return null;
    return resolveMotionStatusBadge(rule.status, rule.statusReasonCode, mp);
  }

  return (
    <section
      className="ek-motion-style-group"
      data-testid="style-rules-group-card"
      aria-label={`${group.title} · ${group.count}`}
    >
      <header className="ek-motion-style-group-head">
        <div className="ek-motion-style-group-title">
          <Palette size={14} className="shrink-0" aria-hidden="true" />
          <span className="truncate">
            {group.title} · {group.count}
          </span>
          <Badge variant={groupBadge.variant} title={group.statusReason}>
            {groupBadge.label}
          </Badge>
        </div>
        <span className="ek-motion-style-priority-hint" data-testid="style-priority-hint">
          {mp.topPriorityHint}
        </span>
      </header>

      <div className="ek-motion-style-rows" role="list">
        {group.rules.map((rule, index) => {
          const rowBadge = rowStatusBadge(rule);
          const isPreviewing = previewingRuleId === rule.id;
          return (
            <div
              key={rule.id}
              role="listitem"
              className="ek-motion-style-row"
              data-testid={`style-rule-row-${rule.ruleId}`}
              data-style-index={index}
              data-drag-over={dragOverIndex === index && dragIndex !== index ? "true" : undefined}
              data-previewing={isPreviewing ? "true" : undefined}
              onDragOver={(event) => onDragOver(event, index)}
              onDragLeave={() => onDragLeave(index)}
              onDrop={(event) => onDrop(event, index)}
            >
              <span
                className="ek-motion-style-drag-handle"
                draggable={editable}
                data-disabled={!editable ? "true" : undefined}
                data-testid={`style-drag-handle-${rule.ruleId}`}
                title={mp.dragToReorder}
                aria-label={`${mp.dragToReorder}: ${rule.title}`}
                onDragStart={(event) => onDragStart(event, index, rule)}
                onDragEnd={onDragEnd}
              >
                <GripVertical size={13} aria-hidden="true" />
              </span>

              <button
                type="button"
                className="ek-motion-style-row-main"
                data-testid={`style-rule-open-${rule.ruleId}`}
                aria-label={`${mp.openRuleDetail}: ${rule.title}`}
                onClick={() => onOpenRule(rule.id)}
              >
                <span className="ek-motion-style-row-head">
                  {rule.colorPreview ? (
                    <span
                      className="ek-motion-color-dot"
                      style={{ backgroundColor: rule.colorPreview }}
                      aria-hidden="true"
                    />
                  ) : null}
                  {rule.secondaryColor ? (
                    <span
                      className="ek-motion-color-dot"
                      style={{ backgroundColor: rule.secondaryColor }}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className="ek-motion-style-row-name">{rule.title}</span>
                  {rowBadge ? (
                    <Badge variant={rowBadge.variant} title={rule.statusReason}>
                      {rowBadge.label}
                    </Badge>
                  ) : null}
                </span>
                <span className="ek-motion-style-row-cond">{rule.conditionSummary}</span>
              </button>

              <div className="ek-motion-style-row-actions">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="ek-motion-icon-btn"
                      disabled={!editable || index === 0}
                      aria-label={`${mp.moveUp}: ${rule.title}`}
                      data-testid={`style-move-up-${rule.ruleId}`}
                      onClick={() => onReorder(index, index - 1)}
                    >
                      <ArrowUp size={12} aria-hidden="true" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{mp.moveUp}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="ek-motion-icon-btn"
                      disabled={!editable || index === group.rules.length - 1}
                      aria-label={`${mp.moveDown}: ${rule.title}`}
                      data-testid={`style-move-down-${rule.ruleId}`}
                      onClick={() => onReorder(index, index + 1)}
                    >
                      <ArrowDown size={12} aria-hidden="true" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{mp.moveDown}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="ek-motion-icon-btn"
                      disabled={!editable}
                      data-active={isPreviewing ? "true" : undefined}
                      aria-pressed={isPreviewing}
                      aria-label={
                        isPreviewing
                          ? `${mp.stopSoloPreview}: ${rule.title}`
                          : `${mp.soloPreview}: ${rule.title}`
                      }
                      data-testid={`style-solo-preview-${rule.ruleId}`}
                      onClick={() => onSoloPreview(rule.id)}
                    >
                      {isPreviewing ? (
                        <Square size={12} aria-hidden="true" />
                      ) : (
                        <Play size={12} aria-hidden="true" />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {isPreviewing ? mp.stopSoloPreview : mp.soloPreview}
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          );
        })}
      </div>

      <Button
        type="button"
        size="sm"
        variant="outline"
        data-ek-ui-control=""
        className="w-full"
        disabled={!editable}
        data-testid="style-group-add-rule"
        onClick={onAddRule}
      >
        <Plus size={13} aria-hidden="true" />
        <span>{mp.addStyleRule}</span>
      </Button>
    </section>
  );
}
