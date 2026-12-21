import {
  rotationInputField,
  resolvePipeFieldSelection,
  projectPipeFields,
  type DiscoveredDeviceRealtimeProperty,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useState } from "react";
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
  motionSlot?: "feedback" | "parameter" | "style";
  onSample?: () => void;
  speed?: boolean;
  messages: ReactEditorMessages;
  children?: (
    field: DiscoveredDeviceRealtimeProperty | undefined,
    offline: boolean,
  ) => React.ReactNode;
  onChange: (binding: PipeDataFieldBinding | null) => void;
};

export function DataFieldPicker({
  binding,
  editable,
  motionSlot,
  onSample,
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
  const [draft, setDraft] = useState<Pick<
    PipeDataFieldBinding,
    "connectionId" | "deviceId"
  > | null>(null);
  const [refresh, setRefresh] = useState(0);
  const { ready, saved, active, device, picking, missingSource } = resolvePipeFieldSelection(
    connections,
    binding,
    draft,
  );
  const changing = !!binding && draft !== null;
  const list = useDeviceEndpoint(service, editable ? active : undefined, "deviceList", refresh);
  const realtime = useDeviceEndpoint(
    service,
    editable && device ? active : undefined,
    "deviceRealtime",
    refresh,
  );
  useEffect(() => {
    if (realtime?.ok) onSample?.();
  }, [onSample, realtime]);
  const items = list?.ok ? list.records : [];
  const selected = items.find((item) => item.deviceId === device);
  const { fields: available, field } = projectPipeFields(
    service,
    binding,
    active?.id,
    device,
    ds.runningStatusLabel,
  );
  const fields = motionSlot
    ? available.filter((field) => rotationInputField(motionSlot, field))
    : available;
  const offline =
    missingSource || Boolean(realtime && !realtime.ok && active?.id === binding?.connectionId);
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
                setDraft(changing ? null : binding);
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
            setDraft({ connectionId: e.target.value, deviceId: "" });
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
                onSelect={(item) => setDraft({ connectionId: active.id, deviceId: item.deviceId })}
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
                    setDraft(null);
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
      {binding && children?.(field, offline)}
    </div>
  );
}

export function SourcePicker({
  title,
  selected,
  children,
}: {
  title: string;
  selected: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(selected);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{title}</summary>
      {open && children}
    </details>
  );
}
