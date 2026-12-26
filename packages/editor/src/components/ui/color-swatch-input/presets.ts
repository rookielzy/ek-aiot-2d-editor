export interface IndustrialColorPreset {
  readonly value: string;
  readonly label: string;
}

export const INDUSTRIAL_COLOR_PRESETS: readonly IndustrialColorPreset[] = [
  { value: "#10b981", label: "运行绿 #10b981" },
  { value: "#059669", label: "正常翠绿 #059669" },
  { value: "#2563eb", label: "工艺蓝 #2563eb" },
  { value: "#06b6d4", label: "流体青 #06b6d4" },
  { value: "#f59e0b", label: "警示琥珀 #f59e0b" },
  { value: "#f97316", label: "过载橙 #f97316" },
  { value: "#dc2626", label: "故障红 #dc2626" },
  { value: "#7c3aed", label: "示意紫 #7c3aed" },
  { value: "#64748b", label: "待机灰 #64748b" },
  { value: "#0f172a", label: "深墨黑 #0f172a" },
  { value: "#cbd5e1", label: "金属银 #cbd5e1" },
  { value: "#ffffff", label: "纯白 #ffffff" },
];

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  const shortMatch = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1]!.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const fullMatch = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1]!.toLowerCase()}`;
  }
  return null;
}
