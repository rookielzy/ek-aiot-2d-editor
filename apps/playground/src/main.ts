import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";
import type { StageHandle } from "@ek-aiot/2d-editor-core";

import { mountBasicMotionWallControls } from "../../shared/basicMotionWallControls";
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
  const isBasicWall = demoCase.id === "basics";
  let stage: StageHandle | null = null;
  let pendingSelectedNodeId: string | null = null;
  let selectNode: ((id: string) => void) | undefined;
  if (isBasicWall) {
    mountBasicMotionWallControls(
      document.getElementById("app")!,
      initialDocument,
      (value) => {
        props.value = value;
      },
      {
        getStage: () => stage,
        onSelectNode: (id) => {
          pendingSelectedNodeId = id;
          selectNode?.(id);
        },
      },
    );
  } else {
    mountDemoControls(document.getElementById("app")!, demoCase, initialDocument, (value) => {
      props.value = value;
    });
  }
  createApp({
    setup() {
      const storeId = demoCase.id;
      const store = createEditorStore(storeId)();
      store.resetDocument(initialDocument, storeId, "replace");
      if (isBasicWall) {
        selectNode = (id) => {
          store.setSelectedNodeIds([id]);
        };
        if (pendingSelectedNodeId) selectNode(pendingSelectedNodeId);
      }
      return () =>
        h(EditorShell, {
          ...props.value,
          storeId,
          onStageReady: (next: StageHandle | null) => {
            stage = next;
          },
        });
    },
  })
    .use(createPinia())
    .mount("#app");
} else createApp(App).use(createPinia()).mount("#app");
