import { FIRST_ENABLED_CONNECTION_CATEGORY } from "./commands/topologyCompatibility";

export type ConnectionPortCatalogItem = {
  readonly id: string;
  readonly label: string;
};

export type ConnectionPortCatalog = {
  readonly categories: readonly ConnectionPortCatalogItem[];
  readonly media: readonly ConnectionPortCatalogItem[];
};

export type DefaultConnectionPortCatalogLabels = {
  readonly processPipingLabel: string;
  readonly waterLabel: string;
};

const DEFAULT_LABELS: DefaultConnectionPortCatalogLabels = {
  processPipingLabel: "Process piping",
  waterLabel: "Water",
};

function invalidCatalog(message: string): TypeError {
  return new TypeError(`Invalid connection-port catalog: ${message}`);
}

function resolveItems(value: unknown, namespace: "category" | "medium") {
  if (!Array.isArray(value)) throw invalidCatalog(`${namespace} items must be an array`);
  const ids = new Set<string>();
  return Object.freeze(
    value.map((candidate, index) => {
      if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
        throw invalidCatalog(`${namespace} item ${index} must be an object`);
      }
      const { id, label } = candidate as { id?: unknown; label?: unknown };
      if (typeof id !== "string" || id.length === 0 || id !== id.trim()) {
        throw invalidCatalog(`${namespace} item ${index} must have a non-blank stable ID`);
      }
      if (ids.has(id)) throw invalidCatalog(`duplicate ${namespace} ID "${id}"`);
      if (typeof label !== "string" || label.trim().length === 0) {
        throw invalidCatalog(`${namespace} item "${id}" must have a non-blank label`);
      }
      ids.add(id);
      return Object.freeze({ id, label: label.trim() });
    }),
  );
}

export function createDefaultConnectionPortCatalog(
  labels: DefaultConnectionPortCatalogLabels = DEFAULT_LABELS,
): ConnectionPortCatalog {
  return resolveConnectionPortCatalog({
    categories: [{ id: FIRST_ENABLED_CONNECTION_CATEGORY, label: labels.processPipingLabel }],
    media: [{ id: "water", label: labels.waterLabel }],
  });
}

export function resolveConnectionPortCatalog(input?: ConnectionPortCatalog): ConnectionPortCatalog {
  if (input === undefined) {
    return Object.freeze({
      categories: Object.freeze([
        Object.freeze({
          id: FIRST_ENABLED_CONNECTION_CATEGORY,
          label: DEFAULT_LABELS.processPipingLabel,
        }),
      ]),
      media: Object.freeze([Object.freeze({ id: "water", label: DEFAULT_LABELS.waterLabel })]),
    });
  }
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw invalidCatalog("expected an object");
  }
  const categories = resolveItems(input.categories, "category");
  const media = resolveItems(input.media, "medium");
  if (!categories.some(({ id }) => id === FIRST_ENABLED_CONNECTION_CATEGORY)) {
    throw invalidCatalog(`category "${FIRST_ENABLED_CONNECTION_CATEGORY}" is required`);
  }
  return Object.freeze({ categories, media });
}
