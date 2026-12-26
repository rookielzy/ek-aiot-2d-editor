import { useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  createDefaultMotionRule,
  motionPickerCatalog,
  resolveImpeller,
  resolvePartMaterial,
  type DeepReadonly,
  type MotionPickerCatalogItem,
  type MotionRequest,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../i18n/messages";
import { useMotionNavigation } from "../../motionNavigation";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import {
  applyDefaultMotionRuleToStore,
  resolveMotionChoiceAnimation,
  resolveMotionChoiceIcon,
} from "./motion/motionUiHelpers";

export interface MotionPickerProps {
  node: DeepReadonly<NodeInstance>;
  editable?: boolean;
  request?: MotionRequest;
  variant?: "primary" | "compact";
  messages: ReactEditorMessages;
  onSelectRule: (ruleId: string) => void;
  onRequestConsumed?: () => void;
}

export function MotionPicker({
  node,
  editable = true,
  request,
  variant = "compact",
  messages,
  onSelectRule,
  onRequestConsumed,
}: MotionPickerProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const nav = useMotionNavigation();
  const locale = nav?.locale ?? (nav?.english ? "en-US" : "zh-CN");
  const mp = messages.motionPanel;
  const labels = messages.sidebar.rotationFeedback;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pendingPropertyIdRef = useRef<string | undefined>(undefined);
  const popoverBodyRef = useRef<HTMLDivElement | null>(null);
  const triggerWrapRef = useRef<HTMLSpanElement | null>(null);

  const sourceMaterial = useMemo(
    () => snapshot.materials.find((material) => material.type === node.type),
    [snapshot.materials, node.type],
  );
  const resolvedMaterial = useMemo(
    () => resolvePartMaterial(node, sourceMaterial, snapshot.materials),
    [node, sourceMaterial, snapshot.materials],
  );
  const resolvedImpeller = useMemo(
    () => resolveImpeller(node, resolvedMaterial),
    [node, resolvedMaterial],
  );

  const catalog = useMemo(
    () =>
      motionPickerCatalog({
        node,
        document: snapshot.document,
        materials: snapshot.materials,
        material: resolvedMaterial,
        locale,
      }),
    [node, snapshot.document, snapshot.materials, resolvedMaterial, locale],
  );

  function focusSearchInput(): void {
    queueMicrotask(() => {
      const input =
        popoverBodyRef.current?.querySelector<HTMLInputElement>('input[role="combobox"]');
      input?.focus();
    });
  }

  function closePicker(): void {
    setOpen(false);
    queueMicrotask(() => {
      triggerWrapRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    });
  }

  useEffect(() => {
    if (open) {
      focusSearchInput();
    } else {
      setQuery("");
      pendingPropertyIdRef.current = undefined;
    }
  }, [open]);

  useEffect(() => {
    if (!editable) setOpen(false);
  }, [editable]);

  useEffect(() => {
    if (request && !request.locate && editable && request.nodeId === node.id) {
      pendingPropertyIdRef.current = request.propertyId;
      setOpen(true);
      onRequestConsumed?.();
    }
  }, [request, editable, node.id, onRequestConsumed]);

  function choose(item: MotionPickerCatalogItem): void {
    if (!editable) return;
    const propertyId = pendingPropertyIdRef.current ?? request?.propertyId;
    setOpen(false);

    if (item.singleton && item.configured && item.existingRuleId) {
      onSelectRule(item.existingRuleId);
      return;
    }

    const created = createDefaultMotionRule(item.choice, {
      node,
      document: snapshot.document,
      materials: snapshot.materials,
      material: resolvedMaterial,
      propertyId,
      locale,
    });
    if (!created) return;

    applyDefaultMotionRuleToStore(controller.actions, node.id, created);
    onSelectRule(created.targetRuleId);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <span ref={triggerWrapRef} className="inline-flex">
        <PopoverTrigger asChild>
          <Button
            type="button"
            name="addMotion"
            data-testid="motion-add-trigger"
            data-ek-ui-control=""
            variant={variant === "primary" ? "default" : "outline"}
            size="sm"
            disabled={!editable || !catalog.available}
            aria-expanded={open}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{mp.addMotionAction}</span>
          </Button>
        </PopoverTrigger>
      </span>
      {editable && catalog.available ? (
        <PopoverContent
          className="ek-motion-picker-popover"
          align="end"
          sideOffset={6}
          data-testid="motion-picker-popover"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusSearchInput();
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <div ref={popoverBodyRef}>
            <Command value={query} onValueChange={setQuery} onEscape={closePicker}>
              <CommandInput
                name="motionSearch"
                data-testid="motion-picker-search"
                placeholder={mp.searchPlaceholder}
                aria-label={labels.searchMotion}
              />
              <CommandList>
                <CommandEmpty data-testid="motion-picker-empty">{mp.noMatchingMotion}</CommandEmpty>
                {catalog.groups.map((group) => (
                  <CommandGroup key={group.id} heading={group.title} data-picker-group={group.id}>
                    {group.items.map((item) => {
                      const IconComponent = resolveMotionChoiceIcon(item.choice);
                      return (
                        <CommandItem
                          key={item.choice}
                          value={item.choice}
                          label={item.label}
                          keywords={item.keywords}
                          name={`motion-${item.choice}`}
                          data-motion-choice={item.choice}
                          data-testid={`motion-choice-${item.choice}`}
                          onSelect={() => choose(item)}
                        >
                          <span className="ek-motion-picker-item-icon" aria-hidden="true">
                            <IconComponent
                              size={14}
                              data-motion-anim={resolveMotionChoiceAnimation(item.choice)}
                            />
                          </span>
                          <span className="ek-motion-picker-item-label">
                            {item.label}
                            {item.choice === "svgRotation" && resolvedImpeller?.svg?.name
                              ? ` · ${resolvedImpeller.svg.name}`
                              : null}
                          </span>
                          {item.singleton && item.configured ? (
                            <Badge variant="secondary" data-testid="motion-picker-configured-badge">
                              {mp.configuredBadge}
                            </Badge>
                          ) : null}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ))}
              </CommandList>
            </Command>
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
