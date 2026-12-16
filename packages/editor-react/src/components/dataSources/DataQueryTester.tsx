import {
  DATA_DEVICE_RUNNING_STATUS_KEY,
  buildDataQueryRequest,
  buildSaveDataDeviceEndpointCommand,
  collectQueryOverrides,
  createQueryParameterForm,
  queryParameterFormsFromDrafts,
  toQueryParameterDrafts,
  type BindingValues,
  type DataDeviceEndpointKind,
  type DataDeviceRealtimeItem,
  type DataParameterLocationInput,
  type DataParameterType,
  type DataParameterValue,
  type DataQueryMethod,
  type DataQueryRunState,
  type DataServiceState,
  type EditorDataService,
  type QueryParameterForm,
} from "@ek-aiot/2d-editor-core";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";

import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import {
  formatDataQueryProblem,
  formatDataQueryRunStatus,
  formatMessage,
  formatParameterTypeLabel,
  type DataSourcesMessages,
} from "../../i18n/messages";
import { DataModalDialog } from "./DataModalDialog";

export type DataQueryTesterProps = {
  readonly service: EditorDataService | null;
  readonly connectionId: string;
  readonly endpointKind: DataDeviceEndpointKind;
  readonly messages: DataSourcesMessages;
  readonly onRequestClose: () => void;
  readonly onClose: () => void;
  readonly discardRequested: boolean;
  readonly onKeepEditing: () => void;
  readonly onDraftChange: (dirty: boolean) => void;
  readonly onObservedValues?: ((values: BindingValues) => void) | null;
};

const EMPTY_SERVICE_STATE: DataServiceState = Object.freeze({
  executorAvailable: false,
  configRevision: 0,
  run: null,
});

interface TesterDraft {
  method: DataQueryMethod;
  readOnly: boolean;
  path: string;
  parameters: QueryParameterForm[];
}

function extractObservedValuesFromRealtimeJson(json: unknown): BindingValues {
  if (!Array.isArray(json)) return {};
  const values: BindingValues = {};
  for (const item of json) {
    if (!item || typeof item !== "object") continue;
    const record = item as Partial<DataDeviceRealtimeItem>;
    if (typeof record.deviceId !== "string" || !record.deviceId) continue;
    if (typeof record.runningStatus === "number") {
      values[`${record.deviceId}:${DATA_DEVICE_RUNNING_STATUS_KEY}`] = record.runningStatus;
    }
    if (Array.isArray(record.data)) {
      for (const field of record.data) {
        if (!field || typeof field !== "object" || typeof field.key !== "string" || !field.key) {
          continue;
        }
        if (field.key === DATA_DEVICE_RUNNING_STATUS_KEY) continue;
        values[`${record.deviceId}:${field.key}`] = field.value ?? null;
      }
    }
  }
  return values;
}

