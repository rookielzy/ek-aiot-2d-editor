import { describe, expect, it } from "vitest";

import { projectAgentHighlightCandidates } from "../index";

describe("Agent highlight projection", () => {
  it("keeps node candidates separate and numbers connection-port candidates", () => {
    expect(
      projectAgentHighlightCandidates([
        { candidateId: "node-candidate", targetId: "pump", label: "Pump" },
        {
          candidateId: "port-candidate-a",
          targetId: "pump",
          portId: "outlet-a",
          label: "A circuit outlet",
        },
        {
          candidateId: "port-candidate-b",
          targetId: "pump",
          portId: "outlet-b",
          label: "B circuit outlet",
        },
      ]),
    ).toEqual({
      nodes: [{ targetId: "pump", label: "Pump" }],
      ports: [
        { nodeId: "pump", portId: "outlet-a", label: "1" },
        { nodeId: "pump", portId: "outlet-b", label: "2" },
      ],
    });
  });
});
