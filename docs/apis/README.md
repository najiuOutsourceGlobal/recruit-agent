# Worknation and ERP API specs

Both APIs authenticate with tokens. Put each system's API docs or OpenAPI spec here
(`worknation.yaml`, `erp.yaml`), plus a sandbox base URL, then implement the methods in
`packages/adapters/src/live.ts` with `TokenClient`.

The gateway needs these operations (see `packages/adapters/src/types.ts`):

| Operation | System |
| --- | --- |
| Get candidate (first name, phone, email, applied role, documents status, site) | Worknation |
| Find candidate by phone number | Worknation |
| Save screening answers | Worknation |
| List / book interview slots | Worknation or ERP (to confirm which owns slots) |
| Send interview invite email (Worknation registration + assessment link, typing practice link) | Worknation |
| Update candidate status | Worknation |
| Get requisition (role title, site city + address, training duration, start time, start date) | ERP |

Questions to answer from the specs: do tokens expire (and how are they refreshed), rate limits, and webhooks for
status changes.
