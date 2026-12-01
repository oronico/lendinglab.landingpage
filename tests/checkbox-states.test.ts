import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../client/src/components/ui/checkbox.tsx", import.meta.url), "utf8");
const classes = new Set(source.match(/[\w:\[\]\/.\-=]+/g) ?? []);

const STATES: Record<string, string[]> = {
  "focus ring": ["focus-visible:ring-2", "focus-visible:ring-ring", "focus-visible:ring-offset-2"],
  disabled: ["disabled:cursor-not-allowed", "disabled:opacity-50"],
  checked: ["data-[state=checked]:bg-primary"],
  "unchecked hover": ["enabled:data-[state=unchecked]:hover:bg-primary/10", "enabled:data-[state=unchecked]:in-[label:hover]:bg-primary/10"],
  "unchecked pressed": ["enabled:data-[state=unchecked]:active:bg-primary/20"],
  "checked hover": ["enabled:data-[state=checked]:hover:bg-primary/85", "enabled:data-[state=checked]:in-[label:hover]:bg-primary/85"],
  "checked pressed": ["enabled:data-[state=checked]:active:bg-primary/70"],
};

for (const [state, expected] of Object.entries(STATES)) {
  test(`the shared checkbox has its ${state} look`, () => {
    for (const name of expected) assert.ok(classes.has(name), `missing ${name}`);
  });
}

test("hover and pressed looks never apply to a disabled checkbox", () => {
  const ungated = [...classes].filter((name) => /(^|:)(hover|active|in-\[label:hover\]):bg-/.test(name) && !name.startsWith("enabled:"));
  assert.deepEqual(ungated, []);
});
