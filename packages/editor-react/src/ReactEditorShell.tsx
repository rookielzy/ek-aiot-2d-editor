import {
  type BindingValues,
  type EditorDocument,
  type EditorMode,
  type MaterialItem,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
} from "@ek-aiot/2d-editor-core";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CanvasHost, type CanvasHostProps } from "./CanvasHost";
import { EditorToolbar } from "./components/EditorToolbar";
import {
  createEditorController,
  type CreateEditorControllerOptions,
  type EditorController,
  type EditorDocumentChangeMeta,
} from "./controller/editorController";
import { EditorControllerProvider } from "./controller/editorControllerContext";
import { useEditorHotkeys } from "./hooks/useEditorHotkeys";
import {
  type DeepPartial,
  type ReactEditorMessages,
  resolveReactEditorMessages,
} from "./i18n/messages";

export type ReactEditorShellProps = {
  className?: string;
  style?: CSSProperties;
  canvasClassName?: string;
  canvasStyle?: CSSProperties;
  controller?: EditorController;
  initialDocument?: EditorDocument;
  initialHeadlessState?: CreateEditorControllerOptions["initialHeadlessState"];
  initialMode?: EditorMode;
  initialBindingValues?: BindingValues;
  initialMaterials?: MaterialItem[];
  mode?: EditorMode;
  bindingValues?: BindingValues;
  materials?: MaterialItem[];
  hotkeys?: boolean;
  messages?: DeepPartial<ReactEditorMessages>;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onDocumentChange?: (doc: EditorDocument, meta: EditorDocumentChangeMeta) => void;
  onStageHandleChange?: CanvasHostProps["onStageHandleChange"];
  children?: ReactNode;
};

type ReactEditorShellContentProps = Pick<
  ReactEditorShellProps,
  | "className"
  | "style"
  | "canvasClassName"
  | "canvasStyle"
  | "hotkeys"
  | "uiTheme"
  | "uiMessages"
  | "onStageHandleChange"
  | "children"
> & {
  messages: ReactEditorMessages;
};

function ReactEditorShellContent({
  className,
  style,
  canvasClassName,
  canvasStyle,
  hotkeys = true,
  messages,
  uiTheme,
  uiMessages,
  onStageHandleChange,
  children,
}: ReactEditorShellContentProps) {
  const stageRef = useRef<StageHandle | null>(null);

  useEditorHotkeys({ enabled: hotkeys });

  const setStageHandle = useCallback(
    (handle: StageHandle | null) => {
      stageRef.current = handle;
      onStageHandleChange?.(handle);
    },
    [onStageHandleChange],
  );

  const getStageHandle = useCallback((): StageHandle => {
    const handle = stageRef.current;
    if (!handle) throw new Error(messages.feedback.canvasNotReady);
    return handle;
  }, [messages.feedback.canvasNotReady]);

  const zoomBy = useCallback(
    (multiplier: number) => {
      getStageHandle().zoomBy(multiplier);
    },
    [getStageHandle],
  );

  const resetView = useCallback(() => {
    getStageHandle().resetView();
  }, [getStageHandle]);

  const fitToWorld = useCallback(() => {
    getStageHandle().fitToWorld();
  }, [getStageHandle]);

  const getPngBlob = useCallback(
    async (pixelRatio: 1 | 2 | 3): Promise<Blob> => {
      return await getStageHandle().exportPng({ pixelRatio });
    },
    [getStageHandle],
  );

  const rootClassName = ["ek-editor-react", className].filter(Boolean).join(" ");
  return (
    <div className={rootClassName} style={style}>
      <div className="ek-editor-react__frame">
        <EditorToolbar
          messages={messages}
          getPngBlob={getPngBlob}
          zoomBy={zoomBy}
          resetView={resetView}
          fitToWorld={fitToWorld}
        />

        <div className="ek-editor-react__body">
          {children ? <aside className="ek-editor-react__side-slot">{children}</aside> : null}
          <main className="ek-editor-react__canvas-panel">
            <CanvasHost
              className={canvasClassName}
              style={canvasStyle}
              uiTheme={uiTheme}
              uiMessages={uiMessages}
              onStageHandleChange={setStageHandle}
            />
          </main>
        </div>
      </div>
    </div>
  );
}

export function ReactEditorShell(props: ReactEditorShellProps) {
  const onDocumentChangeRef = useRef(props.onDocumentChange);
  onDocumentChangeRef.current = props.onDocumentChange;

  const [ownedController] = useState(() =>
    createEditorController({
      initialDocument: props.initialDocument,
      initialHeadlessState: props.initialHeadlessState,
      initialMode: props.mode ?? props.initialMode,
      initialBindingValues: props.bindingValues ?? props.initialBindingValues,
      initialMaterials: props.materials ?? props.initialMaterials,
      onDocumentChange: (doc, meta) => onDocumentChangeRef.current?.(doc, meta),
    }),
  );

  const controller = props.controller ?? ownedController;
  const messages = useMemo(() => resolveReactEditorMessages(props.messages), [props.messages]);

  useEffect(() => {
    if (props.mode !== undefined) controller.setMode(props.mode);
  }, [controller, props.mode]);

  useEffect(() => {
    if (props.bindingValues !== undefined) controller.setBindingValues(props.bindingValues);
  }, [controller, props.bindingValues]);

  useEffect(() => {
    if (props.materials !== undefined) controller.setMaterials(props.materials);
  }, [controller, props.materials]);

  return (
    <EditorControllerProvider controller={controller}>
      <ReactEditorShellContent
        className={props.className}
        style={props.style}
        canvasClassName={props.canvasClassName}
        canvasStyle={props.canvasStyle}
        hotkeys={props.hotkeys}
        messages={messages}
        uiTheme={props.uiTheme}
        uiMessages={props.uiMessages}
        onStageHandleChange={props.onStageHandleChange}
      >
        {props.children}
      </ReactEditorShellContent>
    </EditorControllerProvider>
  );
}
