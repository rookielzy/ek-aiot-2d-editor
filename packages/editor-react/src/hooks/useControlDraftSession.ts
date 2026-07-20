import { useCallback, useEffect, useRef, useState } from "react";

import type {
  ControlDraftCommitResult,
  ControlDraftProjectionDescriptor,
  ControlDraftToken,
} from "../controller/controlDraftCoordinator";
import { getEditorControllerControlDraftCoordinator } from "../controller/editorController";
import { useEditorController } from "./useEditorController";

export type UseControlDraftSessionOptions<
  TValue extends string,
  TResult extends ControlDraftCommitResult,
> = {
  readonly targetKey: string;
  readonly fieldKey: string;
  readonly enabled: boolean;
  readonly canonicalValue: TValue;
  readonly createProjection?: (value: TValue) => ControlDraftProjectionDescriptor;
  readonly commit: (value: TValue) => TResult;
};

export type ControlDraftSession<TValue extends string, TResult extends ControlDraftCommitResult> = {
  readonly value: TValue;
  readonly active: boolean;
  readonly begin: () => ControlDraftToken | null;
  readonly input: (value: TValue) => boolean;
  readonly commit: () => TResult | undefined;
  readonly cancel: () => boolean;
  readonly onFocus: () => void;
  readonly onInput: (value: TValue) => void;
  readonly onBlur: () => void;
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  readonly colorInputRef: (element: HTMLInputElement | null) => void;
};

type NativeColorListeners = {
  readonly element: HTMLInputElement;
  readonly detach: () => void;
};

export function useControlDraftSession<
  TValue extends string,
  TResult extends ControlDraftCommitResult,
>(options: UseControlDraftSessionOptions<TValue, TResult>): ControlDraftSession<TValue, TResult> {
  const controller = useEditorController();
  const coordinator = getEditorControllerControlDraftCoordinator(controller);
  const [value, setValue] = useState(options.canonicalValue);
  const [active, setActive] = useState(false);
  const tokenRef = useRef<ControlDraftToken | null>(null);
  const valueRef = useRef(value);
  const canonicalValueRef = useRef(options.canonicalValue);
  const optionsRef = useRef(options);
  const colorListenersRef = useRef<NativeColorListeners | null>(null);

  valueRef.current = value;
  canonicalValueRef.current = options.canonicalValue;
  optionsRef.current = options;

  const restoreDisplay = useCallback(() => {
    tokenRef.current = null;
    const canonicalValue = canonicalValueRef.current;
    valueRef.current = canonicalValue;
    setValue(canonicalValue);
    setActive(false);
  }, []);

  const cancel = useCallback((): boolean => {
    const token = tokenRef.current;
    if (!token) return false;
    const canceled = coordinator.cancel(token);
    if (!canceled) restoreDisplay();
    return canceled;
  }, [coordinator, restoreDisplay]);

  const begin = useCallback((): ControlDraftToken | null => {
    const currentOptions = optionsRef.current;
    if (!currentOptions.enabled) return null;
    const currentToken = tokenRef.current;
    if (currentToken && coordinator.isActive(currentToken)) return currentToken;

    let token: ControlDraftToken | null = null;
    token = coordinator.begin({
      targetKey: currentOptions.targetKey,
      fieldKey: currentOptions.fieldKey,
      restore: () => {
        if (tokenRef.current?.generation !== token?.generation) return;
        restoreDisplay();
      },
    });
    tokenRef.current = token;
    setActive(true);
    return token;
  }, [coordinator, restoreDisplay]);

  const input = useCallback(
    (nextValue: TValue): boolean => {
      const token = begin();
      if (!token) return false;
      valueRef.current = nextValue;
      setValue(nextValue);
      const createProjection = optionsRef.current.createProjection;
      if (!createProjection) return true;
      const previewed = coordinator.preview(token, createProjection(nextValue));
      if (!previewed) restoreDisplay();
      return previewed;
    },
    [begin, coordinator, restoreDisplay],
  );

  const commit = useCallback((): TResult | undefined => {
    const token = tokenRef.current;
    if (!token) return undefined;
    const nextValue = valueRef.current;
    const result = coordinator.commit(token, () => optionsRef.current.commit(nextValue));
    if (result !== undefined) {
      tokenRef.current = null;
      setActive(false);
    }
    return result;
  }, [coordinator]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>): void => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    },
    [cancel, commit],
  );

  const detachColorListeners = useCallback(() => {
    colorListenersRef.current?.detach();
    colorListenersRef.current = null;
  }, []);

  const colorInputRef = useCallback(
    (element: HTMLInputElement | null): void => {
      detachColorListeners();
      if (!element) return;

      const onInput = (): void => {
        input(element.value as TValue);
      };
      const onChange = (): void => {
        commit();
      };
      const onBlur = (): void => {
        commit();
      };
      const onKeyUp = (event: KeyboardEvent): void => {
        if (event.key === "Escape") cancel();
        else if (event.key === "Enter" || event.key === " ") commit();
      };
      const onPointerCancel = (): void => {
        cancel();
      };

      element.addEventListener("input", onInput);
      element.addEventListener("change", onChange);
      element.addEventListener("blur", onBlur);
      element.addEventListener("keyup", onKeyUp);
      element.addEventListener("pointercancel", onPointerCancel);
      element.addEventListener("lostpointercapture", onPointerCancel);

      const detach = (): void => {
        element.removeEventListener("input", onInput);
        element.removeEventListener("change", onChange);
        element.removeEventListener("blur", onBlur);
        element.removeEventListener("keyup", onKeyUp);
        element.removeEventListener("pointercancel", onPointerCancel);
        element.removeEventListener("lostpointercapture", onPointerCancel);
      };
      colorListenersRef.current = { element, detach };
    },
    [begin, cancel, commit, detachColorListeners, input],
  );

  useEffect(() => {
    cancel();
    const canonicalValue = options.canonicalValue;
    valueRef.current = canonicalValue;
    setValue(canonicalValue);
  }, [
    cancel,
    controller,
    options.canonicalValue,
    options.enabled,
    options.fieldKey,
    options.targetKey,
  ]);

  useEffect(() => {
    const listeners = colorListenersRef.current;
    return () => {
      listeners?.detach();
      if (colorListenersRef.current === listeners) colorListenersRef.current = null;
      const token = tokenRef.current;
      if (token) coordinator.cancel(token);
    };
  }, [coordinator]);

  return {
    value,
    active,
    begin,
    input,
    commit,
    cancel,
    onFocus: () => {
      begin();
    },
    onInput: (nextValue) => {
      input(nextValue);
    },
    onBlur: () => {
      commit();
    },
    onKeyDown,
    colorInputRef,
  };
}
