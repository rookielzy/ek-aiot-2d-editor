declare module "react" {
  export type DependencyList = readonly unknown[];

  export interface MutableRefObject<T> {
    current: T;
  }

  export type SetStateAction<S> = S | ((previousState: S) => S);
  export type Dispatch<A> = (value: A) => void;

  export function useEffect(effect: () => void | (() => void), dependencies?: DependencyList): void;
  export function useMemo<T>(factory: () => T, dependencies: DependencyList): T;
  export function useRef<T>(initialValue: T): MutableRefObject<T>;
  export function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
}

declare namespace JSX {
  type Element = unknown;
  interface IntrinsicElements {
    div: {
      ref?: unknown;
      className?: string;
      style?: Record<string, string | number>;
      children?: unknown;
    };
  }
}
