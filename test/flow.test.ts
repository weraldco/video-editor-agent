import { test } from "node:test";
import assert from "node:assert/strict";
import { FlowError, parseFlow, toLocatorObject } from "../src/lib/flow.ts";

const SPEC_EXAMPLE_YAML = `
app: http://localhost:3000
viewport: { width: 1440, height: 900, scale: 2 }
auth: .auth/state.json
clean:
  - "#cookie-banner"
  - "[data-devtools]"
steps:
  - goto: /dashboard
  - hold: 0.8
  - mark: 02-problem
  - click: { role: button, name: "New project" }
  - type: { label: "Project name", text: "Launch week", cps: 14 }
  - press: Enter
  - waitFor: { text: "Launch week" }
  - hold: 1.2
  - scroll: { to: "#activity", duration: 0.8 }
`;

const Y = (s: string) => `app: http://x\n${s}`;

test("spec example parses with defaults", () => {
  const f = parseFlow(SPEC_EXAMPLE_YAML);
  assert.equal(f.steps.length, 9);
  assert.equal(f.holdAfter, 0.8);
  assert.deepEqual(f.viewport, { width: 1440, height: 900, scale: 2 });
  assert.deepEqual(f.clean, ["#cookie-banner", "[data-devtools]"]);
  assert.equal(f.auth, ".auth/state.json");
});

test("minimal flow gets every default", () => {
  const f = parseFlow(Y("steps: [{ goto: / }]"));
  assert.deepEqual(f.viewport, { width: 1440, height: 900, scale: 2 });
  assert.deepEqual(f.clean, []);
  assert.equal(f.holdAfter, 0.8);
  assert.equal(f.auth, undefined);
});

test("type step keeps locator and text", () =>
  assert.deepEqual(parseFlow(Y(`steps: [{ type: { label: "Name", text: "Hi" } }]`)).steps[0], {
    type: { label: "Name", text: "Hi", cps: 14 },
  }));

test("scroll gets its default duration", () =>
  assert.deepEqual(parseFlow(Y(`steps: [{ scroll: { to: "Pricing" } }]`)).steps[0], { scroll: { to: "Pricing", duration: 0.8 } }));

test("unknown step key names the step", () => assert.throws(() => parseFlow(Y(`steps: [{ goto: "/" }, { tap: "x" }]`)), /step 2 \(tap\)/));
test("hold must be positive", () => assert.throws(() => parseFlow(Y(`steps: [{ hold: -1 }]`)), /step 1 \(hold\)/));
test("missing app is an error", () => assert.throws(() => parseFlow("steps: []"), /app/));
test("errors are FlowErrors", () => assert.throws(() => parseFlow(Y(`steps: [{ press: "" }]`)), FlowError));

test("a step with two keys is rejected", () =>
  assert.throws(() => parseFlow(Y(`steps: [{ goto: "/", hold: 1 }]`)), /step 1 \(goto, hold\): one action per step/));

test("a locator with two kinds is rejected", () =>
  assert.throws(() => parseFlow(Y(`steps: [{ click: { text: "a", css: ".b" } }]`)), /step 1 \(click\)/));

test("type without text is rejected", () => assert.throws(() => parseFlow(Y(`steps: [{ type: { label: "Name" } }]`)), /step 1 \(type\).*text/));

test("invalid YAML is a FlowError", () => assert.throws(() => parseFlow("app: [unclosed"), FlowError));

test("bare strings are text, selector-looking strings are css", () => {
  assert.deepEqual(toLocatorObject("Sign in"), { text: "Sign in" });
  assert.deepEqual(toLocatorObject("#activity"), { css: "#activity" });
  assert.deepEqual(toLocatorObject("[data-x]"), { css: "[data-x]" });
  assert.deepEqual(toLocatorObject({ role: "button", name: "Go" }), { role: "button", name: "Go" });
});
