import {
  classifyTopologyConnectionPort,
  type DeepReadonly,
  type NodeInstance,
  type ConnectionPort,
} from "@ek-aiot/2d-editor-core";
import { useState } from "react";

import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { Button } from "../../ui/button";
import { FieldLabel, PanelSectionTitle } from "../panelShared";

export function VisualConnectionPromotionPanel({
  node,
  editable,
  messages,
}: {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
}) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const msg = messages.visualConnectionPromotion;
  const [sourceNodeId, setSourceNodeId] = useState("");
  const [sourcePortId, setSourcePortId] = useState("");
  const [targetNodeId, setTargetNodeId] = useState("");
  const [targetPortId, setTargetPortId] = useState("");
  const [routeMode, setRouteMode] = useState<"orthogonal" | "free">("orthogonal");
  const [error, setError] = useState("");
  const nodes = snapshot.document.nodes;
  const sourceNode = nodes.find((n) => n.id === sourceNodeId);
  const sourcePort = sourceNode?.connectionPorts?.find((p) => p.id === sourcePortId);
  const source = sourceNode && sourcePort ? { node: sourceNode, port: sourcePort } : undefined;
  const available = (
    candidate: DeepReadonly<NodeInstance>,
    port: DeepReadonly<ConnectionPort>,
    target = false,
  ) =>
    (!target || source !== undefined) &&
    classifyTopologyConnectionPort({
      candidate: { node: candidate, port },
      connections: snapshot.document.topologicalConnections,
      ...(target ? { source } : {}),
    }) === "available";
  const compare = (a: { name: string; id: string }, b: { name: string; id: string }) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const sourceNodes = nodes
    .filter((n) => n.connectionPorts?.some((p) => available(n, p)))
    .sort(compare);
  const sourcePorts = (sourceNode?.connectionPorts ?? [])
    .filter((p) => available(sourceNode!, p))
    .sort(compare);
  const targetNodes = nodes
    .filter((n) => n.connectionPorts?.some((p) => available(n, p, true)))
    .sort(compare);
  const targetNode = nodes.find((n) => n.id === targetNodeId);
  const targetPorts = (targetNode?.connectionPorts ?? [])
    .filter((p) => available(targetNode!, p, true))
    .sort(compare);
  const canPromote =
    editable &&
    sourcePorts.some((p) => p.id === sourcePortId) &&
    targetPorts.some((p) => p.id === targetPortId);
  const resetTarget = () => {
    setTargetNodeId("");
    setTargetPortId("");
    setError("");
  };
  const fields = [
    {
      name: "source-node",
      label: msg.sourceNode,
      value: sourceNodeId,
      options: sourceNodes,
      placeholder: msg.selectNode,
      disabled: !editable,
      change: (value: string) => {
        setSourceNodeId(value);
        setSourcePortId("");
        resetTarget();
      },
    },
    {
      name: "source-port",
      label: msg.sourcePort,
      value: sourcePortId,
      options: sourcePorts,
      placeholder: msg.selectPort,
      disabled: !editable || !sourceNodeId,
      change: (value: string) => {
        setSourcePortId(value);
        resetTarget();
      },
    },
    {
      name: "target-node",
      label: msg.targetNode,
      value: targetNodeId,
      options: targetNodes,
      placeholder: msg.selectNode,
      disabled: !editable || !sourcePortId,
      change: (value: string) => {
        setTargetNodeId(value);
        setTargetPortId("");
        setError("");
      },
    },
    {
      name: "target-port",
      label: msg.targetPort,
      value: targetPortId,
      options: targetPorts,
      placeholder: msg.selectPort,
      disabled: !editable || !targetNodeId,
      change: (value: string) => {
        setTargetPortId(value);
        setError("");
      },
    },
  ];
  return (
    <section className="ek-editor-react__panel-stack" aria-label={msg.title}>
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>
      {fields.map((field) => (
        <label key={field.name}>
          <FieldLabel>{field.label}</FieldLabel>
          <select
            className="ek-editor-react__input"
            name={`promotion-${field.name}`}
            aria-label={field.label}
            disabled={field.disabled}
            value={field.value}
            onChange={(e) => field.change(e.target.value)}
          >
            <option value="">{field.placeholder}</option>
            {field.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} ({option.id})
              </option>
            ))}
          </select>
        </label>
      ))}
      <FieldLabel>{msg.mode}</FieldLabel>
      <div
        className="ek-editor-react__button-grid ek-editor-react__button-grid--2"
        role="group"
        aria-label={msg.mode}
      >
        {(["orthogonal", "free"] as const).map((mode) => (
          <Button
            key={mode}
            variant={routeMode === mode ? "secondary" : "outline"}
            type="button"
            disabled={!editable}
            aria-pressed={routeMode === mode}
            onClick={() => setRouteMode(mode)}
          >
            {mode === "orthogonal" ? msg.orthogonal : msg.free}
          </Button>
        ))}
      </div>
      {error ? (
        <div role="alert" className="ek-editor-react__warning-text">
          {error}
        </div>
      ) : null}
      <Button
        type="button"
        variant="outline"
        disabled={!canPromote}
        onClick={() => {
          if (!canPromote) return;
          const result = controller.actions.promoteVisualConnection({
            visualPipeNodeId: node.id,
            source: { nodeId: sourceNodeId, portId: sourcePortId },
            target: { nodeId: targetNodeId, portId: targetPortId },
            routeMode,
            waypoints: [],
          });
          setError(
            result.status === "failed" ? (result.domainError?.message ?? result.message) : "",
          );
        }}
      >
        {msg.promote}
      </Button>
    </section>
  );
}
