import type { EditorDocument } from "@ek-aiot/2d-editor-core";
import { demoCases } from "./demoCatalog";
import { mountDemoControls, type DemoShellProps } from "./demoControls";

export type StationProps = DemoShellProps;

export function mountStationControls(
  root: HTMLElement,
  initialDocument: EditorDocument,
  render: (props: StationProps) => void,
) {
  return mountDemoControls(root, demoCases.station, initialDocument, render);
}
