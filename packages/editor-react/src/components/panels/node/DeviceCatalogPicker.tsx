import {
  createDeviceCatalogSession,
  type CatalogDevice,
  type CatalogResolution,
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
export function DeviceCatalogPicker({
  deviceId,
  name,
  editable,
  messages: msg,
  onSelect,
}: {
  deviceId: string;
  name: string;
  editable: boolean;
  messages: ReactEditorMessages["deviceBinding"];
  onSelect: (item: CatalogDevice) => void;
}) {
  const { catalog, scope } = useContext(BindingCatalogContext);
  const session = useMemo(() => createDeviceCatalogSession(catalog), [catalog, scope]);
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const [resolutionRevision, setResolutionRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [scroll, setScroll] = useState(0);
  const [resolution, setResolution] = useState<CatalogResolution<CatalogDevice>>({
    status: "unknown",
  });
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const live = useRef(true);
  useLayoutEffect(() => {
    live.current = true;
    setOpen(false);
    setQuery("");
    setActive(0);
    setScroll(0);
    return () => {
      live.current = false;
      clearTimeout(timer.current);
      session.cancel();
    };
  }, [session]);
  useEffect(() => {
    const request = new AbortController();
    setResolution({ status: "unknown" });
    if (deviceId)
      void session.resolve(deviceId, request.signal).then((result) => {
        if (!request.signal.aborted) setResolution(result);
      });
    return () => request.abort();
  }, [session, deviceId, resolutionRevision]);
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
  const current = state.search === query.trim();
  const items = current ? state.items : [];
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
  function select(item: CatalogDevice) {
    if (!live.current || !editable || !current || !session.isCurrent(item)) return;
    onSelect(item);
    close();
  }
  return (
    <div className="ek-editor-react__panel-stack">
      <button
        ref={trigger}
        type="button"
        className="ek-editor-react__input"
        aria-label={msg.selectDevice}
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
            void session.search("");
          }
        }}
      >
        {deviceId ? `${name || deviceId}${name ? ` · ${deviceId}` : ""}` : msg.selectDevice}
      </button>
      {deviceId && (
        <span className="ek-editor-react__helper-text" role="status">
          {resolution.status === "found"
            ? msg.deviceFound
            : resolution.status === "missing"
              ? msg.deviceMissing
              : msg.deviceUnknown}
        </span>
      )}
      {open && (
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
          {!catalog ? (
            <span role="status">{msg.noCatalog}</span>
          ) : (
            <>
              {(!current || state.status === "loading") && (
                <span role="status">{msg.loadingDevices}</span>
              )}
              {current && state.status === "error" && (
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
              )}
              {current && state.status === "ready" && !items.length && (
                <span role="status">{query.trim() ? msg.noMatches : msg.noCandidates}</span>
              )}
              <div
                ref={list}
                id={id}
                role="listbox"
                aria-label={msg.selectDevice}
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
                      key={item.deviceId}
                      id={`${id}-${start + offset}`}
                      role="option"
                      aria-selected={item.deviceId === deviceId}
                      aria-posinset={start + offset + 1}
                      aria-setsize={items.length}
                      className="ek-editor-react__catalog-option"
                      data-active={active === start + offset}
                      style={{
                        position: "absolute",
                        top: (start + offset) * ROW_HEIGHT,
                        height: ROW_HEIGHT,
                        width: "100%",
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => select(item)}
                    >
                      <div>{item.name || item.deviceId}</div>
                      {item.name && <small>{item.deviceId}</small>}
                    </div>
                  ))}
                </div>
              </div>
              {state.status === "loading-more" && <span role="status">{msg.loadingMore}</span>}
              {state.nextCursor && (
                <button
                  type="button"
                  disabled={state.status === "loading-more" || !current}
                  onClick={() => {
                    void session.next();
                  }}
                >
                  {msg.moreDevices}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearTimeout(timer.current);
                  setActive(0);
                  setScroll(0);
                  if (list.current) list.current.scrollTop = 0;
                  void session.search(query, true);
                  setResolutionRevision((value) => value + 1);
                }}
              >
                {msg.refreshCatalog}
              </button>
            </>
          )}
          <button type="button" onClick={close}>
            {msg.closeCatalog}
          </button>
        </div>
      )}
    </div>
  );
}
