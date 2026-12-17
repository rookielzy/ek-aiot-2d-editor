import type { DataDeviceListItem } from "@ek-aiot/2d-editor-core";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

const ROW_HEIGHT = 34;
const VIEWPORT_HEIGHT = 256;
const OVERSCAN = 6;

export type DeviceSelectProps = {
  readonly items: readonly DataDeviceListItem[];
  readonly value: DataDeviceListItem | null;
  readonly label: string;
  readonly placeholder?: string;
  readonly empty: string;
  readonly disabled?: boolean;
  readonly defaultOpen?: boolean;
  readonly onSelect: (device: DataDeviceListItem) => void;
};

export function DeviceSelect({
  items,
  value,
  label,
  placeholder,
  empty,
  disabled = false,
  defaultOpen = false,
  onSelect,
}: DeviceSelectProps) {
  const [open, setOpen] = useState(defaultOpen && !disabled);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const initialScrollTopRef = useRef(0);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return items;
    return items.filter(
      (device) =>
        device.deviceName.toLowerCase().includes(trimmed) ||
        device.deviceId.toLowerCase().includes(trimmed),
    );
  }, [items, query]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useLayoutEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    if (listRef.current) {
      listRef.current.scrollTop = initialScrollTopRef.current;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideEvent = (event: Event): void => {
      const target = event.target;
      if (target instanceof Node && rootRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsideEvent);
    document.addEventListener("mousedown", handleOutsideEvent);
    document.addEventListener("focusin", handleOutsideEvent);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideEvent);
      document.removeEventListener("mousedown", handleOutsideEvent);
      document.removeEventListener("focusin", handleOutsideEvent);
    };
  }, [open]);

  function closeAndRestoreFocus(): void {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function moveActive(nextIndex: number): void {
    if (filtered.length === 0) return;
    const clamped = Math.max(0, Math.min(nextIndex, filtered.length - 1));
    setActiveIndex(clamped);
    const list = listRef.current;
    if (list) {
      const top = clamped * ROW_HEIGHT;
      const viewport = list.clientHeight > 0 ? list.clientHeight : VIEWPORT_HEIGHT;
      if (top < list.scrollTop) {
        list.scrollTop = top;
      } else if (top + ROW_HEIGHT > list.scrollTop + viewport) {
        list.scrollTop = top + ROW_HEIGHT - viewport;
      }
      setScrollTop(list.scrollTop);
    }
  }

  function handleSelect(device: DataDeviceListItem): void {
    if (disabled) return;
    onSelect(device);
    closeAndRestoreFocus();
  }

  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT);
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(filtered.length, startIndex + visibleCount + OVERSCAN * 2);
  const visibleRows = filtered.slice(startIndex, endIndex);

  return (
    <div ref={rootRef} className="ek-editor-react__ds-device-select">
      <button
        ref={triggerRef}
        type="button"
        className="ek-editor-react__ds-device-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeAndRestoreFocus();
          } else {
            setQuery("");
            const currentIndex = value
              ? Math.max(
                  0,
                  items.findIndex((item) => item.deviceId === value.deviceId),
                )
              : 0;
            const maxScrollTop = Math.max(0, items.length * ROW_HEIGHT - VIEWPORT_HEIGHT);
            const nextScrollTop = Math.min(
              maxScrollTop,
              Math.max(
                0,
                currentIndex * ROW_HEIGHT - Math.floor((VIEWPORT_HEIGHT - ROW_HEIGHT) / 2),
              ),
            );
            initialScrollTopRef.current = nextScrollTop;
            setActiveIndex(currentIndex);
            setScrollTop(nextScrollTop);
            setOpen(true);
          }
        }}
      >
        <span className="ek-editor-react__ds-device-trigger-text">
          {value ? (
            <>
              <span className="ek-editor-react__ds-device-name">{value.deviceName}</span>
              <span className="ek-editor-react__ds-device-id">{value.deviceId}</span>
            </>
          ) : (
            <span className="ek-editor-react__ds-device-placeholder">{placeholder ?? label}</span>
          )}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <div
          className="ek-editor-react__ds-device-popover"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              closeAndRestoreFocus();
            } else if (event.key === "Tab") {
              setOpen(false);
            }
          }}
        >
          <input
            ref={searchRef}
            type="search"
            role="combobox"
            className="ek-editor-react__input"
            aria-label={label}
            placeholder={label}
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              filtered[activeIndex] ? `${listboxId}-${activeIndex}` : undefined
            }
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              setScrollTop(0);
              if (listRef.current) listRef.current.scrollTop = 0;
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                event.stopPropagation();
                moveActive(activeIndex + 1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                event.stopPropagation();
                moveActive(activeIndex - 1);
              } else if (event.key === "Home") {
                event.preventDefault();
                event.stopPropagation();
                moveActive(0);
              } else if (event.key === "End") {
                event.preventDefault();
                event.stopPropagation();
                moveActive(filtered.length - 1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                const target = filtered[activeIndex];
                if (target) handleSelect(target);
              }
            }}
          />

          {filtered.length === 0 ? (
            <p className="ek-editor-react__ds-device-empty" role="status">
              {empty}
            </p>
          ) : (
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={label}
              className="ek-editor-react__ds-device-list"
              style={{ maxHeight: VIEWPORT_HEIGHT, overflowY: "auto", position: "relative" }}
              onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
            >
              <div style={{ height: filtered.length * ROW_HEIGHT, position: "relative" }}>
                {visibleRows.map((device, offset) => {
                  const index = startIndex + offset;
                  const selected = value?.deviceId === device.deviceId;
                  return (
                    <div
                      key={device.deviceId}
                      id={`${listboxId}-${index}`}
                      role="option"
                      aria-selected={selected}
                      aria-posinset={index + 1}
                      aria-setsize={filtered.length}
                      className="ek-editor-react__ds-device-option"
                      data-active={activeIndex === index ? "true" : undefined}
                      data-selected={selected ? "true" : undefined}
                      style={{
                        position: "absolute",
                        top: index * ROW_HEIGHT,
                        height: ROW_HEIGHT,
                        width: "100%",
                      }}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleSelect(device)}
                    >
                      <span className="ek-editor-react__ds-device-check" aria-hidden="true">
                        {selected ? (
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M20 6L9 17l-5-5" />
                          </svg>
                        ) : null}
                      </span>
                      <span className="ek-editor-react__ds-device-name">{device.deviceName}</span>
                      <span className="ek-editor-react__ds-device-id">{device.deviceId}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
