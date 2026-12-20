import {
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  motionBindingFields,
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  type DataDeviceListItem,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useDataSourcesContext } from "../../../dataSources/DataSourcesContext";
import { useDeviceEndpoint } from "../../../hooks/useDataSourcesService";
import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import {
  formatDataBindingProblem,
  formatMessage,
  type ReactEditorMessages,
} from "../../../i18n/messages";
import { DeviceSelect } from "../../dataSources/DeviceSelect";
import { FieldLabel } from "../panelShared";

export type DeviceBindingSectionProps = {
  readonly node: DeepReadonly<NodeInstance>;
  readonly editable: boolean;
  readonly messages: ReactEditorMessages;
};

export function DeviceBindingSection({ node, editable, messages }: DeviceBindingSectionProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const { service, openDataSources } = useDataSourcesContext();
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

  const [selectedConnectionId, setSelectedConnectionId] = useState("");
  const [listRefresh, setListRefresh] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [action, setAction] = useState<"change" | "confirm" | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const unbindButton = useRef<HTMLButtonElement>(null);
  const warningId = useId();
  const pointCount = node.businessData.dataBindings.length;
  function resetAction() {
    setAction(null);
    setSelectedConnectionId("");
    setErrorMessage(null);
  }
  useEffect(resetAction, [binding?.connectionId, binding?.deviceId, editable]);
  useEffect(() => {
    setAction((current) => (current === "confirm" ? null : current));
  }, [pointCount]);
  useEffect(() => {
    if (action === "change") {
      const region = picker.current;
      if (!region?.contains(document.activeElement))
        (region?.querySelector("select") ?? region)?.focus();
    } else if (action === "confirm") cancelButton.current?.focus();
  }, [action]);
  function cancelUnbind() {
    resetAction();
    requestAnimationFrame(() => unbindButton.current?.focus());
  }
  const showPicker = !binding || action === "change";
  const activeConnection = !showPicker
    ? savedConnectionReady
      ? (savedConnection ?? undefined)
      : undefined
    : readyConnections.length === 1
      ? readyConnections[0]
      : readyConnections.find((connection) => connection.id === selectedConnectionId);
  const effectiveConnectionId = activeConnection?.id ?? "";
  const list = useDeviceEndpoint(service, activeConnection, "deviceList", listRefresh);
  const fields = motionBindingFields(node).join(", ");
  const disabledFields = motionBindingFields(node, true).join(", ");
  const compare = editable && action === "change" && fields;
  const oldFields = useDeviceEndpoint(
    service,
    compare && savedConnectionReady ? (savedConnection ?? undefined) : undefined,
    "deviceRealtime",
    listRefresh,
  );
  const same = activeConnection?.id === binding?.connectionId;
  const newFields = useDeviceEndpoint(
    service,
    compare && !same ? activeConnection : undefined,
    "deviceRealtime",
    listRefresh,
  );
  const candidates = same ? oldFields : newFields;
  const loadingFields = Boolean(compare && ((savedConnectionReady && !oldFields) || !candidates));
  const activeBoundDevice: DataDeviceListItem | null =
    binding && activeConnection && binding.connectionId === activeConnection.id && list?.ok
      ? (list.records.find((device) => device.deviceId === binding.deviceId) ?? null)
      : null;

  const savedDeviceName = binding
    ? service?.getDeviceName(binding.connectionId, binding.deviceId)
    : undefined;
  function getBindingNotice() {
    if (!binding) return null;
    if (!savedConnection)
      return formatMessage(dbMsg.noticeConnectionMissing, { connectionId: binding.connectionId });
    if (!savedConnectionReady)
      return formatMessage(dbMsg.noticeEndpointsIncomplete, { name: savedConnection.name });
    if (activeConnection?.id !== binding.connectionId || !list) return null;
    if (!list.ok)
      return showPicker ? null : formatMessage(dbMsg.deviceLoadFailed, { detail: list.message });
    // A successful test in the source panel may supersede this picker’s list.
    return savedDeviceName
      ? null
      : formatMessage(dbMsg.noticeMissingInList, { deviceId: binding.deviceId });
  }
  const bindingNotice = getBindingNotice();

  const switchingSourceBeforePick = Boolean(
    binding && activeConnection && binding.connectionId !== activeConnection.id,
  );

  function handleSelectDevice(device: DataDeviceListItem): void {
    if (!editable || !activeConnection) return;
    if (
      binding &&
      binding.connectionId === activeConnection.id &&
      binding.deviceId === device.deviceId
    ) {
      resetAction();
      return;
    }
    const built = buildSaveNodeDeviceBindingCommand(snapshot.document, {
      nodeId: node.id,
      connectionId: activeConnection.id,
      deviceId: device.deviceId,
    });
    if (!built.ok) {
      setErrorMessage(
        built.problems[0]
          ? formatDataBindingProblem(dbMsg, built.problems[0])
          : dbMsg.problems["binding-invalid"],
      );
      return;
    }
    if (loadingFields) return;
    const previous = oldFields?.ok
      ? oldFields.records.find((item) => item.deviceId === binding?.deviceId)
      : undefined;
    const target = candidates?.ok
      ? candidates.records.find((item) => item.deviceId === device.deviceId)
      : undefined;
    const result = controller.actions.setNodeDeviceBinding({
      ...(binding && previous && target
        ? { comparison: { previousConnectionId: binding.connectionId, previous, target } }
        : {}),
      nodeId: node.id,
      connectionId: activeConnection.id,
      deviceId: device.deviceId,
    });
    if (result.status === "failed") {
      setErrorMessage(formatMessage(dbMsg.problems["command-failed"], { detail: result.message }));
      return;
    }
    resetAction();
  }

  function handleUnbind(): void {
    if (!editable || !binding) return;
    const built = buildDeleteNodeDeviceBindingCommand(snapshot.document, node.id);
    if (!built.ok) {
      setErrorMessage(
        built.problems[0]
          ? formatDataBindingProblem(dbMsg, built.problems[0])
          : dbMsg.problems["binding-not-found"],
      );
      return;
    }
    const result = controller.actions.clearNodeDeviceBinding({ nodeId: node.id });
    if (result.status === "failed") {
      setErrorMessage(formatMessage(dbMsg.problems["command-failed"], { detail: result.message }));
      return;
    }
    resetAction();
  }

  const isBound = Boolean(binding);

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
        {action === "change" && fields ? (
          <p role="status">{formatMessage(msg.motionChange, { fields })}</p>
        ) : disabledFields ? (
          <p role="status">{formatMessage(msg.motionDisabled, { fields: disabledFields })}</p>
        ) : null}
        {binding ? (
          <section className="ek-device-card" aria-label={dbMsg.currentLabel}>
            <strong>{savedDeviceName || binding.deviceId}</strong>
            {savedDeviceName && savedDeviceName !== binding.deviceId ? (
              <small>{binding.deviceId}</small>
            ) : null}
            <span>{savedConnection?.name ?? binding.connectionId}</span>
            {bindingNotice ? (
              <div className="ek-editor-react__ds-binding-notice" role="status">
                <p>{bindingNotice}</p>
                <div className="ek-device-actions">
                  {savedConnectionReady ? (
                    <button
                      type="button"
                      className="ek-editor-react__button"
                      disabled={!editable}
                      onClick={() => setListRefresh((count) => count + 1)}
                    >
                      {dbMsg.deviceRetry}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="ek-editor-react__button"
                    disabled={!editable || !openDataSources}
                    onClick={() => openDataSources?.()}
                  >
                    {dbMsg.openDataSources}
                  </button>
                </div>
              </div>
            ) : null}
            {action === "confirm" ? (
              <div
                role="alertdialog"
                aria-label={msg.confirmUnbind}
                aria-describedby={warningId}
                className="ek-editor-react__ds-binding-notice"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    cancelUnbind();
                  }
                }}
              >
                <p id={warningId}>
                  {formatMessage(msg.unbindWarning, { count: pointCount })}{" "}
                  {fields && formatMessage(msg.motionUnbind, { fields })}
                </p>
                <div className="ek-device-actions">
                  <button
                    type="button"
                    className="ek-editor-react__button"
                    disabled={!editable}
                    onClick={handleUnbind}
                  >
                    {msg.confirmUnbind}
                  </button>
                  <button
                    ref={cancelButton}
                    type="button"
                    className="ek-editor-react__button"
                    onClick={cancelUnbind}
                  >
                    {msg.cancelUnbind}
                  </button>
                </div>
              </div>
            ) : (
              <div className="ek-device-actions">
                <button
                  type="button"
                  className="ek-editor-react__button"
                  disabled={!editable || (!showPicker && !readyConnections.length)}
                  aria-expanded={showPicker}
                  onClick={() => {
                    resetAction();
                    if (!showPicker) {
                      setSelectedConnectionId(savedConnectionReady ? binding.connectionId : "");
                      setAction("change");
                    }
                  }}
                >
                  {showPicker ? msg.cancelChange : msg.changeDevice}
                </button>
                <button
                  type="button"
                  ref={unbindButton}
                  className="ek-editor-react__button"
                  disabled={!editable}
                  onClick={() => (pointCount || fields ? setAction("confirm") : handleUnbind())}
                >
                  {dbMsg.unbind}
                </button>
              </div>
            )}
          </section>
        ) : null}
        {showPicker && readyConnections.length === 0 && !bindingNotice ? (
          <div className="ek-editor-react__ds-binding-empty">
            <p>
              {allConnections.length === 0
                ? dbMsg.noReadySourcesEmpty
                : dbMsg.noReadySourcesIncomplete}
            </p>
            <button
              type="button"
              className="ek-editor-react__button ek-editor-react__button--primary"
              disabled={!editable || !openDataSources}
              onClick={() => openDataSources?.()}
            >
              {dbMsg.openDataSources}
            </button>
          </div>
        ) : showPicker && readyConnections.length ? (
          <div ref={picker} className="ek-property-stack" tabIndex={-1}>
            {readyConnections.length > 1 ? (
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
            ) : null}

            {switchingSourceBeforePick && activeConnection ? (
              <p className="ek-editor-react__helper-text" role="status">
                {formatMessage(dbMsg.deviceSwitchHint, { source: activeConnection.name })}
              </p>
            ) : null}

            {activeConnection ? (
              <div className="ek-editor-react__ds-binding-device-group">
                <div className="ek-editor-react__ds-binding-device-header">
                  <FieldLabel>
                    {readyConnections.length === 1 ? activeConnection.name : dbMsg.device}
                  </FieldLabel>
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
                        disabled={!editable}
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
                    defaultOpen={action === "change" && readyConnections.length === 1}
                    items={list.records}
                    value={activeBoundDevice}
                    label={dbMsg.deviceSearch}
                    empty={dbMsg.deviceEmpty}
                    disabled={!editable || loadingFields}
                    onSelect={handleSelectDevice}
                  />
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {errorMessage ? (
          <p className="ek-editor-react__ds-field-error" role="alert">
            {errorMessage}
          </p>
        ) : null}
      </div>
    </section>
  );
}
