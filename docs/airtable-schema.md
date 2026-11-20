# Airtable base schema

Create one base (e.g. **RE Lead Engine Base**) with the tables below. Field names must match exactly, because the workflows read and write by name. Create a **Personal Access Token** with `data.records:read`, `data.records:write` and `schema.bases:read` scopes on this base only.

## Leads

| Field | Type | Notes |
|---|---|---|
| Lead Name | Single line text | |
| Email | Email / text | **Used as the match key** (upsert) |
| Phone | Phone / text | |
| Source | Single select | Email, Website, Landing Page, Facebook Ad, Referral, Walk-in |
| Status | Single select | New, Returning, Qualifying, Qualified, Hot - Ready to Book, Warm - Nurture, Cold - Low Priority, Needs Manual Review, Booking Link Sent, Booked, No-Show - Rescheduling, Viewed - Awaiting Feedback, Ready to Reserve, Paid - Confirmed, Closed - Lost |
| Score | Single select | Hot, Warm, Cold, Unscored |
| Property Interest | Single line text | |
| Budget | Single line text | |
| Timeline | Single line text | |
| Financing | Single line text | |
| Preferences | Long text | |
| Appointment Time | Date (with time) | |
| Payment Status | Single select | Unpaid, Link Sent, Paid |
| Last Contacted | Date (with time) | |
| Assigned Agent | Single line text | |
| Activities | Link → Activities | |
| Follow-Ups | Link → Follow-Ups | |
| Appointments | Link → Appointments | |
| Agent | Link → Agents | optional, for routing with capacity |

## Activities

| Field | Type |
|---|---|
| Activity | Single line text |
| Lead | Link → Leads |
| Type | Single select: Call, Email, SMS, Note, Status Change, Automation |
| Direction | Single select: Inbound, Outbound, Internal |
| Summary | Long text |
| Occurred At | Date (with time) |
| Performed By | Single line text |
| External Event ID | Single line text *(used for de-duplication)* |

## Appointments

| Field | Type |
|---|---|
| Appointment | Single line text |
| Lead | Link → Leads |
| Start Time / End Time | Date (with time) |
| Status | Single select: Confirmed, Completed, … |
| Property | Single line text |
| Calendar Event ID | Single line text |
| Outcome | Single select: Proceeding to Reservation, Still Deciding, Not Interested, Needs Manual Review |
| Notes | Long text |

## Follow-Ups

| Field | Type |
|---|---|
| Follow-Up | Single line text |
| Lead | Link → Leads |
| Channel | Single select: Call, Email, … |
| Status | Single select: Pending, Done |
| Priority | Single select: High, Medium, Low |
| Reason | Single line text |
| Due At | Date (with time) |

## Agents (for Engine 3 routing)

Name, Email, Active (checkbox), Max Active Leads, Current Active Leads. Adjust to match how you configure Engine 3's capacity check after import.

> Tip: after importing, the Airtable nodes will ask you to re-select base and table. Pick yours from the dropdown. That is faster than pasting IDs.
