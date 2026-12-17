import { useState, useEffect } from "react";
import {
  projectMeasurementPoints,
  replaceMeasurementField,
  type MeasurementField,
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
  defaults: Map<string, MeasurementField>;
  messages: ReactEditorMessages;
};

export function DataBindingsPanel({
  node,
  editable,
  messages,
  defaults,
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
  const { fields, rows, missing } = projectMeasurementPoints(
    device,
    node.businessData.dataBindings,
    messages.dataSources.runningStatusLabel,
    search,
  );
  useEffect(() => {
    for (const field of fields) defaults.set(field.key, field);
  }, [fields, defaults]);
  const [repair, setRepair] = useState<SelectedBindingTarget>(null);
  const selected = node.businessData.dataBindings.find((p) => p.id === selectedBinding?.bindingId);
  if (selected && nodeBinding) {
    const occupied = new Set(
      node.businessData.dataBindings.filter((p) => p.id !== selected.id).map((p) => p.propertyId),
    );
    const deviceName =
      service?.getDeviceName(nodeBinding.connectionId, nodeBinding.deviceId) ||
      nodeBinding.deviceId;
    return (
      <MeasurementPointInspector
        focusField={repair === selectedBinding}
        key={selected.id}
        messages={messages}
        nodeId={node.id}
        binding={selected}
        enabled={enabled}
        fields={fields}
        owner={node.name + " · " + deviceName}
        occupied={occupied}
        onBack={() => selectMeasurement(null)}
        onChangeField={(key) => {
          const field = fields.find((f) => f.key === key);
          if (!enabled || !field || occupied.has(key)) return;
          controller.actions.patchNodeDataBinding({
            nodeId: node.id,
            binding: replaceMeasurementField(selected, field, defaults.get(selected.propertyId)),
          });
        }}
        onRemove={() => {
          if (enabled)
            controller.actions.removeNodeDataBinding({ nodeId: node.id, bindingId: selected.id });
        }}
      />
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
                    setRepair(target);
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
