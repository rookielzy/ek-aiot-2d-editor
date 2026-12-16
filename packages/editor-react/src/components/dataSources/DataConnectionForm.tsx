import type {
  DataConnectionAuth,
  DataConnectionProblem,
  DataCredentialDescriptor,
} from "@ek-aiot/2d-editor-core";
import { useId, type FormEvent, type RefObject } from "react";

import {
  formatDataConnectionProblem,
  formatMessage,
  type DataSourcesMessages,
} from "../../i18n/messages";
import { DataModalDialog } from "./DataModalDialog";

export type DataFormMode =
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly connectionId: string };

export type DataFormHeader = {
  readonly id: string;
  readonly name: string;
  readonly value: string;
};

export type DataFormState = {
  readonly mode: DataFormMode;
  readonly name: string;
  readonly baseUrl: string;
  readonly authKind: DataConnectionAuth["kind"];
  readonly credentialRef: string;
  readonly apiKeyHeader: string;
  readonly timeoutSeconds: string;
  readonly headers: readonly DataFormHeader[];
  readonly baseline: string;
};

let nextHeaderId = 0;

export function createDataFormHeader(name = "", value = ""): DataFormHeader {
  nextHeaderId += 1;
  return { id: `ds-header-${nextHeaderId}`, name, value };
}

export function findDuplicateDataFormHeaderProblems(
  headers: readonly DataFormHeader[],
): DataConnectionProblem[] {
  const seen = new Set<string>();
  const reported = new Set<string>();
  const problems: DataConnectionProblem[] = [];
  for (const header of headers) {
    if (!header.name && !header.value) continue;
    if (!header.name) continue;
    if (seen.has(header.name)) {
      if (!reported.has(header.name)) {
        reported.add(header.name);
        problems.push({
          field: "headers",
          code: "headers-invalid",
          message: `Duplicate header "${header.name}".`,
        });
      }
      continue;
    }
    seen.add(header.name);
  }
  return problems;
}

