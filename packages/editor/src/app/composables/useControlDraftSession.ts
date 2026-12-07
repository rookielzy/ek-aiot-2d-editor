import { onScopeDispose, ref, watch, type ComponentPublicInstance, type Ref } from "vue";

import type {
  ControlDraftCommitResult,
  ControlDraftProjectionDescriptor,
  ControlDraftToken,
} from "../../stores/editor/controlDraftCoordinator";
import { useEditorScopedOwner, useEditorScopedStore } from "../../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../../stores/editorStoreRuntime";

export type UseControlDraftSessionOptions<
  TValue extends string,
  TResult extends ControlDraftCommitResult,
> = {
  readonly targetKey: string | Ref<string>;
  readonly fieldKey: string | Ref<string>;
  readonly enabled: boolean | Ref<boolean>;
  readonly canonicalValue: TValue | Ref<TValue>;
  readonly createProjection?: (value: TValue) => ControlDraftProjectionDescriptor;
  readonly commit: (value: TValue) => TResult;
};

export type ControlDraftSession<TValue extends string, TResult extends ControlDraftCommitResult> = {
  readonly value: Ref<TValue>;
  readonly active: Ref<boolean>;
  readonly begin: () => ControlDraftToken | null;
  readonly input: (value: TValue) => boolean;
  readonly commit: () => TResult | undefined;
  readonly cancel: () => boolean;
  readonly onInput: (value: TValue) => void;
  readonly onBlur: () => void;
  readonly onKeydown: (event: KeyboardEvent) => void;
  readonly colorInputRef: (element: Element | ComponentPublicInstance | null) => void;
  readonly rangeInputRef: (element: Element | ComponentPublicInstance | null) => void;
};

function unwrap<TValue>(value: TValue | Ref<TValue>): TValue {
  return typeof value === "object" && value !== null && "value" in value
    ? (value as Ref<TValue>).value
    : value;
}

export function useControlDraftSession<
  TValue extends string,
  TResult extends ControlDraftCommitResult,
>(options: UseControlDraftSessionOptions<TValue, TResult>): ControlDraftSession<TValue, TResult> {
  const store = useEditorScopedStore();
  const owner = useEditorScopedOwner();
  const runtime = getEditorStoreRuntime(store);
  const coordinator = runtime?.controlDraftCoordinator;
  const value = ref(unwrap(options.canonicalValue)) as Ref<TValue>;
  const active = ref(false);
  let token: ControlDraftToken | null = null;
  let detachNative: (() => void) | null = null;
  let attachedElement: HTMLInputElement | null = null;

  const restore = (): void => {
    token = null;
    value.value = unwrap(options.canonicalValue);
    active.value = false;
  };
  const cancel = (): boolean => {
    const current = token;
    if (!current || !coordinator) return false;
    const canceled = coordinator.cancel(current);
    if (!canceled) restore();
    return canceled;
  };
  const begin = (): ControlDraftToken | null => {
    if (!coordinator || !unwrap(options.enabled)) return null;
    if (token && coordinator.isActive(token)) return token;
    // Focus alone is inert: a draft starts only after the display value diverges from canonical.
    if (value.value === unwrap(options.canonicalValue)) return null;
    token = coordinator.begin({
      owner,
      targetKey: unwrap(options.targetKey),
      fieldKey: unwrap(options.fieldKey),
      changed: true,
      restore,
    });
    active.value = token !== null;
    return token;
  };
  const input = (nextValue: TValue): boolean => {
    value.value = nextValue;
    if (nextValue === unwrap(options.canonicalValue)) {
      cancel();
      return true;
    }
    const current = begin();
    if (!current) return false;
    const descriptor = options.createProjection?.(nextValue);
    if (!descriptor) return true;
    const previewed = coordinator?.preview(current, descriptor) ?? false;
    if (!previewed) restore();
    return previewed;
  };
  const commit = (): TResult | undefined => {
    const current = token;
    if (!current || !coordinator) return undefined;
    const result = coordinator.commit(current, () => options.commit(value.value));
    if (result !== undefined) {
      token = null;
      active.value = false;
    }
    return result;
  };
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  };
  const colorInputRef = (element: Element | ComponentPublicInstance | null): void => {
    if (element === attachedElement) return;
    detachNative?.();
    detachNative = null;
    attachedElement = null;
    if (!(element instanceof HTMLInputElement)) return;
    attachedElement = element;
    const onInput = () => input(element.value as TValue);
    const onCommit = () => commit();
    const onCancel = () => cancel();
    const onKeyup = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
      else if (event.key === "Enter" || event.key === " ") onCommit();
    };
    element.addEventListener("input", onInput);
    element.addEventListener("change", onCommit);
    element.addEventListener("blur", onCommit);
    element.addEventListener("keyup", onKeyup);
    element.addEventListener("pointercancel", onCancel);
    element.addEventListener("lostpointercapture", onCancel);
    detachNative = () => {
      element.removeEventListener("input", onInput);
      element.removeEventListener("change", onCommit);
      element.removeEventListener("blur", onCommit);
      element.removeEventListener("keyup", onKeyup);
      element.removeEventListener("pointercancel", onCancel);
      element.removeEventListener("lostpointercapture", onCancel);
    };
  };
  const rangeInputRef = (element: Element | ComponentPublicInstance | null): void => {
    if (element === attachedElement) return;
    detachNative?.();
    detachNative = null;
    attachedElement = null;
    if (!(element instanceof HTMLInputElement)) return;
    attachedElement = element;
    const onInput = () => input(element.value as TValue);
    const onCommit = () => commit();
    const onCancel = () => cancel();
    const onKeydownNative = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      } else if (event.key === "Enter") {
        event.preventDefault();
        onCommit();
      }
    };
    element.addEventListener("input", onInput);
    element.addEventListener("change", onCommit);
    element.addEventListener("blur", onCommit);
    element.addEventListener("keydown", onKeydownNative);
    element.addEventListener("pointercancel", onCancel);
    detachNative = () => {
      element.removeEventListener("input", onInput);
      element.removeEventListener("change", onCommit);
      element.removeEventListener("blur", onCommit);
      element.removeEventListener("keydown", onKeydownNative);
      element.removeEventListener("pointercancel", onCancel);
    };
  };

  watch(
    () => [
      unwrap(options.canonicalValue),
      unwrap(options.targetKey),
      unwrap(options.fieldKey),
      unwrap(options.enabled),
    ],
    () => {
      cancel();
      value.value = unwrap(options.canonicalValue);
    },
  );
  onScopeDispose(() => {
    detachNative?.();
    detachNative = null;
    attachedElement = null;
    cancel();
  });

  return {
    value,
    active,
    begin,
    input,
    commit,
    cancel,
    onInput: input,
    onBlur: () => commit(),
    onKeydown,
    colorInputRef,
    rangeInputRef,
  };
}
