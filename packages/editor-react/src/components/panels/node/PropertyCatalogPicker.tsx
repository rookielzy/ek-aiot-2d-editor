import { useState } from "react";
import type { CatalogProperty } from "@ek-aiot/2d-editor-core";
import { CatalogPicker } from "./CatalogPicker";
import type { ReactEditorMessages } from "../../../i18n/messages";
export function PropertyCatalogPicker(props: {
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
  const [manual, setManual] = useState("");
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
      {props.adding && (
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
            {manual.includes(":") && <span role="alert">{msg.invalidPropertyId}</span>}
            <button type="button" disabled={!props.editable || !validManual} onClick={confirm}>
              {msg.confirmManual}
            </button>
          </details>
          <button type="button" onClick={props.onCancel}>
            {msg.cancelSelection}
          </button>
        </>
      )}
    </>
  );
}
