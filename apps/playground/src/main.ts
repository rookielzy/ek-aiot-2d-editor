import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";

import { createStationDocument } from "../../shared/station";
import { mountStationControls, type StationProps } from "../../shared/stationControls";
if (new URLSearchParams(location.search).get("demo") === "station") {
  const props = shallowRef<StationProps>();
  mountStationControls(document.getElementById("app")!, (value) => {
    props.value = value;
  });
  createApp({
    setup() {
      const storeId = "station";
      createEditorStore(storeId)().resetDocument(createStationDocument(), "station", "replace");
      return () => h(EditorShell, { ...props.value, storeId });
    },
  })
    .use(createPinia())
    .mount("#app");
} else createApp(App).use(createPinia()).mount("#app");
