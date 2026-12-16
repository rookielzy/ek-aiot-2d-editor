import {
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  type DataDeviceListItem,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { useContext, useEffect, useMemo, useRef, useState } from "react";

import { BindingCatalogContext } from "../../../catalog/BindingCatalogContext";
import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
import { useDeviceDraft, type DeviceField } from "../../../hooks/useDeviceDraft";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import {
  formatDataBindingProblem,
  formatMessage,
  type ReactEditorMessages,
} from "../../../i18n/messages";
import { DeviceSelect } from "../../dataSources/DeviceSelect";
import { FieldLabel, HelperText } from "../panelShared";
import { DeviceCatalogPicker } from "./DeviceCatalogPicker";

export type DeviceBindingFormProps = {
  readonly node: DeepReadonly<NodeInstance>;
  readonly editable: boolean;
  readonly messages: ReactEditorMessages;
};

const DEVICE_FIELDS: Array<{ field: DeviceField; labelKey: "deviceId" | "deviceName" }> = [
  { field: "deviceId", labelKey: "deviceId" },
  { field: "deviceName", labelKey: "deviceName" },
];

function deviceNameCacheKey(connectionId: string, deviceId: string): string {
  return `${connectionId}\0${deviceId}`;
}

export function DeviceBindingForm({ node, editable, messages }: DeviceBindingFormProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const { service, openDataSources } = useDataSourcesContext();
  const { epoch } = useContext(BindingCatalogContext);
  const msg = messages.deviceBinding;
  const dbMsg = messages.dataBinding;

  const binding = getNodeDeviceBinding(snapshot.document, node.id);
  const connectionsMap = snapshot.document.dataSources.connections;
  const allConnections = useMemo(() => Object.values(connectionsMap), [connectionsMap]);
  const readyConnections = useMemo(
    () =>
      allConnections
        .filter(hasStandardDeviceEndpoints)
        .sort((left, right) => left.name.localeCompare(right.name)),
    [allConnections],
  );

  const savedConnection =
    binding && Object.prototype.hasOwnProperty.call(connectionsMap, binding.connectionId)
      ? (connectionsMap[binding.connectionId] ?? null)
      : null;
  const savedConnectionReady = savedConnection
    ? hasStandardDeviceEndpoints(savedConnection)
    : false;

  const [selectedConnectionId, setSelectedConnectionId] = useState<string>(() =>
    binding && savedConnectionReady ? binding.connectionId : "",
  );
  const [listRefresh, setListRefresh] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [knownDeviceNames, setKnownDeviceNames] = useState<Record<string, string>>({});

  const lastSyncedRef = useRef<{ nodeId: string; connectionId: string | null }>({
    nodeId: node.id,
    connectionId: binding?.connectionId ?? null,
  });

  useEffect(() => {
    const nextConnectionId = binding?.connectionId ?? null;
    const prev = lastSyncedRef.current;
    if (prev.nodeId !== node.id) {
      lastSyncedRef.current = { nodeId: node.id, connectionId: nextConnectionId };
      setSelectedConnectionId(nextConnectionId && savedConnectionReady ? nextConnectionId : "");
      setStatusMessage(null);
      setErrorMessage(null);
      return;
    }
    if (prev.connectionId !== nextConnectionId) {
      lastSyncedRef.current = { nodeId: node.id, connectionId: nextConnectionId };
      if (nextConnectionId && savedConnectionReady) {
        setSelectedConnectionId(nextConnectionId);
      }
      return;
    }
    if (!selectedConnectionId && nextConnectionId && savedConnectionReady) {
      setSelectedConnectionId(nextConnectionId);
    }
  }, [node.id, binding?.connectionId, savedConnectionReady, selectedConnectionId]);

  const activeConnection = readyConnections.find(
    (connection) => connection.id === selectedConnectionId,
  );
  const effectiveConnectionId = activeConnection?.id ?? "";
  const list = useDeviceEndpoint(service, activeConnection, "deviceList", listRefresh);

  useEffect(() => {
    if (!activeConnection || !list?.ok || list.records.length === 0) return;
    setKnownDeviceNames((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const device of list.records) {
        const key = deviceNameCacheKey(activeConnection.id, device.deviceId);
        if (next[key] !== device.deviceName) {
          next[key] = device.deviceName;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [activeConnection?.id, list]);

  const activeBoundDevice: DataDeviceListItem | null =
    binding && activeConnection && binding.connectionId === activeConnection.id && list?.ok
      ? (list.records.find((device) => device.deviceId === binding.deviceId) ?? null)
      : null;

  const savedDeviceName = binding
    ? (activeBoundDevice?.deviceName ??
      knownDeviceNames[deviceNameCacheKey(binding.connectionId, binding.deviceId)] ??
      null)
    : null;

  const savedDeviceMissingInList = Boolean(
    binding &&
    activeConnection &&
    binding.connectionId === activeConnection.id &&
    list?.ok &&
    !activeBoundDevice,
  );

  const switchingSourceBeforePick = Boolean(
    binding && activeConnection && binding.connectionId !== activeConnection.id,
  );

  const draft = useDeviceDraft({
    node,
    editable,
    commit: (payload) =>
      controller.actions.patchNodeDeviceInfo({
        id: payload.nodeId,
        deviceId: payload.deviceId,
        deviceName: payload.deviceName,
      }),
    resolveFreshNode: () =>
      controller.getSnapshot().document.nodes.find((item) => item.id === node.id) ?? null,
  });

  function handleSelectDevice(device: DataDeviceListItem): void {
    if (!editable || !activeConnection) return;
    if (
      binding &&
      binding.connectionId === activeConnection.id &&
      binding.deviceId === device.deviceId
    ) {
      return;
    }
    const hadBinding = Boolean(binding);
    const built = buildSaveNodeDeviceBindingCommand(snapshot.document, {
      nodeId: node.id,
      connectionId: activeConnection.id,
      deviceId: device.deviceId,
    });
    if (!built.ok) {
      setStatusMessage(null);
      setErrorMessage(
        built.problems[0]
          ? formatDataBindingProblem(dbMsg, built.problems[0])
          : dbMsg.problems["binding-invalid"],
      );
      return;
    }
    draft.cancel();
    const result = controller.actions.setNodeDeviceBinding({
      nodeId: node.id,
      connectionId: activeConnection.id,
      deviceId: device.deviceId,
    });
    if (result.status === "failed") {
      setStatusMessage(null);
      setErrorMessage(formatMessage(dbMsg.problems["command-failed"], { detail: result.message }));
      return;
    }
    setErrorMessage(null);
    setStatusMessage(hadBinding ? dbMsg.statusUpdated : dbMsg.statusSaved);
  }

  function handleUnbind(): void {
    if (!editable || !binding) return;
    const built = buildDeleteNodeDeviceBindingCommand(snapshot.document, node.id);
    if (!built.ok) {
      setStatusMessage(null);
      setErrorMessage(
        built.problems[0]
          ? formatDataBindingProblem(dbMsg, built.problems[0])
          : dbMsg.problems["binding-not-found"],
      );
      return;
    }
    draft.cancel();
    const result = controller.actions.clearNodeDeviceBinding({ nodeId: node.id });
    if (result.status === "failed") {
      setStatusMessage(null);
      setErrorMessage(formatMessage(dbMsg.problems["command-failed"], { detail: result.message }));
      return;
    }
    setErrorMessage(null);
    setStatusMessage(dbMsg.statusRemoved);
  }

  const isBound = Boolean(binding || node.businessData.deviceInfo.isBound);

  return (
    <section className="ek-property-group ek-editor-react__panel-stack" aria-label={msg.title}>
      <div className="ek-editor-react__split-row">
        <FieldLabel>{msg.title}</FieldLabel>
        <span
          className={isBound ? "ek-editor-react__status-success" : "ek-editor-react__helper-text"}
        >
          {isBound ? msg.bound : msg.unbound}
        </span>
      </div>

      <div className="ek-editor-react__ds-binding-form">
        <p className="ek-editor-react__helper-text">{dbMsg.sectionDescription}</p>

        {binding ? (
          <section className="ek-editor-react__ds-binding-summary" aria-label={dbMsg.currentLabel}>
            <div className="ek-editor-react__ds-binding-summary-header">
              <strong>{dbMsg.currentLabel}</strong>
              <button
                type="button"
                className="ek-editor-react__button"
                disabled={!editable}
                onClick={handleUnbind}
              >
                {dbMsg.unbind}
              </button>
            </div>
            <dl className="ek-editor-react__ds-binding-facts">
              <div>
                <dt>{dbMsg.currentSource}</dt>
                <dd>{savedConnection?.name ?? binding.connectionId}</dd>
              </div>
              {savedDeviceName ? (
                <div>
                  <dt>{dbMsg.currentDevice}</dt>
                  <dd>{savedDeviceName}</dd>
                </div>
              ) : null}
              <div>
                <dt>{dbMsg.currentDeviceId}</dt>
                <dd>{binding.deviceId}</dd>
              </div>
            </dl>

            {!savedConnection ? (
              <div className="ek-editor-react__ds-binding-notice" role="status">
                <p>
                  {formatMessage(dbMsg.noticeConnectionMissing, {
                    connectionId: binding.connectionId,
                  })}
                </p>
                {editable && openDataSources ? (
                  <div className="ek-editor-react__ds-binding-notice-actions">
                    <button
                      type="button"
                      className="ek-editor-react__button"
                      onClick={openDataSources}
                    >
                      {dbMsg.openDataSources}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : !savedConnectionReady ? (
              <div className="ek-editor-react__ds-binding-notice" role="status">
                <p>
                  {formatMessage(dbMsg.noticeEndpointsIncomplete, { name: savedConnection.name })}
                </p>
                {editable && openDataSources ? (
                  <div className="ek-editor-react__ds-binding-notice-actions">
                    <button
                      type="button"
                      className="ek-editor-react__button"
                      onClick={openDataSources}
                    >
                      {dbMsg.openDataSources}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {savedDeviceMissingInList ? (
              <div className="ek-editor-react__ds-binding-notice" role="status">
                <p>{formatMessage(dbMsg.noticeMissingInList, { deviceId: binding.deviceId })}</p>
                <div className="ek-editor-react__ds-binding-notice-actions">
                  <button
                    type="button"
                    className="ek-editor-react__button"
                    onClick={() => setListRefresh((count) => count + 1)}
                  >
                    {dbMsg.deviceRetry}
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {readyConnections.length === 0 ? (
          <div className="ek-editor-react__ds-binding-empty">
            <strong>{dbMsg.noReadySourcesTitle}</strong>
            <p>
              {allConnections.length === 0
                ? dbMsg.noReadySourcesEmpty
                : dbMsg.noReadySourcesIncomplete}
            </p>
            {editable && openDataSources ? (
              <button type="button" className="ek-editor-react__button" onClick={openDataSources}>
                {dbMsg.openDataSources}
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <label className="ek-editor-react__field">
              <FieldLabel>{dbMsg.source}</FieldLabel>
              <select
                className="ek-editor-react__select"
                aria-label={dbMsg.source}
                disabled={!editable}
                value={effectiveConnectionId}
                onChange={(event) => {
                  setSelectedConnectionId(event.target.value);
                  setErrorMessage(null);
                }}
              >
                <option value="">{dbMsg.sourcePlaceholder}</option>
                {readyConnections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.name}
                  </option>
                ))}
              </select>
            </label>

            {switchingSourceBeforePick && activeConnection ? (
              <p className="ek-editor-react__helper-text" role="status">
                {formatMessage(dbMsg.deviceSwitchHint, { source: activeConnection.name })}
              </p>
            ) : null}

            {activeConnection ? (
              <div className="ek-editor-react__ds-binding-device-group">
                <div className="ek-editor-react__ds-binding-device-header">
                  <FieldLabel>{dbMsg.device}</FieldLabel>
                  <button
                    type="button"
                    className="ek-editor-react__button"
                    disabled={!editable || list === undefined}
                    onClick={() => setListRefresh((count) => count + 1)}
                  >
                    {dbMsg.deviceRefresh}
                  </button>
                </div>

                {list === undefined ? (
                  <p className="ek-editor-react__helper-text" role="status">
                    {dbMsg.deviceLoading}
                  </p>
                ) : !list.ok ? (
                  <div
                    className="ek-editor-react__ds-binding-notice"
                    data-tone="error"
                    role="alert"
                  >
                    <p>{formatMessage(dbMsg.deviceLoadFailed, { detail: list.message })}</p>
                    <div className="ek-editor-react__ds-binding-notice-actions">
                      <button
                        type="button"
                        className="ek-editor-react__button"
                        onClick={() => setListRefresh((count) => count + 1)}
                      >
                        {dbMsg.deviceRetry}
                      </button>
                    </div>
                  </div>
                ) : list.records.length === 0 ? (
                  <p className="ek-editor-react__helper-text" role="status">
                    {dbMsg.deviceListEmpty}
                  </p>
                ) : (
                  <DeviceSelect
                    key={activeConnection.id}
                    items={list.records}
                    value={activeBoundDevice}
                    label={dbMsg.deviceSearch}
                    empty={dbMsg.deviceEmpty}
                    disabled={!editable}
                    onSelect={handleSelectDevice}
                  />
                )}
              </div>
            ) : null}
          </>
        )}

        {errorMessage ? (
          <p className="ek-editor-react__ds-field-error" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {statusMessage ? (
          <p className="ek-editor-react__helper-text" role="status">
            {statusMessage}
          </p>
        ) : null}
      </div>

      <details className="ek-editor-react__ds-manual-details">
        <summary>{msg.manualBinding}</summary>
        <div className="ek-editor-react__panel-stack">
          <DeviceCatalogPicker
            key={`${node.id}:${epoch}`}
            deviceId={node.businessData.deviceInfo.deviceId ?? ""}
            name={node.businessData.deviceInfo.deviceName ?? ""}
            editable={editable}
            messages={msg}
            onSelect={(item) => {
              if (!editable) return;
              const current = controller.getSnapshot().singleSelectedNode;
              if (!current || current.id !== node.id) return;
              draft.cancel();
              controller.actions.patchNodeDeviceInfo({
                id: current.id,
                deviceId: item.deviceId,
                deviceName: item.name?.trim() || current.businessData.deviceInfo.deviceName || "",
              });
            }}
          />
          {DEVICE_FIELDS.map((item) => (
            <label key={item.field} className="ek-editor-react__field">
              <FieldLabel>{msg[item.labelKey]}</FieldLabel>
              <input
                className="ek-editor-react__input"
                type="text"
                aria-label={msg[item.labelKey]}
                disabled={!editable}
                placeholder={
                  item.field === "deviceId" ? msg.deviceIdPlaceholder : msg.deviceNamePlaceholder
                }
                value={draft.draft[item.field]}
                onFocus={() => draft.onFocus(item.field)}
                onChange={(event) => draft.onInput(item.field, event.currentTarget.value)}
                onBlur={() => draft.onBlur(item.field)}
                onKeyDown={(event) => draft.onKeyDown(event, item.field)}
              />
              {item.field === "deviceId" ? <HelperText>{msg.deviceIdHelper}</HelperText> : null}
            </label>
          ))}
        </div>
      </details>
    </section>
  );
}
