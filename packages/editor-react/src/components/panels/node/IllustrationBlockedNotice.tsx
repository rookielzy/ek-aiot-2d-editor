import { useContext } from "react";
import { allowsIllustration, type CanvasPurpose } from "@ek-aiot/2d-editor-core";

import { useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { getCanvasPurposeOption } from "../../../utils/canvasPurpose";
import { CanvasSettingsNavigationContext } from "../../canvasSettingsNavigation";

export type IllustrationBlockedNoticeProps = {
  scope: "rotation" | "transform" | "emphasis" | "trace" | "rotation-drawer";
  visible?: boolean;
  messages: ReactEditorMessages;
  onBeforeNavigate?: () => void;
};

export function IllustrationBlockedNotice({
  scope,
  visible = true,
  messages,
  onBeforeNavigate,
}: IllustrationBlockedNoticeProps) {
  const { document } = useEditorSnapshot();
  const canvasNav = useContext(CanvasSettingsNavigationContext);

  const purpose: CanvasPurpose = document.canvas.motion?.purpose ?? "monitoring";
  if (!visible || allowsIllustration(purpose)) return null;

  const label = getCanvasPurposeOption(purpose, messages.canvasSettings).label;
  const text = messages.sidebar.illustrationBlockedNotice.replace("{purpose}", label);

  return (
    <div
      className="ek-motion-notice-bar"
      role="status"
      data-testid="illustration-blocked-notice"
      data-notice-scope={scope}
    >
      <span>{text}</span>
      <button
        type="button"
        className="ek-motion-notice-action"
        data-testid="goto-canvas-purpose"
        onClick={() => {
          onBeforeNavigate?.();
          canvasNav?.openCanvasSettings();
        }}
      >
        {messages.sidebar.goToCanvasSettings}
      </button>
    </div>
  );
}
