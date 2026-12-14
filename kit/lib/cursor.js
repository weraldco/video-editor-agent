// demoreel motion kit: cursor. Classic browser script; adds applyCursor to window.DemoReel.
//
// Markup (inside the camera element, so the cursor zooms with the take):
//   <div id="<scene>-cursor" class="dr-cursor">
//     <div class="dr-cursor-ripple"></div>
//     <div class="dr-cursor-body"><img src="kit/assets/cursor.svg" alt=""></div>
//   </div>
// The root moves (x, y); the body scales on press and fades on show/hide; the ripple pulses on press.
// The cursor's top-left corner is the arrow's tip.
(function (root) {
  const DR = (root.DemoReel = root.DemoReel || {});
  /** @param {number} n */
  const r3 = (n) => Math.round(n * 1000) / 1000 || 0;

  /**
   * @typedef {{ t: number, dur: number, x: number, y: number, action: "show" | "move" | "down" | "up" | "hide" }} CursorKey
   * @typedef {{ w: number, h: number, scale: number }} Stage
   */

  /**
   * @param {any} tl GSAP timeline @param {any} el the .dr-cursor root @param {CursorKey[]} keys
   * @param {Stage} stage @param {{ w: number, h: number }} _viewport @param {number} [offset]
   */
  function applyCursor(tl, el, keys, stage, _viewport, offset = 0) {
    const body = el.querySelector(".dr-cursor-body");
    const ripple = el.querySelector(".dr-cursor-ripple");
    /** @param {CursorKey} k */
    const pos = (k) => ({ x: r3(k.x * stage.scale), y: r3(k.y * stage.scale) });

    // Fold keys that finish before this scene starts into the opening state.
    let at = keys.length ? pos(keys[0]) : { x: 0, y: 0 };
    let visible = false;
    let i = 0;
    for (; i < keys.length && keys[i].t - offset + keys[i].dur <= 0; i++) {
      const k = keys[i];
      if (k.action === "show") visible = true;
      if (k.action === "hide") visible = false;
      at = pos(k);
    }
    tl.set(el, { ...at }, 0);
    tl.set(body, { opacity: visible ? 1 : 0, scale: 1 }, 0);
    tl.set(ripple, { opacity: 0, scale: 0.3 }, 0);

    for (; i < keys.length; i++) {
      const k = keys[i];
      const start = r3(Math.max(0, k.t - offset));
      const duration = r3(Math.max(0, k.dur - Math.max(0, offset - k.t)));
      const to = pos(k);
      switch (k.action) {
        case "show":
          tl.set(el, { ...to }, start);
          tl.fromTo(body, { opacity: 0 }, { opacity: 1, duration, ease: "power1.out", immediateRender: false }, start);
          break;
        case "move":
          tl.fromTo(el, { ...at }, { ...to, duration, ease: "power2.inOut", immediateRender: false }, start);
          break;
        case "down":
          tl.fromTo(body, { scale: 1 }, { scale: 0.85, duration, ease: "power2.out", immediateRender: false }, start);
          tl.fromTo(ripple, { opacity: 0.55, scale: 0.3 }, { opacity: 0, scale: 1.8, duration: 0.45, ease: "power2.out", immediateRender: false }, start);
          break;
        case "up":
          tl.fromTo(body, { scale: 0.85 }, { scale: 1, duration, ease: "back.out(2)", immediateRender: false }, start);
          break;
        case "hide":
          tl.fromTo(body, { opacity: 1 }, { opacity: 0, duration, ease: "power1.in", immediateRender: false }, start);
          break;
      }
      at = to;
    }
  }

  DR.applyCursor = applyCursor;
})(globalThis);