export function dataFormToHeaders(headers: readonly DataFormHeader[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const header of headers) {
    if (!header.name && !header.value) continue;
    Object.defineProperty(result, header.name, {
      value: header.value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return result;
}

export function serializeDataFormDraft(form: Omit<DataFormState, "baseline">): string {
  return JSON.stringify({
    name: form.name,
    baseUrl: form.baseUrl,
    authKind: form.authKind,
    credentialRef: form.credentialRef,
    apiKeyHeader: form.apiKeyHeader,
    timeoutSeconds: form.timeoutSeconds,
    headers: form.headers.map(({ name, value }) => ({ name, value })),
  });
}

export function isDataFormDirty(form: DataFormState): boolean {
  return serializeDataFormDraft(form) !== form.baseline;
}

export type DataConnectionFormProps = {
  readonly form: DataFormState;
  readonly credentials: readonly DataCredentialDescriptor[];
  readonly problems: readonly DataConnectionProblem[];
  readonly nameRef: RefObject<HTMLInputElement | null>;
  readonly baseUrlRef: RefObject<HTMLInputElement | null>;
  readonly authRef: RefObject<HTMLSelectElement | null>;
  readonly credentialRef: RefObject<HTMLSelectElement | null>;
  readonly timeoutRef: RefObject<HTMLInputElement | null>;
  readonly discardOpen: boolean;
  readonly messages: DataSourcesMessages;
  readonly onChange: (patch: Partial<DataFormState>) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly onCancel: () => void;
  readonly onKeepEditing: () => void;
  readonly onDiscard: () => void;
};

export function DataConnectionForm({
  form,
  credentials,
  problems,
  nameRef,
  baseUrlRef,
  authRef,
  credentialRef,
  timeoutRef,
  discardOpen,
  messages: msg,
  onChange,
  onSubmit,
  onCancel,
  onKeepEditing,
  onDiscard,
}: DataConnectionFormProps) {
  const id = useId();
  const selectedCredential = credentials.find(
    (credential) => credential.ref === form.credentialRef,
  );
  const missingCredential = form.credentialRef.length > 0 && !selectedCredential;
  const unavailableCredential = Boolean(selectedCredential && !selectedCredential.available);
  const title = form.mode.kind === "create" ? msg.formNewTitle : msg.formEditTitle;

  const fieldProblems = (field: DataConnectionProblem["field"]) =>
    problems.filter((problem) => problem.field === field);
  const fieldError = (field: DataConnectionProblem["field"]) => {
    const entries = fieldProblems(field);
    return entries.length > 0
      ? entries.map((problem) => formatDataConnectionProblem(msg, problem)).join(" ")
      : null;
  };
  const describedBy = (field: DataConnectionProblem["field"]) =>
    fieldProblems(field).length > 0 ? `${id}-${field}-error` : undefined;
  const summaryProblems = problems.filter(
    (problem) => problem.field === "connection" || problem.field === "headers",
  );

  return (
    <DataModalDialog
      className="ek-editor-react__ds-connection-dialog"
      label={title}
      title={title}
      onDismiss={onCancel}
      initialFocus={nameRef}
      discard={
        discardOpen
          ? {
              title: msg.discardTitle,
              description: msg.discardDescription,
              keepLabel: msg.discardKeep,
              discardLabel: msg.discardConfirm,
              onKeepEditing,
              onDiscard,
            }
          : undefined
      }
    >
      <form className="ek-editor-react__ds-form" aria-label={title} onSubmit={onSubmit} noValidate>
        <div className="ek-editor-react__ds-dialog-content">
          <fieldset className="ek-editor-react__ds-section" aria-label={msg.sectionConnection}>
            <legend>{msg.sectionConnection}</legend>
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{msg.name}</span>
              <input
                ref={nameRef}
                type="text"
                required
                className="ek-editor-react__input"
                aria-label={msg.name}
                aria-required="true"
                aria-invalid={fieldProblems("name").length > 0}
                aria-describedby={describedBy("name")}
                value={form.name}
                onChange={(event) => onChange({ name: event.target.value })}
              />
            </label>
            {fieldError("name") ? (
              <small
                id={`${id}-name-error`}
                className="ek-editor-react__ds-field-error"
                role="alert"
              >
                {fieldError("name")}
              </small>
            ) : null}

            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{msg.baseUrl}</span>
              <input
                ref={baseUrlRef}
                type="text"
                required
                className="ek-editor-react__input"
                aria-label={msg.baseUrl}
                aria-required="true"
                aria-invalid={fieldProblems("baseUrl").length > 0}
                aria-describedby={describedBy("baseUrl")}
                value={form.baseUrl}
                onChange={(event) => onChange({ baseUrl: event.target.value })}
              />
              <small className="ek-editor-react__helper-text">{msg.baseUrlHint}</small>
            </label>
            {fieldError("baseUrl") ? (
              <small
                id={`${id}-baseUrl-error`}
                className="ek-editor-react__ds-field-error"
                role="alert"
              >
                {fieldError("baseUrl")}
              </small>
            ) : null}

            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{msg.timeout}</span>
              <input
                ref={timeoutRef}
                type="number"
                min="0.1"
                step="0.1"
                inputMode="decimal"
                required
                className="ek-editor-react__input"
                aria-label={msg.timeout}
                aria-required="true"
                aria-invalid={fieldProblems("timeoutMs").length > 0}
                aria-describedby={describedBy("timeoutMs")}
                value={form.timeoutSeconds}
                onChange={(event) => onChange({ timeoutSeconds: event.target.value })}
              />
            </label>
            {fieldError("timeoutMs") ? (
              <small
                id={`${id}-timeoutMs-error`}
                className="ek-editor-react__ds-field-error"
                role="alert"
              >
                {fieldError("timeoutMs")}
              </small>
            ) : null}
          </fieldset>

          <fieldset className="ek-editor-react__ds-section" aria-label={msg.sectionAuthentication}>
            <legend>{msg.sectionAuthentication}</legend>
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{msg.auth}</span>
              <select
                ref={authRef}
                className="ek-editor-react__select"
                aria-label={msg.auth}
                aria-invalid={fieldProblems("auth").length > 0}
                aria-describedby={describedBy("auth")}
                value={form.authKind}
                onChange={(event) =>
                  onChange({ authKind: event.target.value as DataConnectionAuth["kind"] })
                }
              >
                <option value="none">{msg.authNone}</option>
                <option value="bearer">{msg.authBearer}</option>
                <option value="api-key">{msg.authApiKey}</option>
              </select>
            </label>

            {form.authKind === "api-key" ? (
              <label className="ek-editor-react__field">
                <span className="ek-editor-react__field-label">{msg.apiKeyHeader}</span>
                <input
                  type="text"
                  className="ek-editor-react__input"
                  aria-label={msg.apiKeyHeader}
                  aria-invalid={fieldProblems("auth").length > 0}
                  aria-describedby={describedBy("auth")}
                  value={form.apiKeyHeader}
                  onChange={(event) => onChange({ apiKeyHeader: event.target.value })}
                />
                <small className="ek-editor-react__helper-text">{msg.apiKeyHeaderHint}</small>
              </label>
            ) : null}

            {form.authKind !== "none" ? (
              <label className="ek-editor-react__field">
                <span className="ek-editor-react__field-label">{msg.credentialLabel}</span>
                <select
                  ref={credentialRef}
                  className="ek-editor-react__select"
                  aria-label={msg.credentialLabel}
                  aria-invalid={fieldProblems("auth").length > 0}
                  aria-describedby={describedBy("auth")}
                  value={form.credentialRef}
                  onChange={(event) => onChange({ credentialRef: event.target.value })}
                >
                  <option value="">{msg.credentialPlaceholder}</option>
                  {credentials.map((credential) => (
                    <option key={credential.ref} value={credential.ref}>
                      {credential.available
                        ? credential.label
                        : formatMessage(msg.credentialUnavailable, { label: credential.label })}
                    </option>
                  ))}
                  {missingCredential ? (
                    <option value={form.credentialRef}>
                      {formatMessage(msg.credentialMissingRef, { ref: form.credentialRef })}
                    </option>
                  ) : null}
                </select>
                {credentials.length === 0 ? (
                  <small className="ek-editor-react__helper-text">{msg.credentialEmpty}</small>
                ) : null}
                {missingCredential ? (
                  <small className="ek-editor-react__ds-warning-text" data-state="missing">
                    {formatMessage(msg.credentialMissingRef, { ref: form.credentialRef })}
                  </small>
                ) : null}
                {unavailableCredential ? (
                  <small className="ek-editor-react__ds-warning-text" data-state="missing">
                    {formatMessage(msg.credentialUnavailable, {
                      label: selectedCredential?.label ?? "",
                    })}
                  </small>
                ) : null}
              </label>
            ) : null}
            {fieldError("auth") ? (
              <small
                id={`${id}-auth-error`}
                className="ek-editor-react__ds-field-error"
                role="alert"
              >
                {fieldError("auth")}
              </small>
            ) : null}
          </fieldset>

          <fieldset className="ek-editor-react__ds-section" aria-label={msg.sectionHeaders}>
            <legend>{msg.sectionHeaders}</legend>
            <div className="ek-editor-react__ds-headers">
              {form.headers.length === 0 ? (
                <small className="ek-editor-react__helper-text">{msg.headersEmpty}</small>
              ) : null}
              {form.headers.map((header, index) => {
                const row = index + 1;
                const updateHeader = (patch: Partial<DataFormHeader>) =>
                  onChange({
                    headers: form.headers.map((entry) =>
                      entry.id === header.id ? { ...entry, ...patch } : entry,
                    ),
                  });
                return (
                  <div key={header.id} className="ek-editor-react__ds-header-row">
                    <input
                      type="text"
                      className="ek-editor-react__input"
                      aria-label={`${msg.headerName} ${row}`}
                      placeholder={msg.headerName}
                      value={header.name}
                      onChange={(event) => updateHeader({ name: event.target.value })}
                    />
                    <input
                      type="text"
                      className="ek-editor-react__input"
                      aria-label={`${msg.headerValue} ${row}`}
                      placeholder={msg.headerValue}
                      value={header.value}
                      onChange={(event) => updateHeader({ value: event.target.value })}
                    />
                    <button
                      type="button"
                      className="ek-editor-react__button"
                      aria-label={formatMessage(msg.removeHeaderAria, { index: row })}
                      onClick={() =>
                        onChange({
                          headers: form.headers.filter((entry) => entry.id !== header.id),
                        })
                      }
                    >
                      {msg.removeHeader}
                    </button>
                  </div>
                );
              })}
              <div>
                <button
                  type="button"
                  className="ek-editor-react__button"
                  onClick={() => onChange({ headers: [...form.headers, createDataFormHeader()] })}
                >
                  {msg.addHeader}
                </button>
              </div>
              <small className="ek-editor-react__helper-text">{msg.headersHint}</small>
            </div>
          </fieldset>

          {summaryProblems.length > 0 ? (
            <div
              className="ek-editor-react__ds-problems"
              role="alert"
              aria-label={msg.problemsTitle}
            >
              <strong>{msg.problemsTitle}</strong>
              <ul>
                {summaryProblems.map((problem, index) => (
                  <li key={`${problem.field}-${problem.code}-${index}`}>
                    {formatDataConnectionProblem(msg, problem)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="ek-editor-react__ds-form-actions">
            <button
              type="submit"
              className="ek-editor-react__button ek-editor-react__button--primary"
            >
              {msg.save}
            </button>
            <button
              type="button"
              data-dialog-dismiss=""
              className="ek-editor-react__button"
              onClick={onCancel}
            >
              {msg.cancel}
            </button>
          </div>
        </div>
      </form>
    </DataModalDialog>
  );
}
