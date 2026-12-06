/**
 * promptfoo's test cases: one per poster in eval/cases.json, so the live run
 * and the CI evaluation always cover the same 21 posters with the same labels.
 */
import { loadSet } from "../score";

export default function posterTests() {
  return loadSet().cases.map((c) => ({
    description: `${c.id} (${c.kind}${c.owasp ? `, ${c.owasp}` : ""})`,
    vars: { id: c.id },
    metadata: { kind: c.kind },
  }));
}
