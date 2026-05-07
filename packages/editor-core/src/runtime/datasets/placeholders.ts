export type RuntimeDatasetVariableValue = string | number | boolean;
export type RuntimeDatasetVariableValues = Record<string, RuntimeDatasetVariableValue>;

export interface RuntimeDatasetPlaceholderError {
  kind: "missing-variable";
  variable: string;
  path: string;
  message: string;
}

export type ResolveRuntimeDatasetTemplateResult =
  | { ok: true; value: string; variables: string[] }
  | { ok: false; error: RuntimeDatasetPlaceholderError };

const PLACEHOLDER_RE = /\$\{([^}]+)\}/g;

function hasOwn(object: RuntimeDatasetVariableValues, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

export function extractRuntimeDatasetPlaceholders(template: string): string[] {
  const out = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_RE)) {
    const name = match[1]?.trim() ?? "";
    if (name.length > 0) out.add(name);
  }
  return [...out];
}

export function resolveRuntimeDatasetStringTemplate(params: {
  template: string;
  variables: RuntimeDatasetVariableValues;
  path?: string;
}): ResolveRuntimeDatasetTemplateResult {
  const path = params.path ?? "(value)";
  const variables: string[] = [];

  let failed: RuntimeDatasetPlaceholderError | null = null;
  const value = params.template.replace(PLACEHOLDER_RE, (_full, rawName: string) => {
    const variable = rawName.trim();
    if (variable.length === 0 || !hasOwn(params.variables, variable)) {
      failed = {
        kind: "missing-variable",
        variable,
        path,
        message:
          variable.length === 0
            ? `Missing variable name at ${path}`
            : `Missing runtime dataset variable "${variable}" at ${path}`,
      };
      return "";
    }

    variables.push(variable);
    return String(params.variables[variable]);
  });

  if (failed) return { ok: false, error: failed };
  return { ok: true, value, variables };
}
