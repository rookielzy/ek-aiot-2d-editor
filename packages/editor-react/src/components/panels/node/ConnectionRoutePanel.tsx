import { useState } from "react";
import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, PanelSectionTitle } from "../panelShared";

export type ConnectionRoutePanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function ConnectionRoutePanel({ node, editable, messages }: ConnectionRoutePanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const [error, setError] = useState<{
    document: typeof snapshot.document;
    message: string;
  } | null>(null);
  const geometry = node.geometryData?.kind === "connection_route" ? node.geometryData : null;
  if (!geometry) return null;
  const msg = messages.connectionRoute;

  const reroute = (mode?: "orthogonal" | "free") => {
    if (!editable || (mode && geometry.mode === mode)) return;
    const result = controller.actions.rerouteConnection({
      connectionId: geometry.connectionId,
      ...(mode ? { routeMode: mode } : {}),
    });
    setError(
      result.status === "failed"
        ? { document: snapshot.document, message: result.domainError?.message ?? result.message }
        : null,
    );
  };

  return (
    <section className="ek-editor-react__panel-stack ek-editor-react__connection-route-panel">
      <PanelSectionTitle>{msg.title}</PanelSectionTitle>
      <FieldLabel>{msg.mode}</FieldLabel>
      <div
        className="ek-editor-react__button-grid ek-editor-react__button-grid--2"
        role="group"
        aria-label={msg.mode}
      >
        {(["orthogonal", "free"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            className={[
              "ek-editor-react__button",
              "ek-editor-react__connection-route-mode",
              geometry.mode === mode ? "ek-editor-react__button--active" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            disabled={!editable}
            aria-pressed={geometry.mode === mode}
            onClick={() => reroute(mode)}
          >
            {mode === "orthogonal" ? msg.orthogonal : msg.free}
          </button>
        ))}
      </div>
      <div className="ek-editor-react__connection-route-stat">
        <FieldLabel>{msg.waypoints}</FieldLabel>
        <span>{geometry.waypoints.length}</span>
      </div>
      {error?.document === snapshot.document ? (
        <div role="alert" className="ek-editor-react__warning-text">
          {error.message}
        </div>
      ) : null}
      <button
        type="button"
        className="ek-editor-react__button ek-editor-react__connection-route-reroute"
        disabled={!editable}
        onClick={() => reroute()}
      >
        {msg.reroute}
      </button>
      {(["arrowStart", "arrowEnd"] as const).map((field) => (
        <label key={field} className="flex items-center justify-between">
          {messages.pipeStyle[field]}
          <input
            type="checkbox"
            disabled={!editable}
            checked={!!geometry[field]}
            onChange={(event) =>
              editable &&
              controller.actions.patchPipeGeometryStyle({
                id: node.id,
                patch: { [field]: event.currentTarget.checked },
              })
            }
          />
        </label>
      ))}
    </section>
  );
}
