import { createRef } from "react";
import type { StageHandle } from "@ek-aiot/2d-editor-core";
import {
  createEditorController,
  ReactEditorShell,
  type ReactEditorShellHandle,
} from "@ek-aiot/2d-editor-react";
import { mountBasicMotionWallControls } from "../../shared/basicMotionWallControls";
import { mountFaultLabControls } from "../../shared/faultLabControls";
import { mountMaterialDemoControls } from "../../shared/materialDemoControls";
import { mountMotionHost, type HostProps } from "../../shared/motionHostControls";
import { mountProcessDemoControls } from "../../shared/processDemoControls";
import { getDemoCase } from "../../shared/demoCatalog";
import {
  mountDemoControls,
  readDemoAppearanceFromQuery,
  type DemoShellProps,
} from "../../shared/demoControls";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import "./style.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Missing #root element");
}

const demoParam = new URLSearchParams(location.search).get("demo");
const demoCase = getDemoCase(demoParam);
const demoAppearance = readDemoAppearanceFromQuery();

if (demoParam === "motion-host") {
  mountMotionHost(root, (doc, initial, ready) => {
    const app = createRoot(root);
    const ref = createRef<ReactEditorShellHandle>();
    const update = (props: HostProps) =>
      app.render(
        <ReactEditorShell
          {...props}
          {...demoAppearance}
          initialDocument={doc}
          shellRef={ref}
          onStageHandleChange={ready}
        />,
      );
    update(initial);
    return { shell: () => ref.current, update, destroy: () => app.unmount() };
  });
} else {
  const app = createRoot(root);
  const renderDemoShell = (
    props: DemoShellProps,
    extra: Pick<
      Parameters<typeof ReactEditorShell>[0],
      "controller" | "initialDocument" | "onStageHandleChange"
    >,
  ) => app.render(<ReactEditorShell {...extra} {...props} {...demoAppearance} />);

  if (demoParam === "basics" && demoCase) {
    const initialDocument = demoCase.createDocument();
    const controller = createEditorController({ initialDocument });
    let stage: StageHandle | null = null;
    mountBasicMotionWallControls(
      root,
      initialDocument,
      (props) =>
        renderDemoShell(props, {
          controller,
          onStageHandleChange: (next) => {
            stage = next;
          },
        }),
      {
        getStage: () => stage,
        onSelectNode: (id) => {
          controller.actions.setSelectedNodeIds([id]);
        },
      },
    );
  } else if (demoParam === "process" && demoCase) {
    const initialDocument = demoCase.createDocument();
    const controller = createEditorController({ initialDocument });
    let stage: StageHandle | null = null;
    mountProcessDemoControls(
      root,
      initialDocument,
      (props) =>
        renderDemoShell(props, {
          controller,
          onStageHandleChange: (next) => {
            stage = next;
          },
        }),
      {
        getStage: () => stage,
        getDocument: () => controller.exportDocument(),
        onResetDocument: (next) => {
          controller.resetDocument(next, { lifecycleType: "replace", reason: "process" });
        },
        onSetPurpose: (purpose) => {
          controller.actions.setCanvasPurpose(purpose);
        },
      },
    );
  } else if (demoParam === "material" && demoCase) {
    const initialDocument = demoCase.createDocument();
    const initialMaterials = demoCase.createMaterials?.() ?? [];
    const controller = createEditorController({ initialDocument });
    mountMaterialDemoControls(
      root,
      initialDocument,
      initialMaterials,
      (props) => renderDemoShell(props, { controller }),
      {
        getDocument: () => controller.exportDocument(),
        getMaterials: () => controller.getSnapshot().materials,
        onResetDocument: (next) => {
          controller.resetDocument(next, { lifecycleType: "replace", reason: "material" });
        },
        onSetPurpose: (purpose) => {
          controller.actions.setCanvasPurpose(purpose);
        },
      },
    );
  } else if (demoParam === "fault-lab" && demoCase) {
    const initialDocument = demoCase.createDocument();
    const controller = createEditorController({ initialDocument });
    let stage: StageHandle | null = null;
    mountFaultLabControls(
      root,
      initialDocument,
      (props) =>
        renderDemoShell(props, {
          controller,
          onStageHandleChange: (next) => {
            stage = next;
          },
        }),
      {
        getStage: () => stage,
        getDocument: () => controller.exportDocument(),
        getMaterials: () => controller.getSnapshot().materials,
        onSelectNode: (id) => {
          controller.actions.setSelectedNodeIds([id]);
        },
        onResetDocument: (next) => {
          controller.resetDocument(next, { lifecycleType: "replace", reason: "fault-lab" });
        },
        onSetPurpose: (purpose) => {
          controller.actions.setCanvasPurpose(purpose);
        },
      },
    );
  } else if (demoCase) {
    const initialDocument = demoCase.createDocument();
    mountDemoControls(root, demoCase, initialDocument, (props) =>
      renderDemoShell(props, { initialDocument }),
    );
  } else app.render(<App />);
}
