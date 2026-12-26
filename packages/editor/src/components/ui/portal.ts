import { computed, inject, provide, type ComputedRef, type InjectionKey, type Ref } from "vue";

export type ShellPortalContainerRef = Readonly<Ref<HTMLElement | null | undefined>>;

const shellPortalContainerKey: InjectionKey<ShellPortalContainerRef> =
  Symbol("EkShellPortalContainer");

export function provideShellPortalContainer(container: ShellPortalContainerRef): void {
  provide(shellPortalContainerKey, container);
}

export function useShellPortalContainer(): ShellPortalContainerRef | null {
  return inject(shellPortalContainerKey, null);
}

export function useResolvedPortalTarget(
  explicitTarget: () => string | HTMLElement | undefined,
): ComputedRef<string | HTMLElement | null> {
  const shellContainer = useShellPortalContainer();
  return computed<string | HTMLElement | null>(
    () => explicitTarget() ?? shellContainer?.value ?? null,
  );
}
