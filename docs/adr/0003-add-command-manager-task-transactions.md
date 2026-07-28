---
status: accepted
---

# Add CommandManager task transactions

CommandManager owns an exclusive multi-command task transaction in which subcommands update the live document without creating top-level history entries, then either commit as one composite undo/redo entry or restore the transaction's starting document and history. We chose this over an Agent-owned snapshot rollback or post-hoc history squashing so every mutation path continues to share one authority for validation, locking, rollback and history semantics.
