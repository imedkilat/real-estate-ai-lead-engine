# workflows/

Clean, import-ready n8n workflow files go **here** (`workflows/*.json`). They are produced by `npm run sanitize`.

## How to add or update a workflow

1. In n8n, open the workflow → **⋯ menu → Download**.
2. Put the downloaded file in `workflows/raw/` (create the folder if needed). **That folder is git-ignored and must never be committed.**
3. Run `npm run sanitize`. Clean copies appear here and `docs/credentials-required.md` is regenerated.
4. Run `npm run scan`. It must say **Scan clean**.
5. Commit only `workflows/*.json` and `docs/`.

Current files (names are kept as-is when you re-run the sanitizer on exports with the same name):

```
RE-Engine-1-Lead-Capture-Intake.json
RE-Engine-2-Email-Qualification.json
RE-Engine-3-Lead-Scoring-Routing.json
RE-Engine-4-Appointment-Booking.json
RE-Engine-5-Payment-Collection.json
RE-Engine-6-No-Show-Nurture.json
RE-Engine-7-Post-Viewing-Feedback.json
RE-Engine-8-Ops-Monitoring.json
```
