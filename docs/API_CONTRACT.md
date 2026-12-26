# API Contract — Initial Draft

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/v1/packages/import` | Upload and validate production ZIP |
| GET | `/v1/packages/:packageId` | Package metadata and validation report |
| POST | `/v1/projects` | Create project |
| GET | `/v1/projects/:projectId` | Read project and episode index |
| POST | `/v1/renders` | Create render job from package + profile |
| GET | `/v1/renders/:jobId` | Job status/progress/diagnostics |
| POST | `/v1/renders/:jobId/cancel` | Request cancellation |
| GET | `/v1/renders/:jobId/output` | Obtain signed output URL |

All endpoints require authentication except local development health checks. Uploads are quarantined and validated before becoming available to rendering. Exact request/response schemas are to be added in Phase 1.
