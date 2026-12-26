import { ChevronRight, Play, Square, Trash2 } from "lucide-react";
import type { NodeMotionItemSummary } from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Switch } from "../../ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { resolveMotionSlotIcon, resolveMotionStatusBadge } from "./motionUiHelpers";

export interface MotionRuleCardProps {
  item: NodeMotionItemSummary;
  editable: boolean;
  previewing: boolean;
  messages: ReactEditorMessages;
  onOpen: (ruleId: string) => void;
  onToggle: (ruleId: string, enabled: boolean) => void;
  onPreview: (ruleId: string) => void;
  onDelete: (ruleId: string) => void;
}

export function MotionRuleCard({
  item,
  editable,
  previewing,
  messages,
  onOpen,
  onToggle,
  onPreview,
  onDelete,
}: MotionRuleCardProps) {
  const mp = messages.motionPanel;
  const badge = resolveMotionStatusBadge(item.status, item.statusReasonCode, mp);
  const IconComponent = resolveMotionSlotIcon(item.slot, item.subKind);

  return (
    <article
      className="ek-motion-card"
      data-testid={`motion-rule-card-${item.id}`}
      data-rule-id={item.id}
      data-rule-status={item.status}
      data-previewing={previewing ? "true" : undefined}
    >
      <div className="ek-motion-card-top">
        <button
          type="button"
          className="ek-motion-card-main"
          data-testid={`motion-rule-open-${item.id}`}
          aria-label={`${mp.openRuleDetail}: ${item.title}`}
          onClick={() => onOpen(item.id)}
        >
          <span className="ek-motion-card-icon" aria-hidden="true">
            <IconComponent size={14} />
          </span>
          <span className="ek-motion-card-copy">
            <span className="ek-motion-card-title-row">
              <span className="ek-motion-card-title">{item.title}</span>
            </span>
            <span className="ek-motion-card-summary">
              {item.colorPreview ? (
                <span
                  className="ek-motion-color-dot"
                  style={{ backgroundColor: item.colorPreview }}
                  aria-hidden="true"
                />
              ) : null}
              <span className="truncate">{item.driveSummary}</span>
            </span>
          </span>
          <ChevronRight size={14} className="mt-1 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </div>

      <div className="ek-motion-card-footer">
        <Badge
          variant={badge.variant}
          title={item.statusReason}
          data-testid={`motion-rule-status-${item.id}`}
        >
          {badge.label}
        </Badge>

        <div className="ek-motion-card-controls">
          {item.supportsToggle ? (
            <Switch
              size="sm"
              checked={item.enabled}
              disabled={!editable || !item.canToggle}
              aria-label={`${mp.enableRule}: ${item.title}`}
              data-testid={`motion-rule-toggle-${item.id}`}
              onCheckedChange={(checked) => onToggle(item.id, checked)}
            />
          ) : null}

          {item.canPreview ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="ek-motion-icon-btn"
                  data-active={previewing ? "true" : undefined}
                  disabled={!editable}
                  aria-label={previewing ? mp.stopPreview : mp.previewRule}
                  aria-pressed={previewing}
                  data-testid={`motion-rule-preview-${item.id}`}
                  onClick={() => onPreview(item.id)}
                >
                  {previewing ? (
                    <Square size={12} aria-hidden="true" />
                  ) : (
                    <Play size={12} aria-hidden="true" />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent>{previewing ? mp.stopPreview : mp.previewRule}</TooltipContent>
            </Tooltip>
          ) : null}

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="ek-motion-icon-btn ek-motion-icon-btn--danger"
                disabled={!editable}
                aria-label={`${mp.deleteRule}: ${item.title}`}
                data-testid={`motion-rule-delete-${item.id}`}
                onClick={() => onDelete(item.id)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{mp.deleteRule}</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </article>
  );
}
