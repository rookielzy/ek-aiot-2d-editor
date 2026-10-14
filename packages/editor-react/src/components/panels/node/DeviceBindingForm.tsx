import { useContext } from "react";
import { BindingCatalogContext } from "../../../catalog/BindingCatalogContext";
import { DeviceCatalogPicker } from "./DeviceCatalogPicker";
import type { DeepReadonly, NodeInstance } from "@ek-aiot/2d-editor-core";

import { useEditorController } from "../../../hooks/useEditorController";
import { useDeviceDraft, type DeviceField } from "../../../hooks/useDeviceDraft";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { FieldLabel, HelperText } from "../panelShared";

export type DeviceBindingFormProps = {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  messages: ReactEditorMessages;
};

const DEVICE_FIELDS: Array<{ field: DeviceField; labelKey: "deviceId" | "deviceName" }> = [
  { field: "deviceId", labelKey: "deviceId" },
  { field: "deviceName", labelKey: "deviceName" },
];

export function DeviceBindingForm({ node, editable, messages }: DeviceBindingFormProps) {
  const controller = useEditorController();
  const msg = messages.deviceBinding;
  const { epoch } = useContext(BindingCatalogContext);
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

  return (
    <section className="ek-property-group ek-editor-react__panel-stack" aria-label={msg.title}>
      <div className="ek-editor-react__split-row">
        <FieldLabel>{msg.title}</FieldLabel>
        <span
          className={
            node.businessData.deviceInfo.isBound
              ? "ek-editor-react__status-success"
              : "ek-editor-react__helper-text"
          }
        >
          {node.businessData.deviceInfo.isBound ? msg.bound : msg.unbound}
        </span>
      </div>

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
      {DEVICE_FIELDS.map((item) => {
        const field = (
          <label className="ek-editor-react__field">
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
        );
        return item.field === "deviceId" ? (
          <details key={item.field}>
            <summary>{msg.manualBinding}</summary>
            {field}
          </details>
        ) : (
          <div key={item.field}>{field}</div>
        );
      })}
    </section>
  );
}
