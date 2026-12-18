# Gateway tools

`POST /tools/:name` with `Authorization: Bearer <per-call token>` and `{ "args": {...}, "idempotency_key": "..." }`.
Write tools require `idempotency_key`; a retry with the same key returns the first result.

| Tool | Writes | Args | Returns |
| --- | --- | --- | --- |
| get_call_context | no | – | time_of_day, candidate (first_name, applied_role, documents_submitted), role, site, training |
| record_screening_answer | yes | field, value | ok |
| check_interview_slots | no | preferred? | up to 3 slots at the candidate's site |
| book_interview | yes | slot_id | booking_id, slot |
| send_interview_invite | yes | – | sent, to (needs a booking on this call) |
| check_documents | no | – | submitted, missing[] |
| search_knowledge_base | no | query | passages[] from knowledge/faq.yaml |
| update_candidate_status | yes | status, reason? | ok |
| set_disposition | yes | code | ok; saves answers to Worknation, notifies the dialler webhook |
| transfer_to_recruiter | yes | reason, summary | transfer_uri |

Other endpoints: `POST /calls` (admin key) creates a call and returns its token; `GET /calls/:id`;
`GET /calls/:id/stream` (server-sent events for the demo); `POST /calls/:id/events` (worker reports turns/steps).
