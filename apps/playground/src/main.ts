import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";

import { createStationDocument } from "../../shared/station";
import { mountStationControls, type StationProps } from "../../shared/stationControls";
import { mountMotionShell } from "./mountMotionShell";
import { mountMotionHost } from "../../shared/motionHostControls";
if (new URLSearchParams(location.search).get("demo") === "motion-host") {
  const root = document.getElementById("app")!;
  mountMotionHost(root, mountMotionShell(root));
} else if (new URLSearchParams(location.search).get("demo") === "station") {
  const props = shallowRef<StationProps>();
  const initialDocument = createStationDocument();
  mountStationControls(document.getElementById("app")!, initialDocument, (value) => {
    props.value = value;
  });
  createApp({
    setup() {
      const storeId = "station";
      createEditorStore(storeId)().resetDocument(initialDocument, "station", "replace");
      return () => h(EditorShell, { ...props.value, storeId });
    },
  })
    .use(createPinia())
    .mount("#app");
} else createApp(App).use(createPinia()).mount("#app");
