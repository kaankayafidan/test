// FX: shared motions for all scenes. Every value comes from the briefing (p. 5 "Bewegungen", p. 7, 14, 34).
// Rules: every tween is a fromTo with immediateRender:false so any frame can be seeked in any order;
// initial states are set once at t=0 (FX.hide / FX.set). tl = the scene's paused timeline, t = seconds.
const FX = (() => {
  const IR = { immediateRender: false };
  // Pivot: o.svgOrigin ("540 650", SVG user units) for SVG parts, else o.origin (CSS transform-origin).
  const pivot = (o, def) => (o.svgOrigin ? { svgOrigin: o.svgOrigin, smoothOrigin: false } : { transformOrigin: o.origin ?? def, smoothOrigin: false });
  const list = (x) => (Array.isArray(x) ? x : [x]);

  const set = (tl, el, props, t) => tl.set(el, props, t);
  const hide = (tl, els) => list(els).forEach((el) => tl.set(el, { opacity: 0 }, 0));      // invisible from the first frame
  const tween = (tl, el, from, to, t) => tl.fromTo(el, from, { ...IR, ...to }, t);
  const show = (tl, els, t) => list(els).forEach((el) => tl.set(el, { opacity: 1 }, t));   // hard cut in
  const gone = (tl, els, t) => list(els).forEach((el) => tl.set(el, { opacity: 0 }, t));   // hard cut out
  const fadeIn = (tl, el, t, d = 0.2) => tween(tl, el, { opacity: 0 }, { opacity: 1, duration: d, ease: "none" }, t);
  const fadeOut = (tl, el, t, d = 0.2) => tween(tl, el, { opacity: 1 }, { opacity: 0, duration: d, ease: "none" }, t);
  // Bildwechsel zwischen 2 Stellungen (Auge, Braue, Mund): the new one covers the old one, then the old one goes.
  function swap(tl, a, b, t, d = 0.2) {
    tween(tl, b, { opacity: 0 }, { opacity: 1, duration: d, ease: "none" }, t);
    list(a).forEach((x) => tl.set(x, { opacity: 0 }, t + d));
  }

  // "ploppt auf": 120 auf 100 % in 0,15 s
  function pop(tl, el, t, o = {}) {
    tween(tl, el, { ...pivot(o, "50% 50%"), opacity: 0, scale: o.from ?? 1.2 }, { opacity: 1, scale: o.to ?? 1, duration: 0.15, ease: "power2.out", ...pivot(o, "50% 50%") }, t);
  }
  // "knallt": 140 auf 100 % in 0,12 s, immer mit Geräusch
  function slam(tl, el, t, o = {}) {
    const r = o.rotation ?? 0;
    tween(tl, el, { ...pivot(o, "50% 50%"), opacity: 0, scale: 1.4 * (o.to ?? 1), rotation: r }, { opacity: 1, scale: o.to ?? 1, rotation: r, duration: 0.12, ease: "power3.out", ...pivot(o, "50% 50%") }, t);
  }
  // "klappt auf": von unten nach oben in 0,2 s (flapDown: wieder zu)
  function flap(tl, el, t, o = {}) {
    tl.set(el, { opacity: 1 }, t);
    tween(tl, el, { ...pivot(o, "50% 100%"), scaleY: 0 }, { scaleY: 1, duration: o.d ?? 0.2, ease: "power2.out", ...pivot(o, "50% 100%") }, t);
  }
  function flapDown(tl, el, t, o = {}) {
    tween(tl, el, { ...pivot(o, "50% 100%"), scaleY: 1 }, { scaleY: 0, duration: o.d ?? 0.2, ease: "power2.in", ...pivot(o, "50% 100%") }, t);
    tl.set(el, { opacity: 0 }, t + (o.d ?? 0.2));
  }
  // "fliegt rein": 0,25 s, am Ende abbremsen. Several elements 0,08 s apart. from: left|right|top|bottom, dist in px
  function flyIn(tl, els, t, o = {}) {
    const dist = o.dist ?? 1300;
    const off = { left: { x: -dist, y: 0 }, right: { x: dist, y: 0 }, top: { x: 0, y: -dist }, bottom: { x: 0, y: dist } }[o.from ?? "left"];
    list(els).forEach((el, i) => {
      const t0 = t + i * (o.stagger ?? 0.08);
      tl.set(el, { opacity: 1 }, t0);
      tween(tl, el, { ...off, rotation: o.fromRotation ?? o.rotation ?? 0 }, { x: 0, y: 0, rotation: o.rotation ?? 0, duration: o.d ?? 0.25, ease: "power2.out" }, t0);
    });
  }
  function flyOut(tl, els, t, o = {}) {
    const dist = o.dist ?? 1300;
    const to = { left: { x: -dist }, right: { x: dist }, top: { y: -dist }, bottom: { y: dist } }[o.to ?? "right"];
    list(els).forEach((el, i) => {
      const t0 = t + i * (o.stagger ?? 0.06);
      tween(tl, el, { x: 0, y: 0 }, { ...to, duration: o.d ?? 0.25, ease: "power2.in" }, t0);
      tl.set(el, { opacity: 0 }, t0 + (o.d ?? 0.25));
    });
  }
  // fällt nach unten aus dem Bild (Zettel, Papierknäuel)
  function fall(tl, el, t, o = {}) {
    tween(tl, el, { y: 0, rotation: o.fromRotation ?? 0 }, { y: o.dist ?? 1600, rotation: o.rotation ?? 25, duration: o.d ?? 0.6, ease: "power2.in" }, t);
    tl.set(el, { opacity: 0 }, t + (o.d ?? 0.6));
  }
  // "schneller Zoom": 0,4 s, am Ende abbremsen. origin = Punkt, auf den gezoomt wird
  function zoom(tl, el, t, o = {}) {
    tween(tl, el, { ...pivot(o, "50% 50%"), scale: o.from ?? 1, x: o.fromX ?? 0, y: o.fromY ?? 0 }, { scale: o.to ?? 1.3, x: o.x ?? 0, y: o.y ?? 0, duration: o.d ?? 0.4, ease: "power3.out", ...pivot(o, "50% 50%") }, t);
  }
  // "langsamer Zoom": 100 auf 108 % über 3 s, gleichmäßig
  function slowZoom(tl, el, t, o = {}) {
    tween(tl, el, { ...pivot(o, "50% 50%"), scale: o.from ?? 1 }, { scale: o.to ?? 1.08, duration: o.d ?? 3, ease: "none", ...pivot(o, "50% 50%") }, t);
  }
  // "Handschrift" / "Wischen": von links aufdecken, rund 0,5 s pro Wort (words) oder feste Dauer (d).
  // The element needs no overflow; the clip leaves 12 % slack above/below so ascenders and shadows stay whole.
  function wipe(tl, el, t, o = {}) {
    const d = o.d ?? 0.5 * (o.words ?? 1), dir = o.dir ?? "right";
    const from = { right: "inset(-12% 100% -12% -2%)", left: "inset(-12% -2% -12% 100%)", up: "inset(100% -4% -4% -4%)", down: "inset(-4% -4% 100% -4%)" }[dir];
    tl.set(el, { opacity: 1 }, t);
    tween(tl, el, { clipPath: from }, { clipPath: dir === "up" || dir === "down" ? "inset(-4% -4% -4% -4%)" : "inset(-12% -2% -12% -2%)", duration: d, ease: o.ease ?? "none" }, t);
    return t + d;
  }
  // Balken von unten nach oben aufdecken
  const wipeUp = (tl, el, t, d = 0.4) => wipe(tl, el, t, { dir: "up", d, ease: "power2.out" });
  // "Linie zeichnen" (Faden, Strich): el = <path pathLength="1" class="fx-stroke">, 0,4 s
  function draw(tl, el, t, d = 0.4) {
    tween(tl, el, { opacity: 1, strokeDashoffset: 1 }, { opacity: 1, strokeDashoffset: 0, duration: d, ease: "power1.inOut", autoRound: false }, t);
  }
  // "Wellen beim Tippen": 2 Kreise in 0,3 s. w1, w2 = <div class="fx-wave"> (Mitte auf dem Tipp-Punkt) or the package waves
  function waves(tl, w1, w2, t, o = {}) {
    [w1, w2].forEach((w, k) => tween(tl, w, { opacity: 0.95, scale: 0.35, transformOrigin: "50% 50%" }, { opacity: 0, scale: o.to ?? 1.5, duration: 0.3, ease: "power1.out", transformOrigin: "50% 50%" }, t + k * 0.12));
    [w1, w2].forEach((w, k) => tl.set(w, { opacity: 0 }, t + k * 0.12 + 0.3));
  }
  // Tippen: finger dips 0,08 s down and up
  const tap = (tl, el, t, o = {}) => tween(tl, el, { scale: 1, ...pivot(o, "50% 0%") }, { scale: 0.93, duration: 0.08, yoyo: true, repeat: 1, ease: "power1.inOut", ...pivot(o, "50% 0%") }, t);
  // Pendeln um die Reißzwecke: deg nach links und rechts, 0,6 s pro Schwung, schon in Bewegung ab t.
  // Returns {end, rot}: time and angle at which it stops; follow with settle().
  function swing(tl, el, t, d, o = {}) {
    const deg = o.deg ?? 8, leg = o.leg ?? 0.6, n = Math.max(1, Math.floor(d / leg));
    tween(tl, el, { rotation: -deg, ...pivot(o, "50% 0%") }, { rotation: deg, duration: leg, ease: "sine.inOut", yoyo: true, repeat: n - 1, ...pivot(o, "50% 0%") }, t);
    return { end: t + n * leg, rot: n % 2 ? deg : -deg };
  }
  const settle = (tl, el, t, fromRot, o = {}) => tween(tl, el, { rotation: fromRot, ...pivot(o, "50% 0%") }, { rotation: o.to ?? 0, duration: o.d ?? 0.3, ease: "power2.out", ...pivot(o, "50% 0%") }, t);
  // KARTE ANPINNEN (Ad 1, p. 7): Karte fliegt in 0,25 s rein, Reißzwecke knallt in 0,12 s drauf, Karte wackelt einmal nach.
  // o.from, o.dist: fly-in direction; o.rotation: resting angle of the card. card's transform-origin = the pin. Returns the end time.
  function pin(tl, card, pinEl, t, o = {}) {
    const r = o.rotation ?? 0, org = o.origin ?? "50% 6%";
    flyIn(tl, card, t, { from: o.from ?? "bottom", dist: o.dist ?? 1300, rotation: r, fromRotation: r + (o.spin ?? 6) });
    if (pinEl) slam(tl, pinEl, t + 0.25);
    const w = o.wobble ?? 4;
    tween(tl, card, { rotation: r, transformOrigin: org }, { rotation: r - w, duration: 0.09, ease: "sine.out", transformOrigin: org }, t + 0.37);
    tween(tl, card, { rotation: r - w, transformOrigin: org }, { rotation: r + w * 0.6, duration: 0.13, ease: "sine.inOut", transformOrigin: org }, t + 0.46);
    tween(tl, card, { rotation: r + w * 0.6, transformOrigin: org }, { rotation: r, duration: 0.13, ease: "sine.inOut", transformOrigin: org }, t + 0.59);
    return t + 0.72;
  }
  // sanftes Pulsieren / Leuchten in Schleife: scale or opacity between a and b, `beat` s per half cycle
  function breathe(tl, el, t, d, o = {}) {
    const beat = o.beat ?? 0.6, n = Math.max(1, Math.floor(d / beat));
    const a = o.opacity ? { opacity: o.opacity[0] } : { scale: o.scale?.[0] ?? 1 }, b = o.opacity ? { opacity: o.opacity[1] } : { scale: o.scale?.[1] ?? 1.05 };
    tween(tl, el, { ...a, ...pivot(o, "50% 50%") }, { ...b, duration: beat, ease: "sine.inOut", yoyo: true, repeat: n - 1, ...pivot(o, "50% 50%") }, t);
  }
  // Pfeil nach unten hüpft: 2 kurze Hüpfer, danach alle `every` s wieder, bis `end`
  function hop(tl, el, t, end, o = {}) {
    for (let k = t; k < end - 0.45; k += o.every ?? 2.5) tween(tl, el, { y: 0 }, { y: o.dist ?? 14, duration: 0.2, ease: "sine.inOut", yoyo: true, repeat: 3 }, k);
  }
  return { set, hide, show, gone, tween, fadeIn, fadeOut, swap, pop, slam, flap, flapDown, flyIn, flyOut, fall, zoom, slowZoom, wipe, wipeUp, draw, waves, tap, swing, settle, pin, breathe, hop };
})();
