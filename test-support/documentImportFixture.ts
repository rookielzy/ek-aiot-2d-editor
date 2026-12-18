import { createV1VisualPipeFixtureJson } from "../packages/editor-core/src/headless/manualTopologyFixtures";
import type { EditorDocument } from "../packages/editor-core/src/types/schema";

export const importVersions = [1, 2, 3, 4, 5, 6] as const;

export function documentImportFixture(version: number, doc: EditorDocument) {
  if (version === 1) {
    return { json: createV1VisualPipeFixtureJson(), selectedId: "legacy-visual-pipe" };
  }
  return {
    json: JSON.stringify({
      ...doc,
      schemaVersion: version,
      dataSources: version >= 4 ? doc.dataSources : undefined,
    }),
    selectedId: doc.nodes[0]!.id,
  };
}
