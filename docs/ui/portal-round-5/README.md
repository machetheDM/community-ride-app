# Round 5: the store owner's portal, three directions (23 December 2026)

The owner found the dashboard plain beside the redesigned customer app. Three directions were drawn as
static mock-ups before any code: the Overview on a desktop (1440) and an upright tablet (820), and the
Orders board. **The owner has not chosen yet.** Nothing in the portal has changed.

- `directions.html`: the page shown to the owner, with what each direction costs and which look rules it changes.
- `a-*`, `b-*`, `c-*`: A Green counter (recommended), B Bright tiles, C Night counter. `before.webp` is the present Overview.
- `src/`: the drawings' source. Every figure is added up from the sample orders in `src/data.mjs`, which stops the
  build if today's orders do not add up. Draw again: `node docs/ui/portal-round-5/src/build.mjs "<path to chrome.exe>" [a|b|c|a-board ...]`.

Dribbble was read on 23 December 2026 for principles only (searches: restaurant merchant dashboard, food
delivery dashboard, green logistics dashboard): one solid field for the main thing, very large figures with a
small drawing beside them, unequal tiles, one owned 3D object, and order stages drawn as a flow. No design, artwork or text was copied.

Contrast was computed with the WCAG 2.2 formula for the new pairs: all text 5.0:1 or more, chart columns 3.1:1 or more.
