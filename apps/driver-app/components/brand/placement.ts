/**
 * Where the deep ground ends and the logo stands on the two screens the splash turns into, so
 * the splash can land exactly there.
 */
export interface Landing {
  /** Where the ground meets the screen's edge. */
  edge: number;
  dip: number;
  mark: { x: number; y: number; size: number };
}

/** Room the sign-in form needs under the ground. */
const FORM = 268;

/** Welcome: the ground takes what the form leaves, between 230 and 470 points. */
export function welcomeLanding(height: number, top: number, bottom: number): Landing {
  const edge = Math.round(Math.min(470, Math.max(230, height - bottom - FORM - 112)));
  return { edge, dip: 142, mark: { x: 18, y: top + 4, size: 40 } };
}

/** Home: the ground holds the online switch and today's money, so it is taller than the customer app's. */
export function homeLanding(top: number): Landing {
  return { edge: top + 268, dip: 66, mark: { x: 14, y: top + 2, size: 52 } };
}
