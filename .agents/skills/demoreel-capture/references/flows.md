# Flow schema

Use the actual [fixture flow](../../../../fixtures/flows/sample.yaml). app is a URL; viewport is CSS pixels plus scale. Steps auto-wait; failures identify the step and locator. Unknown keys and ambiguous locators are rejected.

```yaml
app: http://localhost:3000
viewport: { width: 1440, height: 900, scale: 2 }
steps:
  - goto: /
  - mark: 02-create
  - click: { role: button, name: "New project" }
  - type: { label: "Project name", text: "Launch week", cps: 14 }
  - press: Enter
  - waitFor: { text: "Launch week" }
  - hold: 1.2
```

Locator objects accept one of role (optional name), label, text, css, testId. Bare strings beginning #, . or [ are CSS; others are visible text. A type action's text is its payload; locate by role/label/css/testId. Scroll supports `{ to: "#activity", duration: 0.8 }`; hover is supported. Actions have short minimum holds; explicit holds give narration/edit space.

Optional auth: .auth/state.json uses login's saved session; clean lists CSS selectors to hide. Do not conceal product limitations. --device "iPhone 15" captures mobile web, not native apps. Event/zoom coordinates are CSS pixels and times are seconds in the take. Takes begin before goto; trim page-load frames in compositions.
