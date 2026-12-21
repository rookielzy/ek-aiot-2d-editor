import type { ConditionRow } from "@ek-aiot/2d-editor-core";
import type { ReactEditorMessages } from "../i18n/messages";
import { DataFieldPicker } from "./panels/node/DataFieldPicker";
import { Button } from "./ui/button";
export function ConditionFields({
  row,
  refresh,
  messages,
}: {
  row: ConditionRow;
  refresh: () => void;
  messages: ReactEditorMessages;
}) {
  return (
    <details open className="min-w-0 border-l pl-2">
      <summary className="cursor-pointer break-words">
        {row.title} · <output name={"result-" + row.path}>{row.result}</output>
        {row.error && (
          <span role="alert" className="text-red-600">
            {" "}
            · {row.error}
          </span>
        )}
      </summary>
      {row.select && (
        <DataFieldPicker
          editable
          motionSlot={row.numeric ? "parameter" : "style"}
          messages={messages}
          binding={row.binding}
          onSample={refresh}
          onChange={row.select}
        />
      )}
      {row.controls.map((x) => (
        <label className="ek-editor-react__field" key={x.name}>
          {x.label}
          {x.options ? (
            <select
              className="ek-editor-react__input"
              name={x.name}
              value={x.value}
              onChange={(e) => x.change(e.currentTarget.value)}
            >
              {x.options.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="ek-editor-react__input"
              name={x.name}
              value={x.value}
              onChange={(e) => x.change(e.currentTarget.value)}
            />
          )}
        </label>
      ))}
      <div className="flex flex-wrap gap-1">
        {row.actions.map((x) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            key={x.name}
            name={x.name}
            onClick={x.run}
          >
            {x.label}
          </Button>
        ))}
      </div>
      {row.children?.map((child) => (
        <ConditionFields key={child.path} row={child} refresh={refresh} messages={messages} />
      ))}
    </details>
  );
}
