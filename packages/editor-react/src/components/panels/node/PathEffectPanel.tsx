import {
  defaultTrace,
  defaultFlowStyle,
  flowKinds,
  pathFields,
  pathValue,
  type FlowStyle,
  type PathTrace,
} from "@ek-aiot/2d-editor-core";
import type { PathField } from "@ek-aiot/2d-editor-core";
import type { PipeStylePanelProps } from "./PipeStylePanel";
import { useEditorController } from "../../../hooks/useEditorController";
import { useControlDraftSession } from "../../../hooks/useControlDraftSession";
import { FieldLabel, HelperText } from "../panelShared";
import { IllustrationBlockedNotice } from "./IllustrationBlockedNotice";

type Props = PipeStylePanelProps & { trace?: boolean };
function usePathEditor({ node, editable, trace }: Props) {
  const { actions } = useEditorController();
  const rule = trace
    ? (node.motion?.trace ?? defaultTrace)
    : (node.geometryData?.flowStyle ?? defaultFlowStyle(node.visual.strokeWidth));
  const enabled = editable && (!trace || !!node.motion?.trace);
  function update(patch: Partial<PathTrace & FlowStyle>) {
    if (!enabled) return { status: "no-op" as const };
    return "kind" in rule
      ? actions.patchPipeGeometryStyle({ id: node.id, patch: { flowStyle: { ...rule, ...patch } } })
      : actions.setTrace(node.id, { ...rule, ...patch });
  }
  return {
    rule,
    enabled,
    update,
    toggle: () => editable && actions.setTrace(node.id, node.motion?.trace ? null : defaultTrace),
  };
}
function PathNumber({ field, ...props }: Props & { field: PathField }) {
  const { enabled, update } = usePathEditor(props);
  const draft = useControlDraftSession({
    targetKey: "node:" + props.node.id,
    fieldKey: (props.trace ? "trace." : "flow.") + field.key,
    enabled,
    canonicalValue: String(field.value),
    commit(raw) {
      const n = pathValue(field, raw);
      return n === null ? { status: "no-op" as const } : update({ [field.key]: n });
    },
  });
  return (
    <label className="ek-editor-react__field">
      <FieldLabel>{props.messages.sidebar.rotationFeedback[field.key]}</FieldLabel>
      <input
        className="ek-editor-react__input"
        type="number"
        step="any"
        min={field.min}
        max={field.max}
        disabled={!enabled}
        value={draft.value}
        aria-invalid={pathValue(field, draft.value) === null}
        onFocus={draft.onFocus}
        onChange={(e) => draft.onInput(e.target.value)}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
      />
    </label>
  );
}
export function PathEffectPanel(props: Props) {
  const { node, trace, editable, messages } = props;
  const labels = messages.sidebar.rotationFeedback;
  const { enabled, rule, update, toggle } = usePathEditor(props);
  return (
    <section className="ek-editor-react__panel-card ek-property-stack">
      {"kind" in rule ? (
        <label className="ek-editor-react__field">
          <FieldLabel>{labels.flowStyle}</FieldLabel>
          <select
            className="ek-editor-react__select"
            name="flowStyle"
            disabled={!editable}
            value={rule.kind}
            onChange={(e) => {
              const kind = flowKinds.find((k) => k === e.target.value);
              if (kind) update({ kind });
            }}
          >
            {flowKinds.map((kind) => (
              <option key={kind} value={kind}>
                {labels[kind === "pulse" ? "flowPulse" : kind]}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="flex items-center justify-between">
          {labels.trace}
          <input
            type="checkbox"
            name="pathTrace"
            disabled={!editable}
            checked={!!node.motion?.trace}
            onChange={toggle}
          />
        </label>
      )}
      {(!trace || node.motion?.trace) && (
        <>
          {trace && <IllustrationBlockedNotice scope="trace" messages={messages} />}
          {trace && <HelperText>{labels.traceHint}</HelperText>}
          <label className="flex items-center justify-between">
            {labels.color}
            <input
              type="color"
              disabled={!enabled}
              value={rule.color}
              onChange={(e) => update({ color: e.target.value })}
            />
          </label>
          {(trace ||
            (!node.geometryData?.flowBinding && node.geometryData?.flowSpeedMode !== "signed")) && (
            <label className="flex items-center justify-between">
              {labels.flowReverse}
              <input
                type="checkbox"
                disabled={!enabled}
                checked={!!rule.reverse}
                onChange={(e) => update({ reverse: e.target.checked })}
              />
            </label>
          )}
          {pathFields(rule).map((field) => (
            <PathNumber key={field.key} field={field} {...props} />
          ))}
        </>
      )}
    </section>
  );
}
