import {
  DATA_DEVICE_ENDPOINT_KINDS,
  DEFAULT_API_KEY_HEADER_NAME,
  DEFAULT_DATA_CONNECTION_TIMEOUT_MS,
  connectionUsage,
  buildDataSourcesWorkspaceModel,
  buildDeleteDataConnectionCommand,
  buildDuplicateDataConnectionCommand,
  buildSaveDataConnectionCommand,
  createUniqueDataConnectionName,
  filterDataConnectionItems,
  type DataConnectionDraft,
  type DataConnectionListItem,
  type DataConnectionProblem,
  type DataCredentialDescriptor,
  type DataDeviceEndpointKind,
  type EditorDataService,
} from "@ek-aiot/2d-editor-core";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import type { EditorController } from "../../controller/editorController";
import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import {
  formatDataConnectionProblem,
  formatMessage,
  type DataSourcesMessages,
} from "../../i18n/messages";
import {
  DataConnectionForm,
  createDataFormHeader,
  dataFormToHeaders,
  findDuplicateDataFormHeaderProblems,
  isDataFormDirty,
  serializeDataFormDraft,
  type DataFormState,
} from "./DataConnectionForm";
import { DataQueryTester } from "./DataQueryTester";

const EMPTY_CREDENTIALS: readonly DataCredentialDescriptor[] = Object.freeze([]);

export type DataSourcesPanelProps = {
  readonly service: EditorDataService | null;
  readonly messages: DataSourcesMessages;
  readonly onModalOpenChange?: (open: boolean) => void;
};

type FocusTarget =
  | { readonly kind: "new" }
  | { readonly kind: "connection"; readonly connectionId: string }
  | {
      readonly kind: "request";
      readonly connectionId: string;
      readonly endpointKind: DataDeviceEndpointKind;
    };

function formatSeconds(milliseconds: number): string {
  return String(milliseconds / 1000);
}

function boundObjectLabel(msg: DataSourcesMessages, count: number): string {
  return formatMessage(count === 1 ? msg.boundObjectsOne : msg.boundObjectsOther, { count });
}

function pipeBindingsLabel(msg: DataSourcesMessages, count: number): string {
  return formatMessage(count === 1 ? msg.dataDisplaysOne : msg.dataDisplaysOther, { count });
}

