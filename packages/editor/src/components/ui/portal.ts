import { inject, provide, type InjectionKey, type Ref } from "vue";

export type ShellPortalContainerRef = Readonly<Ref<HTMLElement | null | undefined>>;

const shellPortalContainerKey: InjectionKey<ShellPortalContainerRef> =
  Symbol("EkShellPortalContainer");

export function provideShellPortalContainer(container: ShellPortalContainerRef): void {
  provide(shellPortalContainerKey, container);
}

export function useShellPortalContainer(): ShellPortalContainerRef | null {
  return inject(shellPortalContainerKey, null);
}
