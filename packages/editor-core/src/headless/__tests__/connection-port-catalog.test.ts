import { describe, expect, it } from "vitest";

import {
  createDefaultConnectionPortCatalog,
  resolveConnectionPortCatalog,
  type ConnectionPortCatalog,
} from "../../index";

describe("connection-port authoring catalog", () => {
  it("creates the shared fallback with only process piping and water IDs", () => {
    expect(
      createDefaultConnectionPortCatalog({
        processPipingLabel: "工艺管道",
        waterLabel: "水",
      }),
    ).toEqual({
      categories: [{ id: "process-piping", label: "工艺管道" }],
      media: [{ id: "water", label: "水" }],
    });
  });

  it("preserves stable IDs separately from localized labels", () => {
    const input: ConnectionPortCatalog = {
      categories: [
        { id: "process-piping", label: "工艺管道" },
        { id: "historical-loop", label: "历史回路" },
      ],
      media: [{ id: "steam", label: "蒸汽" }],
    };

    expect(resolveConnectionPortCatalog(input)).toEqual(input);
  });

  it.each([
    [
      "duplicate IDs",
      {
        categories: [{ id: "process-piping", label: "Piping" }],
        media: [
          { id: "water", label: "Water" },
          { id: "water", label: "Aqua" },
        ],
      },
    ],
    [
      "blank IDs",
      {
        categories: [{ id: "process-piping", label: "Piping" }],
        media: [{ id: " ", label: "Water" }],
      },
    ],
    [
      "blank labels",
      {
        categories: [{ id: "process-piping", label: "Piping" }],
        media: [{ id: "water", label: " " }],
      },
    ],
    [
      "missing enabled category",
      {
        categories: [{ id: "historical-loop", label: "Historical" }],
        media: [{ id: "water", label: "Water" }],
      },
    ],
  ])("rejects %s with a bounded configuration error", (_label, catalog) => {
    expect(() => resolveConnectionPortCatalog(catalog as ConnectionPortCatalog)).toThrow(TypeError);
  });
});
