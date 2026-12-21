import { ReactEditorShell } from "@ek-aiot/2d-editor-react";
import { createStationDocument } from "../../shared/station";
import { mountStationControls } from "../../shared/stationControls";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import "./style.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Missing #root element");
}

const app = createRoot(root);
if (new URLSearchParams(location.search).get("demo") === "station") {
  const initialDocument = createStationDocument();
  mountStationControls(root, initialDocument, (props) =>
    app.render(<ReactEditorShell initialDocument={initialDocument} {...props} />),
  );
} else app.render(<App />);
