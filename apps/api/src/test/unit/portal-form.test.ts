import { describe, expect, it } from "@jest/globals";
import { createRequire } from "node:module";
import { join } from "node:path";

/** The portal's one form component, tested from the API suite because the portal has no test runner. */

// The portal's own React: rendering its component with the API's copy finds no hooks. The
// component is loaded the same way, because its `@/` imports mean the portal's folders, which
// this app's type-check would look for here.
interface FieldSpec {
  name: string;
  label: string;
  type: "checkbox";
  defaultValue?: string;
}
type Form = (props: { action: () => Promise<object>; fields: FieldSpec[]; submitLabel: string }) => import("react").ReactElement;
const portal = createRequire(join(__dirname, "../../../../merchant-portal/package.json"));
const { createElement } = portal("react") as typeof import("react");
const { renderToStaticMarkup } = portal("react-dom/server") as typeof import("react-dom/server");
const { ActionForm } = portal("./src/components/ActionForm") as { ActionForm: Form };

const html = (field: FieldSpec) =>
  renderToStaticMarkup(createElement(ActionForm, { action: async () => ({}), fields: [field], submitLabel: "Save" }));

describe("a checkbox in a portal form", () => {
  // Left unticked, saving the errand settings marked the owner's fees as placeholders again.
  it("starts ticked when the setting it shows is on", () => {
    expect(html({ name: "ownerDecided", label: "x", type: "checkbox", defaultValue: "on" })).toMatch(/type="checkbox"[^>]*checked/);
  });

  it("starts empty otherwise, so nothing is confirmed for the person", () => {
    expect(html({ name: "agreed", label: "x", type: "checkbox" })).not.toContain("checked");
    expect(html({ name: "ownerDecided", label: "x", type: "checkbox", defaultValue: "" })).not.toContain("checked");
  });
});
