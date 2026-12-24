import { createRef } from "react";
import type { ReactEditorShellHandle } from "@ek-aiot/2d-editor-react";
import { mountMotionHost, type HostProps } from "../../shared/motionHostControls";
import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import { getDemoCase } from "../../shared/demoCatalog";
import { mountDemoControls } from "../../shared/demoControls";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import "./style.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Missing #root element");
}

const demoParam = new URLSearchParams(location.search).get("demo");
const demoCase = getDemoCase(demoParam);

if (demoParam === "motion-host") {
  mountMotionHost(root, (doc, initial, ready) => {
    const app = createRoot(root);
    const ref = createRef<ReactEditorShellHandle>();
    const update = (props: HostProps) =>
      app.render(
        <ReactEditorShell
          {...props}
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
  if (demoCase) {
    const initialDocument = demoCase.createDocument();
    mountDemoControls(root, demoCase, initialDocument, (props) =>
      app.render(<ReactEditorShell initialDocument={initialDocument} {...props} />),
    );
  } else app.render(<App />);
}
