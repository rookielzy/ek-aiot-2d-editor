export const SINGLE_LINE_TEXT_TYPE = "text_single" as const;
export const MULTI_LINE_TEXT_TYPE = "text_multi" as const;

export function isTextNodeType(type: string): boolean {
  return type === SINGLE_LINE_TEXT_TYPE || type === MULTI_LINE_TEXT_TYPE;
}

export function isSingleLineTextType(type: string): boolean {
  return type === SINGLE_LINE_TEXT_TYPE;
}

export function normalizeTextForNodeType(type: string, text: string): string {
  if (!isSingleLineTextType(type)) return text;
  return text.replace(/\r?\n/g, " ");
}
