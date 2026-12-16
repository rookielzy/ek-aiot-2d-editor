import {
  deviceRealtimeToCatalogProperties,
  getNodeDeviceBinding,
  type CatalogProperty,
  type DeviceRealtimeCatalogProperty,
} from "@ek-aiot/2d-editor-core";
import { useMemo, useState } from "react";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
import { useEditorSnapshot } from "../../../hooks/useEditorController";
import { formatMessage, type ReactEditorMessages } from "../../../i18n/messages";
import { CatalogPicker, type CatalogPickerRealtimeStatus } from "./CatalogPicker";

export function PropertyCatalogPicker(props: {
  nodeId?: string;
  deviceId: string;
  propertyId: string;
  name: string;
  editable: boolean;
  adding?: boolean;
  label?: string;
  messages: ReactEditorMessages;
  onSelect: (item: CatalogProperty) => void;
  onCancel?: () => void;
}) {
  const snapshot = useEditorSnapshot();
  const { service } = useDataSourcesContext();
  const [manual, setManual] = useState("");
  const [requested, setRequested] = useState(Boolean(props.adding));
  const [refreshNonce, setRefreshNonce] = useState(0);

  const binding = props.nodeId ? getNodeDeviceBinding(snapshot.document, props.nodeId) : null;
  const connection =
    binding &&
    Object.prototype.hasOwnProperty.call(
      snapshot.document.dataSources.connections,
      binding.connectionId,
    )
      ? snapshot.document.dataSources.connections[binding.connectionId]
      : undefined;
  const hasRealtimeEndpoint = Boolean(binding && connection?.deviceEndpoints?.deviceRealtime);

  const realtimeResult = useDeviceEndpoint(
    service,
    requested && hasRealtimeEndpoint ? connection : undefined,
    "deviceRealtime",
    refreshNonce,
  );

  const cachedDevice =
    binding && service
      ? service.getDeviceRealtime(binding.connectionId, binding.deviceId).device
      : null;

  const matchedDevice = useMemo(() => {
    if (!binding) return null;
    if (realtimeResult?.ok) {
      return realtimeResult.records.find((record) => record.deviceId === binding.deviceId) ?? null;
    }
    return cachedDevice;
  }, [binding, realtimeResult, cachedDevice]);

  const realtimeProperties = useMemo<readonly DeviceRealtimeCatalogProperty[] | undefined>(() => {
    if (!hasRealtimeEndpoint || !matchedDevice) return undefined;
    return deviceRealtimeToCatalogProperties(matchedDevice, {
      runningStatusLabel: props.messages.dataSources.runningStatusLabel,
    });
  }, [hasRealtimeEndpoint, matchedDevice, props.messages.dataSources.runningStatusLabel]);

  const dbMsg = props.messages.dataBinding;
  const realtimeStatus = useMemo<CatalogPickerRealtimeStatus | null>(() => {
    if (!hasRealtimeEndpoint || !binding) return null;
    const onRefresh = () => {
      setRequested(true);
      setRefreshNonce((count) => count + 1);
    };
    const common = {
      refreshLabel: dbMsg.propertyRefresh,
      retryLabel: dbMsg.propertyRetry,
      onRefresh,
    };
    if (requested && realtimeResult === undefined) {
      return { kind: "loading", message: dbMsg.propertyLoading, ...common };
    }
    if (realtimeResult && !realtimeResult.ok) {
      return {
        kind: "error",
        message: formatMessage(dbMsg.propertyOffline, { detail: realtimeResult.message }),
        ...common,
      };
    }
    if (realtimeResult?.ok && !matchedDevice) {
      return {
        kind: "missing-device",
        message: formatMessage(dbMsg.propertyMissingDevice, { deviceId: binding.deviceId }),
        ...common,
      };
    }
    if (realtimeProperties && realtimeProperties.length > 0) {
      if (
        props.propertyId &&
        !realtimeProperties.some((item) => item.propertyId === props.propertyId)
      ) {
        return {
          kind: "field-omitted",
          message: formatMessage(dbMsg.propertyFieldOmitted, { propertyId: props.propertyId }),
          ...common,
        };
      }
      return { kind: "ready", ...common };
    }
    return { kind: "idle", ...common };
  }, [
    hasRealtimeEndpoint,
    binding,
    requested,
    realtimeResult,
    matchedDevice,
    realtimeProperties,
    props.propertyId,
    dbMsg,
  ]);

  const validManual = Boolean(manual.trim()) && !manual.includes(":");
  const msg = props.messages.dataBindings;
  function confirm() {
    if (props.editable && validManual) props.onSelect({ propertyId: manual.trim() });
  }
  return (
    <>
      <CatalogPicker
        propertyDeviceId={props.deviceId}
        selectedId={props.propertyId}
        name={props.name}
        editable={props.editable}
        autoOpen={props.adding}
        label={props.label ?? msg.selectProperty}
        realtimeProperties={realtimeProperties}
        realtimeStatus={realtimeStatus}
        onOpen={() => {
          if (hasRealtimeEndpoint) setRequested(true);
        }}
        messages={{
          ...props.messages.deviceBinding,
          ...msg,
          selectDevice: msg.selectProperty,
          searchDevices: msg.searchProperties,
          loadingDevices: msg.loadingProperties,
          moreDevices: msg.moreProperties,
          deviceFound: msg.propertyFound,
          deviceMissing: msg.propertyMissing,
          deviceUnknown: msg.propertyUnknown,
        }}
        onSelect={(item) =>
          props.onSelect({ propertyId: item.id, name: item.name, unit: item.unit })
        }
      />
      {props.adding ? (
        <>
          <details>
            <summary>{props.messages.deviceBinding.manualBinding}</summary>
            <label>
              {props.messages.dataBindingCard.propertyId}
              <input
                className="ek-editor-react__input"
                disabled={!props.editable}
                value={manual}
                onChange={(event) => setManual(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    confirm();
                  }
                }}
              />
            </label>
            {manual.includes(":") ? <span role="alert">{msg.invalidPropertyId}</span> : null}
            <button type="button" disabled={!props.editable || !validManual} onClick={confirm}>
              {msg.confirmManual}
            </button>
          </details>
          <button type="button" onClick={props.onCancel}>
            {msg.cancelSelection}
          </button>
        </>
      ) : null}
    </>
  );
}
