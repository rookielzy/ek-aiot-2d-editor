import type { RequirementInput } from "../providers/types.js";

export function requirementMessages(input: RequirementInput) {
  return [
    {
      role: "system" as const,
      content:
        "Analyze a canvas editing request. Return JSON only. Identify critical ambiguity before planning. " +
        "Use stable node IDs from the projection; never invent selectors, coordinates, paths, commands, or risk labels. " +
        'Shape: {"status":"ready","intent":{"summary":string,"requestedOperations":string[],"targetNodeIds":string[]}} ' +
        'or {"status":"clarification","intent":same,"question":{"id":string,"prompt":string}}.',
    },
    {
      role: "user" as const,
      content: JSON.stringify({
        currentMessage: input.userMessage,
        conversation: input.conversation,
        projection: input.projection,
        capabilities: input.capabilities,
      }),
    },
  ];
}
