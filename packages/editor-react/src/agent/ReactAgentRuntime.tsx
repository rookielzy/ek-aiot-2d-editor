import {
  createAgentClient,
  createEditorToolExecutor,
  type AgentClient,
  type AgentClientConfig,
} from "@ek-aiot/2d-editor-agent";
import type { EditorDocument } from "@ek-aiot/2d-editor-core";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { Sheet, SheetPortal, SheetOverlay, SheetContent, SheetTitle } from "../components/ui/sheet";
import { AgentWorkspace } from "../components/agent/AgentWorkspace";
import type { EditorController } from "../controller/editorController";
import type { ReactEditorMessages } from "../i18n/messages";
import { createReactEditorToolPort, type ReactEditorToolHighlightPort } from "./editorToolPort";

export function ReactAgentRuntime({
  config,
  controller,
  highlight,
  messages,
  mobileOpen,
  onMobileClose,
  onRestoreFocus,
  theme,
  cssVars,
}: {
  mobileOpen: boolean;
  onMobileClose: () => void;
  onRestoreFocus: () => void;
  theme: string;
  cssVars: CSSProperties;
  config: AgentClientConfig<EditorDocument>;
  controller: EditorController;
  highlight: ReactEditorToolHighlightPort;
  messages: ReactEditorMessages["agentWorkspace"];
}) {
  const mobileContent = useRef<HTMLDivElement>(null);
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
    <>
      <AgentWorkspace client={client} messages={messages} />
      <Sheet
        open={mobileOpen}
        onOpenChange={(open) => {
          if (!open) onMobileClose();
        }}
      >
        <SheetPortal>
          <div
            className="ek-editor-react"
            data-ek-theme={theme}
            style={{ ...cssVars, display: "contents" }}
          >
            <SheetOverlay className="ek-agent-mobile-backdrop">
              <SheetContent
                ref={mobileContent}
                className="ek-agent-mobile-content"
                aria-label={messages.title}
                aria-describedby={undefined}
                onOpenAutoFocus={(event) => {
                  event.preventDefault();
                  mobileContent.current
                    ?.querySelector<HTMLButtonElement>('[data-testid="agent-workspace-close"]')
                    ?.focus();
                }}
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  onRestoreFocus();
                }}
              >
                <SheetTitle className="ek-shell-sr-only">{messages.title}</SheetTitle>
                <AgentWorkspace client={client} messages={messages} onClose={onMobileClose} />
              </SheetContent>
            </SheetOverlay>
          </div>
        </SheetPortal>
      </Sheet>
    </>
  ) : (
    <div className="ek-editor-react__agent-loading">{messages.connecting}</div>
  );
}
