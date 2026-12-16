import {
  createBindingCatalogPickerSession,
  projectCatalogResolution,
  type CatalogPickerItem,
  type CatalogResolution,
  type DeviceRealtimeCatalogProperty,
} from "@ek-aiot/2d-editor-core";
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { BindingCatalogContext } from "../../../catalog/BindingCatalogContext";
import type { ReactEditorMessages } from "../../../i18n/messages";

const ROW_HEIGHT = 44;

export type CatalogPickerRealtimeStatus = {
  readonly kind: "idle" | "loading" | "ready" | "error" | "missing-device" | "field-omitted";
  readonly message?: string;
  readonly refreshLabel?: string;
  readonly retryLabel?: string;
  readonly onRefresh?: () => void;
};

type RenderPickerItem = CatalogPickerItem & {
  readonly realtime?: boolean;
  readonly valueType?: DeviceRealtimeCatalogProperty["valueType"];
};

export function CatalogPicker({
  selectedId,
  name,
  editable,
  messages: msg,
  onSelect,
  propertyDeviceId,
  label,
  autoOpen,
  realtimeProperties,
  realtimeStatus,
  onOpen,
}: {
  propertyDeviceId?: string;
  label?: string;
  autoOpen?: boolean;
  selectedId: string;
  name: string;
  editable: boolean;
  messages: ReactEditorMessages["deviceBinding"];
  onSelect: (item: CatalogPickerItem) => void;
  realtimeProperties?: readonly DeviceRealtimeCatalogProperty[];
  realtimeStatus?: CatalogPickerRealtimeStatus | null;
  onOpen?: () => void;
}) {
  const { catalog, scope, observed, validation } = useContext(BindingCatalogContext);
  const session = useMemo(
    () => createBindingCatalogPickerSession(catalog, propertyDeviceId, observed),
    [catalog, scope, propertyDeviceId, observed],
  );
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const [resolutionRevision, setResolutionRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [scroll, setScroll] = useState(0);
  const [resolution, setResolution] = useState<CatalogResolution<CatalogPickerItem>>({
    status: "unknown",
  });
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const live = useRef(true);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useLayoutEffect(() => {
    live.current = true;
    setOpen(false);
    setQuery("");
    setActive(0);
    setScroll(0);
    return () => {
      live.current = false;
      clearTimeout(timer.current);
      session.cancel(true);
    };
  }, [session]);

  useEffect(() => {
    const request = new AbortController();
    setResolution({ status: "unknown" });
    if (selectedId) {
      const shared = propertyDeviceId !== undefined ? validation : undefined;
      const pending = shared
        ? shared
            .resolve({ deviceId: propertyDeviceId!, propertyId: selectedId })
            .then(projectCatalogResolution)
        : session.resolve(selectedId, request.signal);
      void pending.then((result) => {
        if (!request.signal.aborted) setResolution(result);
      });
    }
    return () => request.abort();
  }, [session, validation, propertyDeviceId, selectedId, resolutionRevision]);

  useLayoutEffect(() => {
    if (open) search.current?.focus();
  }, [open]);

  function close() {
    clearTimeout(timer.current);
    session.cancel();
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!editable) {
      clearTimeout(timer.current);
      session.cancel();
      setOpen(false);
    }
  }, [editable, session]);

  useEffect(() => {
    if (autoOpen && editable) {
      setOpen(true);
      onOpenRef.current?.();
      void session.search("");
    }
  }, [autoOpen, editable, session]);

  const current = state.search === query.trim();
  const filteredRealtime = useMemo<RenderPickerItem[]>(() => {
    if (!realtimeProperties || realtimeProperties.length === 0) return [];
    const needle = query.trim().toLowerCase();
    return realtimeProperties
      .filter(
        (prop) =>
          !needle ||
          prop.propertyId.toLowerCase().includes(needle) ||
          (prop.name ?? "").toLowerCase().includes(needle),
      )
      .map((prop) => ({
        id: prop.propertyId,
        name: prop.name ?? prop.propertyId,
        unit: prop.unit,
        source: "catalog" as const,
        realtime: true,
        valueType: prop.valueType,
      }));
  }, [realtimeProperties, query]);

  const sessionItems = current ? state.items : [];
  const items = useMemo<readonly RenderPickerItem[]>(() => {
    if (filteredRealtime.length === 0) return sessionItems;
    const seen = new Set(filteredRealtime.map((item) => item.id));
    return [...filteredRealtime, ...sessionItems.filter((item) => !seen.has(item.id))];
  }, [filteredRealtime, sessionItems]);

  const hasRealtimeSource = Boolean(realtimeStatus);
  const hasAnySource = session.hasQuery || hasRealtimeSource || filteredRealtime.length > 0;
  const start = Math.max(0, Math.floor(scroll / ROW_HEIGHT) - 2);
  const rows = items.slice(start, start + 10);

  function move(index: number) {
    const next = Math.max(0, Math.min(index, items.length - 1));
    setActive(next);
    if (list.current) {
      const top = next * ROW_HEIGHT;
      if (top < list.current.scrollTop) list.current.scrollTop = top;
      else if (top + ROW_HEIGHT > list.current.scrollTop + 220)
        list.current.scrollTop = top + ROW_HEIGHT - 220;
      setScroll(list.current.scrollTop);
    }
    if (next >= items.length - 2) void session.next();
  }

  function select(item: RenderPickerItem) {
    if (!live.current || !editable) return;
    if (!item.realtime && (!current || !session.isCurrent(item))) return;
    onSelect(item);
    close();
  }

  const realtimeMatchesSelected = Boolean(
    selectedId && realtimeProperties?.some((prop) => prop.propertyId === selectedId),
  );
  const effectiveResolutionStatus = realtimeMatchesSelected
    ? "found"
    : realtimeStatus?.kind === "field-omitted"
      ? "missing"
      : resolution.status;

  return (
    <div className="ek-editor-react__panel-stack">
      <button
        ref={trigger}
        type="button"
        className="ek-editor-react__input"
        aria-label={label ?? msg.selectDevice}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        disabled={!editable}
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            setQuery("");
            setActive(0);
            setScroll(0);
            onOpenRef.current?.();
            void session.search("");
            setResolutionRevision((value) => value + 1);
          }
        }}
      >
        {selectedId
          ? `${name || selectedId}${name ? ` · ${selectedId}` : ""}`
          : (label ?? msg.selectDevice)}
      </button>
      {selectedId ? (
        <span className="ek-editor-react__helper-text" role="status">
          {effectiveResolutionStatus === "found"
            ? msg.deviceFound
            : effectiveResolutionStatus === "missing"
              ? msg.deviceMissing
              : msg.deviceUnknown}
        </span>
      ) : null}
      {realtimeStatus &&
      (realtimeStatus.kind === "field-omitted" ||
        realtimeStatus.kind === "missing-device" ||
        realtimeStatus.kind === "error") &&
      realtimeStatus.message ? (
        <div
          className="ek-editor-react__ds-binding-notice"
          data-tone={realtimeStatus.kind === "error" ? "error" : undefined}
          role={realtimeStatus.kind === "error" ? "alert" : "status"}
        >
          <p>{realtimeStatus.message}</p>
          {realtimeStatus.onRefresh ? (
            <div className="ek-editor-react__ds-binding-notice-actions">
              <button
                type="button"
                className="ek-editor-react__button"
                onClick={realtimeStatus.onRefresh}
              >
                {realtimeStatus.retryLabel ?? msg.retryCatalog}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {open ? (
        <div
          className="ek-editor-react__panel-stack"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
            if (event.key === "Tab") close();
          }}
        >
          <input
            ref={search}
            className="ek-editor-react__input"
            role="combobox"
            aria-label={msg.searchDevices}
            placeholder={msg.searchDevices}
            aria-expanded="true"
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={items[active] ? `${id}-${active}` : undefined}
            value={query}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setQuery(value);
              setActive(0);
              setScroll(0);
              if (list.current) list.current.scrollTop = 0;
              session.cancel();
              clearTimeout(timer.current);
              timer.current = setTimeout(() => {
                void session.search(value);
              }, 200);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                event.stopPropagation();
                move(active + (event.key === "ArrowDown" ? 1 : -1));
              }
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                if (items[active]) select(items[active]);
              }
            }}
          />
          {!hasAnySource ? (
            <span role="status">{msg.noCatalog}</span>
          ) : (
            <>
              {realtimeStatus?.kind === "loading" && realtimeStatus.message ? (
                <span role="status">{realtimeStatus.message}</span>
              ) : null}
              {session.hasQuery && (!current || state.status === "loading") ? (
                <span role="status">{msg.loadingDevices}</span>
              ) : null}
              {session.hasQuery && current && state.status === "error" ? (
                <div role="alert">
                  {msg.catalogError}
                  <button
                    type="button"
                    onClick={() => {
                      void session.retry();
                    }}
                  >
                    {msg.retryCatalog}
                  </button>
                </div>
              ) : null}
              {(!session.hasQuery || (current && state.status === "ready")) &&
              realtimeStatus?.kind !== "loading" &&
              !items.length ? (
                <span role="status">{query.trim() ? msg.noMatches : msg.noCandidates}</span>
              ) : null}
              {session.hasQuery &&
              current &&
              state.status === "ready" &&
              !items.length &&
              !query.trim() ? (
                <span role="status" data-no-candidates-hint>
                  {msg.noCandidatesHint}
                </span>
              ) : null}
              {current && session.observedCount() > 0 ? (
                <span role="status" data-observed-notice>
                  {msg.observedIncomplete}
                </span>
              ) : null}
              <div
                ref={list}
                id={id}
                role="listbox"
                aria-label={label ?? msg.selectDevice}
                style={{ maxHeight: 220, overflowY: "auto", position: "relative" }}
                onScroll={(event) => {
                  const top = event.currentTarget.scrollTop;
                  setScroll(top);
                  if (active * ROW_HEIGHT < top || active * ROW_HEIGHT >= top + 220)
                    setActive(Math.floor(top / ROW_HEIGHT));
                  if (
                    event.currentTarget.scrollTop + event.currentTarget.clientHeight >=
                    event.currentTarget.scrollHeight - ROW_HEIGHT
                  )
                    void session.next();
                }}
              >
                <div style={{ height: items.length * ROW_HEIGHT, position: "relative" }}>
                  {rows.map((item, offset) => (
                    <div
                      key={item.id}
                      id={`${id}-${start + offset}`}
                      role="option"
                      aria-selected={item.id === selectedId}
                      aria-posinset={start + offset + 1}
                      aria-setsize={items.length}
                      className="ek-editor-react__catalog-option"
                      data-active={active === start + offset}
                      data-realtime-source={item.realtime ? "true" : undefined}
                      style={{
                        position: "absolute",
                        top: (start + offset) * ROW_HEIGHT,
                        height: ROW_HEIGHT,
                        width: "100%",
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => select(item)}
                    >
                      <div>{item.name || item.id}</div>
                      {item.name ? (
                        <small>
                          {item.id}
                          {item.valueType ? ` · ${item.valueType}` : ""}
                          {item.unit ? ` (${item.unit})` : ""}
                        </small>
                      ) : null}
                      {item.source === "observed" ? (
                        <small data-observed-badge>{msg.observedBadge}</small>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
              {state.status === "loading-more" ? (
                <span role="status">{msg.loadingMore}</span>
              ) : null}
              {state.nextCursor ? (
                <button
                  type="button"
                  disabled={state.status === "loading-more" || !current}
                  onClick={() => {
                    void session.next();
                  }}
                >
                  {msg.moreDevices}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  clearTimeout(timer.current);
                  setActive(0);
                  setScroll(0);
                  if (list.current) list.current.scrollTop = 0;
                  if (propertyDeviceId !== undefined) validation?.invalidate(propertyDeviceId);
                  realtimeStatus?.onRefresh?.();
                  void session.search(query, true);
                  setResolutionRevision((value) => value + 1);
                }}
              >
                {realtimeStatus?.refreshLabel ?? msg.refreshCatalog}
              </button>
            </>
          )}
          <button type="button" onClick={close}>
            {msg.closeCatalog}
          </button>
        </div>
      ) : null}
    </div>
  );
}
