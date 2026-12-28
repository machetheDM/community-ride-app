/**
 * The K route, the customer app's logo (the owner's choice, 22 December 2026), as its parts: a
 * white street with a side road, and the live route that turns off it to a home. On a 1024 grid;
 * the source is docs/ui/kasi-move/new-look/src/logos.mjs, which also writes the launcher icon.
 */
export const GRID = 1024;
export const START = { x: 744, y: 816 } as const;
export const HEAD = { x: 680, y: 288 } as const;
/** The pin's square corner, which it grows out of. */
export const TIP = { x: 532, y: 436 } as const;
export const STREET = "M288 200V824";
export const SIDE_ROAD = "M288 680L448 520";
export const ROUTE = "M744 816L448 520L560 408";
/** 296√2 + 112√2: how long ROUTE is, for drawing it on. */
export const ROUTE_LENGTH = 577;
export const PIN = "M532 436V288A148 148 0 1 1 680 436Z";
export const HOME = "M680 230.6L748 298.6H734V344H626V298.6H612Z";
export const DOOR = "M660 349V293H700V349Z";
export const NODE = { x: 596, y: 668 } as const;
