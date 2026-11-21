# AI Real Estate Lead-to-Close Engine (n8n)

An end-to-end automation for real estate agencies: a lead emails in, an AI assistant qualifies them and books the viewing, the CRM fills itself, a post-viewing email captures their decision, and a holding-deposit link goes out when they say yes. Built in [n8n](https://n8n.io) with Gmail, Google Calendar, Airtable, OpenAI, Stripe and Slack.

> **Portfolio / demo project.** Everything here is sandbox-friendly. Use Stripe **test mode** and test leads.

## Demo video

**[▶ Watch the 5-minute walkthrough](https://drive.google.com/file/d/1eU3-4zuqM88NQtlDhlLZHfsvZRklWvDk/view)** — one lead's full journey: email in, AI reply, viewing booked, CRM scoring, post-viewing feedback, and a holding deposit paid in Stripe test mode.

## What it does

```
Lead emails the agency
        │
        ▼
[Engine 2] AI replies by email, asks only for what's missing
        │   (property, name, a specific viewing time; optional: phone, budget, timeline, financing)
        ▼
   Calendar check ── slot busy ──► asks for another time
        │ free
        ▼
   Calendar invite + confirmation email + CRM record
        │
        ▼
[Engine 3] AI scores the lead (Hot / Warm / Cold / Manual Review),
        │   assigns an agent with free capacity, or creates a follow-up
        ▼
[Engine 4] Hot lead already has a viewing booked? → skips the booking-link email
        │
        ▼   ...viewing happens...
[Engine 7] Agent marks viewing complete → lead gets 3 one-click buttons
        │   Reserve / Still deciding / Not for me
        ▼
[Engine 5] "Reserve" → Stripe deposit link → payment → CRM + Slack update

[Engine 8] Runs underneath it all: error alerts + a daily pipeline digest
```

| Workflow | Job |
|---|---|
| **RE Engine 1 – Lead Capture & Intake** | Optional manual intake: a Slack message with a record ID triggers an Airtable lookup/update/insert, then hands the lead to Engine 3. Disabled by default |
| **RE Email Qualification Engine 2** | AI email conversation, calendar booking, confirmation, CRM write |
| **RE Engine 3 – Lead Scoring & Routing** | AI (Gemini) scores the lead, assigns an agent with free capacity, creates follow-ups when none is free, and hands Hot leads to Engine 4 |
| **RE Engine 4 – Appointment Booking** | Receives Hot leads and sends a booking-link email, **unless the lead already has an upcoming appointment** (e.g. booked by Engine 2). Also handles Calendly and webhook bookings, Google Calendar blocking and appointment records |
| **RE Engine 5 – Payment Collection** | Stripe holding-deposit link, payment webhook, duplicate guard |
| **RE Engine 6 – No-Show & Nurture** | Detects no-shows and emails warm leads. Disabled by default. Contains one parked, optional Vapi phone-call node that is not needed |
| **RE Engine 7 – Post-Viewing Feedback** | Three-button feedback email, routes to reserve / nurture / closed |
| **RE Engine 8 – Ops & Monitoring** | Shared error handler (Slack) + 8am pipeline digest |

## Requirements

- An n8n instance (self-hosted or cloud), version 1.x or newer
- Accounts you control, **each with your own credentials**:
  - Gmail (OAuth2)
  - Google Calendar (OAuth2), a calendar for viewings
  - Airtable (Personal Access Token), see [`docs/airtable-schema.md`](docs/airtable-schema.md)
  - OpenAI (API key). The email qualification agent (Engine 2) uses a small chat model
  - Google Gemini (API key). Engine 3 uses it for AI lead scoring
  - Calendly (optional, Engine 4's booking-link path)
  - Slack (for alerts)
  - Stripe, **test mode** (secret key + one Price for the deposit)
  - Vapi (**not needed**). Only a parked, disabled phone-call node in Engine 6 refers to it

## Quick start

1. **Clone** this repo.
2. **Create the Airtable base** from [`docs/airtable-schema.md`](docs/airtable-schema.md).
3. **Import the workflows.** In n8n: *Workflows → Import from file*, in this order so cross-links are easy to fix:
   `Engine 8 → Engine 5 → Engine 4 → Engine 3 → Engine 7 → Engine 2` (then 1 and 6 if you want them). Engines call each other (2 → 3 → 4, 7 → 5, 1 → 3), so the ones being called must exist first. The files are in [`workflows/`](workflows/).
4. **Add your credentials.** Open each node with a red credential warning and pick yours. The full list is in [`docs/credentials-required.md`](docs/credentials-required.md).
5. **Replace the placeholders.** The workflows ship with `REPLACE_...` markers instead of real ids. Open the files in [`workflows/`](workflows/) in a text editor and use **Find & Replace across files** (VS Code: `Ctrl+Shift+H`) **before importing**. [`docs/placeholders.md`](docs/placeholders.md) lists every placeholder, how often it appears and what to put there. The main ones:
   - **1 Airtable base id** (appears ~70 times, one replace fixes all) and **one id per table**. Table placeholders are named after the table (`..._LEADS`, `..._ACTIVITIES`, `..._APPOINTMENTS`, `..._FOLLOW_UPS`, `..._AGENTS`)
   - your Google Calendar id, Slack channel id, Stripe **test** Price id
   - `https://YOUR-N8N-HOST` (your public n8n URL, used by the feedback-email buttons) and `https://calendly.com/YOUR-LINK`
   - `REPLACE_WITH_WORKFLOW_ID` and `REPLACE_WITH_ERROR_WORKFLOW_ID`: leave them. After import, re-select the target in each *Execute Workflow* node and set *Settings → Error workflow* to Engine 8
6. **Publish** Engines 8, 3, 4, 5, 7 and 2 (Engine 2 polls Gmail every minute).
7. **Test it.** Email the connected inbox from another address: *"Hi, I'd like to see the condo on Saturday at 2pm"*, and follow the AI's replies.

## Try the full journey

1. Email the agency inbox as a test lead → answer the AI's questions → get the calendar invite and confirmation.
2. Open Airtable → the lead, the activity log and the appointment are there.
3. Submit the **Mark Viewing Complete** form (Engine 7) with the lead's email.
4. Tap **"I'd like to reserve this unit"** in the feedback email.
5. Pay the Stripe link with a [test card](https://docs.stripe.com/testing) → lead flips to *Paid – Confirmed*, Slack pings.

If you re-test with the same lead, reset **Payment Status** in Airtable first, or Engine 5's duplicate guard will (correctly) skip sending a second link.

## Security: keeping YOUR credentials private

This repo is built so nobody can leak credentials by accident, including you.

- **No credentials ship in the workflow files.** n8n exports reference credentials by ID, and those exports also carry base IDs, channel IDs, price IDs, webhook URLs and e-mail addresses. [`scripts/sanitize.mjs`](scripts/sanitize.mjs) strips all of it.
- **Raw exports are git-ignored** (`workflows/raw/`), so the un-cleaned files can't be committed.
- **A leak scanner** ([`scripts/scan.mjs`](scripts/scan.mjs)) looks for API keys, tokens, IDs, URLs and personal e-mails. A **pre-commit hook** runs it so a dirty commit is blocked.
- **Your credentials stay inside your own n8n.** They are stored encrypted in your instance and never leave it.

If you publish your own fork or update the workflows:

```bash
mkdir -p workflows/raw          # first time only
# export each workflow from n8n (⋯ menu → Download) into workflows/raw/
npm run sanitize                # writes clean copies to workflows/
npm run scan                    # must say "Scan clean"
npm run hooks                   # one-time: enable the pre-commit scan
```

Safety rules:
- Never paste keys into node fields. Use n8n credentials.
- Use Stripe **test** keys for demos.
- If a key ever reaches a public repo, **rotate it immediately** (deleting the commit is not enough).
- Don't use real customer data in test leads.

## Design decisions

This started as a voice-call qualifier and was rebuilt several times: voice → website chat widget → SMS → WhatsApp → **email**. Each earlier option required infrastructure or approvals the client shouldn't have to manage (phone numbers, a new frontend, Meta business verification). Email works with the inbox the agency already has.

Every outbound step is idempotent where it matters (payment links, follow-up tasks, feedback logging), and every workflow reports failures to one shared handler.

## Known limitations

- Engine 2 polls Gmail once a minute, not instant.
- Test data and the sample agency name in the AI prompt (*Messiah Casa Realty*) should be replaced with your own.
- Locations in the test leads were scoped to the Philippines (Asia/Manila time zone). Change the time zone in the AI prompt and workflow settings for your region.
- Engines 1 and 6 are included but disabled by default. Engine 6 also still contains a parked Vapi phone-call step from the earlier voice version; leave it disabled.
- Engine 4 contains a payment hand-off node that is **disabled on purpose**: the deposit is requested after the viewing (Engine 7 → Engine 5), not at booking.
- Engine 5's Stripe trigger registers its webhook when you publish the workflow (use Stripe test mode).
- Imported workflows arrive **inactive**. Publish them yourself once credentials and placeholders are set.

## License

MIT, use it, learn from it, adapt it. No warranty; test thoroughly before using with real customers or real money.
