import { CatalogPicker } from "./CatalogPicker";
import type { CatalogDevice } from "@ek-aiot/2d-editor-core";
import type { ReactEditorMessages } from "../../../i18n/messages";
export function DeviceCatalogPicker(props: {
  deviceId: string;
  name: string;
  editable: boolean;
  messages: ReactEditorMessages["deviceBinding"];
  onSelect: (item: CatalogDevice) => void;
}) {
  return (
    <CatalogPicker
      {...props}
      selectedId={props.deviceId}
      onSelect={(item) => props.onSelect({ deviceId: item.id, name: item.name })}
    />
  );
}
