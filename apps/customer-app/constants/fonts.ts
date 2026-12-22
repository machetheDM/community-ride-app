/**
 * The headline font of the new look (22 December 2026): Geist ExtraBold, 25 KB, loaded behind the
 * splash. For headlines only; small text stays in the phone's own font, which is free, familiar
 * and already there. If the file fails to load the phone's font stands in.
 */
export const HEADLINE = "Geist-ExtraBold";
export const FONT_FILES = { [HEADLINE]: require("../assets/fonts/Geist-ExtraBold.ttf") };

/** Spread over a `type` style: the file is already extra bold, so the weight is not asked for again. */
export const headline = { fontFamily: HEADLINE, fontWeight: "normal" } as const;
