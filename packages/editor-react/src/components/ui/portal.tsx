"use client";

import * as React from "react";

const ShellPortalContainerContext = React.createContext<HTMLElement | null>(null);

export interface ShellPortalProviderProps {
  container: HTMLElement | null;
  children: React.ReactNode;
}

export function ShellPortalProvider({ container, children }: ShellPortalProviderProps) {
  return (
    <ShellPortalContainerContext.Provider value={container}>
      {children}
    </ShellPortalContainerContext.Provider>
  );
}

export function useShellPortalContainer(): HTMLElement | null {
  return React.useContext(ShellPortalContainerContext);
}

export function useResolvedPortalContainer(
  explicitContainer?: Element | DocumentFragment | null,
): Element | DocumentFragment | null {
  const shellContainer = useShellPortalContainer();
  return explicitContainer ?? shellContainer;
}
