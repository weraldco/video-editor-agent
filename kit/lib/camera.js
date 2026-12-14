// demoreel motion kit: camera. A classic browser script (HyperFrames scene scripts are classic and
// register their timelines synchronously); it adds its functions to window.DemoReel. Node tests import
// it for that side effect.
//
// The camera element (#<scene>-cam) holds the take at stage size with `transform-origin: 0 0`; it
// sits inside the stage box (overflow: hidden). Focus points are viewport CSS px from zoomplan.json.
(function (root) {
  const DR = (root.DemoReel = root.DemoReel || {});

  /** @param {number} n */
  const r3 = (n) => Math.round(n * 1000) / 1000 || 0;
  /** @param {number} v @param {number} lo @param {number} hi */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /**
   * @typedef {{ t: number, dur: number, x: number, y: number, zoom: number, ease: string, readable: boolean }} CameraKey
   * @typedef {{ w: number, h: number, scale: number }} Stage  stage size in frame px; scale = frame px per viewport px
   * @typedef {{ w: number, h: number }} Viewport
   * @typedef {{ scale: number, x: number, y: number }} Transform
   */

  /**
   * Translate (frame px) and scale that put (key.x, key.y) at the stage centre at key.zoom. At zoom ≥ 1
   * the result is clamped so the stage edge never enters the frame (no backdrop shows at the sides).
   * @param {CameraKey} key @param {Stage} stage @param {Viewport} _viewport
   * @returns {Transform}
   */
  function cameraTransform(key, stage, _viewport) {
    const z = key.zoom;
    let x = stage.w / 2 - z * key.x * stage.scale;
    let y = stage.h / 2 - z * key.y * stage.scale;
    if (z >= 1) {
      x = clamp(x, stage.w - z * stage.w, 0);
      y = clamp(y, stage.h - z * stage.h, 0);
    }
    return { scale: r3(z), x: r3(x), y: r3(y) };
  }

  /**
   * One tween per camera key at `t - offset` (offset = where this scene's window starts in the take).
   * Moves that finish before the scene starts become its opening state. Each move is a fromTo from the
   * previous state, so seeking anywhere, in any order, gives the same frame.
   * @param {any} tl GSAP timeline @param {any} el camera element @param {CameraKey[]} keys
   * @param {Stage} stage @param {Viewport} viewport @param {number} [offset]
   */
  function applyCamera(tl, el, keys, stage, viewport, offset = 0) {
    let state = { scale: 1, x: 0, y: 0 };
    let i = 0;
    for (; i < keys.length && keys[i].t - offset + keys[i].dur <= 0; i++) state = cameraTransform(keys[i], stage, viewport);
    tl.set(el, { ...state }, 0);
    for (; i < keys.length; i++) {
      const k = keys[i];
      const to = cameraTransform(k, stage, viewport);
      let at = k.t - offset;
      let duration = k.dur;
      if (at < 0) {
        duration += at;
        at = 0;
      }
      tl.fromTo(el, { ...state }, { ...to, duration: r3(duration), ease: k.ease, immediateRender: false }, r3(at));
      state = to;
    }
  }

  DR.cameraTransform = cameraTransform;
  DR.applyCamera = applyCamera;
})(globalThis);
