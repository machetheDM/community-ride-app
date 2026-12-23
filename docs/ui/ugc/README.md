# Reports, blocks and terms (ADR 0021), screenshots

Taken on 23 December 2026 in a headless Chrome at phone width (390 px), from the browser previews of both
apps and a local portal, against a throwaway database with the demo seed. Nothing here is a real person,
and none of it has been seen on a phone yet.

| File | What it shows |
|---|---|
| `terms.webp` | The terms after sign-in: the box starts empty; the version someone sees when the terms change, with "Later"; and the `/terms` page, marked a draft |
| `customer-report-and-block.webp` | Customer app: Report and Block on a ride, a store order (the shop can only be reported) and a shopping list; "Blocked people" and where it is in the profile |
| `pharmacy-message.webp` | Reporting one message of the pharmacist's: "Send this message to our team" starts empty; the conversation after blocking the pharmacy |
| `driver-app.webp` | Driver app: Report and Block on a ride and a delivery, the report, an Errand Agent's list when questions are closed, and the profile |
| `portal.webp` | The pharmacist agrees before a first reply; the admin's Reports page with the message the customer chose to send |

Pressed, not only seen: agreeing without the tick (refused), reporting a message with it, blocking and
unblocking, the open question withdrawn by a block, and a list the server refused until the new terms were accepted.
`node scripts/rehearse-phone-flows.mjs` against the same API: 51 of 51.
