import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";

import { createStationDocument } from "../../shared/station";
import { mountStationControls, type StationProps } from "../../shared/stationControls";
import { mountMotionHost, type HostProps } from "../../shared/motionHostControls";
if (new URLSearchParams(location.search).get("demo") === "motion-host") {
  const root = document.getElementById("app")!;
  mountMotionHost(root, (doc, initial, ready) => {
    const props = shallowRef<HostProps>(initial);
    const shell = shallowRef<InstanceType<typeof EditorShell> | null>(null);
    const app = createApp({
      setup() {
        const storeId = "motion-host";
        createEditorStore(storeId)().resetDocument(doc, storeId, "replace");
        return () => h(EditorShell, { ...props.value, storeId, ref: shell, onStageReady: ready });
      },
    }).use(createPinia());
    app.mount(root);
    return {
      shell: () => shell.value,
      update: (value) => {
        props.value = value;
      },
      destroy: () => app.unmount(),
    };
  });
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
