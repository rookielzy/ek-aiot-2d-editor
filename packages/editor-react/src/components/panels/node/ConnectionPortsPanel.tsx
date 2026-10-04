import {
  connectionPortAngleToOutward,
  connectionPortOutwardToAngle,
  connectionPortPercentToPosition,
  connectionPortPositionToPercent,
  createDefaultConnectionPortCatalog,
  FIRST_ENABLED_CONNECTION_CATEGORY,
  isInstanceConnectionPortEditableNode,
  isTopologyPortOccupied,
  resolveConnectionPortCatalog,
  type ConnectionPortCatalog,
  type ConnectionPortRoleType,
  type ConnectionPortEditTarget,
  type DeepReadonly,
  type NodeInstance,
  type UpdateInstanceConnectionPortPatch,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useMemo, useRef, useState } from "react";

import { useEditorController } from "../../../hooks/useEditorController";
import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, HelperText, PanelCard } from "../panelShared";

export type ConnectionPortsPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
  connectionPortCatalog?: ConnectionPortCatalog;
  editTarget: ConnectionPortEditTarget | null;
  onEditTargetChange: (target: ConnectionPortEditTarget | null) => void;
};

export function ConnectionPortsPanel({
  node,
  editable,
  messages,
  connectionPortCatalog,
  editTarget,
  onEditTargetChange,
}: ConnectionPortsPanelProps) {
  const controller = useEditorController();
  const msg = messages.nodeBusiness;
  const catalog = useMemo(
    () =>
      connectionPortCatalog
        ? resolveConnectionPortCatalog(connectionPortCatalog)
        : createDefaultConnectionPortCatalog({
            processPipingLabel: msg.categoryProcessPiping,
            waterLabel: msg.mediumWater,
          }),
    [connectionPortCatalog, msg.categoryProcessPiping, msg.mediumWater],
  );
  const authoringCategory = catalog.categories.find(
    ({ id }) => id === FIRST_ENABLED_CONNECTION_CATEGORY,
  )!;
  const snapshot = controller.getSnapshot();
  const ports = node.connectionPorts ?? [];
  const objectRenderType = snapshot.session.materials.find(
    (material) => material.type === node.type,
  )?.defaultVisual.renderType;
  const available =
    editable && isInstanceConnectionPortEditableNode(node, objectRenderType ?? null);
  const active = available && editTarget?.nodeId === node.id;
  const selectedPort = active
    ? (ports.find((port) => port.id === editTarget.selectedPortId) ?? null)
    : null;
  const selectedPortOccupied = selectedPort
    ? isTopologyPortOccupied(snapshot.document.topologicalConnections, {
        nodeId: node.id,
        portId: selectedPort.id,
      })
    : false;
  const isPortOccupied = (portId: string) =>
    isTopologyPortOccupied(snapshot.document.topologicalConnections, {
      nodeId: node.id,
      portId,
    });
  const [nameDraft, setNameDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const nameEditingRef = useRef(false);
  const descriptionEditingRef = useRef(false);
  const placement = active ? editTarget?.placement : undefined;
  const placementProposal = typeof placement === "object" ? placement : null;
  const [newPortName, setNewPortName] = useState("");
  const [newPortDescription, setNewPortDescription] = useState("");
  const [newPortRole, setNewPortRole] = useState<ConnectionPortRoleType | "">("");
  const [newPortMedium, setNewPortMedium] = useState("");
  const [newPortX, setNewPortX] = useState(50);
  const [newPortY, setNewPortY] = useState(50);
  const [newPortAngle, setNewPortAngle] = useState(0);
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

  useEffect(() => {
    if (!placementProposal) return;
    const names = new Set(ports.map((port) => port.name.trim()));
    let index = 1;
    let candidate = msg.defaultPortName.replace("{index}", String(index));
    while (names.has(candidate)) {
      index += 1;
      candidate = msg.defaultPortName.replace("{index}", String(index));
    }
    setNewPortName(candidate);
    setNewPortDescription("");
    setNewPortRole("");
    setNewPortMedium("");
    setNewPortX(placementProposal.position.x * 100);
    setNewPortY(placementProposal.position.y * 100);
    const angle =
      (Math.atan2(placementProposal.outward.y, placementProposal.outward.x) * 180) / Math.PI;
    setNewPortAngle(angle < 0 ? angle + 360 : angle);
  }, [placementProposal, msg.defaultPortName, node.connectionPorts]);

  const canonicalPositionPercent = selectedPort
    ? (connectionPortPositionToPercent(selectedPort.position) ?? { x: 0, y: 0 })
    : { x: 0, y: 0 };
  const canonicalAngle = selectedPort
    ? (connectionPortOutwardToAngle(selectedPort.outward) ?? 0)
    : 0;
  const geometryEnabled = active && selectedPort !== null;
  const geometryTargetKey = `connection-port:${node.id}:${selectedPort?.id ?? "none"}`;
  type GeometryField = "x" | "y" | "angle";

  function resolveGeometryPatch(
    field: GeometryField,
    raw: string,
  ): Pick<UpdateInstanceConnectionPortPatch, "position" | "outward"> | null {
    const value = raw.trim().length > 0 ? Number(raw) : Number.NaN;
    if (field === "angle") {
      const outward = connectionPortAngleToOutward(value);
      return outward ? { outward } : null;
    }
    const position = connectionPortPercentToPosition({
      x: field === "x" ? value : canonicalPositionPercent.x,
      y: field === "y" ? value : canonicalPositionPercent.y,
    });
    return position ? { position } : null;
  }

  function createGeometryProjection(field: GeometryField, raw: string) {
    const patch = resolveGeometryPatch(field, raw) ?? {
      position: { x: Number.NaN, y: Number.NaN },
    };
    return {
      kind: "connection-port-geometry" as const,
      nodeId: node.id,
      portId: selectedPort?.id ?? "",
      patch,
    };
  }

  function commitGeometry(field: GeometryField, raw: string) {
    const patch = resolveGeometryPatch(field, raw);
    if (!selectedPort || !patch) return { status: "failed" as const };
    return controller.actions.patchInstanceConnectionPort({
      nodeId: node.id,
      portId: selectedPort.id,
      catalog,
      patch,
    });
  }

  const positionXDraft = useControlDraftSession({
    targetKey: geometryTargetKey,
    fieldKey: "connection-port.position.x",
    enabled: geometryEnabled,
    canonicalValue: String(canonicalPositionPercent.x),
    createProjection: (raw) => createGeometryProjection("x", raw),
    commit: (raw) => commitGeometry("x", raw),
  });
  const positionYDraft = useControlDraftSession({
    targetKey: geometryTargetKey,
    fieldKey: "connection-port.position.y",
    enabled: geometryEnabled,
    canonicalValue: String(canonicalPositionPercent.y),
    createProjection: (raw) => createGeometryProjection("y", raw),
    commit: (raw) => commitGeometry("y", raw),
  });
  const angleDraft = useControlDraftSession({
    targetKey: geometryTargetKey,
    fieldKey: "connection-port.outward",
    enabled: geometryEnabled,
    canonicalValue: String(canonicalAngle),
    createProjection: (raw) => createGeometryProjection("angle", raw),
    commit: (raw) => commitGeometry("angle", raw),
  });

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
      catalog,
    });
    if (result.status === "changed") {
      if (field === "name") setNameDraft(value.trim());
      else setDescriptionDraft(value.trim());
    } else {
      resetDrafts();
    }
  }

  function unavailableHistoricalValue(value: string): string {
    return msg.unavailableHistoricalValue.replace("{value}", value);
  }

  function patchSemantics(patch: UpdateInstanceConnectionPortPatch): void {
    if (!selectedPort || selectedPortOccupied) return;
    controller.actions.patchInstanceConnectionPort({
      nodeId: node.id,
      portId: selectedPort.id,
      catalog,
      patch,
    });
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

  const draftValid =
    newPortName.trim().length > 0 &&
    newPortRole !== "" &&
    Number.isFinite(newPortX) &&
    newPortX >= 0 &&
    newPortX <= 100 &&
    Number.isFinite(newPortY) &&
    newPortY >= 0 &&
    newPortY <= 100 &&
    Number.isFinite(newPortAngle);

  function confirmPlacement(): void {
    if (!placementProposal || !draftValid) return;
    const radians = (newPortAngle * Math.PI) / 180;
    const outwardX = Math.cos(radians);
    const outwardY = Math.sin(radians);
    const result = controller.actions.addInstanceConnectionPort({
      nodeId: node.id,
      catalog,
      port: {
        name: newPortName,
        description: newPortDescription,
        role: newPortRole,
        medium: newPortMedium || null,
        position: { x: newPortX / 100, y: newPortY / 100 },
        outward: {
          x: Math.abs(outwardX) < 1e-12 ? 0 : outwardX,
          y: Math.abs(outwardY) < 1e-12 ? 0 : outwardY,
        },
      },
    });
    if (result.status !== "changed") return;
    onEditTargetChange({ nodeId: node.id, selectedPortId: result.output?.portId });
  }

  function deleteSelectedPort(): void {
    if (!selectedPort || selectedPortOccupied) return;
    const result = controller.actions.deleteInstanceConnectionPort({
      nodeId: node.id,
      portId: selectedPort.id,
    });
    if (result.status !== "changed") return;
    const nextPort = ports.find((port) => port.id !== selectedPort.id);
    onEditTargetChange({
      nodeId: node.id,
      ...(nextPort ? { selectedPortId: nextPort.id } : {}),
    });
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
            onClick={() =>
              onEditTargetChange({
                nodeId: node.id,
                ...(ports[0] ? { selectedPortId: ports[0].id } : {}),
              })
            }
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
          <div className="ek-editor-react__row-field">
            <span />
            <button
              type="button"
              className="ek-editor-react__button ek-editor-react__button--compact"
              aria-label={msg.addPort}
              title={msg.addPort}
              data-testid="connection-port-add"
              onClick={() => onEditTargetChange({ nodeId: node.id, placement: "placing" })}
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>

          {placement ? (
            <div
              className="ek-editor-react__panel-stack"
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                onEditTargetChange({ nodeId: node.id });
              }}
            >
              {placement === "placing" ? (
                <HelperText>{msg.placePortHint}</HelperText>
              ) : (
                <>
                  <label>
                    <FieldLabel>{msg.portName}</FieldLabel>
                    <input
                      value={newPortName}
                      onChange={(event) => setNewPortName(event.target.value)}
                    />
                  </label>
                  <label>
                    <FieldLabel>{msg.portDescription}</FieldLabel>
                    <input
                      value={newPortDescription}
                      onChange={(event) => setNewPortDescription(event.target.value)}
                    />
                  </label>
                  <label>
                    <FieldLabel>{msg.portRole}</FieldLabel>
                    <select
                      data-testid="connection-port-role"
                      aria-label={msg.portRole}
                      value={newPortRole}
                      onChange={(event) =>
                        setNewPortRole(event.target.value as ConnectionPortRoleType | "")
                      }
                    >
                      <option value="">{msg.selectRole}</option>
                      <option value="inlet">{msg.roleInlet}</option>
                      <option value="outlet">{msg.roleOutlet}</option>
                      <option value="bidirectional">{msg.roleBidirectional}</option>
                    </select>
                  </label>
                  <div>
                    <FieldLabel>{msg.portCategory}</FieldLabel>
                    <div>{authoringCategory.label}</div>
                  </div>
                  <label>
                    <FieldLabel>{msg.portMedium}</FieldLabel>
                    <select
                      data-testid="connection-port-medium"
                      aria-label={msg.portMedium}
                      value={newPortMedium}
                      onChange={(event) => setNewPortMedium(event.target.value)}
                    >
                      <option value="">{msg.mediumUnspecified}</option>
                      {catalog.media.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="ek-editor-react__field-grid ek-editor-react__field-grid--3">
                    <label>
                      <FieldLabel>{msg.positionX}</FieldLabel>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={newPortX}
                        onChange={(event) => setNewPortX(event.target.valueAsNumber)}
                      />
                    </label>
                    <label>
                      <FieldLabel>{msg.positionY}</FieldLabel>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={newPortY}
                        onChange={(event) => setNewPortY(event.target.valueAsNumber)}
                      />
                    </label>
                    <label>
                      <FieldLabel>{msg.directionAngle}</FieldLabel>
                      <input
                        type="number"
                        value={newPortAngle}
                        onChange={(event) => setNewPortAngle(event.target.valueAsNumber)}
                      />
                    </label>
                  </div>
                </>
              )}
              <div className="ek-editor-react__button-grid">
                <button
                  type="button"
                  className="ek-editor-react__button"
                  data-testid="connection-port-cancel"
                  onClick={() => onEditTargetChange({ nodeId: node.id })}
                >
                  <span aria-hidden="true">x</span> {msg.cancel}
                </button>
                {placement !== "placing" ? (
                  <button
                    type="button"
                    className="ek-editor-react__button ek-editor-react__button--primary"
                    disabled={!draftValid}
                    data-testid="connection-port-confirm"
                    onClick={confirmPlacement}
                  >
                    {msg.confirm}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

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
                data-port-id={port.id}
                data-occupied={isPortOccupied(port.id) || undefined}
                onClick={() => onEditTargetChange({ nodeId: node.id, selectedPortId: port.id })}
              >
                {port.name}
                {duplicateNames.get(port.name.trim())! > 1 ? ` (${msg.nameConflict})` : ""}
                {duplicateNames.get(port.name.trim())! <= 1 && isPortOccupied(port.id)
                  ? ` (${msg.occupiedPortStatus})`
                  : ""}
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
              <div className="ek-editor-react__field-grid ek-editor-react__field-grid--3">
                <label>
                  <FieldLabel>{msg.positionX}</FieldLabel>
                  <input
                    data-testid="connection-port-position-x"
                    type="number"
                    min={0}
                    max={100}
                    value={positionXDraft.value}
                    onFocus={positionXDraft.onFocus}
                    onChange={(event) => positionXDraft.onInput(event.target.value)}
                    onBlur={positionXDraft.onBlur}
                    onKeyDown={positionXDraft.onKeyDown}
                  />
                </label>
                <label>
                  <FieldLabel>{msg.positionY}</FieldLabel>
                  <input
                    data-testid="connection-port-position-y"
                    type="number"
                    min={0}
                    max={100}
                    value={positionYDraft.value}
                    onFocus={positionYDraft.onFocus}
                    onChange={(event) => positionYDraft.onInput(event.target.value)}
                    onBlur={positionYDraft.onBlur}
                    onKeyDown={positionYDraft.onKeyDown}
                  />
                </label>
                <label>
                  <FieldLabel>{msg.directionAngle}</FieldLabel>
                  <input
                    data-testid="connection-port-direction-angle"
                    type="number"
                    value={angleDraft.value}
                    onFocus={angleDraft.onFocus}
                    onChange={(event) => angleDraft.onInput(event.target.value)}
                    onBlur={angleDraft.onBlur}
                    onKeyDown={angleDraft.onKeyDown}
                  />
                </label>
              </div>
              <label>
                <FieldLabel>{msg.portRole}</FieldLabel>
                <select
                  data-testid="connection-port-existing-role"
                  aria-label={msg.portRole}
                  value={selectedPort.role}
                  disabled={selectedPortOccupied}
                  onChange={(event) =>
                    patchSemantics({ role: event.target.value as ConnectionPortRoleType })
                  }
                >
                  <option value="inlet">{msg.roleInlet}</option>
                  <option value="outlet">{msg.roleOutlet}</option>
                  <option value="bidirectional">{msg.roleBidirectional}</option>
                </select>
              </label>
              <label>
                <FieldLabel>{msg.portCategory}</FieldLabel>
                <select
                  data-testid="connection-port-existing-category"
                  aria-label={msg.portCategory}
                  value={selectedPort.category}
                  disabled={selectedPortOccupied}
                  onChange={(event) => patchSemantics({ category: event.target.value })}
                >
                  {selectedPort.category !== FIRST_ENABLED_CONNECTION_CATEGORY ? (
                    <option value={selectedPort.category} disabled>
                      {unavailableHistoricalValue(
                        catalog.categories.find(({ id }) => id === selectedPort.category)?.label ??
                          selectedPort.category,
                      )}
                    </option>
                  ) : null}
                  <option value={FIRST_ENABLED_CONNECTION_CATEGORY}>
                    {authoringCategory.label}
                  </option>
                </select>
              </label>
              <label>
                <FieldLabel>{msg.portMedium}</FieldLabel>
                <select
                  data-testid="connection-port-existing-medium"
                  aria-label={msg.portMedium}
                  value={selectedPort.medium ?? ""}
                  disabled={selectedPortOccupied}
                  onChange={(event) => patchSemantics({ medium: event.target.value || null })}
                >
                  {selectedPort.medium &&
                  !catalog.media.some(({ id }) => id === selectedPort.medium) ? (
                    <option value={selectedPort.medium} disabled>
                      {unavailableHistoricalValue(selectedPort.medium)}
                    </option>
                  ) : null}
                  <option value="">{msg.mediumUnspecified}</option>
                  {catalog.media.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {selectedPortOccupied ? (
                <HelperText warning>{msg.occupiedPortSemanticsLocked}</HelperText>
              ) : null}
              <div className="ek-editor-react__row-field">
                <span />
                <button
                  type="button"
                  className="ek-editor-react__button ek-editor-react__button--compact"
                  disabled={selectedPortOccupied}
                  title={msg.deletePort}
                  data-testid="connection-port-delete"
                  onClick={deleteSelectedPort}
                >
                  {msg.deletePort}
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </PanelCard>
  );
}
