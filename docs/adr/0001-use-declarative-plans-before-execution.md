---
status: accepted
---

# Use declarative plans before execution

The Canvas AI Agent generates a versioned, declarative `CanvasChangePlan` that is validated, dry-run, compiled and approved before any live canvas mutation. We chose this over an iterative LLM tool loop because the user must be able to review the complete semantic impact, destructive changes must be classified deterministically, and execution must remain reproducible across model providers; commands, coordinates, paths and arbitrary patches therefore stay outside the model protocol.
