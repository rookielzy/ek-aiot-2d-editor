# Agent Browser Examples

This directory contains small typed examples for browser-side Agent integration. They are intentionally
not a second playground implementation.

Run:

```bash
pnpm typecheck:docs
```

The examples prove:

- browser code can create a runtime client with `createAgentRuntimeClient({ endpoint })`;
- Vue-style and React-style shells receive `agentRuntime` and `agentTarget`;
- redaction, context budget, safe summary budget, and device-info policies come from public
  provider-neutral editor/core types;
- browser snippets do not import server/provider runtime entries or provider credentials.

Server runtime wiring is covered separately in [../agent-runtime](../agent-runtime/README.md).
