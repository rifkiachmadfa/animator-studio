# ADR-007: Local-first Backend

- Status: Accepted for Phase 3 (owner's Phase 3 instructions, 2026-12-27)
- Date: 2026-12-27
- Supersedes: the PostgreSQL, Redis/BullMQ and S3 choices of ADR-001 and `ARCHITECTURE.md`

## Context
Phase 3 targets one owner on one Windows or Linux desktop (`MILESTONE_CLOSURE.md`). Server infrastructure would have to be installed and run for a single user.

## Decision
- Metadata and job state in SQLite, through `better-sqlite3`. Files on the local filesystem, never as BLOBs.
- The render queue is a SQLite table (3C). The worker is a Node.js child process (3D).
- Fastify, bound to loopback. Non-loopback addresses are refused because there is no authentication.
- One process per data directory, enforced by an exclusive SQLite lock. Queue recovery in 3C relies on this: when the API starts, no earlier worker's job can be considered running by another API.
- Application data lives outside the repository.

### Why better-sqlite3
`node:sqlite` needs no dependency, but Node 22, the minimum supported line, still prints an experimental warning for it. `better-sqlite3` is stable and ships Windows and Linux binaries, so no compiler is needed. All access is in `apps/api/src/db` and `storage.ts`, so switching later is contained. Its synchronous calls block the event loop; long work must not run in a query.

## Consequences
- No Docker, database server or network service is needed.
- `.env.example` no longer lists database, Redis or S3 settings.
- The data directory must be on a local disk: SQLite locking is unreliable on network shares.
- Multi-user or remote operation needs a new ADR and security review.
