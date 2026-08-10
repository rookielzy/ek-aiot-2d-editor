import {
  createAgentClient,
  createEditorToolExecutor,
  type AgentClient,
  type AgentClientConfig,
} from "@ek-aiot/2d-editor-agent";
import type { EditorDocument } from "@ek-aiot/2d-editor-core";
import { useEffect, useState } from "react";

import { AgentWorkspace } from "../components/agent/AgentWorkspace";
import type { EditorController } from "../controller/editorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { createReactEditorToolPort, type ReactEditorToolHighlightPort } from "./editorToolPort";

export function ReactAgentRuntime({
  config,
  controller,
  highlight,
  messages,
}: {
  config: AgentClientConfig<EditorDocument>;
  controller: EditorController;
  highlight: ReactEditorToolHighlightPort;
  messages: ReactEditorMessages["agentWorkspace"];
}) {
  const [client, setClient] = useState<AgentClient | null>(null);

  useEffect(() => {
    const runtime = createAgentClient<EditorDocument>({
      config,
      toolPort: createEditorToolExecutor({
        port: createReactEditorToolPort({ controller, highlight }),
      }),
    });
    const unsubscribeDocumentChanges = controller.subscribeDocumentChanges((event) => {
      void runtime.notifyDocumentRevisionChanged(event.revision);
    });
    setClient(runtime);
    void runtime.start();

    return () => {
      unsubscribeDocumentChanges();
      runtime.dispose();
      highlight.clear();
      setClient((current) => (current === runtime ? null : current));
    };
  }, [config, controller, highlight]);

  return client ? (
    <AgentWorkspace client={client} messages={messages} />
  ) : (
    <div className="ek-editor-react__agent-loading">{messages.connecting}</div>
  );
}
