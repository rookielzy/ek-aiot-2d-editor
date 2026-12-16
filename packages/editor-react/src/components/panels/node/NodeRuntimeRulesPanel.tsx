import {
  getNodeDeviceBinding,
  type DeepReadonly,
  type MaterialRenderType,
  type NodeInstance,
  type RuntimeVisualRule,
  type RuntimeVisualRuleTargetType,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import {
  stringifyRuleCaseValue,
  useRuntimeRuleDraft,
  useRuntimeRuleFieldDraft,
  type ReadonlyRuntimeRule,
  type RuntimeRuleValueKind,
} from "../../../hooks/useRuntimeRuleDrafts";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { Button } from "../../ui/button";
import { FieldLabel, HelperText, PanelCard, PanelSectionTitle, RowField } from "../panelShared";
import { PropertyCatalogPicker } from "./PropertyCatalogPicker";

type Target = RuntimeVisualRuleTargetType;
type ReadonlyNode = DeepReadonly<NodeInstance>;
type RuleDraftApi = ReturnType<typeof useRuntimeRuleDraft>;

export type NodeRuntimeRulesPanelProps = {
  node: ReadonlyNode;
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

function defaultRuleValue(target: Target, truthy: boolean): string {
  if (target === "fill" || target === "stroke") return truthy ? "#22c55e" : "#ef4444";
  if (target === "visible") return truthy ? "show" : "hide";
  return truthy ? "0.2" : "1";
}

function thresholdBound(item: ReadonlyRuntimeRule["cases"][number], field: "min" | "max"): string {
  const when = item.when;
  if (typeof when !== "object" || when === null) return "";
  const value = when[field];
  return typeof value === "number" ? String(value) : "";
}

function RuleDraftInput({
  nodeId,
  rule,
  fieldKey,
  canonicalValue,
  enabled,
  type = "text",
  caseIndex,
  placeholder,
  min,
  max,
  step,
  compact = true,
  onCommit,
  ariaLabel,
}: {
  ariaLabel?: string;
  nodeId: string;
  rule: ReadonlyRuntimeRule;
  fieldKey: string;
  canonicalValue: string;
  enabled: boolean;
  type?: "text" | "number" | "color";
  caseIndex?: number;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  compact?: boolean;
  onCommit: (value: string) => { readonly status: "changed" | "no-op" | "failed" };
}) {
  const color = type === "color";
  const draft = useRuntimeRuleFieldDraft({
    nodeId,
    ruleId: rule.id,
    target: rule.target,
    fieldKey,
    canonicalValue,
    enabled,
    caseIndex,
    projectColor: color,
    commit: onCommit,
  });

  return (
    <input
      aria-label={ariaLabel}
      className={
        compact
          ? "ek-editor-react__input ek-editor-react__input--compact-inline"
          : "ek-editor-react__input"
      }
      type={type}
      placeholder={placeholder}
      min={min}
      max={max}
      step={step}
      disabled={!enabled}
      ref={color ? draft.colorInputRef : undefined}
      value={draft.value}
      onFocus={color ? undefined : draft.onFocus}
      onChange={color ? () => {} : (event) => draft.onInput(event.currentTarget.value)}
      onBlur={color ? undefined : draft.onBlur}
      onKeyDown={color ? undefined : draft.onKeyDown}
    />
  );
}

function RuleValueInput({
  nodeId,
  rule,
  caseIndex,
  valueKind,
  value,
  enabled,
  onCommit,
  ariaLabel,
  messages,
}: {
  ariaLabel: string;
  messages: ReactEditorMessages;
  nodeId: string;
  rule: ReadonlyRuntimeRule;
  caseIndex: number;
  valueKind: RuntimeRuleValueKind;
  value: string;
  enabled: boolean;
  onCommit: (value: string) => { readonly status: "changed" | "no-op" | "failed" };
}) {
  const draft = useRuntimeRuleFieldDraft({
    nodeId,
    ruleId: rule.id,
    target: rule.target,
    fieldKey: `case.${caseIndex}.value`,
    canonicalValue: value,
    enabled: enabled && valueKind !== "visible",
    caseIndex,
    projectColor: valueKind === "color",
    commit: onCommit,
  });

  if (valueKind === "visible") {
    return (
      <select
        aria-label={ariaLabel}
        className="ek-editor-react__select ek-editor-react__select--compact"
        disabled={!enabled}
        value={value === "hide" ? "hide" : "show"}
        onChange={(event) => enabled && onCommit(event.currentTarget.value)}
      >
        <option value="show">{messages.ruleCommon.show}</option>
        <option value="hide">{messages.ruleCommon.hide}</option>
      </select>
    );
  }

  const color = valueKind === "color";
  return (
    <input
      aria-label={ariaLabel}
      className="ek-editor-react__input ek-editor-react__input--compact-inline"
      type={color ? "color" : "number"}
      min={color ? undefined : 0}
      max={color ? undefined : 1}
      step={color ? undefined : 0.05}
      disabled={!enabled}
      ref={color ? draft.colorInputRef : undefined}
      value={draft.value}
      onFocus={color ? undefined : draft.onFocus}
      onChange={color ? () => {} : (event) => draft.onInput(event.currentTarget.value)}
      onBlur={color ? undefined : draft.onBlur}
      onKeyDown={color ? undefined : draft.onKeyDown}
    />
  );
}

function RuleCases({
  nodeId,
  rule,
  valueKind,
  enabled,
  messages,
  draft,
}: {
  nodeId: string;
  rule: ReadonlyRuntimeRule;
  valueKind: RuntimeRuleValueKind;
  enabled: boolean;
  messages: ReactEditorMessages;
  draft: RuleDraftApi;
}) {
  const msg = messages.ruleCommon;
  const runtimeMsg = messages.runtimeRules;

  return (
    <div className="ek-editor-react__panel-stack">
      <div className="ek-binding-heading ek-rule-heading">
        <FieldLabel>{msg.cases}</FieldLabel>
        <Button type="button" size="sm" disabled={!enabled} onClick={draft.addCase}>
          {msg.add}
        </Button>
      </div>

      {rule.cases.length === 0 ? <HelperText>{msg.emptyCases}</HelperText> : null}
      {rule.cases.map((item, index) => (
        <div
          key={`${rule.mode}-${index}`}
          className={
            rule.mode === "enum"
              ? "ek-editor-react__rule-case-grid ek-editor-react__rule-case-grid--enum"
              : "ek-editor-react__rule-case-grid ek-editor-react__rule-case-grid--threshold"
          }
        >
          {rule.mode === "enum" ? (
            <RuleDraftInput
              nodeId={nodeId}
              rule={rule}
              ariaLabel={`${msg.caseWhen} ${index + 1}`}
              fieldKey={`case.${index}.when`}
              canonicalValue={String(item.when)}
              enabled={enabled}
              placeholder={runtimeMsg.whenPlaceholder}
              onCommit={(value) => draft.commitCaseField(index, "when", value)}
            />
          ) : rule.mode === "threshold" ? (
            <>
              <RuleDraftInput
                nodeId={nodeId}
                rule={rule}
                ariaLabel={`${msg.minPlaceholder} ${index + 1}`}
                fieldKey={`case.${index}.min`}
                canonicalValue={thresholdBound(item, "min")}
                enabled={enabled}
                type="number"
                placeholder={msg.minPlaceholder}
                onCommit={(value) => draft.commitCaseField(index, "min", value)}
              />
              <RuleDraftInput
                nodeId={nodeId}
                rule={rule}
                ariaLabel={`${msg.maxPlaceholder} ${index + 1}`}
                fieldKey={`case.${index}.max`}
                canonicalValue={thresholdBound(item, "max")}
                enabled={enabled}
                type="number"
                placeholder={msg.maxPlaceholder}
                onCommit={(value) => draft.commitCaseField(index, "max", value)}
              />
            </>
          ) : null}

          <RuleValueInput
            ariaLabel={`${msg.caseValue} ${index + 1}`}
            messages={messages}
            nodeId={nodeId}
            rule={rule}
            caseIndex={index}
            valueKind={valueKind}
            value={stringifyRuleCaseValue(item.value)}
            enabled={enabled}
            onCommit={(value) => draft.commitCaseField(index, "value", value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!enabled}
            onClick={() => draft.removeCase(index)}
          >
            {msg.removeShort}
          </Button>
        </div>
      ))}
    </div>
  );
}

function findRule(node: ReadonlyNode, target: Target): ReadonlyRuntimeRule | null {
  return node.runtimeStyle?.visualRules?.find((rule) => rule.target === target) ?? null;
}

function RuntimeRuleTargetEditor({
  node,
  deviceId,
  target,
  label,
  enabled,
  messages,
}: {
  node: ReadonlyNode;
  deviceId: string;
  target: Target;
  label: string;
  enabled: boolean;
  messages: ReactEditorMessages;
}) {
  const controller = useEditorController();
  const msg = messages.ruleCommon;
  const runtimeMsg = messages.runtimeRules;
  const rule = findRule(node, target);
  const ruleDraft = useRuntimeRuleDraft({
    nodeId: node.id,
    rule,
    target,
    enabled,
    addRule: (nextTarget) =>
      controller.actions.addNodeVisualRule({ nodeId: node.id, target: nextTarget }),
    patchRule: (nextRule: RuntimeVisualRule) =>
      controller.actions.patchNodeVisualRule({ nodeId: node.id, rule: nextRule }),
    removeRule: (ruleId) => controller.actions.removeNodeVisualRule({ nodeId: node.id, ruleId }),
    resolveFreshDetachedRule: () =>
      controller
        .exportDocument()
        .nodes.find((item) => item.id === node.id)
        ?.runtimeStyle?.visualRules?.find((item) => item.target === target) ?? null,
  });
  const disabled = !enabled;

  return (
    <section role="region" aria-label={label}>
      <PanelCard>
        <RowField>
          <FieldLabel>{label}</FieldLabel>
          <input
            aria-label={label}
            type="checkbox"
            disabled={disabled}
            checked={Boolean(rule)}
            onChange={(event) => ruleDraft.onToggleEnabled(event.currentTarget.checked)}
          />
        </RowField>

        {rule ? (
          <div className="ek-editor-react__panel-stack">
            <div className="ek-editor-react__field">
              <FieldLabel>{msg.propertyId}</FieldLabel>
              <PropertyCatalogPicker
                nodeId={node.id}
                deviceId={deviceId}
                propertyId={rule.propertyId}
                name=""
                editable={enabled}
                label={msg.selectProperty}
                messages={messages}
                onSelect={(item) => {
                  if (!enabled) return;
                  const currentSnapshot = controller.getSnapshot();
                  const current = currentSnapshot.singleSelectedNode;
                  const currentDeviceId = current
                    ? (getNodeDeviceBinding(currentSnapshot.document, current.id)?.deviceId ??
                      current.businessData.deviceInfo.deviceId ??
                      "")
                    : "";
                  if (!current || current.id !== node.id || currentDeviceId !== deviceId) return;
                  ruleDraft.commitPropertyId(item.propertyId);
                }}
              />
              <details>
                <summary>{messages.deviceBinding.manualBinding}</summary>
                <RuleDraftInput
                  nodeId={node.id}
                  rule={rule}
                  ariaLabel={msg.propertyId}
                  fieldKey="propertyId"
                  canonicalValue={rule.propertyId}
                  enabled={enabled}
                  placeholder={runtimeMsg.propertyIdPlaceholder}
                  compact={false}
                  onCommit={ruleDraft.commitPropertyId}
                />
                {rule.propertyId.trim().length === 0 ? (
                  <HelperText warning>{msg.propertyIdEmptyWarning}</HelperText>
                ) : null}
              </details>
            </div>

            <label className="ek-editor-react__field">
              <FieldLabel>{msg.mode}</FieldLabel>
              <select
                className="ek-editor-react__select ek-editor-react__select--compact"
                disabled={disabled}
                aria-label={msg.mode}
                value={rule.mode}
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

            {rule.mode === "boolean" ? (
              <div className="ek-editor-react__field-grid ek-editor-react__field-grid--2">
                {[true, false].map((truthy) => {
                  const caseIndex = rule.cases.findIndex((item) => item.when === truthy);
                  const item = rule.cases[caseIndex];
                  return (
                    <label key={String(truthy)} className="ek-editor-react__field">
                      <FieldLabel>
                        {target === "blink"
                          ? truthy
                            ? runtimeMsg.trueDim
                            : runtimeMsg.falseDim
                          : truthy
                            ? msg.trueLabel
                            : msg.falseLabel}
                      </FieldLabel>
                      <RuleValueInput
                        ariaLabel={
                          target === "blink"
                            ? truthy
                              ? runtimeMsg.trueDim
                              : runtimeMsg.falseDim
                            : truthy
                              ? msg.trueLabel
                              : msg.falseLabel
                        }
                        messages={messages}
                        nodeId={node.id}
                        rule={rule}
                        caseIndex={caseIndex}
                        valueKind={ruleDraft.valueKind}
                        value={
                          item
                            ? stringifyRuleCaseValue(item.value)
                            : defaultRuleValue(target, truthy)
                        }
                        enabled={enabled && caseIndex >= 0}
                        onCommit={(value) => ruleDraft.commitCaseField(caseIndex, "value", value)}
                      />
                    </label>
                  );
                })}
              </div>
            ) : null}

            {rule.mode === "enum" || rule.mode === "threshold" ? (
              <RuleCases
                nodeId={node.id}
                rule={rule}
                valueKind={ruleDraft.valueKind}
                enabled={enabled}
                messages={messages}
                draft={ruleDraft}
              />
            ) : null}
          </div>
        ) : null}
      </PanelCard>
    </section>
  );
}

export function NodeRuntimeRulesPanel({
  node,
  renderType,
  editable,
  messages,
}: NodeRuntimeRulesPanelProps) {
  const snapshot = useEditorSnapshot();
  const nodeBinding = getNodeDeviceBinding(snapshot.document, node.id);
  const deviceBound = Boolean(nodeBinding || node.businessData.deviceInfo.isBound);
  const deviceId = nodeBinding?.deviceId ?? node.businessData.deviceInfo.deviceId ?? "";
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
                deviceId={deviceId}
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
