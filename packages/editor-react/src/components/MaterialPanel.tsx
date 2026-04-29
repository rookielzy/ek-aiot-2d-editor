import type { DragEvent } from "react";

import { useEditorSnapshot } from "../hooks/useEditorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { setMaterialDragPayload } from "../utils/materialDnd";

export type MaterialPanelProps = {
  editable: boolean;
  messages: ReactEditorMessages;
};

export function MaterialPanel({ editable, messages }: MaterialPanelProps) {
  const snapshot = useEditorSnapshot();
  const materialMessages = messages.materials;

  function onMaterialDragStart(materialType: string, event: DragEvent<HTMLDivElement>): void {
    if (!editable) return;
    const dataTransfer = event.dataTransfer;
    if (!dataTransfer) return;
    setMaterialDragPayload({ dataTransfer, materialType });
  }

  return (
    <aside className="ek-editor-react__material-panel" aria-label={materialMessages.title}>
      <div className="ek-editor-react__panel-title">{materialMessages.title}</div>
      <div className="ek-editor-react__material-list">
        {snapshot.materials.map((material) => (
          <div
            key={material.type}
            className="ek-editor-react__material-card"
            draggable={editable}
            aria-disabled={!editable}
            aria-label={material.name}
            onDragStart={(event) => onMaterialDragStart(material.type, event)}
          >
            {material.thumbnail ? (
              <img
                className="ek-editor-react__material-thumb"
                src={material.thumbnail}
                alt={material.name}
                draggable={false}
              />
            ) : null}
            <span className="ek-editor-react__material-name">{material.name}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
