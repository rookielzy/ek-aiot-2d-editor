import type { CoreDataService, SelectedBindingTarget } from "@ek-aiot/2d-editor-core";
import { createContext, useContext } from "react";

export type DataSourcesRuntimeContextValue = {
  readonly selectMeasurement: (target: SelectedBindingTarget) => void;
  readonly service: CoreDataService | null;
  readonly openDataSources: (() => void) | null;
};

const DEFAULT_CONTEXT: DataSourcesRuntimeContextValue = Object.freeze({
  service: null,
  selectMeasurement: () => {},
  openDataSources: null,
});

export const DataSourcesContext = createContext<DataSourcesRuntimeContextValue>(DEFAULT_CONTEXT);

export function useDataSourcesContext(): DataSourcesRuntimeContextValue {
  return useContext(DataSourcesContext);
}
