import {
  evaluateRotationFeedback,
  listMotionRules,
  type BindingValues,
  type EditorDocument,
} from "@ek-aiot/2d-editor-core";
import { createStationDocument } from "./station";

export function createHostDocument() {
  const doc = createStationDocument();
  const valve = doc.nodes.find((n) => n.id === "valve")!;
  valve.motion = {
    ...valve.motion,
    events: [
      { id: "follow", event: "click", sourceId: "old-pump", color: "#ea580c" },
      { id: "locate", event: "host", name: "locate", color: "#2563eb" },
    ],
    custom: { id: "station.opening", version: "1", params: { percent: { propertyId: "opening" } } },
  };
  return doc;
}
export function reviewPump(doc: EditorDocument, values: BindingValues) {
  const feedback = doc.nodes.find((n) => n.id === "pump")?.motion?.rotation?.feedback;
  if (feedback) return evaluateRotationFeedback(feedback, values["pump:run"]);
}
export function brokenLink(doc: EditorDocument) {
  return listMotionRules(doc).find(
    (row) => row.nodeId === "valve" && row.eventId === "follow" && row.status === "error",
  );
}
export function repairValve(doc: EditorDocument) {
  const broken = brokenLink(doc);
  const events = doc.nodes.find((n) => n.id === "valve")?.motion?.events;
  if (!events || !doc.nodes.some((n) => n.id === "pump"))
    throw Error("Missing valve events or pump");
  return events.map((rule) =>
    broken && rule.id === broken.eventId ? { ...rule, sourceId: "pump" } : rule,
  );
}
