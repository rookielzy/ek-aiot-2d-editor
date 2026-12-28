import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";

import "./styles/tailwind.css";
import "@ek-aiot/2d-editor/style.css";
import App from "./App.vue";

import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";
import type {
  CanvasPurpose,
  EditorDocument,
  MaterialItem,
  StageHandle,
} from "@ek-aiot/2d-editor-core";

import { mountBasicMotionWallControls } from "../../shared/basicMotionWallControls";
import { getDemoCase } from "../../shared/demoCatalog";
import {
  mountDemoControls,
  readDemoAppearanceFromQuery,
  type DemoShellProps,
} from "../../shared/demoControls";
import { mountFaultLabControls } from "../../shared/faultLabControls";
import { mountMaterialDemoControls } from "../../shared/materialDemoControls";
import { mountProcessDemoControls } from "../../shared/processDemoControls";
import { mountMotionShell } from "./mountMotionShell";
import { mountMotionHost } from "../../shared/motionHostControls";

const demoParam = new URLSearchParams(location.search).get("demo");
const demoCase = getDemoCase(demoParam);
const demoAppearance = readDemoAppearanceFromQuery();

if (demoParam === "motion-host") {
  const root = document.getElementById("app")!;
  mountMotionHost(root, mountMotionShell(root, demoAppearance));
} else if (demoCase) {
  const props = shallowRef<DemoShellProps>();
  const initialDocument = demoCase.createDocument();
  const isBasicWall = demoCase.id === "basics";
  const isProcessDemo = demoCase.id === "process";
  const isMaterialDemo = demoCase.id === "material";
  const isFaultLab = demoCase.id === "fault-lab";
  let stage: StageHandle | null = null;
  let pendingSelectedNodeId: string | null = null;
  let selectNode: ((id: string) => void) | undefined;
  let getDocument: (() => EditorDocument) | undefined;
  let getMaterials: (() => readonly MaterialItem[]) | undefined;
  let resetDocument: ((next: EditorDocument) => void) | undefined;
  let setPurpose: ((purpose: CanvasPurpose) => void) | undefined;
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
  } else if (isProcessDemo) {
    mountProcessDemoControls(
      document.getElementById("app")!,
      initialDocument,
      (value) => {
        props.value = value;
      },
      {
        getStage: () => stage,
        getDocument: () => getDocument?.() ?? initialDocument,
        onResetDocument: (next) => {
          resetDocument?.(next);
        },
        onSetPurpose: (purpose) => {
          setPurpose?.(purpose);
        },
      },
    );
  } else if (isMaterialDemo) {
    const initialMaterials = demoCase.createMaterials?.() ?? [];
    mountMaterialDemoControls(
      document.getElementById("app")!,
      initialDocument,
      initialMaterials,
      (value) => {
        props.value = value;
      },
      {
        getDocument: () => getDocument?.() ?? initialDocument,
        getMaterials: () => getMaterials?.() ?? initialMaterials,
        onResetDocument: (next) => {
          resetDocument?.(next);
        },
        onSetPurpose: (purpose) => {
          setPurpose?.(purpose);
        },
      },
    );
  } else if (isFaultLab) {
    mountFaultLabControls(
      document.getElementById("app")!,
      initialDocument,
      (value) => {
        props.value = value;
      },
      {
        getStage: () => stage,
        getDocument: () => getDocument?.() ?? initialDocument,
        getMaterials: () => getMaterials?.() ?? [],
        onSelectNode: (id) => {
          pendingSelectedNodeId = id;
          selectNode?.(id);
        },
        onResetDocument: (next) => {
          resetDocument?.(next);
        },
        onSetPurpose: (purpose) => {
          setPurpose?.(purpose);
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
      if (isBasicWall || isFaultLab) {
        selectNode = (id) => {
          store.setSelectedNodeIds([id]);
        };
        if (pendingSelectedNodeId) selectNode(pendingSelectedNodeId);
      }
      if (isProcessDemo || isMaterialDemo || isFaultLab) {
        getDocument = () => store.exportDocument();
        getMaterials = () => store.materials;
        resetDocument = (next) => {
          store.resetDocument(next, storeId, "replace");
        };
        setPurpose = (purpose) => {
          store.setCanvasPurpose(purpose);
        };
      }
      return () =>
        h(EditorShell, {
          ...props.value,
          ...demoAppearance,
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
