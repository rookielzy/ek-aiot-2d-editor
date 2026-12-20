import { useState, useLayoutEffect, useRef, useContext } from "react";
import { motionChoices, getNodeDeviceBinding, type MotionChoice } from "@ek-aiot/2d-editor-core";
import { useEditorSnapshot } from "../../hooks/useEditorController";
import { RotationEditorContext } from "../RotationDrawer";
import type { NodeIdentityPanelProps } from "./node/NodeIdentityPanel";

export function MotionPicker({
  node,
  messages,
  onBind,
  propertyId,
  request,
}: NodeIdentityPanelProps & {
  onBind: () => void;
  propertyId?: string;
  request?: import("@ek-aiot/2d-editor-core").MotionRequest;
}) {
  const editor = useContext(RotationEditorContext)!;
  const labels = messages.sidebar.rotationFeedback;
  const bound = getNodeDeviceBinding(useEditorSnapshot().document, node.id);
  const [open, setOpen] = useState(!!request);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const groups = motionChoices(node.type, query, labels);
  useLayoutEffect(() => {
    if (request) {
      setOpen(true);
      setQuery("");
      root.current?.querySelector("input")?.focus();
    }
  }, [request]);
  useLayoutEffect(() => {
    if (open) root.current?.querySelector("input")?.focus();
  }, [open]);
  function choose(choice: MotionChoice) {
    setOpen(false);
    if (choice === "rotation" || choice === "indicator") {
      editor.open(node.id, node.motion?.rotation);
      if (choice === "indicator" || propertyId)
        editor.changeFeedback(propertyId ? { propertyId } : {});
      return;
    }
    const selector = editor.picker.start({ choice, propertyId });
    const panel = root.current?.closest('[role="tabpanel"]');
    queueMicrotask(() =>
      Array.from(panel?.querySelectorAll<HTMLElement>(selector) ?? [])
        .pop()
        ?.focus(),
    );
  }
  return (
    <div
      ref={root}
      className="ek-motion-picker"
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
          root.current?.querySelector("button")?.focus();
        }
      }}
    >
      <button
        type="button"
        name="addMotion"
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setOpen(!open);
        }}
      >
        {labels.addMotion}
      </button>
      {open && (
        <>
          <input
            type="search"
            name="motionSearch"
            aria-label={labels.searchMotion}
            placeholder={labels.searchMotion}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          {!groups.length && <span role="status">{labels.noMotion}</span>}
          {groups.map((group) => (
            <div key={group.title}>
              {group.title && <strong>{group.title}</strong>}
              {group.items.map((choice) => (
                <button
                  type="button"
                  key={choice}
                  name={"motion-" + choice}
                  onClick={() => choose(choice)}
                >
                  <i aria-hidden="true" data-motion={choice} />
                  {labels[choice]}
                </button>
              ))}
            </div>
          ))}
          {node.type !== "pipe_path" && <small>{labels.missingPart}</small>}
          {!bound && node.type !== "pipe_path" && (
            <button type="button" name="motionBind" onClick={onBind}>
              {labels.bindMotion}
            </button>
          )}
        </>
      )}
    </div>
  );
}
