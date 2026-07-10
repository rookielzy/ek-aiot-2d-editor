export type PromptRedactor = (prompt: string) => string;

const labeledAssignmentPattern =
  /\b((?:device|site|asset|customer)(?:[\s_-]*(?:id|identifier|code|no\.?|number|name))?)\s*[:=#]\s*([a-z0-9][a-z0-9._:/-]{3,})/gi;

const qualifiedIdentifierPattern =
  /\b((?:device|site|asset|customer)[\s_-]*(?:id|identifier|code|no\.?|number|name))\s+([a-z0-9][a-z0-9._:/-]{3,})/gi;

const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

/**
 * Masks identifier-shaped prompt fragments while keeping the requested task readable.
 * Hosts with domain-specific identifiers should provide a stronger redactor.
 */
export function redactPrompt(prompt: string): string {
  return prompt
    .replace(labeledAssignmentPattern, (_match, label: string) => `${label}=[redacted]`)
    .replace(qualifiedIdentifierPattern, (_match, label: string) => `${label}=[redacted]`)
    .replace(emailPattern, "[redacted-email]");
}

export function resolvePromptRedactor(redactor?: PromptRedactor): PromptRedactor {
  return redactor ?? redactPrompt;
}
