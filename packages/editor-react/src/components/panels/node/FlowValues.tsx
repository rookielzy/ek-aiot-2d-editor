import type { PipeStylePatch, projectPipeFlowConditions } from "@ek-aiot/2d-editor-core";

import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { FieldLabel } from "../panelShared";

export interface FlowValuesProps {
  nodeId: string;
  enabled: boolean;
  row: ReturnType<typeof projectPipeFlowConditions>[number];
  messages: ReactEditorMessages;
}

export function FlowValues({ nodeId, enabled, row, messages }: FlowValuesProps) {
  const controller = useEditorController();
  const commit = (patch: PipeStylePatch) =>
    controller.actions.patchPipeGeometryStyle({ id: nodeId, patch });
  const draft = useControlDraftSession({
    targetKey: `node:${nodeId}`,
    fieldKey: `pipe.${row.key}`,
    enabled: enabled && row.manual,
    canonicalValue: "" as string,
    commit: (raw) => commit(row.append(raw)),
  });

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "," || event.key === "，") {
      event.preventDefault();
      draft.commit();
    } else {
      draft.onKeyDown(event);
    }
  }

  return (
    <div role="group" aria-label={row.label} className="ek-property-stack">
      {row.manual ? (
        <div className="ek-motion-field">
          <label className="ek-motion-field-label" htmlFor={`ek-flow-val-${row.key}`}>
            {row.label}
          </label>
          <Input
            id={`ek-flow-val-${row.key}`}
            size="sm"
            type="text"
            placeholder={messages.pipeStyle.addValue}
            disabled={!enabled}
            value={draft.active ? draft.value : ""}
            onChange={(event) => draft.onInput(event.target.value)}
            onBlur={draft.onBlur}
            onKeyDown={handleKeyDown}
          />
        </div>
      ) : (
        <FieldLabel>{row.label}</FieldLabel>
      )}
      <div className="ek-device-actions">
        {row.options.map((option) => (
          <Button
            key={JSON.stringify(option.value)}
            type="button"
            size="sm"
            variant={option.selected ? "default" : "outline"}
            aria-pressed={option.selected}
            disabled={!enabled}
            onClick={() => commit(row.toggle(option.value))}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
