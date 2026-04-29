import type {
  MaterialRenderType,
  NodeInstance,
  RuntimeVisualRule,
  RuntimeVisualRuleTargetType,
} from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import {
  useRuntimeRuleDraft,
  type RuntimeCaseKind,
  type RuntimeRuleDraft,
} from "../../../hooks/useRuntimeRuleDrafts";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, HelperText, PanelCard, PanelSectionTitle, RowField } from "../panelShared";

type Target = RuntimeVisualRuleTargetType;

export type NodeRuntimeRulesPanelProps = {
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
  messages: ReactEditorMessages;
};

type RuleEditorConfig = {
  target: Target;
  title: string;
  section: string;
  hidden?: boolean;
};

function ruleInputType(valueKind: "color" | "number01" | "visible"): "color" | "number" | "text" {
  if (valueKind === "color") return "color";
  if (valueKind === "number01") return "number";
  return "text";
}

function RuleValueInput({
  valueKind,
  value,
  disabled,
  onFocus,
  onChange,
  onBlur,
  onKeyDown,
}: {
  valueKind: "color" | "number01" | "visible";
  value: string;
  disabled: boolean;
  onFocus: () => void;
  onChange: (value: string) => void;
  onBlur: () => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => void;
}) {
  if (valueKind === "visible") {
    return (
      <select
        className="ek-editor-react__select ek-editor-react__select--compact"
        disabled={disabled}
        value={value === "hide" ? "hide" : "show"}
        onFocus={onFocus}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      >
        <option value="show">显示</option>
        <option value="hide">隐藏</option>
      </select>
    );
  }

  return (
    <input
      className="ek-editor-react__input ek-editor-react__input--compact-inline"
      type={ruleInputType(valueKind)}
      min={valueKind === "number01" ? 0 : undefined}
      max={valueKind === "number01" ? 1 : undefined}
      step={valueKind === "number01" ? 0.05 : undefined}
      disabled={disabled}
      value={value}
      onFocus={onFocus}
      onChange={(event) => onChange(event.currentTarget.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    />
  );
}

function RuleCases({
  caseKind,
  draft,
  valueKind,
  disabled,
  messages,
  onFocus,
  onCaseInput,
  onBlur,
  onKeyDown,
  addCase,
  removeCase,
}: {
  caseKind: RuntimeCaseKind;
  draft: RuntimeRuleDraft;
  valueKind: "color" | "number01" | "visible";
  disabled: boolean;
  messages: ReactEditorMessages;
  onFocus: (key: string) => void;
  onCaseInput: (
    caseKind: RuntimeCaseKind,
    index: number,
    field: "when" | "value" | "min" | "max",
    value: string,
  ) => void;
  onBlur: () => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => void;
  addCase: (caseKind: RuntimeCaseKind) => void;
  removeCase: (caseKind: RuntimeCaseKind, index: number) => void;
}) {
  const msg = messages.ruleCommon;
  const runtimeMsg = messages.runtimeRules;
  const cases = caseKind === "enum" ? draft.enumCases : draft.thresholdCases;

  return (
    <div className="ek-editor-react__panel-stack">
      <div className="ek-editor-react__split-row">
        <FieldLabel>{msg.cases}</FieldLabel>
        <button
          type="button"
          className="ek-editor-react__button ek-editor-react__button--primary"
          disabled={disabled}
          onClick={() => addCase(caseKind)}
        >
          {msg.add}
        </button>
      </div>

      {cases.length === 0 ? <HelperText>{msg.emptyCases}</HelperText> : null}
      {cases.map((item, index) => (
        <div
          key={`${caseKind}-${index}`}
          className={
            caseKind === "enum"
              ? "ek-editor-react__rule-case-grid ek-editor-react__rule-case-grid--enum"
              : "ek-editor-react__rule-case-grid ek-editor-react__rule-case-grid--threshold"
          }
        >
          {caseKind === "enum" ? (
            <input
              className="ek-editor-react__input ek-editor-react__input--compact-inline"
              type="text"
              placeholder={runtimeMsg.whenPlaceholder}
              disabled={disabled}
              value={"when" in item ? item.when : ""}
              onFocus={() => onFocus(`enum:${index}:when`)}
              onChange={(event) => onCaseInput("enum", index, "when", event.currentTarget.value)}
              onBlur={onBlur}
              onKeyDown={onKeyDown}
            />
          ) : (
            <>
              <input
                className="ek-editor-react__input ek-editor-react__input--compact-inline"
                type="number"
                placeholder={msg.minPlaceholder}
                disabled={disabled}
                value={"min" in item ? item.min : ""}
                onFocus={() => onFocus(`threshold:${index}:min`)}
                onChange={(event) =>
                  onCaseInput("threshold", index, "min", event.currentTarget.value)
                }
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
              <input
                className="ek-editor-react__input ek-editor-react__input--compact-inline"
                type="number"
                placeholder={msg.maxPlaceholder}
                disabled={disabled}
                value={"max" in item ? item.max : ""}
                onFocus={() => onFocus(`threshold:${index}:max`)}
                onChange={(event) =>
                  onCaseInput("threshold", index, "max", event.currentTarget.value)
                }
                onBlur={onBlur}
                onKeyDown={onKeyDown}
              />
            </>
          )}

          <RuleValueInput
            valueKind={valueKind}
            value={item.value}
            disabled={disabled}
            onFocus={() => onFocus(`${caseKind}:${index}:value`)}
            onChange={(value) => onCaseInput(caseKind, index, "value", value)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            className="ek-editor-react__button ek-editor-react__button--compact"
            disabled={disabled}
            onClick={() => removeCase(caseKind, index)}
          >
            {msg.removeShort}
          </button>
        </div>
      ))}
    </div>
  );
}

function RuntimeRuleTargetEditor({
  node,
  target,
  label,
  enabled,
  messages,
}: {
  node: NodeInstance;
  target: Target;
  label: string;
  enabled: boolean;
  messages: ReactEditorMessages;
}) {
  const controller = useEditorController();
  const msg = messages.ruleCommon;
  const runtimeMsg = messages.runtimeRules;
  const ruleDraft = useRuntimeRuleDraft({
    node,
    target,
    enabled,
    addRule: (nextTarget) =>
      controller.actions.addNodeVisualRule({ nodeId: node.id, target: nextTarget }),
    patchRule: (rule: RuntimeVisualRule) =>
      controller.actions.patchNodeVisualRule({ nodeId: node.id, rule }),
    removeRule: (ruleId) => controller.actions.removeNodeVisualRule({ nodeId: node.id, ruleId }),
    resolveFreshNode: () =>
      controller.getSnapshot().headlessState.nodes.find((item) => item.id === node.id) ?? null,
  });
  const rule = ruleDraft.rule;
  const disabled = !enabled;

  return (
    <PanelCard>
      <RowField>
        <FieldLabel>{label}</FieldLabel>
        <input
          type="checkbox"
          disabled={disabled}
          checked={Boolean(rule)}
          onChange={(event) => ruleDraft.onToggleEnabled(event.currentTarget.checked)}
        />
      </RowField>

      {rule ? (
        <div className="ek-editor-react__panel-stack">
          <label className="ek-editor-react__field">
            <FieldLabel>{msg.propertyId}</FieldLabel>
            <input
              className={[
                "ek-editor-react__input",
                ruleDraft.draft.propertyId.trim().length === 0
                  ? "ek-editor-react__input--warning"
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
              type="text"
              placeholder={runtimeMsg.propertyIdPlaceholder}
              disabled={disabled}
              value={ruleDraft.draft.propertyId}
              onFocus={() => ruleDraft.onFocus("propertyId")}
              onChange={(event) => ruleDraft.onFieldInput("propertyId", event.currentTarget.value)}
              onBlur={ruleDraft.onBlur}
              onKeyDown={ruleDraft.onKeyDown}
            />
            {ruleDraft.draft.propertyId.trim().length === 0 ? (
              <HelperText warning>{msg.propertyIdEmptyWarning}</HelperText>
            ) : null}
          </label>

          <label className="ek-editor-react__field">
            <FieldLabel>{msg.mode}</FieldLabel>
            <select
              className="ek-editor-react__select ek-editor-react__select--compact"
              disabled={disabled}
              value={ruleDraft.draft.mode}
              onChange={(event) => {
                const mode = event.currentTarget.value;
                if (mode === "boolean" || mode === "enum" || mode === "threshold") {
                  ruleDraft.onModeChange(mode);
                }
              }}
            >
              <option value="boolean">{msg.modeBoolean}</option>
              <option value="enum">{msg.modeEnum}</option>
              <option value="threshold">{msg.modeThreshold}</option>
            </select>
          </label>

          {ruleDraft.draft.mode === "boolean" ? (
            <div className="ek-editor-react__field-grid ek-editor-react__field-grid--2">
              <label className="ek-editor-react__field">
                <FieldLabel>{target === "blink" ? runtimeMsg.trueDim : msg.trueLabel}</FieldLabel>
                <RuleValueInput
                  valueKind={ruleDraft.valueKind}
                  value={ruleDraft.draft.booleanTrue}
                  disabled={disabled}
                  onFocus={() => ruleDraft.onFocus("booleanTrue")}
                  onChange={(value) => ruleDraft.onFieldInput("booleanTrue", value)}
                  onBlur={ruleDraft.onBlur}
                  onKeyDown={ruleDraft.onKeyDown}
                />
              </label>
              <label className="ek-editor-react__field">
                <FieldLabel>{target === "blink" ? runtimeMsg.falseDim : msg.falseLabel}</FieldLabel>
                <RuleValueInput
                  valueKind={ruleDraft.valueKind}
                  value={ruleDraft.draft.booleanFalse}
                  disabled={disabled}
                  onFocus={() => ruleDraft.onFocus("booleanFalse")}
                  onChange={(value) => ruleDraft.onFieldInput("booleanFalse", value)}
                  onBlur={ruleDraft.onBlur}
                  onKeyDown={ruleDraft.onKeyDown}
                />
              </label>
            </div>
          ) : null}

          {ruleDraft.draft.mode === "enum" ? (
            <RuleCases
              caseKind="enum"
              draft={ruleDraft.draft}
              valueKind={ruleDraft.valueKind}
              disabled={disabled}
              messages={messages}
              onFocus={ruleDraft.onFocus}
              onCaseInput={ruleDraft.onCaseInput}
              onBlur={ruleDraft.onBlur}
              onKeyDown={ruleDraft.onKeyDown}
              addCase={ruleDraft.addCase}
              removeCase={ruleDraft.removeCase}
            />
          ) : null}

          {ruleDraft.draft.mode === "threshold" ? (
            <RuleCases
              caseKind="threshold"
              draft={ruleDraft.draft}
              valueKind={ruleDraft.valueKind}
              disabled={disabled}
              messages={messages}
              onFocus={ruleDraft.onFocus}
              onCaseInput={ruleDraft.onCaseInput}
              onBlur={ruleDraft.onBlur}
              onKeyDown={ruleDraft.onKeyDown}
              addCase={ruleDraft.addCase}
              removeCase={ruleDraft.removeCase}
            />
          ) : null}
        </div>
      ) : null}
    </PanelCard>
  );
}

export function NodeRuntimeRulesPanel({
  node,
  renderType,
  editable,
  messages,
}: NodeRuntimeRulesPanelProps) {
  const deviceBound = Boolean(node.businessData.deviceInfo.isBound);
  const enabled = editable && deviceBound;
  const msg = messages.runtimeRules;
  const configs: RuleEditorConfig[] = [
    { target: "fill", title: msg.fill, section: msg.colorRules },
    { target: "stroke", title: msg.stroke, section: msg.colorRules, hidden: renderType === "text" },
    { target: "opacity", title: msg.opacity, section: msg.weakeningRules },
    { target: "visible", title: msg.visible, section: msg.weakeningRules },
    { target: "blink", title: msg.blink, section: msg.blinkRules },
  ];

  return (
    <PanelCard muted={!enabled}>
      <div className="ek-editor-react__split-row">
        <FieldLabel>{msg.title}</FieldLabel>
        <HelperText>{messages.ruleCommon.keyHint}</HelperText>
      </div>
      {!deviceBound ? <HelperText>{msg.bindDeviceFirst}</HelperText> : null}
      {deviceBound && !editable ? <HelperText>{messages.ruleCommon.readonly}</HelperText> : null}

      <div className="ek-editor-react__panel-stack">
        {configs.map((config, index) =>
          config.hidden ? null : (
            <div key={config.target} className="ek-editor-react__panel-stack">
              {index === 0 ||
              configs[index - 1]?.section !== config.section ||
              configs[index - 1]?.hidden ? (
                <PanelSectionTitle>{config.section}</PanelSectionTitle>
              ) : null}
              <RuntimeRuleTargetEditor
                node={node}
                target={config.target}
                label={config.title}
                enabled={enabled}
                messages={messages}
              />
            </div>
          ),
        )}
      </div>
      <HelperText>{msg.valueHelper}</HelperText>
    </PanelCard>
  );
}
