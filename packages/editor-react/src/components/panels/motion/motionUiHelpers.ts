import {
  Activity,
  Cog,
  Droplets,
  Eye,
  Gauge,
  Maximize2,
  MousePointerClick,
  Move,
  Palette,
  Puzzle,
  RefreshCw,
  RotateCw,
  Route,
  Spline,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  MOTION_CHOICE_SLOT_SPEC,
  type MotionHealthStatus,
  type MotionPickerChoice,
  type MotionRuleSlot,
  type MotionStatusReasonCode,
} from "@ek-aiot/2d-editor-core";

import type { BadgeProps } from "../../ui/badge";
import type { ReactEditorMessages } from "../../../i18n/messages";

export {
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  decodeSelectValue,
  parseMotionRuleId,
  resolveMotionChoiceAnimation,
  reorderStyleRules,
  parsePreviewSampleText,
  ruleSupportsSampleInput,
  buildIsolatedRulePreview,
  hasMaterialMotionAssets,
  applyDefaultMotionRuleToStore,
  toggleMotionRuleInStore,
  deleteMotionRuleInStore,
  applyIndependentSourceBinding,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
  type ParsedMotionRuleId,
  type MotionStoreActions,
} from "@ek-aiot/2d-editor-core";

export interface MotionStatusBadgeMeta {
  readonly variant: NonNullable<BadgeProps["variant"]>;
  readonly label: string;
}

export function resolveMotionStatusBadge(
  status: MotionHealthStatus,
  reasonCode: MotionStatusReasonCode,
  messages: ReactEditorMessages["motionPanel"],
): MotionStatusBadgeMeta {
  switch (status) {
    case "live":
      return { variant: "live", label: messages.statusLive };
    case "simulated":
      return {
        variant: "simulated",
        label:
          reasonCode === "ok_simulated"
            ? messages.statusSimulatedContext
            : messages.statusSimulated,
      };
    case "pending":
      return { variant: "pending", label: messages.statusPending };
    case "error":
      return { variant: "error", label: messages.statusError };
    case "disabled":
      return { variant: "secondary", label: messages.statusDisabled };
  }
}

export function resolveMotionSlotIcon(slot: MotionRuleSlot, subKind?: string): LucideIcon {
  switch (slot) {
    case "rotation":
      return subKind === "valve" ? Gauge : RotateCw;
    case "styles":
      return Palette;
    case "flow":
      return Waves;
    case "rangeFill":
      return subKind === "meter" || subKind === "pressure" ? Gauge : Droplets;
    case "mechanical":
      return subKind === "dryer" ? Wind : Cog;
    case "transform":
      switch (subKind) {
        case "move":
          return Move;
        case "scale":
          return Maximize2;
        case "opacity":
          return Eye;
        case "turn":
          return RefreshCw;
        default:
          return Activity;
      }
    case "emphasis":
      return Zap;
    case "trace":
      return Spline;
    case "travel":
      return Route;
    case "events":
      return MousePointerClick;
    case "custom":
      return Puzzle;
  }
}

export function resolveMotionChoiceIcon(choice: MotionPickerChoice): LucideIcon {
  const [slot, subKind] = MOTION_CHOICE_SLOT_SPEC[choice];
  return resolveMotionSlotIcon(slot, subKind);
}
