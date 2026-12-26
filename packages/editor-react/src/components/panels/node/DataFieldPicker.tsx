import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  projectPipeFields,
  resolvePipeFieldSelection,
  rotationInputField,
  type DiscoveredDeviceRealtimeProperty,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { DeviceSelect } from "../../dataSources/DeviceSelect";
import { Button } from "../../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
} from "../motion/motionUiHelpers";
import { HelperText } from "../panelShared";

export type DataFieldPickerProps = {
  binding?: PipeDataFieldBinding;
  editable: boolean;
  motionSlot?: "feedback" | "parameter" | "style";
  onSample?: () => void;
  speed?: boolean;
  messages: ReactEditorMessages;
  children?: (field: DiscoveredDeviceRealtimeProperty | undefined, offline: boolean) => ReactNode;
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
}: DataFieldPickerProps) {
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
  const onSampleRef = useRef(onSample);
  onSampleRef.current = onSample;
  useEffect(() => {
    if (realtime?.ok) onSampleRef.current?.();
  }, [realtime]);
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
    ? available.filter((candidate) => rotationInputField(motionSlot, candidate))
    : available;
  const offline =
    missingSource || Boolean(realtime && !realtime.ok && active?.id === binding?.connectionId);
  const error =
    list && !list.ok ? list.message : realtime && !realtime.ok ? realtime.message : null;
  const types = { string: ds.typeString, boolean: ds.typeBoolean, number: ds.typeNumber };

  function handleSourceSelect(value: string): void {
    setDraft({ connectionId: decodeSelectValue(value), deviceId: "" });
  }

  function handleFieldChoose(value: string): void {
    const propertyId = decodeSelectValue(value);
    if (!editable || !active || !device || !propertyId) return;
    setDraft(null);
    if (
      active.id === binding?.connectionId &&
      device === binding.deviceId &&
      propertyId === binding.propertyId
    ) {
      return;
    }
    onChange({
      connectionId: active.id,
      deviceId: device,
      propertyId,
    });
  }

  return (
    <div className="ek-property-stack" data-testid="data-field-picker">
      {binding ? (
        <>
          <strong className="break-words text-xs">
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
          {speed && field && field.valueType !== "number" ? (
            <HelperText warning>{msg.speedHint}</HelperText>
          ) : null}
          <div className="ek-device-actions">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-ek-ui-control=""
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
              data-ek-ui-control=""
              disabled={!editable}
              onClick={() => onChange(null)}
            >
              {msg.clearField}
            </Button>
          </div>
        </>
      ) : null}
      {!ready.length || missingSource ? (
        <Button
          type="button"
          size="sm"
          data-ek-ui-control=""
          className="w-full"
          disabled={!editable || !openDataSources}
          onClick={() => openDataSources?.()}
        >
          {db.openDataSources}
        </Button>
      ) : null}
      {picking && ready.length > 1 ? (
        <Select
          value={encodeSelectValue(active?.id ?? "")}
          disabled={!editable}
          onValueChange={handleSourceSelect}
        >
          <SelectTrigger size="sm" aria-label={db.source} data-testid="data-field-source-select">
            <SelectValue placeholder={db.sourcePlaceholder} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_SELECT_VALUE}>{db.sourcePlaceholder}</SelectItem>
            {ready.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      {picking && active ? (
        <>
          {ready.length === 1 ? <HelperText>{active.name}</HelperText> : null}
          {!list && editable ? (
            <HelperText>{db.deviceLoading}</HelperText>
          ) : list?.ok ? (
            !items.length ? (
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
            )
          ) : null}
          {device && editable ? (
            !realtime ? (
              <HelperText>{msg.loading}</HelperText>
            ) : realtime.ok ? (
              !fields.length ? (
                <HelperText>{messages.dataBindings.empty}</HelperText>
              ) : (
                <Select
                  value={EMPTY_SELECT_VALUE}
                  disabled={!editable}
                  onValueChange={handleFieldChoose}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={msg.field}
                    data-testid="data-field-item-select"
                  >
                    <SelectValue placeholder={msg.selectField} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>{msg.selectField}</SelectItem>
                    {fields.map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {speed && f.valueType === "number" ? "★ " : ""}
                        {[f.label, f.sample, types[f.valueType]].join(" · ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            ) : null
          ) : null}
        </>
      ) : null}
      {error ? (
        <p role="status" className="ek-editor-react__warning-text">
          {error}
        </p>
      ) : null}
      {active && editable && (error || picking) ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-ek-ui-control=""
          disabled={!list || (!!device && !realtime)}
          onClick={() => setRefresh((n) => n + 1)}
        >
          {error ? messages.dataBindings.retry : messages.dataBindings.refresh}
        </Button>
      ) : null}
      {binding ? children?.(field, offline) : null}
    </div>
  );
}
