import {
  isInstanceConnectionPortEditableNode,
  type ConnectionPortEditTarget,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useRef, useState } from "react";

import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, HelperText, PanelCard } from "../panelShared";

export type ConnectionPortsPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
  editTarget: ConnectionPortEditTarget | null;
  onEditTargetChange: (target: ConnectionPortEditTarget | null) => void;
};

export function ConnectionPortsPanel({
  node,
  editable,
  messages,
  editTarget,
  onEditTargetChange,
}: ConnectionPortsPanelProps) {
  const controller = useEditorController();
  const ports = node.connectionPorts ?? [];
  const objectRenderType = controller
    .getSnapshot()
    .session.materials.find((material) => material.type === node.type)?.defaultVisual.renderType;
  const available =
    editable &&
    ports.length > 0 &&
    isInstanceConnectionPortEditableNode(node, objectRenderType ?? null);
  const active = available && editTarget?.nodeId === node.id;
  const selectedPort = active
    ? (ports.find((port) => port.id === editTarget.selectedPortId) ?? null)
    : null;
  const [nameDraft, setNameDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const nameEditingRef = useRef(false);
  const descriptionEditingRef = useRef(false);
  const msg = messages.nodeBusiness;
  const duplicateNames = new Map<string, number>();
  for (const port of ports) {
    const name = port.name.trim();
    duplicateNames.set(name, (duplicateNames.get(name) ?? 0) + 1);
  }

  useEffect(() => {
    setNameDraft(selectedPort?.name ?? "");
    setDescriptionDraft(selectedPort?.description ?? "");
    nameEditingRef.current = false;
    descriptionEditingRef.current = false;
  }, [selectedPort?.id, selectedPort?.name, selectedPort?.description]);

  if (!available) return null;

  function resetDrafts(): void {
    setNameDraft(selectedPort?.name ?? "");
    setDescriptionDraft(selectedPort?.description ?? "");
    nameEditingRef.current = false;
    descriptionEditingRef.current = false;
  }

  function commit(field: "name" | "description"): void {
    if (!selectedPort) return;
    const editing = field === "name" ? nameEditingRef.current : descriptionEditingRef.current;
    if (!editing) return;
    if (field === "name") nameEditingRef.current = false;
    else descriptionEditingRef.current = false;
    const value = field === "name" ? nameDraft : descriptionDraft;
    const result = controller.actions.patchInstanceConnectionPort({
      nodeId: node.id,
      portId: selectedPort.id,
      patch: field === "name" ? { name: value } : { description: value },
    });
    if (result.status === "changed") {
      if (field === "name") setNameDraft(value.trim());
      else setDescriptionDraft(value.trim());
    } else {
      resetDrafts();
    }
  }

  function cancel(field: "name" | "description"): void {
    if (field === "name") {
      nameEditingRef.current = false;
      setNameDraft(selectedPort?.name ?? "");
    } else {
      descriptionEditingRef.current = false;
      setDescriptionDraft(selectedPort?.description ?? "");
    }
  }

  function onKeyDown(field: "name" | "description", event: React.KeyboardEvent): void {
    if (event.key === "Enter") {
      event.preventDefault();
      commit(field);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel(field);
    }
  }

  return (
    <PanelCard className="ek-editor-react__connection-ports">
      <div className="ek-editor-react__row-field">
        <div>
          <FieldLabel>{msg.connectionPorts}</FieldLabel>
          <HelperText>{msg.portCount.replace("{count}", String(ports.length))}</HelperText>
        </div>
        {!active ? (
          <button
            type="button"
            className="ek-editor-react__button ek-editor-react__button--compact"
            onClick={() => onEditTargetChange({ nodeId: node.id, selectedPortId: ports[0]?.id })}
          >
            {msg.editPorts}
          </button>
        ) : (
          <button
            type="button"
            className="ek-editor-react__button ek-editor-react__button--primary ek-editor-react__button--compact"
            onClick={() => onEditTargetChange(null)}
          >
            {msg.done}
          </button>
        )}
      </div>

      {active ? (
        <div className="ek-editor-react__panel-stack">
          <div className="ek-editor-react__button-grid">
            {ports.map((port) => (
              <button
                key={port.id}
                type="button"
                className={[
                  "ek-editor-react__button",
                  selectedPort?.id === port.id ? "ek-editor-react__button--active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                data-conflict={duplicateNames.get(port.name.trim())! > 1 || undefined}
                onClick={() => onEditTargetChange({ nodeId: node.id, selectedPortId: port.id })}
              >
                {port.name}
                {duplicateNames.get(port.name.trim())! > 1 ? ` (${msg.nameConflict})` : ""}
              </button>
            ))}
          </div>

          {selectedPort ? (
            <>
              <div>
                <FieldLabel>{msg.portId}</FieldLabel>
                <code>{selectedPort.id}</code>
              </div>
              <label>
                <FieldLabel>{msg.portName}</FieldLabel>
                <input
                  data-testid="connection-port-name"
                  value={nameDraft}
                  onFocus={() => {
                    nameEditingRef.current = true;
                  }}
                  onChange={(event) => {
                    nameEditingRef.current = true;
                    setNameDraft(event.target.value);
                  }}
                  onBlur={() => commit("name")}
                  onKeyDown={(event) => onKeyDown("name", event)}
                />
              </label>
              <label>
                <FieldLabel>{msg.portDescription}</FieldLabel>
                <input
                  data-testid="connection-port-description"
                  value={descriptionDraft}
                  onFocus={() => {
                    descriptionEditingRef.current = true;
                  }}
                  onChange={(event) => {
                    descriptionEditingRef.current = true;
                    setDescriptionDraft(event.target.value);
                  }}
                  onBlur={() => commit("description")}
                  onKeyDown={(event) => onKeyDown("description", event)}
                />
              </label>
            </>
          ) : null}
        </div>
      ) : null}
    </PanelCard>
  );
}