function DataParameterValueInput({
  id,
  type,
  value,
  disabled,
  label,
  trueLabel,
  falseLabel,
  onChange,
}: {
  id: string;
  type: DataParameterType;
  value: string;
  disabled: boolean;
  label: string;
  trueLabel: string;
  falseLabel: string;
  onChange: (value: string) => void;
}) {
  if (type === "boolean") {
    return (
      <select
        id={id}
        className="ek-editor-react__select"
        aria-label={label}
        value={value === "true" ? "true" : "false"}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="true">{trueLabel}</option>
        <option value="false">{falseLabel}</option>
      </select>
    );
  }
  return (
    <input
      id={id}
      className="ek-editor-react__input"
      type={type === "number" ? "number" : "text"}
      step={type === "number" ? "any" : undefined}
      inputMode={type === "number" ? "decimal" : undefined}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function DataFieldProblems({ id, messages }: { id: string; messages: readonly string[] }) {
  if (messages.length === 0) return null;
  return (
    <ul id={id} className="ek-editor-react__ds-request-problems" role="alert">
      {[...new Set(messages)].map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  );
}

function TesterSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="ek-editor-react__ds-request-section" role="group" aria-label={label}>
      <h4>{label}</h4>
      {children}
    </section>
  );
}

function formatRecord(values: Readonly<Record<string, DataParameterValue | string>>): string {
  return JSON.stringify(values, null, 2);
}

function RequestSummary({
  run,
  messages: msg,
}: {
  run: DataQueryRunState;
  messages: DataSourcesMessages;
}) {
  if (!run.request) return null;
  const request = run.request;
  return (
    <section className="ek-editor-react__ds-request-summary" aria-label={msg.requestSummary}>
      <h4>{msg.requestSummary}</h4>
      <dl className="ek-editor-react__ds-dl">
        <div>
          <dt>{msg.summaryMethod}</dt>
          <dd>{request.method}</dd>
        </div>
        <div>
          <dt>{msg.summaryUrl}</dt>
          <dd>
            <code>{request.url}</code>
          </dd>
        </div>
        <div>
          <dt>{msg.summaryTimeout}</dt>
          <dd>{formatMessage(msg.summaryTimeoutValue, { milliseconds: request.timeoutMs })}</dd>
        </div>
        <div>
          <dt>{msg.summaryCredential}</dt>
          <dd>{request.credentialRef ?? msg.summaryNone}</dd>
        </div>
        <div>
          <dt>{msg.summaryHeaders}</dt>
          <dd>
            {Object.keys(request.headers).length > 0 ? (
              <pre className="ek-editor-react__ds-payload">{formatRecord(request.headers)}</pre>
            ) : (
              msg.summaryNone
            )}
          </dd>
        </div>
        <div>
          <dt>{msg.summaryParameters}</dt>
          <dd>
            {Object.keys(request.parameters).length > 0 ? (
              <pre className="ek-editor-react__ds-payload">{formatRecord(request.parameters)}</pre>
            ) : (
              msg.summaryNone
            )}
          </dd>
        </div>
        {request.body !== null ? (
          <div>
            <dt>{msg.summaryBody}</dt>
            <dd>
              <pre className="ek-editor-react__ds-payload" aria-label={msg.summaryBody}>
                {JSON.stringify(request.body, null, 2)}
              </pre>
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

function ResponseDetails({
  run,
  messages: msg,
}: {
  run: DataQueryRunState;
  messages: DataSourcesMessages;
}) {
  if (!run.response) return null;
  const response = run.response;
  return (
    <section className="ek-editor-react__ds-request-response" aria-label={msg.responseTitle}>
      <h4>{msg.responseTitle}</h4>
      <dl className="ek-editor-react__ds-dl">
        <div>
          <dt>{msg.responseStatus}</dt>
          <dd>{response.status}</dd>
        </div>
        <div>
          <dt>{msg.responseContentType}</dt>
          <dd>{response.contentType ?? msg.summaryNone}</dd>
        </div>
      </dl>
      {response.bodyKind === "empty" ? (
        <p className="ek-editor-react__helper-text">{msg.responseEmpty}</p>
      ) : (
        <>
          <h5>{msg.responseRaw}</h5>
          <pre className="ek-editor-react__ds-payload" aria-label={msg.responseRawLabel}>
            {response.bodyText}
          </pre>
        </>
      )}
      {response.bodyKind === "json" ? (
        <>
          <h5>{msg.responseJson}</h5>
          <pre className="ek-editor-react__ds-payload" aria-label={msg.responseJsonLabel}>
            {JSON.stringify(response.json, null, 2)}
          </pre>
        </>
      ) : null}
    </section>
  );
}

function RequestRunResult({
  run,
  messages: msg,
}: {
  run: DataQueryRunState;
  messages: DataSourcesMessages;
}) {
  const problems = run.problems.filter(
    (problem) => problem.field !== "path" && problem.field !== "parameters",
  );
  return (
    <div
      className="ek-editor-react__ds-request-result"
      aria-label={msg.requestResult}
      data-status={run.status}
      data-config-revision={run.configRevision}
    >
      <div className="ek-editor-react__ds-request-result-header">
        <span className="ek-editor-react__ds-status-pill" data-status={run.status}>
          {formatDataQueryRunStatus(msg, run.status)}
        </span>
        {run.elapsedMs !== null ? (
          <small>{formatMessage(msg.responseDurationValue, { milliseconds: run.elapsedMs })}</small>
        ) : null}
        <small data-config-revision={run.configRevision}>
          {formatMessage(msg.requestResultRevision, { revision: run.configRevision })}
        </small>
        <small>{msg.sessionOnly}</small>
        {run.recordCount !== undefined ? (
          <small>{formatMessage(msg.endpointRecordCount, { count: run.recordCount })}</small>
        ) : null}
      </div>
      {problems.length > 0 ? (
        <ul className="ek-editor-react__ds-request-problems" aria-label={msg.requestProblemsTitle}>
          {problems.map((problem, index) => (
            <li key={`${problem.code}-${problem.parameterName ?? ""}-${index}`}>
              {formatDataQueryProblem(msg, problem)}
            </li>
          ))}
        </ul>
      ) : null}
      {run.request ? <RequestSummary run={run} messages={msg} /> : null}
      {run.response ? <ResponseDetails run={run} messages={msg} /> : null}
    </div>
  );
}

export function DataQueryTester({
  service,
  connectionId,
  endpointKind,
  messages: msg,
  onRequestClose,
  onClose,
  discardRequested,
  onKeepEditing,
  onDraftChange,
  onObservedValues,
}: DataQueryTesterProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const subscribe = useCallback(
    (listener: () => void) => service?.subscribe(listener) ?? (() => {}),
    [service],
  );
  const getState = useCallback(() => service?.getState() ?? EMPTY_SERVICE_STATE, [service]);
  const dataState = useSyncExternalStore(subscribe, getState, getState);
  const connection = Object.prototype.hasOwnProperty.call(
    snapshot.document.dataSources.connections,
    connectionId,
  )
    ? snapshot.document.dataSources.connections[connectionId]
    : undefined;

  const [draft, setDraft] = useState<TesterDraft>(() => {
    const endpoint = connection?.deviceEndpoints?.[endpointKind];
    return {
      method: endpoint?.method ?? "GET",
      readOnly: endpoint?.readOnly ?? true,
      path: endpoint?.path ?? "",
      parameters: queryParameterFormsFromDrafts(endpoint?.parameters ?? []),
    };
  });
  const baseline = useRef(JSON.stringify(draft));
  const [saveResult, setSaveResult] = useState<{ ok: boolean; message: string } | null>(null);
  const pathRef = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    service?.invalidateQueryRuns();
    return () => {
      mountedRef.current = false;
      service?.invalidateQueryRuns();
    };
  }, [service, connectionId]);

  if (!connection) {
    return null;
  }

  const overrides = collectQueryOverrides(draft.parameters);
  const request = {
    connectionId,
    method: draft.method,
    readOnly: draft.readOnly,
    path: draft.path,
    parameters: toQueryParameterDrafts(draft.parameters),
  };
  const preview = buildDataQueryRequest(snapshot.document, request, { overrides });
  const run = dataState.run?.connectionId === connectionId ? dataState.run : null;
  const running = run?.status === "running";
  const pathErrors =
    run?.problems
      .filter((problem) => problem.field === "path")
      .map((problem) => formatDataQueryProblem(msg, problem)) ?? [];
  const parameterErrors =
    run?.problems
      .filter((problem) => problem.field === "parameters")
      .map((problem) => formatDataQueryProblem(msg, problem)) ?? [];

  function updateDraft(patch: Partial<TesterDraft>): void {
    service?.invalidateQueryRuns();
    const next = { ...draft, ...patch };
    setDraft(next);
    setSaveResult(null);
    onDraftChange(JSON.stringify(next) !== baseline.current);
  }

  function addParameter(): void {
    updateDraft({ parameters: [...draft.parameters, createQueryParameterForm()] });
  }

  function updateParameter(id: string, patch: Partial<QueryParameterForm>): void {
    updateDraft({
      parameters: draft.parameters.map((parameter) =>
        parameter.id === id ? { ...parameter, ...patch } : parameter,
      ),
    });
  }

  function removeParameter(id: string): void {
    updateDraft({ parameters: draft.parameters.filter((parameter) => parameter.id !== id) });
  }

  function changeParameterType(id: string, type: DataParameterType): void {
    const initialText = type === "boolean" ? "false" : "";
    updateParameter(id, { type, defaultText: initialText, overrideText: initialText });
  }

  function updateMethod(next: DataQueryMethod): void {
    updateDraft({
      method: next,
      readOnly: next === "GET",
      parameters:
        next === "GET"
          ? draft.parameters.map((parameter) =>
              parameter.location === "body" ? { ...parameter, location: "auto" } : parameter,
            )
          : draft.parameters,
    });
  }

  function updateLocation(id: string, location: DataParameterLocationInput): void {
    updateParameter(id, { location });
  }

  function runRequest(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!service || running) return;
    if (!preview.ok && preview.problems[0]?.field === "path") {
      pathRef.current?.focus();
    }
    service.invalidateQueryRuns();
    const handle = service.executeQueryDraft(request, { overrides, deviceEndpoint: endpointKind });
    void handle.result.then((result) => {
      if (!mountedRef.current || endpointKind !== "deviceRealtime") return;
      if (result.status !== "success" || result.response?.bodyKind !== "json") return;
      const observed = extractObservedValuesFromRealtimeJson(result.response.json);
      if (Object.keys(observed).length > 0) {
        onObservedValues?.(observed);
      }
    });
  }

  function saveEndpoint(): void {
    const built = buildSaveDataDeviceEndpointCommand(
      snapshot.document,
      connectionId,
      endpointKind,
      request,
    );
    if (!built.ok) {
      setSaveResult({
        ok: false,
        message: formatMessage(msg.connectionProblems["endpoint-invalid"], {
          detail: built.problems[0]?.message ?? "",
        }),
      });
      return;
    }
    const result = controller.actions.saveDataDeviceEndpoint({
      connectionId,
      kind: endpointKind,
      request: {
        method: request.method,
        readOnly: request.readOnly,
        path: request.path,
        parameters: request.parameters,
      },
    });
    if (result.status === "failed") {
      setSaveResult({
        ok: false,
        message: formatMessage(msg.connectionProblems["command-failed"], {
          detail: result.message,
        }),
      });
      return;
    }
    baseline.current = JSON.stringify(draft);
    onDraftChange(false);
    setSaveResult({ ok: true, message: msg.endpointSaved });
  }

  function cancelRequest(): void {
    if (run && service) {
      service.cancelQueryRun(run.id);
    }
  }

  const endpointLabel =
    endpointKind === "deviceList" ? msg.endpointDeviceList : msg.endpointDeviceRealtime;
  const endpointTitle = formatMessage(
    endpointKind === "deviceList" ? msg.endpointDeviceListAria : msg.endpointDeviceRealtimeAria,
    { name: connection.name },
  );

  return (
    <DataModalDialog
      onDismiss={onRequestClose}
      label={endpointLabel}
      title={endpointTitle}
      className="ek-editor-react__ds-request-dialog"
      headerActions={
        <button
          type="button"
          data-dialog-dismiss=""
          className="ek-editor-react__button"
          onClick={onRequestClose}
        >
          {msg.requestClose}
        </button>
      }
      initialFocus={pathRef}
      discard={
        discardRequested
          ? {
              title: msg.discardTitle,
              description: msg.requestDiscardDescription,
              keepLabel: msg.discardKeep,
              discardLabel: msg.discardConfirm,
              onKeepEditing,
              onDiscard: onClose,
            }
          : undefined
      }
    >
      <div className="ek-editor-react__ds-dialog-content">
        <TesterSection label={msg.requestConnectionSection}>
          <p className="ek-editor-react__ds-request-connection">{connection.baseUrl}</p>
        </TesterSection>

        {!service ? (
          <p className="ek-editor-react__ds-warning-banner" role="alert">
            {msg.requestUnavailable}
          </p>
        ) : !dataState.executorAvailable ? (
          <p className="ek-editor-react__ds-warning-banner" role="status">
            {msg.requestExecutorMissing}
          </p>
        ) : null}

        <TesterSection label={msg.requestSection}>
          <form
            className="ek-editor-react__ds-request-form"
            aria-label={msg.requestLabel}
            onSubmit={runRequest}
            noValidate
          >
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{msg.requestMethod}</span>
              <select
                className="ek-editor-react__select"
                aria-label={msg.requestMethod}
                value={draft.method}
                onChange={(event) => updateMethod(event.target.value as DataQueryMethod)}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </select>
            </label>

            {draft.method === "POST" ? (
              <>
                <label className="ek-editor-react__ds-check">
                  <input
                    type="checkbox"
                    aria-label={msg.requestReadOnlyConfirm}
                    checked={draft.readOnly}
                    onChange={(event) => updateDraft({ readOnly: event.target.checked })}
                  />
                  <span>{msg.requestReadOnlyConfirm}</span>
                </label>
                <p className="ek-editor-react__helper-text">{msg.requestPostManualHint}</p>
              </>
            ) : null}

            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{msg.requestPath}</span>
              <input
                ref={pathRef}
                type="text"
                className="ek-editor-react__input"
                aria-label={msg.requestPath}
                aria-invalid={pathErrors.length > 0}
                aria-describedby={pathErrors.length > 0 ? `${problemId}-path` : undefined}
                placeholder={msg.requestPathPlaceholder}
                value={draft.path}
                onChange={(event) => updateDraft({ path: event.target.value })}
              />
            </label>
            <DataFieldProblems id={`${problemId}-path`} messages={pathErrors} />

            <div className="ek-editor-react__ds-request-preview">
              <span className="ek-editor-react__field-label">{msg.requestPreview}</span>
              {preview.ok ? (
                <>
                  <div className="ek-editor-react__ds-preview-line">
                    <span
                      className="ek-editor-react__ds-method-badge"
                      data-method={preview.summary.method}
                    >
                      {preview.summary.method}
                    </span>
                    <code className="ek-editor-react__ds-preview-url">{preview.summary.url}</code>
                  </div>
                  {preview.summary.body !== null ? (
                    <pre
                      className="ek-editor-react__ds-payload"
                      aria-label={msg.requestBodyPreview}
                    >
                      {JSON.stringify(preview.summary.body, null, 2)}
                    </pre>
                  ) : null}
                </>
              ) : (
                <small className="ek-editor-react__helper-text">{msg.requestPreviewPending}</small>
              )}
            </div>

            <fieldset
              className="ek-editor-react__ds-parameters"
              aria-describedby={parameterErrors.length > 0 ? `${problemId}-parameters` : undefined}
            >
              <legend>{msg.requestParameters}</legend>
              <DataFieldProblems id={`${problemId}-parameters`} messages={parameterErrors} />
              {draft.parameters.length === 0 ? (
                <small className="ek-editor-react__helper-text">{msg.requestParametersEmpty}</small>
              ) : null}
              {draft.parameters.map((parameter, index) => {
                const row = index + 1;
                return (
                  <div
                    key={parameter.id}
                    className="ek-editor-react__ds-parameter-row"
                    role="group"
                    aria-label={formatMessage(msg.requestParameterGroup, { index: row })}
                  >
                    <label className="ek-editor-react__field">
                      <span className="ek-editor-react__field-label">
                        {formatMessage(msg.requestParameterName, { index: row })}
                      </span>
                      <input
                        type="text"
                        className="ek-editor-react__input"
                        aria-label={formatMessage(msg.requestParameterName, { index: row })}
                        value={parameter.name}
                        onChange={(event) =>
                          updateParameter(parameter.id, { name: event.target.value })
                        }
                      />
                    </label>
                    <label className="ek-editor-react__field">
                      <span className="ek-editor-react__field-label">
                        {formatMessage(msg.requestParameterType, { index: row })}
                      </span>
                      <select
                        className="ek-editor-react__select"
                        aria-label={formatMessage(msg.requestParameterType, { index: row })}
                        value={parameter.type}
                        onChange={(event) =>
                          changeParameterType(parameter.id, event.target.value as DataParameterType)
                        }
                      >
                        {(["string", "number", "boolean"] as const).map((type) => (
                          <option key={type} value={type}>
                            {formatParameterTypeLabel(msg, type)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="ek-editor-react__field">
                      <span className="ek-editor-react__field-label">
                        {formatMessage(msg.requestParameterLocation, { index: row })}
                      </span>
                      <select
                        className="ek-editor-react__select"
                        aria-label={formatMessage(msg.requestParameterLocation, { index: row })}
                        value={parameter.location}
                        onChange={(event) =>
                          updateLocation(
                            parameter.id,
                            event.target.value as DataParameterLocationInput,
                          )
                        }
                      >
                        <option value="auto">{msg.requestLocationAuto}</option>
                        <option value="path">{msg.requestLocationPath}</option>
                        <option value="query">{msg.requestLocationQuery}</option>
                        <option value="body">{msg.requestLocationBody}</option>
                      </select>
                    </label>
                    <div className="ek-editor-react__ds-parameter-value">
                      <label className="ek-editor-react__field">
                        <span className="ek-editor-react__field-label">
                          {msg.requestParameterLabelDefault}
                        </span>
                        <DataParameterValueInput
                          id={`${parameter.id}-default`}
                          type={parameter.type}
                          value={parameter.defaultText}
                          disabled={!parameter.useDefault}
                          label={formatMessage(msg.requestParameterDefault, { index: row })}
                          trueLabel={msg.booleanTrue}
                          falseLabel={msg.booleanFalse}
                          onChange={(value) =>
                            updateParameter(parameter.id, { defaultText: value })
                          }
                        />
                      </label>
                      <label className="ek-editor-react__ds-check">
                        <input
                          type="checkbox"
                          aria-label={formatMessage(msg.requestParameterUseDefault, { index: row })}
                          checked={parameter.useDefault}
                          onChange={(event) =>
                            updateParameter(parameter.id, { useDefault: event.target.checked })
                          }
                        />
                        <span>{formatMessage(msg.requestParameterUseDefault, { index: row })}</span>
                      </label>
                    </div>
                    <div className="ek-editor-react__ds-parameter-value">
                      <label className="ek-editor-react__ds-check">
                        <input
                          type="checkbox"
                          aria-label={formatMessage(msg.requestParameterOverride, { index: row })}
                          checked={parameter.override}
                          onChange={(event) =>
                            updateParameter(parameter.id, {
                              override: event.target.checked,
                              ...(event.target.checked &&
                              parameter.type === "boolean" &&
                              !parameter.overrideText
                                ? { overrideText: "false" }
                                : {}),
                            })
                          }
                        />
                        <span>{msg.requestParameterLabelOverride}</span>
                      </label>
                      {parameter.override ? (
                        <label className="ek-editor-react__field">
                          <span className="ek-editor-react__field-label">
                            {formatMessage(msg.requestParameterTestValue, { index: row })}
                          </span>
                          <DataParameterValueInput
                            id={`${parameter.id}-override`}
                            type={parameter.type}
                            value={parameter.overrideText}
                            disabled={false}
                            label={formatMessage(msg.requestParameterTestValue, { index: row })}
                            trueLabel={msg.booleanTrue}
                            falseLabel={msg.booleanFalse}
                            onChange={(value) =>
                              updateParameter(parameter.id, { overrideText: value })
                            }
                          />
                        </label>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="ek-editor-react__button"
                      aria-label={formatMessage(msg.requestParameterRemove, { index: row })}
                      onClick={() => removeParameter(parameter.id)}
                    >
                      {msg.requestParameterLabelRemove}
                    </button>
                  </div>
                );
              })}
              <div>
                <button type="button" className="ek-editor-react__button" onClick={addParameter}>
                  {msg.requestParametersAdd}
                </button>
              </div>
            </fieldset>

            <div className="ek-editor-react__ds-request-actions">
              <button
                type="button"
                className="ek-editor-react__button ek-editor-react__button--primary"
                onClick={saveEndpoint}
              >
                {msg.endpointSave}
              </button>
              <button
                type="submit"
                className="ek-editor-react__button"
                disabled={!service || running}
              >
                {msg.requestRun}
              </button>
              {running ? (
                <button type="button" className="ek-editor-react__button" onClick={cancelRequest}>
                  {msg.requestCancel}
                </button>
              ) : null}
            </div>
            {saveResult ? (
              <p
                className={
                  saveResult.ok
                    ? "ek-editor-react__status-success"
                    : "ek-editor-react__ds-warning-banner"
                }
                role={saveResult.ok ? "status" : "alert"}
              >
                {saveResult.message}
              </p>
            ) : null}
          </form>
        </TesterSection>

        <TesterSection label={msg.requestResultSection}>
          {running ? (
            <p className="ek-editor-react__helper-text" role="status">
              {msg.requestRunning}
            </p>
          ) : null}
          {run ? <RequestRunResult run={run} messages={msg} /> : null}
          {!running && !run ? (
            <p className="ek-editor-react__helper-text">{msg.requestNoResult}</p>
          ) : null}
        </TesterSection>
      </div>
    </DataModalDialog>
  );
}
