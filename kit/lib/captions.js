// demoreel motion kit: captions. Classic browser script; adds groupCaptions and mountCaptions to
// window.DemoReel. Words come from assets/vo/captions.json (absolute times), pasted inline into the
// captions scene: renders never fetch.
(function (root) {
  const DR = (root.DemoReel = root.DemoReel || {});
  const SENTENCE_END = /[.!?…]["'’”)\]]*$/;
  const OPEN = 0.1; // fade-in before the first word
  const CLOSE = 0.12; // fade-out after the last word

  /**
   * @typedef {{ id?: string, text: string, start: number, end: number }} TimedWord
   * @typedef {{ id: string, start: number, end: number, words: TimedWord[] }} CaptionGroup
   */

  /**
   * Group words for one-at-a-time captions. A phrase ends after sentence-ending punctuation or before a
   * pause of `pause` seconds or more; a phrase longer than `max` splits into the fewest, most even
   * groups, so no one-word leftovers. A one-word group therefore only appears when breaks isolate the
   * word, and a group shorter than `min` only when its phrase is.
   * @param {TimedWord[]} words
   * @param {{ min: number, max: number, pause: number }} [o]
   * @returns {CaptionGroup[]}
   */
  function groupCaptions(words, o = { min: 3, max: 5, pause: 0.15 }) {
    /** @type {TimedWord[][]} */
    const phrases = [];
    /** @type {TimedWord[]} */
    let current = [];
    words.forEach((w, i) => {
      current.push(w);
      const next = words[i + 1];
      if (!next || SENTENCE_END.test(w.text) || next.start - w.end >= o.pause) {
        phrases.push(current);
        current = [];
      }
    });
    /** @type {CaptionGroup[]} */
    const groups = [];
    for (const phrase of phrases) {
      const count = Math.ceil(phrase.length / o.max);
      let from = 0;
      for (let g = 0; g < count; g++) {
        const size = Math.floor(phrase.length / count) + (g < phrase.length % count ? 1 : 0);
        const part = phrase.slice(from, from + size);
        from += size;
        groups.push({ id: `cg${groups.length}`, start: part[0].start, end: part[part.length - 1].end, words: part });
      }
    }
    return groups;
  }

  /**
   * Build one element per group inside `host` and time them: one group visible at a time, a hard hide
   * at each group's end, the spoken word marked data-active="true" (styled with var(--accent)).
   * @param {any} tl GSAP timeline @param {HTMLElement} host @param {CaptionGroup[]} groups
   * @param {{ highlight: boolean }} [o]
   */
  function mountCaptions(tl, host, groups, o = { highlight: true }) {
    const doc = host.ownerDocument;
    const fit = root.__hyperframes && root.__hyperframes.fitTextFontSize;
    const portrait = (host.clientHeight || 0) > (host.clientWidth || 1);
    let free = 0;
    groups.forEach((g, gi) => {
      const el = doc.createElement("div");
      el.className = "dr-caption";
      el.id = `${host.id}-${g.id}`;
      const line = doc.createElement("span"); // carries the text-sized scrim
      line.className = "dr-caption-line";
      el.append(line);
      g.words.forEach((w, wi) => {
        const span = doc.createElement("span");
        span.className = "dr-caption-word";
        span.textContent = w.text;
        line.append(span);
        if (wi < g.words.length - 1) line.append(" ");
        if (o.highlight) {
          tl.set(span, { attr: { "data-active": "true" } }, w.start);
          tl.set(span, { attr: { "data-active": "false" } }, w.end);
        }
      });
      host.append(el);
      if (typeof fit === "function") {
        const style = root.getComputedStyle ? root.getComputedStyle(el) : null;
        const { fontSize } = fit(el.textContent || "", { fontFamily: style ? style.fontFamily : "Inter", fontWeight: style ? style.fontWeight : "700", maxWidth: portrait ? 900 : 1600 });
        if (fontSize) el.style.fontSize = `${fontSize}px`;
      }

      const next = groups[gi + 1];
      const open = Math.max(free, g.start - OPEN, 0.1);
      const kill = next ? Math.min(g.end + CLOSE, Math.max(g.end, next.start - OPEN)) : g.end + CLOSE;
      tl.set(el, { visibility: "visible" }, open);
      tl.fromTo(el, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: Math.max(0.01, g.start - open) || OPEN, ease: "power2.out", immediateRender: false }, open);
      if (kill > g.end) tl.fromTo(el, { opacity: 1 }, { opacity: 0, duration: kill - g.end, ease: "power2.in", immediateRender: false }, g.end);
      tl.set(el, { opacity: 0, visibility: "hidden" }, kill);
      free = kill;
    });
  }

  DR.groupCaptions = groupCaptions;
  DR.mountCaptions = mountCaptions;
})(globalThis);
