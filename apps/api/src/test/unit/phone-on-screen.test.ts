import { describe, expect, it } from "@jest/globals";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { maskPhone as customerMask } from "../../../../customer-app/lib/phone";
import { maskPhone as driverMask } from "../../../../driver-app/lib/phone";
import { driverSelfSelect } from "@/lib/views";
import { accessForPath } from "../../../../merchant-portal/src/lib/access";

/**
 * R11 interim (the owner's decision, 21 December 2026): no screen shows anyone's
 * full phone number. A call button may dial the number the API sends during an
 * active job; the screen prints at most the last four digits.
 */
describe.each([
  ["customer app", customerMask],
  ["driver app", driverMask],
])("the %s's masked number", (_app, maskPhone) => {
  it.each([
    ["+27821234567", "••• ••• 4567"],
    ["0821234567", "••• ••• 4567"],
    ["+27 82 123 4567", "••• ••• 4567"],
  ])("shows %s as %s", (full, shown) => {
    expect(maskPhone(full)).toBe(shown);
  });

  it("never contains more than four of the number's digits", () => {
    expect(maskPhone("+27821234567").replace(/\D/g, "")).toBe("4567");
  });

  it.each([undefined, null, "", "12"])("shows nothing for %p", (value) => {
    expect(maskPhone(value)).toBe("");
  });
});

const ROOT = join(__dirname, "../../../../..");
const SCREEN_DIRS = [
  "apps/customer-app/app",
  "apps/customer-app/components",
  "apps/driver-app/app",
  "apps/driver-app/components",
  "apps/merchant-portal/src/app",
  "apps/merchant-portal/src/components",
];

function screens(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return screens(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

const files = SCREEN_DIRS.flatMap((dir) => screens(join(ROOT, dir)));
const nameOf = (path: string) => relative(ROOT, path).replace(/\\/g, "/");

/** True when showing this expression would show a whole phone number. */
function showsPhone(node: ts.Expression): boolean {
  if (ts.isIdentifier(node)) return /phone$/i.test(node.text) && !/^(masked|set)/i.test(node.text);
  if (ts.isPropertyAccessExpression(node)) return /phone$/i.test(node.name.text);
  if (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node)) return showsPhone(node.expression);
  if (ts.isConditionalExpression(node)) return showsPhone(node.whenTrue) || showsPhone(node.whenFalse);
  if (ts.isBinaryExpression(node)) {
    // `phone && <Button/>` shows the right-hand side only.
    const right = showsPhone(node.right);
    return node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? right : right || showsPhone(node.left);
  }
  if (ts.isTemplateExpression(node)) return node.templateSpans.some((span) => showsPhone(span.expression));
  if (ts.isCallExpression(node)) {
    // The two ways a screen may show part of a number.
    if (/^maskPhone$|\.slice\(-4\)$/.test(ts.isIdentifier(node.expression) ? node.expression.text : node.getText())) return false;
    const target = ts.isPropertyAccessExpression(node.expression) ? node.expression.expression : null;
    return node.arguments.some(showsPhone) || (target !== null && showsPhone(target));
  }
  return false;
}

/** Every place a screen's JSX shows a whole number: as text, or in a prop that is not a field's own value. */
function printedNumbers(source: string, fileName = "screen.tsx"): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxExpression(node) && node.expression && showsPhone(node.expression)) {
      const attribute = ts.isJsxAttribute(node.parent) ? node.parent : null;
      const tag = attribute?.parent.parent.tagName.getText() ?? "";
      const fieldValue = /^(value|defaultValue)$/.test(attribute?.name.getText() ?? "") && /input$/i.test(tag);
      const isStyle = attribute?.name.getText() === "style"; // `styles.phone` is a style, not a number
      if (!fieldValue && !isStyle) found.push(node.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("the scan", () => {
  it.each([
    "<Text>{ride.customer.phone}</Text>",
    "<Text>Call {phone}</Text>",
    "<Text>{ride.customer.phone ? <B/> : ride.customer.phone}</Text>",
    "<Text>{`Call ${driver?.user.phone}`}</Text>",
    "<ListRow subtitle={user.phone} />",
    "<IconButton label={`Call ${customer.phone}`} />",
    '<Text>{phone.replace("+27", "0")}</Text>',
    "<Text>{localNumber(user?.phone)}</Text>",
  ])("catches %s", (jsx) => {
    expect(printedNumbers(`const x = ${jsx};`)).toHaveLength(1);
  });

  it.each([
    "<Text>{maskPhone(ride.customer.phone)}</Text>",
    "<Text>{state.phone.slice(-4)}</Text>",
    "<TextInput value={phone} style={styles.phone} />",
    '<input type="hidden" value={state.phone} />',
    "<View>{customer.phone ? <IconButton onPress={() => Linking.openURL(`tel:${customer.phone}`)} /> : null}</View>",
  ])("allows %s", (jsx) => {
    expect(printedNumbers(`const x = ${jsx};`)).toEqual([]);
  });
});

describe("screens", () => {
  it("never show a whole phone number, outside the portal's admin-only pages", () => {
    expect(files.length).toBeGreaterThan(30);
    const printing = files.filter((path) => printedNumbers(readFileSync(path, "utf8"), path).length > 0).map(nameOf);

    // An admin must be able to phone a member or a customer; those pages are
    // audited. No driver, rider, customer or merchant can open one, which is
    // checked here against the portal's own access table rather than a list.
    const open = printing.filter((name) => {
      const page = /^apps\/merchant-portal\/src\/app(\/dashboard\/.+)\/page\.tsx$/.exec(name);
      return !page || accessForPath(page[1]) !== "admin";
    });
    expect(open).toEqual([]);
  });
});

describe("GET /api/drivers/me", () => {
  it("does not send the driver's phone, which no screen of it shows or dials", () => {
    expect(JSON.stringify(driverSelfSelect)).not.toContain('"phone"');
  });
});
