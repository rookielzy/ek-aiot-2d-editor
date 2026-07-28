---
status: accepted
---

# Run model orchestration in a thin backend

LangGraph, provider adapters, model credentials and LangSmith run in `apps/agent-server`, while browser packages remain provider-neutral and retain the authoritative canvas, plan compiler and executor. We chose this boundary over browser-direct orchestration to keep credentials and observability off the client, and over server-side canvas execution to avoid creating a second writable document source. LangSmith tracing is optional, production-redacted and fail-open, and the unauthenticated server is strictly loopback-only until a host authentication adapter is supplied.
