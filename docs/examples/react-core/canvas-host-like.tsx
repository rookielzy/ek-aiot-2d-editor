/**
 * 这是一个 **core-only** 的 React 参考实现：用于在 React 中直接接入 `@ek-aiot/2d-editor-core`。
 *
 * 注意：
 * - 该实现会在组件内部维护 `bridgeState`，不经过 `@ek-aiot/2d-editor-react` 的 controller。
 * - 如果你在构建“React 壳层编辑器”，请优先使用 `@ek-aiot/2d-editor-react` 中的 controller + CanvasHost。
 */
import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  createStage,
  type BindingValues,
  type CreateStageOptions,
  type EditorDocument,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  createStageBridgeCallbacks,
  createStageBridgeState,
  replaceDocumentInBridgeState,
  syncStageFromBridgeState,
  type StageBridgeState,
} from "./stage-bridge";

export interface CanvasHostLikeProps {
  document: EditorDocument;
  mode?: StageBridgeState["mode"];
  bindingValues?: BindingValues;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  resolveMaterialByType?: CreateStageOptions["resolveMaterialByType"];
  onBridgeStateChange?: (state: StageBridgeState) => void;
}

export function CanvasHostLike(props: CanvasHostLikeProps): JSX.Element {
  const [bridgeState, setBridgeState] = useState<StageBridgeState>(() =>
    createStageBridgeState({
      document: props.document,
      mode: props.mode,
      bindingValues: props.bindingValues,
    }),
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<StageHandle | null>(null);
  const appliedStateRef = useRef<StageBridgeState | null>(null);

  const stageCallbacks = useMemo(
    () =>
      createStageBridgeCallbacks({
        setBridgeState,
      }),
    [],
  );

  useEffect(() => {
    setBridgeState((previous) => {
      const next = replaceDocumentInBridgeState(previous, props.document);
      if (!props.mode) return next;
      return {
        ...next,
        mode: props.mode,
      };
    });
  }, [props.document, props.mode]);

  useEffect(() => {
    setBridgeState((previous) => ({
      ...previous,
      bindingValues: props.bindingValues ?? {},
    }));
  }, [props.bindingValues]);

  useEffect(() => {
    props.onBridgeStateChange?.(bridgeState);
  }, [bridgeState, props.onBridgeStateChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const stage = createStage(container, {
      mode: bridgeState.mode,
      uiTheme: props.uiTheme ?? DEFAULT_STAGE_UI_THEME,
      uiMessages: props.uiMessages ?? DEFAULT_STAGE_UI_MESSAGES,
      resolveMaterialByType: props.resolveMaterialByType,
      ...stageCallbacks,
    });

    stageRef.current = stage;
    syncStageFromBridgeState(stage, null, bridgeState);
    appliedStateRef.current = bridgeState;

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      stage.setSize({
        width: Math.max(1, Math.round(entry.contentRect.width)),
        height: Math.max(1, Math.round(entry.contentRect.height)),
      });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      stage.destroy();
      stageRef.current = null;
      appliedStateRef.current = null;
    };
  }, [props.resolveMaterialByType, stageCallbacks]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.setUiTheme(props.uiTheme ?? DEFAULT_STAGE_UI_THEME);
  }, [props.uiTheme]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.setUiMessages(props.uiMessages ?? DEFAULT_STAGE_UI_MESSAGES);
  }, [props.uiMessages]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    syncStageFromBridgeState(stage, appliedStateRef.current, bridgeState);
    appliedStateRef.current = bridgeState;
  }, [bridgeState]);

  return <div ref={containerRef} className="h-full w-full" />;
}
