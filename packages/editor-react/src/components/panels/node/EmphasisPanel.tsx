import {
  emphasisKinds,
  emphasisFields,
  emphasisOptions,
  changeEmphasis,
} from "@ek-aiot/2d-editor-core";
import type { NodeIdentityPanelProps } from "./NodeIdentityPanel";
import { useEditorController } from "../../../hooks/useEditorController";
import { IllustrationBlockedNotice } from "./IllustrationBlockedNotice";
export function EmphasisPanel({ node, editable, messages }: NodeIdentityPanelProps) {
  const { actions } = useEditorController();
  const labels = messages.sidebar.rotationFeedback;
  const rule = node.motion?.emphasis;
  const option = rule && emphasisOptions(rule);
  function change(key: string, value: string) {
    if (editable) actions.setEmphasis(node.id, changeEmphasis(rule, key, value));
  }
  return (
    <section className="ek-editor-react__panel-card ek-property-stack">
      <label className="flex items-center justify-between">
        {labels.emphasis}
        <select
          name="emphasis"
          disabled={!editable}
          value={rule?.kind ?? "off"}
          onChange={(e) => change("kind", e.target.value)}
        >
          {Object.entries(emphasisKinds).map(([key, label]) => (
            <option key={key} value={key}>
              {labels[label]}
            </option>
          ))}
        </select>
      </label>
      {rule && (
        <>
          <IllustrationBlockedNotice scope="emphasis" messages={messages} />
          <p className="text-xs">{labels.emphasisHint}</p>
          {option && (
            <label className="flex items-center justify-between">
              {labels[emphasisKinds[rule.kind]]}
              <select
                value={option.value}
                disabled={!editable}
                onChange={(e) => change(option.key, e.target.value)}
              >
                {option.options.map(([key, label]) => (
                  <option key={key} value={key}>
                    {labels[label]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center justify-between">
            {labels.color}
            <input
              type="color"
              disabled={!editable}
              value={rule.color}
              onChange={(e) => change("color", e.target.value)}
            />
          </label>
          {emphasisFields(rule).map((field) => (
            <label key={field.key} className="grid gap-1">
              {labels[field.label]} {field.value}
              <input
                type="range"
                name={field.key}
                min={field.min}
                max={field.max}
                step={field.step}
                value={field.value}
                disabled={!editable}
                onChange={(e) => change(field.key, e.target.value)}
              />
            </label>
          ))}
        </>
      )}
    </section>
  );
}
