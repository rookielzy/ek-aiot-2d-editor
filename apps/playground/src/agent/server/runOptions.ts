import type { RunEditorAgentOptions } from "./editorAgent";
import { resolvePlaygroundAgentModel } from "./modelProvider";

export function createPlaygroundAgentRunOptions(env: NodeJS.ProcessEnv): RunEditorAgentOptions {
  return {
    resolveModel: () => resolvePlaygroundAgentModel({ env }),
  };
}
