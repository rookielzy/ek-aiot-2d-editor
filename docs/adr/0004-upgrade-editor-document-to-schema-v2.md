---
status: accepted
---

# Upgrade EditorDocument to schema v2

Persisted material ports, semantic pipe endpoints and explicit binding resolution upgrade `EditorDocument` to schema v2, with a deterministic v1-to-v2 migration that preserves existing geometry-only pipes without inferring endpoints. We chose a new version over optional v1 fields because an older editor must reject unsupported semantics rather than reopen and silently discard topology or pending-binding state.