function ConnectionRow({
  connection,
  usage,
  configuredEndpoints,
  messages: msg,
  editButtonRef,
  requestButtonRef,
  onEdit,
  onConfigureEndpoint,
  onDuplicate,
  onDelete,
}: {
  connection: DataConnectionListItem;
  usage: ReturnType<typeof connectionUsage> | undefined;
  configuredEndpoints: { readonly deviceList: boolean; readonly deviceRealtime: boolean };
  messages: DataSourcesMessages;
  editButtonRef: (element: HTMLButtonElement | null) => void;
  requestButtonRef: (element: HTMLButtonElement | null, kind: DataDeviceEndpointKind) => void;
  onEdit: () => void;
  onConfigureEndpoint: (kind: DataDeviceEndpointKind) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const controller = useEditorController();
  const referencedReason =
    connection.bindingCount > 0 && connection.pipeBindingCount > 0
      ? msg.deleteReferencedByBindingsAndDataDisplaysReason
      : connection.pipeBindingCount > 0
        ? msg.deleteReferencedByDataDisplaysReason
        : msg.deleteReferencedReason;
  const credentialText =
    connection.authKind === "none"
      ? null
      : connection.credentialLabel
        ? formatMessage(msg.credential, { label: connection.credentialLabel })
        : formatMessage(msg.credentialMissingRef, { ref: connection.credentialRef ?? "" });

  return (
    <li
      className="ek-editor-react__ds-connection-row"
      aria-label={formatMessage(msg.listRowLabel, { name: connection.name })}
    >
      <div className="ek-editor-react__ds-connection-main">
        <strong>{connection.name}</strong>
        <small>{connection.baseUrl}</small>
      </div>
      <div className="ek-editor-react__ds-connection-badges">
        <span>
          {connection.authKind === "bearer"
            ? msg.authBearer
            : connection.authKind === "api-key"
              ? msg.authApiKey
              : msg.authNone}
        </span>
        {connection.credentialHeaderName ? (
          <span>{formatMessage(msg.authHeader, { name: connection.credentialHeaderName })}</span>
        ) : null}
        {credentialText ? (
          <span data-state={connection.missingCredential ? "missing" : undefined}>
            {credentialText}
          </span>
        ) : null}
        {connection.missingCredential ? (
          <span data-state="missing">{msg.credentialMissing}</span>
        ) : null}
        <span>
          {formatMessage(msg.timeoutSeconds, { seconds: formatSeconds(connection.timeoutMs) })}
        </span>
        {connection.headerCount > 0 ? (
          <span>{formatMessage(msg.headersCount, { count: connection.headerCount })}</span>
        ) : null}
        <span>{connection.referenced ? msg.referenced : msg.unreferenced}</span>
      </div>
      <small className="ek-editor-react__ds-connection-usage">
        {boundObjectLabel(msg, connection.bindingCount)} ·{" "}
        {pipeBindingsLabel(msg, connection.pipeBindingCount)}
      </small>
      {usage && usage.nodeNames.length > 0 ? (
        <small className="ek-editor-react__ds-connection-usage">
          {formatMessage(msg.appliedTo, { names: usage.nodeNames.join(", ") })}
        </small>
      ) : null}
      {usage?.links.map((link) => (
        <button
          type="button"
          className="text-left break-all underline"
          key={JSON.stringify([link.nodeId, link.slot, link.fields])}
          onClick={() => controller.actions.setSelectedNodeIds([link.nodeId])}
        >
          {[link.nodeName, link.nodeId, msg[link.slot], link.deviceId, link.fields]
            .filter(Boolean)
            .join(" · ")}
        </button>
      ))}
      <div className="ek-editor-react__ds-connection-actions">
        <button
          ref={editButtonRef}
          type="button"
          className="ek-editor-react__button"
          aria-label={formatMessage(msg.editAria, { name: connection.name })}
          onClick={onEdit}
        >
          {msg.edit}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          aria-label={formatMessage(msg.duplicateAria, { name: connection.name })}
          onClick={onDuplicate}
        >
          {msg.duplicate}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          aria-label={formatMessage(msg.deleteAria, { name: connection.name })}
          title={connection.referenced ? referencedReason : undefined}
          disabled={connection.referenced}
          onClick={onDelete}
        >
          {msg.delete}
        </button>
      </div>
      {connection.referenced ? (
        <small className="ek-editor-react__helper-text">{referencedReason}</small>
      ) : null}
      <div className="ek-editor-react__ds-connection-actions">
        {DATA_DEVICE_ENDPOINT_KINDS.map((kind) => (
          <button
            key={kind}
            ref={(element) => requestButtonRef(element, kind)}
            type="button"
            className="ek-editor-react__button"
            data-configured={configuredEndpoints[kind] ? "true" : "false"}
            aria-label={formatMessage(
              kind === "deviceList" ? msg.endpointDeviceListAria : msg.endpointDeviceRealtimeAria,
              { name: connection.name },
            )}
            onClick={() => onConfigureEndpoint(kind)}
          >
            {kind === "deviceList" ? msg.endpointDeviceList : msg.endpointDeviceRealtime}
          </button>
        ))}
      </div>
    </li>
  );
}

function DataSourcesSession({ service, messages: msg, onModalOpenChange }: DataSourcesPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<DataFormState | null>(null);
  const [requestEditor, setRequestEditor] = useState<{
    connectionId: string;
    endpointKind: DataDeviceEndpointKind;
  } | null>(null);
  const requestConnectionId = requestEditor?.connectionId ?? null;
  const [problems, setProblems] = useState<DataConnectionProblem[]>([]);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [requestDirty, setRequestDirty] = useState(false);
  const pendingCloseRef = useRef<(() => void) | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const baseUrlRef = useRef<HTMLInputElement>(null);
  const authRef = useRef<HTMLSelectElement>(null);
  const credentialRef = useRef<HTMLSelectElement>(null);
  const timeoutRef = useRef<HTMLInputElement>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const editButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const requestButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const credentialsRef = useRef<readonly DataCredentialDescriptor[]>(EMPTY_CREDENTIALS);
  const subscribeService = useCallback(
    (onStoreChange: () => void) => (service ? service.subscribe(onStoreChange) : () => {}),
    [service],
  );
  const getCredentialsSnapshot = useCallback((): readonly DataCredentialDescriptor[] => {
    const next = service?.getCredentials() ?? EMPTY_CREDENTIALS;
    const prev = credentialsRef.current;
    if (
      prev === next ||
      (prev.length === next.length &&
        prev.every(
          (item, index) =>
            item.ref === next[index]?.ref &&
            item.label === next[index]?.label &&
            item.available === next[index]?.available,
        ))
    ) {
      return prev;
    }
    credentialsRef.current = next;
    return next;
  }, [service]);
  const credentials = useSyncExternalStore(
    subscribeService,
    getCredentialsSnapshot,
    getCredentialsSnapshot,
  );
  const model = useMemo(
    () => buildDataSourcesWorkspaceModel(snapshot.document, { credentials }),
    [snapshot.document, credentials],
  );
  const visibleConnections = useMemo(
    () => filterDataConnectionItems(model.connections, { query }),
    [model.connections, query],
  );
  const usage = useMemo(
    () =>
      new Map(
        visibleConnections.map((connection) => {
          const references = connectionUsage(snapshot.document, connection.id);
          return [connection.id, references] as const;
        }),
      ),
    [snapshot.document, visibleConnections],
  );

  const dialogOpen = Boolean(form || requestConnectionId);
  const onModalOpenChangeRef = useRef(onModalOpenChange);
  onModalOpenChangeRef.current = onModalOpenChange;

  useEffect(() => {
    onModalOpenChangeRef.current?.(dialogOpen);
  }, [dialogOpen]);

  useEffect(
    () => () => {
      onModalOpenChangeRef.current?.(false);
    },
    [],
  );

  useEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.kind === "connection") {
      editButtonRefs.current.get(focusTarget.connectionId)?.focus();
    } else if (focusTarget.kind === "request") {
      requestButtonRefs.current
        .get(`${focusTarget.connectionId}:${focusTarget.endpointKind}`)
        ?.focus();
    } else {
      newButtonRef.current?.focus();
    }
    setFocusTarget(null);
  }, [focusTarget]);

  useEffect(() => {
    const first = problems[0];
    if (!first) return;
    switch (first.field) {
      case "baseUrl":
        baseUrlRef.current?.focus();
        break;
      case "auth":
        if (first.code === "credential-required" && credentialRef.current) {
          credentialRef.current.focus();
        } else {
          authRef.current?.focus();
        }
        break;
      case "timeoutMs":
        timeoutRef.current?.focus();
        break;
      default:
        nameRef.current?.focus();
        break;
    }
  }, [problems]);

  const editingConnectionId = form?.mode.kind === "edit" ? form.mode.connectionId : null;
  useEffect(() => {
    if (
      editingConnectionId &&
      !Object.prototype.hasOwnProperty.call(
        snapshot.document.dataSources.connections,
        editingConnectionId,
      )
    ) {
      pendingCloseRef.current = null;
      setForm(null);
      setProblems([]);
      setDiscardOpen(false);
      setFocusTarget({ kind: "new" });
    }
  }, [snapshot.document.dataSources.connections, editingConnectionId]);

  useEffect(() => {
    if (
      requestConnectionId &&
      !Object.prototype.hasOwnProperty.call(
        snapshot.document.dataSources.connections,
        requestConnectionId,
      )
    ) {
      setRequestEditor(null);
      setDiscardOpen(false);
      setRequestDirty(false);
      setFocusTarget({ kind: "new" });
    }
  }, [snapshot.document.dataSources.connections, requestConnectionId]);

  function openCreate(): void {
    setRequestEditor(null);
    setProblems([]);
    setStatusText(null);
    const next: DataFormState = {
      mode: { kind: "create" },
      name: "",
      baseUrl: "",
      authKind: "none",
      credentialRef: "",
      apiKeyHeader: DEFAULT_API_KEY_HEADER_NAME,
      timeoutSeconds: formatSeconds(DEFAULT_DATA_CONNECTION_TIMEOUT_MS),
      headers: [],
      baseline: "",
    };
    setForm({ ...next, baseline: serializeDataFormDraft(next) });
  }

  function openEdit(connection: DataConnectionListItem): void {
    const stored = Object.prototype.hasOwnProperty.call(
      snapshot.document.dataSources.connections,
      connection.id,
    )
      ? snapshot.document.dataSources.connections[connection.id]
      : undefined;
    if (!stored) {
      setStatusText(msg.connectionProblems["connection-not-found"]);
      return;
    }
    setRequestEditor(null);
    setProblems([]);
    setStatusText(null);
    const next: DataFormState = {
      mode: { kind: "edit", connectionId: connection.id },
      name: stored.name,
      baseUrl: stored.baseUrl,
      authKind: stored.auth.kind,
      credentialRef: stored.auth.kind === "none" ? "" : stored.auth.credentialRef,
      apiKeyHeader:
        stored.auth.kind === "api-key" ? stored.auth.headerName : DEFAULT_API_KEY_HEADER_NAME,
      timeoutSeconds: formatSeconds(stored.timeoutMs),
      headers: Object.entries(stored.headers).map(([name, value]) =>
        createDataFormHeader(name, value),
      ),
      baseline: "",
    };
    setForm({ ...next, baseline: serializeDataFormDraft(next) });
  }

  function closeForm(): void {
    const editing = form?.mode.kind === "edit" ? form.mode.connectionId : null;
    pendingCloseRef.current = null;
    setDiscardOpen(false);
    setForm(null);
    setProblems([]);
    setStatusText(null);
    setFocusTarget(editing ? { kind: "connection", connectionId: editing } : { kind: "new" });
  }

  function openRequest(
    connection: DataConnectionListItem,
    endpointKind: DataDeviceEndpointKind,
  ): void {
    setForm(null);
    setProblems([]);
    setStatusText(null);
    setRequestDirty(false);
    setRequestEditor({ connectionId: connection.id, endpointKind });
  }

  function closeRequest(): void {
    const closing = requestEditor;
    pendingCloseRef.current = null;
    setDiscardOpen(false);
    setRequestDirty(false);
    setRequestEditor(null);
    if (closing) {
      setFocusTarget({
        kind: "request",
        connectionId: closing.connectionId,
        endpointKind: closing.endpointKind,
      });
    }
  }

  function requestClose(action: () => void): void {
    const dirty = form ? isDataFormDirty(form) : requestConnectionId ? requestDirty : false;
    if (dirty) {
      pendingCloseRef.current = action;
      setDiscardOpen(true);
      return;
    }
    action();
  }

  function keepEditing(): void {
    pendingCloseRef.current = null;
    setDiscardOpen(false);
  }

  function discardChanges(): void {
    const action = pendingCloseRef.current;
    pendingCloseRef.current = null;
    setDiscardOpen(false);
    action?.();
  }

  function saveForm(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!form) return;
    const timeoutSeconds = Number(form.timeoutSeconds);
    const draft: DataConnectionDraft = {
      name: form.name,
      baseUrl: form.baseUrl,
      auth:
        form.authKind === "bearer"
          ? { kind: "bearer", credentialRef: form.credentialRef }
          : form.authKind === "api-key"
            ? { kind: "api-key", credentialRef: form.credentialRef, headerName: form.apiKeyHeader }
            : { kind: "none" },
      headers: dataFormToHeaders(form.headers),
      timeoutMs: Number.isFinite(timeoutSeconds) ? Math.round(timeoutSeconds * 1000) : Number.NaN,
    };
    const duplicateHeaderProblems = findDuplicateDataFormHeaderProblems(form.headers);
    const built = buildSaveDataConnectionCommand(snapshot.document, draft, {
      connectionId: form.mode.kind === "edit" ? form.mode.connectionId : null,
    });
    const combinedProblems = [...(built.ok ? [] : built.problems), ...duplicateHeaderProblems];
    if (combinedProblems.length > 0) {
      setProblems(combinedProblems);
      return;
    }

    let createdId: string | undefined;
    if (form.mode.kind === "create") {
      const dispatched = controller.actions.createDataConnection({ connection: draft });
      if (dispatched.status === "failed") {
        setProblems([{ field: "connection", code: "command-failed", message: dispatched.message }]);
        return;
      }
      createdId = dispatched.status === "changed" ? dispatched.output?.connectionId : undefined;
    } else {
      const dispatched = controller.actions.updateDataConnection({
        connectionId: form.mode.connectionId,
        connection: draft,
      });
      if (dispatched.status === "failed") {
        setProblems([{ field: "connection", code: "command-failed", message: dispatched.message }]);
        return;
      }
      createdId = form.mode.connectionId;
    }

    setForm(null);
    setProblems([]);
    pendingCloseRef.current = null;
    setDiscardOpen(false);
    setStatusText(form.mode.kind === "create" ? msg.statusSaved : msg.statusUpdated);
    setFocusTarget(createdId ? { kind: "connection", connectionId: createdId } : { kind: "new" });
  }

  function duplicateConnection(connection: DataConnectionListItem): void {
    const desiredName = createUniqueDataConnectionName(
      Object.values(snapshot.document.dataSources.connections).map((item) => item.name),
      formatMessage(msg.copySuffix, { name: connection.name }),
    );
    const built = buildDuplicateDataConnectionCommand(snapshot.document, connection.id, {
      name: desiredName,
    });
    if (!built.ok) {
      const problem = built.problems[0];
      if (problem) setStatusText(formatDataConnectionProblem(msg, problem));
      return;
    }

    const dispatched = controller.actions.duplicateDataConnection({
      connectionId: connection.id,
      name: desiredName,
    });
    if (dispatched.status === "failed") {
      setStatusText(
        formatMessage(msg.connectionProblems["command-failed"], { detail: dispatched.message }),
      );
      return;
    }

    const createdId = dispatched.status === "changed" ? dispatched.output?.connectionId : undefined;
    setForm(null);
    setProblems([]);
    setStatusText(formatMessage(msg.statusDuplicated, { name: desiredName }));
    setFocusTarget(createdId ? { kind: "connection", connectionId: createdId } : { kind: "new" });
  }

  function deleteConnection(connection: DataConnectionListItem): void {
    const built = buildDeleteDataConnectionCommand(snapshot.document, connection.id);
    if (!built.ok) {
      const problem = built.problems[0];
      if (problem) setStatusText(formatDataConnectionProblem(msg, problem));
      return;
    }

    const remaining = Object.keys(snapshot.document.dataSources.connections).filter(
      (id) => id !== connection.id,
    );
    const dispatched = controller.actions.deleteDataConnection({ connectionId: connection.id });
    if (dispatched.status === "failed") {
      setStatusText(
        formatMessage(msg.connectionProblems["command-failed"], { detail: dispatched.message }),
      );
      return;
    }

    setForm(null);
    setProblems([]);
    setStatusText(msg.statusDeleted);
    setFocusTarget(
      remaining[0] ? { kind: "connection", connectionId: remaining[0] } : { kind: "new" },
    );
    if (requestConnectionId === connection.id) {
      setRequestEditor(null);
    }
  }

  return (
    <div className="ek-editor-react__ds-panel">
      <div className="ek-editor-react__ds-section-header">
        <h2>{msg.panelLabel}</h2>
        <span>
          {formatMessage(msg.panelCount, {
            visibleCount: visibleConnections.length,
            totalCount: model.totalCount,
          })}
        </span>
      </div>

      <button
        ref={newButtonRef}
        type="button"
        className="ek-editor-react__button ek-editor-react__button--primary"
        inert={dialogOpen || undefined}
        onClick={() => requestClose(openCreate)}
      >
        {msg.newConnection}
      </button>

      <label className="ek-editor-react__field">
        <span className="ek-editor-react__field-label">{msg.searchLabel}</span>
        <input
          type="search"
          className="ek-editor-react__input"
          aria-label={msg.searchLabel}
          placeholder={msg.searchPlaceholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          inert={dialogOpen || undefined}
        />
      </label>

      {form ? (
        <DataConnectionForm
          key={form.mode.kind === "edit" ? form.mode.connectionId : "create"}
          form={form}
          credentials={credentials}
          problems={problems}
          nameRef={nameRef}
          baseUrlRef={baseUrlRef}
          authRef={authRef}
          credentialRef={credentialRef}
          timeoutRef={timeoutRef}
          discardOpen={discardOpen}
          messages={msg}
          onChange={(patch) => setForm((current) => (current ? { ...current, ...patch } : current))}
          onSubmit={saveForm}
          onCancel={() => requestClose(closeForm)}
          onKeepEditing={keepEditing}
          onDiscard={discardChanges}
        />
      ) : requestEditor ? (
        <DataQueryTester
          key={`${requestEditor.connectionId}:${requestEditor.endpointKind}`}
          service={service}
          connectionId={requestEditor.connectionId}
          endpointKind={requestEditor.endpointKind}
          messages={msg}
          onRequestClose={() => requestClose(closeRequest)}
          onClose={closeRequest}
          discardRequested={discardOpen}
          onKeepEditing={keepEditing}
          onDraftChange={setRequestDirty}
        />
      ) : null}

      {statusText ? (
        <p className="ek-editor-react__ds-status" role="status">
          {statusText}
        </p>
      ) : null}

      {model.empty ? (
        <div className="ek-editor-react__ds-empty">
          <strong>{msg.emptyTitle}</strong>
          <p>{msg.emptyDescription}</p>
        </div>
      ) : visibleConnections.length === 0 ? (
        <p className="ek-editor-react__ds-empty" role="status">
          {msg.noMatches}
        </p>
      ) : (
        <ul
          className="ek-editor-react__ds-connection-list"
          aria-label={msg.listLabel}
          inert={dialogOpen || undefined}
        >
          {visibleConnections.map((connection) => {
            const stored = snapshot.document.dataSources.connections[connection.id];
            return (
              <ConnectionRow
                key={connection.id}
                connection={connection}
                usage={usage.get(connection.id)}
                configuredEndpoints={{
                  deviceList: Boolean(stored?.deviceEndpoints?.deviceList),
                  deviceRealtime: Boolean(stored?.deviceEndpoints?.deviceRealtime),
                }}
                messages={msg}
                editButtonRef={(element) => {
                  if (element) editButtonRefs.current.set(connection.id, element);
                  else editButtonRefs.current.delete(connection.id);
                }}
                requestButtonRef={(element, kind) => {
                  const key = `${connection.id}:${kind}`;
                  if (element) requestButtonRefs.current.set(key, element);
                  else requestButtonRefs.current.delete(key);
                }}
                onEdit={() => requestClose(() => openEdit(connection))}
                onConfigureEndpoint={(kind) => requestClose(() => openRequest(connection, kind))}
                onDuplicate={() => requestClose(() => duplicateConnection(connection))}
                onDelete={() => requestClose(() => deleteConnection(connection))}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function DataSourcesPanel(props: DataSourcesPanelProps) {
  const controller = useEditorController();
  const [session, setSession] = useState<{ controller: EditorController; key: number }>({
    controller,
    key: 0,
  });
  if (session.controller !== controller) {
    setSession({ controller, key: session.key + 1 });
    return null;
  }
  return <DataSourcesSession key={session.key} {...props} />;
}
