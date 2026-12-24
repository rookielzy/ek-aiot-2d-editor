import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";

import { getDemoCase } from "../../shared/demoCatalog";
import { mountDemoControls, type DemoShellProps } from "../../shared/demoControls";
import { mountMotionShell } from "./mountMotionShell";
import { mountMotionHost } from "../../shared/motionHostControls";

const demoParam = new URLSearchParams(location.search).get("demo");
const demoCase = getDemoCase(demoParam);

if (demoParam === "motion-host") {
  const root = document.getElementById("app")!;
  mountMotionHost(root, mountMotionShell(root));
} else if (demoCase) {
  const props = shallowRef<DemoShellProps>();
  const initialDocument = demoCase.createDocument();
  mountDemoControls(document.getElementById("app")!, demoCase, initialDocument, (value) => {
    props.value = value;
  });
  createApp({
    setup() {
      const storeId = demoCase.id;
      createEditorStore(storeId)().resetDocument(initialDocument, demoCase.id, "replace");
      return () => h(EditorShell, { ...props.value, storeId });
    },
  })
    .use(createPinia())
    .mount("#app");
} else createApp(App).use(createPinia()).mount("#app");
