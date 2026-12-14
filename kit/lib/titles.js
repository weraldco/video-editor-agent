// demoreel motion kit: title entrances. Classic browser script; adds titleIn to window.DemoReel.
// Animate an element inside a .clip, never the .clip itself.
(function (root) {
  const DR = (root.DemoReel = root.DemoReel || {});

  /** Wrap each word of `el` in an inline-block span once; returns the spans. @param {HTMLElement} el */
  function words(el) {
    const existing = el.querySelectorAll(".dr-word");
    if (existing.length) return Array.from(existing);
    const doc = el.ownerDocument;
    const parts = (el.textContent || "").trim().split(/\s+/);
    el.textContent = "";
    return parts.map((text, i) => {
      const span = doc.createElement("span");
      span.className = "dr-word";
      span.textContent = text;
      el.append(span);
      if (i < parts.length - 1) el.append(" ");
      return span;
    });
  }

  /**
   * Entrance for a title element at time `at` (seconds, scene-local).
   *   stagger — words rise and sharpen one after another
   *   mask    — the line wipes up from behind a clip
   *   scale   — the block settles in from 94 %
   * @param {any} tl GSAP timeline @param {HTMLElement} el
   * @param {"stagger" | "mask" | "scale"} preset @param {number} at
   */
  function titleIn(tl, el, preset, at) {
    switch (preset) {
      case "stagger":
        tl.fromTo(words(el), { opacity: 0, y: 28, filter: "blur(8px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.55, stagger: 0.06, ease: "power3.out" }, at);
        return;
      case "mask":
        tl.fromTo(el, { clipPath: "inset(0% 0% 100% 0%)", y: 40 }, { clipPath: "inset(0% 0% 0% 0%)", y: 0, duration: 0.7, ease: "power4.out" }, at);
        return;
      case "scale":
        tl.fromTo(el, { opacity: 0, scale: 0.94, y: 16 }, { opacity: 1, scale: 1, y: 0, duration: 0.6, ease: "power3.out" }, at);
        return;
      default:
        throw new Error(`titleIn: unknown preset "${preset}" (use stagger, mask or scale)`);
    }
  }

  DR.titleIn = titleIn;
})(globalThis);
