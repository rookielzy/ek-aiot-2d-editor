import type { PolicyRow, ROTATION_FEEDBACK_LABELS } from "@ek-aiot/2d-editor-core";
export function PolicyFields({
  rows,
  prefix,
  labels,
  change,
}: {
  rows: PolicyRow[];
  prefix?: string;
  labels: typeof ROTATION_FEEDBACK_LABELS.zh;
  change: (row: PolicyRow, choice: string, text?: string) => void;
}) {
  return (
    <>
      {" "}
      {rows.length > 0 && (
        <details className="ek-motion-advanced">
          <summary>{labels.fallback}</summary>
          {rows.map((row) => (
            <div key={prefix ? prefix + "-" + row.reason : row.name} className="grid min-w-0 gap-1">
              <label>
                {row.label}
                <select
                  name={prefix ? prefix + "-" + row.reason : row.name}
                  className="ek-editor-react__input"
                  value={row.choice}
                  onChange={(event) => change(row, event.target.value)}
                >
                  {row.choices.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {row.choice === "substitute" && (
                <input
                  aria-label={row.label + " · " + labels.substitute}
                  name={(prefix ? prefix + "-" + row.reason : row.name) + "-value"}
                  className="ek-editor-react__input"
                  value={row.text}
                  onChange={(event) => change(row, row.choice, event.target.value)}
                />
              )}
            </div>
          ))}
        </details>
      )}
    </>
  );
}
