# The owner's console (backlog R6), screenshots

Taken on 19 December 2026 from a local portal on port 3801. The portal signed in to Postgres as
`ride_portal` (database `ride_r6`, the demo seed). The admin's session cookie was signed with the
development fallback secret: local only. Desktop is 1440 px wide; tablet is 834 px, an iPad held
upright. Each image is the full page.

| File | What it shows |
|---|---|
| `desktop-members-before.webp` | Members: the offer as the server states it, "R300, now R150" and "3 months free"; the register form; Nomsa waiting, with the joining fee her approval will raise (R150, the launch offer) |
| `desktop-members-after.webp` | The same page after pressing Approve in the portal: Nomsa is approved on the launch offer, and her badge reads "Joining fee R150.00 unpaid · cannot go online" |
| `desktop-fees.webp` | Fees and offer: the offer in force, a new version of the normal fees, the history (one version, from 1 December 2026), the launch offer with its demo dates, and raising a month's administration fees |
| `desktop-owner.webp` | Owner dashboard, this month: our share (split into running costs and profit) against members' earnings; each section (everyday rides by day and night, event trips, deliveries) with what customers paid, our share and members' earnings; joining and administration fees collected and outstanding; the offer's cost; who is near R500; each member's figures and terms; the three insights, each labelled as a rule |
| `tablet-members.webp`, `tablet-fees.webp`, `tablet-owner.webp` | The same pages on a tablet: the navigation is a rail of labelled icons, and the members table scrolls sideways |

Every figure comes from the database. The demo's rides and delivery were made by the phone-flow
rehearsal (`node scripts/rehearse-phone-flows.mjs http://localhost:3800`, 38 of 38). The launch
offer's dates are demo dates from the seed; the owner sets the real ones on the Fees page.
