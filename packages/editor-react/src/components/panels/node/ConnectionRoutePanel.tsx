import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, PanelSectionTitle } from "../panelShared";

export type ConnectionRoutePanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

export function ConnectionRoutePanel({ node, editable, messages }: ConnectionRoutePanelProps) {
  const controller = useEditorController();
  const geometry = node.geometryData?.kind === "connection_route" ? node.geometryData : null;
  if (!geometry) return null;
  const msg = messages.connectionRoute;

  const setMode = (mode: "orthogonal" | "free") => {
    if (!editable || geometry.mode === mode) return;
    controller.actions.rerouteConnection({
      connectionId: geometry.connectionId,
      routeMode: mode,
    });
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
            onClick={() => setMode(mode)}
          >
            {mode === "orthogonal" ? msg.orthogonal : msg.free}
          </button>
        ))}
      </div>
      <div className="ek-editor-react__connection-route-stat">
        <FieldLabel>{msg.waypoints}</FieldLabel>
        <span>{geometry.waypoints.length}</span>
      </div>
      <button
        type="button"
        className="ek-editor-react__button ek-editor-react__connection-route-reroute"
        disabled={!editable}
        onClick={() =>
          controller.actions.rerouteConnection({ connectionId: geometry.connectionId })
        }
      >
        {msg.reroute}
      </button>
    </section>
  );
}
