---
name: demoreel-capture
description: Use when a demoreel film needs real app UI exploration, repeatable web capture or mobile-web emulation.
---

# Capture real UI

Identify URL, local repo, screenshots or footage first. Phase 1 records web and responsive mobile web. Native iOS/Android, ingest and screenshot import commands are deferred.

Use available Chrome tools for [read-only exploration](references/exploring-with-chrome.md): observe real labels, paths, states and outcomes. Write [flows](references/flows.md) with role/label/text locators, one action per beat, marks and holds. Start from clean, permitted demo state with deliberate fictional records, never customer data or lorem ipsum.

Authentication goes only through `demoreel login <name> --url <url>`: the user signs in. Never open, print or copy .auth/ contents or request credentials. Reference its saved path in the flow.

Run `demoreel capture web <name> --flow <file> --dry-run` before recording; fix failures, then record without that flag. Run `demoreel zoomplan <name> --flow <flow-id>`. Output under assets/ui/<flow-id> includes take.mp4, events.json, screenshots and zoomplan.json.

Preserve existing takes unless replacement is authorized; --force retains take.prev.mp4. Inspect event timing and snapshots. Re-record affected flows only and trim compositions to scene marks and narration.
