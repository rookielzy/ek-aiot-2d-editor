import { MotionNavigation } from "../../../motionNavigation";
import { supportsStyleRules } from "@ek-aiot/2d-editor-core";
import { useContext, useState, useEffect } from "react";
import {
  projectMeasurementPoints,
  type SelectedBindingTarget,
  getNodeDeviceBinding,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { MeasurementPointInspector } from "./MeasurementPointInspector";
import { Button } from "../../ui/button";

import { FieldLabel, HelperText } from "../panelShared";

export type DataBindingsPanelProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  selectedBinding: SelectedBindingTarget;
  messages: ReactEditorMessages;
};

export function DataBindingsPanel({
  node,
  editable,
  messages,
  selectedBinding,
}: DataBindingsPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const msg = messages.dataBindings;
  const nodeBinding = getNodeDeviceBinding(snapshot.document, node.id);
  const deviceBound = Boolean(nodeBinding);
  const effectiveDeviceId = nodeBinding?.deviceId ?? "";
  const enabled = editable && deviceBound;
  const { service, selectMeasurement } = useDataSourcesContext();
  const connection =
    enabled && nodeBinding
      ? snapshot.document.dataSources.connections[nodeBinding.connectionId]
      : undefined;

  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const realtime = useDeviceEndpoint(service, connection, "deviceRealtime", refresh);
  const device =
    nodeBinding &&
    service
      ?.getEditRealtimeSample(nodeBinding.connectionId)
      ?.records.find((item) => item.deviceId === effectiveDeviceId);
  const model = projectMeasurementPoints(
    device,
    node.businessData.dataBindings,
    messages.dataSources.runningStatusLabel,
    search,
    selectedBinding?.nodeId === node.id ? selectedBinding.bindingId : undefined,
  );
  const { fields, rows, missing, selected, occupied, byKey } = model;
  useEffect(() => {
    service?.measurementDefaults.remember(node.id, node.businessData.dataBindings, byKey);
  }, [node, byKey, service]);
  const [focusFieldTarget, setFocusFieldTarget] = useState<SelectedBindingTarget>(null);
  const nav = useContext(MotionNavigation);
  const motionButton = (key: string) =>
    enabled &&
    nav &&
    supportsStyleRules(node.type) && (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        name={"pointMotion-" + key}
        aria-label={messages.sidebar.motionTab + " · " + key}
        onClick={() => nav.open(node.id, key)}
      >
        {messages.sidebar.motionTab}
      </Button>
    );
  if (selected) {
    const deviceName =
      nodeBinding &&
      (service?.getDeviceName(nodeBinding.connectionId, nodeBinding.deviceId) ||
        nodeBinding.deviceId);
    return (
      <>
        {motionButton(selected.propertyId)}
        <MeasurementPointInspector
          focusField={focusFieldTarget === selectedBinding}
          key={selected.id}
          messages={messages}
          nodeId={node.id}
          binding={selected}
          enabled={enabled}
          fields={fields}
          owner={deviceName ? node.name + " · " + deviceName : node.name}
          occupied={occupied}
          onBack={() => selectMeasurement(null)}
          onChangeField={(key) => {
            if (!enabled) return;
            const binding = service?.measurementDefaults.replacement(node.id, model, key);
            if (binding) controller.actions.patchNodeDataBinding({ nodeId: node.id, binding });
          }}
          onRemove={() => {
            if (enabled)
              controller.actions.removeNodeDataBinding({ nodeId: node.id, bindingId: selected.id });
          }}
        />
      </>
    );
  }
  return (
    <section className="ek-property-group ek-binding-card" aria-label={msg.title}>
      <div className="ek-binding-heading">
        <FieldLabel>{msg.title}</FieldLabel>
        {enabled && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!realtime}
            onClick={() => setRefresh((n) => n + 1)}
          >
            {realtime && !realtime.ok ? msg.retry : msg.refresh}
          </Button>
        )}
      </div>
      {!deviceBound ? (
        <HelperText>{msg.bindDeviceFirst}</HelperText>
      ) : !editable ? (
        <HelperText>{msg.readonly}</HelperText>
      ) : !realtime ? (
        <div role="status">{msg.loadingProperties}</div>
      ) : !realtime.ok ? (
        <div role="status">{msg.loadFailed}</div>
      ) : !fields.length ? (
        <HelperText>{msg.empty}</HelperText>
      ) : null}
      {missing.length > 0 && (
        <div role="status" className="ek-missing-points">
          <strong>{msg.missing}</strong>
          {missing.map((point) => (
            <div key={point.id}>
              <div className="ek-point-name" title={point.propertyId}>
                {point.propertyName || point.propertyId}
              </div>
              <div className="ek-binding-heading">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!enabled}
                  onClick={() => {
                    const target = { nodeId: node.id, bindingId: point.id };
                    setFocusFieldTarget(target);
                    selectMeasurement(target);
                  }}
                >
                  {msg.replace}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!enabled}
                  onClick={() => {
                    if (enabled)
                      controller.actions.removeNodeDataBinding({
                        nodeId: node.id,
                        bindingId: point.id,
                      });
                  }}
                >
                  {messages.dataBindingCard.remove}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {fields.length > 0 && (
        <>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            className="ek-editor-react__input"
            aria-label={msg.searchProperties}
            placeholder={msg.searchProperties}
          />
          {!rows.length && <HelperText>{msg.noMatches}</HelperText>}
          {rows.map(({ field, point, label }) => {
            return (
              <div key={point?.id ?? field.key} className="ek-binding-heading">
                <label className="ek-point-choice" title={field.key}>
                  <input
                    type="checkbox"
                    aria-label={label}
                    disabled={!enabled}
                    checked={!!point}
                    onChange={() => {
                      if (!enabled) return;
                      const nodeId = node.id;
                      if (point)
                        controller.actions.removeNodeDataBinding({ nodeId, bindingId: point.id });
                      else
                        controller.actions.addNodeDataBinding({
                          nodeId,
                          propertyId: field.key,
                          propertyName: field.label,
                          unit: field.unit,
                          showLabel: true,
                        });
                    }}
                  />
                  <span className="ek-point-name">{label}</span>
                  <span className="ek-point-sample">{field.sample}</span>
                </label>
                {motionButton(field.key)}
                {point && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={!enabled}
                    aria-label={messages.dataBindingCard.settings + " · " + label}
                    onClick={() => {
                      selectMeasurement({ nodeId: node.id, bindingId: point.id });
                    }}
                  >
                    <span aria-hidden="true">⚙</span>
                  </Button>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
