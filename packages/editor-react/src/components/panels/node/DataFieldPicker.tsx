import {
  hasStandardDeviceEndpoints,
  projectDeviceFields,
  type DiscoveredDeviceRealtimeProperty,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";
import { useState } from "react";
import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { DeviceSelect } from "../../dataSources/DeviceSelect";
import { Button } from "../../ui/button";
import { HelperText } from "../panelShared";

type PickerProps = {
  binding?: PipeDataFieldBinding;
  editable: boolean;
  speed?: boolean;
  messages: ReactEditorMessages;
  children?: (field: DiscoveredDeviceRealtimeProperty | undefined) => React.ReactNode;
  onChange: (binding: PipeDataFieldBinding | null) => void;
};

export function DataFieldPicker({
  binding,
  editable,
  speed,
  messages,
  onChange,
  children,
}: PickerProps) {
  const { service, openDataSources } = useDataSourcesContext();
  const msg = messages.pipeStyle;
  const db = messages.dataBinding;
  const ds = messages.dataSources;
  const connections = Object.values(useEditorSnapshot().document.dataSources.connections);
  const ready = connections
    .filter(hasStandardDeviceEndpoints)
    .sort((a, b) => a.name.localeCompare(b.name));
  const saved = connections.find((c) => c.id === binding?.connectionId);
  const [changing, setChanging] = useState(false);
  const [source, setSource] = useState(binding?.connectionId ?? "");
  const [device, setDevice] = useState(binding?.deviceId ?? "");
  const [refresh, setRefresh] = useState(0);
  const picking = !binding || changing;
  const active = picking && ready.length === 1 ? ready[0] : ready.find((c) => c.id === source);
  const list = useDeviceEndpoint(service, editable ? active : undefined, "deviceList", refresh);
  const realtime = useDeviceEndpoint(
    service,
    editable && device ? active : undefined,
    "deviceRealtime",
    refresh,
  );
  const items = list?.ok ? list.records : [];
  const selected = items.find((item) => item.deviceId === device);
  function fieldsFor(connectionId: string | undefined, deviceId: string) {
    const record = connectionId
      ? service
          ?.getEditRealtimeSample(connectionId)
          ?.records.find((item) => item.deviceId === deviceId)
      : undefined;
    return projectDeviceFields(record, ds.runningStatusLabel);
  }
  const fields = fieldsFor(active?.id, device);
  const field = binding
    ? fieldsFor(binding.connectionId, binding.deviceId).find((f) => f.key === binding.propertyId)
    : undefined;
  const missingSource = binding && !ready.some((c) => c.id === binding.connectionId);
  const error =
    list && !list.ok ? list.message : realtime && !realtime.ok ? realtime.message : null;
  const types = { string: ds.typeString, boolean: ds.typeBoolean, number: ds.typeNumber };
  return (
    <div className="ek-property-stack">
      {binding && (
        <>
          <strong className="break-words">
            {[
              saved?.name ?? binding.connectionId,
              service?.getDeviceName(binding.connectionId, binding.deviceId) || binding.deviceId,
              field?.label ?? binding.propertyId,
            ].join(" / ")}
          </strong>
          {missingSource ? (
            <HelperText warning>{msg.missingSource}</HelperText>
          ) : !changing && realtime?.ok && !field ? (
            <HelperText warning>{msg.missingField}</HelperText>
          ) : null}
          {speed && field && field.valueType !== "number" && (
            <HelperText warning>{msg.speedHint}</HelperText>
          )}
          <div className="ek-device-actions">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!editable || !ready.length}
              aria-expanded={changing}
              onClick={() => {
                setSource(binding.connectionId);
                setDevice(binding.deviceId);
                setChanging(!changing);
              }}
            >
              {changing ? messages.deviceBinding.cancelChange : msg.changeField}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!editable}
              onClick={() => onChange(null)}
            >
              {msg.clearField}
            </Button>
          </div>
        </>
      )}
      {(!ready.length || missingSource) && (
        <Button
          type="button"
          size="sm"
          disabled={!editable || !openDataSources}
          onClick={() => openDataSources?.()}
        >
          {db.openDataSources}
        </Button>
      )}
      {picking && ready.length > 1 && (
        <select
          className="ek-editor-react__select"
          aria-label={db.source}
          disabled={!editable}
          value={active?.id ?? ""}
          onChange={(e) => {
            setSource(e.target.value);
            setDevice("");
          }}
        >
          <option value="">{db.sourcePlaceholder}</option>
          {ready.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {picking && active && (
        <>
          {ready.length === 1 && <HelperText>{active.name}</HelperText>}
          {!list && editable ? (
            <HelperText>{db.deviceLoading}</HelperText>
          ) : (
            list?.ok &&
            (!items.length ? (
              <HelperText>{db.deviceListEmpty}</HelperText>
            ) : (
              <DeviceSelect
                key={active.id}
                items={items}
                value={selected ?? null}
                label={db.deviceSearch}
                empty={db.deviceEmpty}
                disabled={!editable}
                onSelect={(item) => setDevice(item.deviceId)}
              />
            ))
          )}
          {device &&
            editable &&
            (!realtime ? (
              <HelperText>{msg.loading}</HelperText>
            ) : (
              realtime.ok &&
              (!fields.length ? (
                <HelperText>{messages.dataBindings.empty}</HelperText>
              ) : (
                <select
                  aria-label={msg.field}
                  className="ek-editor-react__select"
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setChanging(false);
                    if (
                      active.id === binding?.connectionId &&
                      device === binding.deviceId &&
                      e.target.value === binding.propertyId
                    )
                      return;
                    onChange({
                      connectionId: active.id,
                      deviceId: device,
                      propertyId: e.target.value,
                    });
                  }}
                >
                  <option value="">{msg.selectField}</option>
                  {fields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {speed && f.valueType === "number" ? "★ " : ""}
                      {[f.label, f.sample, types[f.valueType]].join(" · ")}
                    </option>
                  ))}
                </select>
              ))
            ))}
        </>
      )}
      {error && (
        <p role="status" className="ek-editor-react__warning-text">
          {error}
        </p>
      )}
      {active && editable && (error || picking) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!list || (!!device && !realtime)}
          onClick={() => setRefresh((n) => n + 1)}
        >
          {error ? messages.dataBindings.retry : messages.dataBindings.refresh}
        </Button>
      )}
      {binding && children?.(field)}
    </div>
  );
}
