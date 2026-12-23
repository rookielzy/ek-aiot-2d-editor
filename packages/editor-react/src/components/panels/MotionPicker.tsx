import {
  mountVersionEditor,
  mountBitmapEditor,
  mountSvgPartEditor,
  resolvePartMaterial as partMaterial,
} from "@ek-aiot/2d-editor-core";
import { useState, useLayoutEffect, useRef, useContext } from "react";
import { motionChoices, getNodeDeviceBinding, type MotionChoice } from "@ek-aiot/2d-editor-core";
import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import { MotionNavigation, RotationEditorContext } from "../RotationDrawer";
import type { NodeIdentityPanelProps } from "./node/NodeIdentityPanel";

export function MotionPicker({
  node,
  messages,
  onBind,
  request,
}: NodeIdentityPanelProps & {
  onBind: () => void;
  request?: import("@ek-aiot/2d-editor-core").MotionRequest;
}) {
  const editor = useContext(RotationEditorContext)!;
  const labels = messages.sidebar.rotationFeedback;
  const bound = getNodeDeviceBinding(useEditorSnapshot().document, node.id);
  const [open, setOpen] = useState(!!request);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const materials = useEditorSnapshot().materials;
  const source = materials.find((m) => m.type === node.type);
  const material = partMaterial(node, source, materials);
  const partRoot = useRef<HTMLDivElement>(null);
  const { actions } = useEditorController();
  const english = !!useContext(MotionNavigation)?.english;
  useLayoutEffect(() => {
    if (!open || !partRoot.current) return;
    return mountSvgPartEditor(partRoot.current, english, node, source, (part) =>
      actions.setSvgPart(node.id, part),
    );
  }, [open, english, node, source, actions, material?.impeller?.partId]);
  const versionRoot = useRef<HTMLDivElement>(null);
  const publisher = useContext(MotionNavigation)?.publisher;
  const nodes = useEditorSnapshot().document.nodes;
  useLayoutEffect(() => {
    if (open && versionRoot.current)
      return mountVersionEditor(
        versionRoot.current,
        english,
        node,
        nodes,
        materials,
        publisher,
        (command) => actions.execute(command),
      );
  }, [open, english, node, nodes, materials, publisher, actions]);
  const bitmapRoot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (open && bitmapRoot.current)
      return mountBitmapEditor(
        bitmapRoot.current,
        english,
        node,
        materials,
        (layers) => actions.setBitmapLayers(node.id, layers),
        (asset) => actions.setFrameAsset(node.id, asset),
      );
  }, [open, english, node, materials, actions]);
  const groups = motionChoices(node.type, query, labels, material?.impeller, material?.valveHandle);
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
    const selector = editor.picker.start(
      choice,
      node.id,
      node.motion?.rotation,
      request?.propertyId,
      material?.impeller,
      material?.valveHandle,
    );
    if (!selector) return;
    const panel = root.current?.closest('[role="tabpanel"]');
    queueMicrotask(() =>
      (
        panel?.querySelector<HTMLElement>("[name=continueTransform]") ??
        Array.from(panel?.querySelectorAll<HTMLElement>(selector) ?? []).pop()
      )?.focus(),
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
                  {choice === "svgRotation" && " · " + material?.impeller?.svg?.name}
                </button>
              ))}
            </div>
          ))}
          <div className="ek-svg-import break-all" ref={versionRoot} />
          <div className="ek-svg-import" ref={bitmapRoot} />
          {!material?.impeller &&
            !material?.valveHandle &&
            node.type !== "rect" &&
            !node.geometryData && <small>{labels.missingPart}</small>}
          {!material?.impeller && <div className="ek-svg-import" ref={partRoot} />}
          {!bound && !node.geometryData && (
            <button type="button" name="motionBind" onClick={onBind}>
              {labels.bindMotion}
            </button>
          )}
        </>
      )}
    </div>
  );
}
