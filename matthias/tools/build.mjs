#!/usr/bin/env node
// 5 Loom-Ads "Erfolgsmethode" (Matthias Neumann): one HyperFrames project per ad and format (5 x 4:5/9:16 = 10).
// Full-frame scenes: each scene draws its background over the whole picture and arranges its elements per format
// from the injected FMT object (briefing p. 4: hook y, motif zone, "Mehr dazu" zone, circle and caption zones).
//
//   node tools/build.mjs [--only ad3,ad5] [--formats 4x5] [--out build] [--placeholder]
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const P = (...a) => path.join(ROOT, ...a);
const args = parseArgs(process.argv.slice(2));
const OUT = path.resolve(ROOT, args.out || "build");
const ONLY = args.only ? args.only.split(",") : null;
const FORMATS = (args.formats || "4x5,9x16").split(",");
const FORCE_PLACEHOLDER = !!args.placeholder;

const SEG = JSON.parse(fs.readFileSync(P("src/segments.json"), "utf8"));
const METRICS = JSON.parse(fs.readFileSync(P("tools/poppins700.json"), "utf8")).adv;
const FX_JS = fs.readFileSync(P("src/fx.js"), "utf8");
const FX_CSS = fs.existsSync(P("src/fx.css")) ? fs.readFileSync(P("src/fx.css"), "utf8") : "";
const SFX = fs.existsSync(P("assets/sfx/sfx.json")) ? JSON.parse(fs.readFileSync(P("assets/sfx/sfx.json"), "utf8")) : {};

// Briefing p. 4 (Maße und Technik). circle: big = first 2 s, then small; margin = distance to the frame edge.
const FORMAT = {
  "4x5": { W: 1080, H: 1350, hook: [60, 170], motif: [190, 1030], more: [880, 1030], bottomFree: 1350,
    circle: { big: 300, small: 240, bottom: 1310, margin: 40 }, cap: { cy: 1190, cyCenter: 980, fs: 64 } },
  "9x16": { W: 1080, H: 1920, hook: [290, 400], motif: [420, 1000], more: [860, 1000], bottomFree: 1248,
    circle: { big: 280, small: 220, bottom: 1240, margin: 65 }, cap: { cy: 1130, cyCenter: 940, fs: 60 } },
};
// circle and caption rectangles for an ad ("left" | "center" | "right")
function layout(fmt, pos) {
  const F = FORMAT[fmt], c = F.circle, w = F.W;
  const x = (d) => (pos === "left" ? c.margin : pos === "right" ? w - c.margin - d : (w - d) / 2);
  const big = { x: x(c.big), y: c.bottom - c.big, d: c.big }, small = { x: x(c.small), y: c.bottom - c.small, d: c.small };
  let cap;
  if (pos === "center") cap = { x: c.margin, w: w - 2 * c.margin, cy: F.cap.cyCenter };
  else if (pos === "left") cap = { x: c.margin + c.big + 20, w: w - 2 * c.margin - c.big - 20, cy: F.cap.cy };
  else cap = { x: c.margin, w: w - 2 * c.margin - c.big - 20, cy: F.cap.cy };
  return { F, big, small, cap: { ...cap, h: 200, fs: F.cap.fs } };
}
const BODY_TAIL = 1.2;  // s the last picture holds after the last word (music fades out in the last 0.5 s); ad.tail overrides

// ---------------------------------------------------------------- utilities
function parseArgs(a) {
  const o = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith("--")) continue;
    const k = a[i].slice(2);
    if (i + 1 < a.length && !a[i + 1].startsWith("--")) o[k] = a[++i];
    else o[k] = true;
  }
  return o;
}
const r3 = (x) => Math.round(x * 1000) / 1000;
const readJSON = (f, d = null) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function textWidth(s, px) {
  let w = 0;
  for (const ch of s) w += METRICS[ch] ?? 0.6;
  return w * px;
}
export function norm(tok) {
  return tok
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/(\d),(\d)/g, "$1#$2")
    .replace(/[^a-z0-9äöüß#]/g, "")
    .replace(/#/g, ",");
}
function tokenize(text) {
  return text.split(/\s+/).filter(Boolean).map((t) => ({ text: t, n: norm(t) })).filter((t) => t.n);
}

// Estimated timings for previews before the real voice exists (≈ 3 words/s at 1.05×).
function placeholderWords(script) {
  const out = [];
  let t = 0;
  for (const tok of tokenize(script)) {
    const d = 0.08 + 0.038 * [...tok.n].length;
    out.push({ text: tok.text, start: r3(t), end: r3(t + d) });
    t += d + 0.035;
    if (/[.?!:]["“”]?$/.test(tok.text)) t += 0.28;
    else if (/[,;]$/.test(tok.text)) t += 0.12;
  }
  return out;
}

// Global alignment script tokens ↔ spoken words (Needleman-Wunsch, fuzzy match).
function sim(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const la = a.length, lb = b.length;
  const dp = Array.from({ length: la + 1 }, (_, i) => [i]);
  for (let j = 1; j <= lb; j++) dp[0][j] = j;
  for (let i = 1; i <= la; i++)
    for (let j = 1; j <= lb; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  const r = 1 - dp[la][lb] / Math.max(la, lb);
  return r >= 0.6 ? r : 0;
}
function align(sTok, wTok) {
  const n = sTok.length, m = wTok.length, GAP = -0.4;
  const S = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const B = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) { S[i][0] = i * GAP; B[i][0] = 1; }
  for (let j = 1; j <= m; j++) { S[0][j] = j * GAP; B[0][j] = 2; }
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const s = sim(sTok[i - 1], wTok[j - 1]);
      const d = S[i - 1][j - 1] + (s > 0 ? s : -1);
      const u = S[i - 1][j] + GAP, l = S[i][j - 1] + GAP;
      if (d >= u && d >= l) { S[i][j] = d; B[i][j] = 0; } else if (u >= l) { S[i][j] = u; B[i][j] = 1; } else { S[i][j] = l; B[i][j] = 2; }
    }
  const map = new Array(n).fill(null);
  let i = n, j = m;
  while (i > 0 && j > 0) {
    if (B[i][j] === 0) { if (sim(sTok[i - 1], wTok[j - 1]) > 0) map[i - 1] = j - 1; i--; j--; }
    else if (B[i][j] === 1) i--;
    else j--;
  }
  return map;
}

// Resolve the cue phrases of a scene (copied from the Ablauf table) to times in the spoken words.
function resolveCues(segName, spec, script, words) {
  const sTok = tokenize(script).map((t) => t.n);
  const wTok = words.map((w) => norm(w.text));
  const map = align(sTok, wTok);
  const timeOf = (si, edge) => {
    if (map[si] != null) return edge === "end" ? words[map[si]].end : words[map[si]].start;
    let a = si, b = si;
    while (a >= 0 && map[a] == null) a--;
    while (b < sTok.length && map[b] == null) b++;
    const ta = a >= 0 ? words[map[a]].end : 0;
    const tb = b < sTok.length ? words[map[b]].start : words.at(-1).end;
    return ta + ((si - a) / (b - a)) * (tb - ta);
  };
  const C = {}, E = {}, warn = [];
  let from = 0, fromW = 0;
  for (const [name, raw] of Object.entries(spec.cues || {})) {
    const c = typeof raw === "string" ? { phrase: raw } : raw;
    const pTok = tokenize(c.phrase).map((t) => t.n);
    // 1. the phrase as actually spoken (cut voice): exact token match in the spoken words
    const findW = (start) => {
      for (let i = start; i + pTok.length <= wTok.length; i++) if (pTok.every((p, k) => wTok[i + k] === p)) return i;
      return -1;
    };
    let wHit = findW(c.anywhere ? 0 : fromW);
    if (wHit < 0) wHit = findW(0);
    if (wHit < 0 && c.optional) { C[name] = null; E[name] = null; continue; }
    if (wHit >= 0) {
      if (!c.anywhere) fromW = wHit;
      C[name] = r3(words[wHit + (c.word ?? 0)].start + (c.offset ?? 0));
      E[name] = r3(words[wHit + pTok.length - 1].end);
      continue;
    }
    // 2. else: the phrase in the briefing script, mapped onto the spoken words by alignment
    let hit = -1;
    const search = (start) => {
      for (let i = start; i + pTok.length <= sTok.length; i++) if (pTok.every((p, k) => sTok[i + k] === p)) return i;
      return -1;
    };
    hit = search(c.anywhere ? 0 : from);
    if (hit < 0) hit = search(0);
    if (hit < 0) { warn.push(`${segName}: cue "${name}" phrase neither spoken nor in the script: "${c.phrase}"`); C[name] = 0; E[name] = 0; continue; }
    if (!c.anywhere) from = hit;
    const wi = hit + (c.word ?? 0);
    C[name] = r3(timeOf(wi, "start") + (c.offset ?? 0));
    E[name] = r3(timeOf(hit + pTok.length - 1, "end"));
    const matched = pTok.filter((_, k) => map[hit + k] != null).length;
    if (matched / pTok.length < 1) warn.push(`${segName}: cue "${name}" not spoken verbatim (${matched}/${pTok.length} words found): "${c.phrase}" → ${C[name]} s`);
  }
  return { C, E, warn };
}

// ---------------------------------------------------------------- scene templates
function fill(tpl, vars) {
  return tpl.replace(/\$\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
}
// Package graphics (KAAN_Grafiken_5-Loom-Ads): G("A1-07") -> path of the original (assets/paket/A1-07.png), or of the
// small copy taken from the briefing PDF while the package is missing. GS("A1-07") -> [w, h] at 1x (caption in the PDF).
const SIZES = fs.existsSync(P("src/paket.json")) ? JSON.parse(fs.readFileSync(P("src/paket.json"), "utf8")) : {};
const missing = new Set();
function graphic(id) {
  for (const f of [`assets/paket/${id}.png`, `assets/paket/${id}.svg`, `assets/paket/${id}.jpg`]) if (fs.existsSync(P(f))) return f;
  const proxy = `assets/paket_proxy/${id}.png`;
  if (!fs.existsSync(P(proxy))) throw new Error(`graphic ${id} is neither in assets/paket nor in assets/paket_proxy`);
  missing.add(id);
  return proxy;
}
function graphicSize(id) {
  if (!SIZES[id]) throw new Error(`no size for graphic ${id} in src/paket.json`);
  return SIZES[id].size;
}
function buildScene(segName, ctx) {
  const file = P("src/scenes", `${segName}.html`);
  let src;
  if (fs.existsSync(file)) src = fs.readFileSync(file, "utf8");
  else src = placeholderScene(segName);
  const evalExpr = (expr) => {
    const f = new Function("C", "E", "DUR", "WORDS", "FMT", "G", "GS", "F", "AD", "HAS", `return (${expr});`);
    const v = f(ctx.C, ctx.E, ctx.DUR, ctx.WORDS, ctx.FMTDATA, graphic, graphicSize, (a, b) => (ctx.FMTDATA.fmt === "4x5" ? a : b), ctx.AD, (f) => fs.existsSync(P(f)));
    return typeof v === "number" ? String(r3(v)) : String(v);
  };
  src = src.replace(/\{\{([\s\S]+?)\}\}/g, (_, e) => evalExpr(e));
  // inject shared CSS + runtime data + FX helpers
  src = src.replace(/<style>/, `<style>\n${FX_CSS}\n`);
  const ad = ctx.AD || {};
  const data = `const C = ${JSON.stringify(ctx.C)};\nconst E = ${JSON.stringify(ctx.E)};\nconst DUR = ${r3(ctx.DUR)};\nconst WORDS = ${JSON.stringify(ctx.WORDS.map((w) => [w.text, w.start, w.end]))};\nconst AD = ${JSON.stringify({ nr: ad.nr, key: ad.key, color: ad.color })};\nconst FMT = ${JSON.stringify(ctx.FMTDATA)};\n`;
  src = src.replace(/<script>/, `<script>\n${data}${FX_JS}\n`);
  return src;
}
function placeholderScene(segName) {
  return `<template>
  <style>#root { position: absolute; inset: 0; background: #fff; } #${segName}-ph { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font: 700 60px 'Poppins'; color: #9CA3AF; }</style>
  <div id="root" data-composition-id="${segName}" data-width="1080" data-height="1920">
    <div id="${segName}-ph" class="clip" data-start="0" data-duration="{{DUR}}">${segName}</div>
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    window.__timelines["${segName}"] = tl;
  </script>
</template>`;
}

// ---------------------------------------------------------------- captions
// 8 px black outline (Untertitel-Spec) as a ring of text-shadows: round corners, no miter spikes
// like -webkit-text-stroke produces on "v", "A", "W".
const OUTLINE = [[8, 40], [5, 24], [2.5, 12]]
  .flatMap(([r, n]) => Array.from({ length: n }, (_, k) => `${(r * Math.cos((2 * Math.PI * k) / n)).toFixed(2)}px ${(r * Math.sin((2 * Math.PI * k) / n)).toFixed(2)}px 0 #000`))
  .join(", ");
const SENT_END = /[.?!:]["“”]?$/;
const COMMA = /[,;]["“”]?$/;
// Untertitel: Zahlen als Ziffern ("neun Jahre" → "9 Jahre", "zehnmal" → "10 Mal"). "Null" (the pocket)
// and the articles ein/eine/einen stay words.
const NUM = { zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12,
  fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, hundert: 100, tausend: "1.000" };
function digits(text) {
  const m = text.match(/^([„"]?)([A-Za-zÄÖÜäöüß]+)(.*)$/);
  if (!m) return text;
  const low = m[2].toLowerCase();
  if (low in NUM) return `${m[1]}${NUM[low]}${m[3]}`;
  const mal = low.match(/^(.+)mal$/);
  if (mal && mal[1] in NUM) return `${m[1]}${NUM[mal[1]]} Mal${m[3]}`;
  return text;
}
function captionTokens(words) {
  const toks = [];
  for (const w0 of words) {
    const w = { ...w0, text: digits(w0.text) };
    const t = w.text.replace(/[.,;:]+(["“”]?)$/, "$1");
    if (/^prozent[.,;:?!]*$/i.test(w.text) && toks.length && /^\d+(,\d+)?$/.test(toks.at(-1).text)) {
      const prev = toks.at(-1);
      prev.text = `${prev.text} %`;
      prev.end = w.end;
      prev.brk = SENT_END.test(w.text) ? 2 : COMMA.test(w.text) ? 1 : 0;
      continue;
    }
    if (!t) continue;
    toks.push({ text: t, start: w.start, end: w.end, brk: SENT_END.test(w.text) ? 2 : COMMA.test(w.text) ? 1 : 0 });
  }
  return toks;
}
function layoutLines(texts, maxW, gap, fsMax = 64) {
  // returns {fs, lines} with ≤ 2 lines, or null
  for (let fs = fsMax; fs >= 44; fs -= 2) {
    const lines = [];
    let cur = [], w = 0;
    let ok = true;
    for (const t of texts) {
      const tw = textWidth(t, fs);
      if (tw > maxW) { ok = false; break; }
      const nw = cur.length ? w + gap + tw : tw;
      if (nw <= maxW) { cur.push(t); w = nw; } else { lines.push(cur); cur = [t]; w = tw; }
    }
    if (!ok) continue;
    if (cur.length) lines.push(cur);
    if (lines.length <= 2) return { fs, lines };
    return null;
  }
  return null;
}
function captionGroups(toks, maxW, fsMax) {
  const GAP = 22;
  const groups = [];
  let g = [];
  const flush = () => { if (g.length) groups.push(g); g = []; };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (g.length) {
      const prev = g.at(-1);
      const pause = t.start - prev.end;
      const fits = layoutLines([...g, t].map((x) => x.text), maxW, GAP, fsMax);
      if (g.length >= 3 || prev.brk || pause >= 0.35 || !fits) flush();
    }
    g.push(t);
  }
  flush();
  return groups.map((gr, i) => {
    const lay = layoutLines(gr.map((x) => x.text), maxW, GAP, fsMax) || { fs: 44, lines: [gr.map((x) => x.text)] };
    const next = groups[i + 1];
    const start = gr[0].start;
    let end = gr.at(-1).end + 0.25;
    if (next) end = next[0].start - gr.at(-1).end < 0.6 ? next[0].start : Math.min(end, next[0].start);
    return { words: gr, start, end, ...lay };
  });
}
function captionsHtml(words, fmt, total, ad) {
  const { F, cap } = layout(fmt, ad.circle);
  const groups = captionGroups(captionTokens(words), cap.w, cap.fs);
  if (groups.length) groups[0].start = 0; // subtitles are on screen from frame 1 (see sketches)
  let wi = 0;
  const sets = [];
  const html = groups
    .map((g, gi) => {
      let k = 0;
      const lines = g.lines
        .map((line) => `<div class="capl" style="font-size:${g.fs}px">${line.map(() => { const w = g.words[k++]; const id = `cap-w${wi++}`; w.id = id; return `<span id="${id}" class="capw">${esc(w.text)}</span>`; }).join("")}</div>`)
        .join("");
      g.words.forEach((w, j) => {
        const on = gi === 0 && j === 0 ? 0 : w.start;
        const off = j + 1 < g.words.length ? g.words[j + 1].start : g.end;
        sets.push(`tl.set("#${w.id}", { color: "${ad.color}" }, ${r3(on)});`, `tl.set("#${w.id}", { color: "#FFFFFF" }, ${r3(Math.max(on + 0.04, off))});`);
      });
      const end = Math.min(g.end, total);
      const lift = ad.circle === "center" && fmt === "9x16" && g.start < BIG_S + 0.4 ? " capup" : "";
      return `    <div id="cap-g${gi}" class="clip capg${lift}" data-start="${r3(g.start)}" data-duration="${r3(Math.max(0.05, end - g.start))}">${lines}</div>`;
    })
    .join("\n");
  return `<template>
  <style>
    #root { position: absolute; inset: 0; pointer-events: none; }
    .capg { position: absolute; left: ${cap.x}px; top: ${cap.cy - cap.h / 2}px; width: ${cap.w}px; height: ${cap.h}px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
    .capup { margin-top: -26px; }
    .capl { display: block; white-space: nowrap; font-family: 'Poppins'; font-weight: 700; line-height: 80px; }
    .capw { display: inline-block; margin: 0 11px; color: #FFFFFF; text-shadow: ${OUTLINE}; }
  </style>
  <div id="root" data-composition-id="cap" data-width="${F.W}" data-height="${F.H}" data-layout-allow-caption-zone>
${html}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    ${sets.join("\n    ")}
    window.__timelines["cap"] = tl;
  </script>
</template>`;
}

// ---------------------------------------------------------------- root composition
const SILHOUETTE = `<svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%"><rect width="100" height="100" fill="#DDE3EA"/><circle cx="50" cy="40" r="17" fill="#9CA3AF"/><path d="M18 100 C18 72 33 62 50 62 C67 62 82 72 82 100 Z" fill="#9CA3AF"/></svg>`;
const FONTS = [["Poppins", 700], ["Caveat", 400], ["Caveat", 700], ["Permanent Marker", 400, "PermanentMarker"]]
  .map(([f, w, file]) => `@font-face { font-family: '${f}'; font-weight: ${w}; src: url('assets/fonts/${file || f}-${w}.woff2') format('woff2'); }`).join("\n      ");
const BIG_S = 2;        // Kreis 0 bis 2 s groß (briefing p. 2, 4)
const RING = 6;         // light ring around the circle (see the preview pictures)

function rootHtml(v) {
  const L = layout(v.fmt, v.ad.circle), F = L.F;
  const s = v.seg;
  const total = s.dur;
  const B = L.big, sm = r3(L.small.d / L.big.d);
  const origin = { left: "0% 100%", center: "50% 100%", right: "100% 100%" }[v.ad.circle];
  const cam = s.media?.cam ? `<video id="mat-v" class="clip" src="${s.media.cam}" data-start="0" data-duration="${r3(total)}" muted playsinline></video>` : SILHOUETTE;
  const audio = [];
  if (s.media?.voice) audio.push(`<audio id="vo" class="clip" src="${s.media.voice}" data-start="0" data-duration="${r3(Math.min(total, s.media.duration))}" data-volume="1"></audio>`);
  v.sfx.forEach((x, i) => audio.push(`<audio id="sfx-${i}" class="clip" src="${x.src}" data-start="${r3(x.start)}" data-duration="${r3(x.dur)}" data-volume="${x.vol}"></audio>`));
  if (fs.existsSync(P(v.music))) audio.push(`<audio id="music" class="clip" src="${v.music}" data-start="0" data-duration="${total}" data-volume="0.1" data-fade-out="0.5"></audio>`);
  const zoomSets = (s.media?.cuts || []).filter((t) => t > 0.05 && t < total - 0.05).sort((a, b) => a - b)
    .map((t, i) => `tl.set("#mat-z", { scale: ${i % 2 === 0 ? 1.08 : 1} }, ${r3(t)});`).join("\n      ");
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${F.W}, height=${F.H}" />
    <title>${v.name}</title>
    <script src="assets/lib/gsap.min.js"></script>
    <style>
      ${FONTS}
      @font-face { font-family: 'Poppins'; font-weight: 700; src: url('assets/fonts/Poppins-700-ext.woff2') format('woff2'); unicode-range: U+0100-024F, U+1E00-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${F.W}px; height: ${F.H}px; overflow: hidden; background: #000000; }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; }
      /* Matthias im Kreis: heller Ring, darin die Kamera; 0 bis 2 s Ø ${B.d}, danach Ø ${L.small.d} (nur Transform) */
      #mat { position: absolute; left: ${B.x}px; top: ${B.y}px; width: ${B.d}px; height: ${B.d}px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 6px 22px rgba(0, 0, 0, 0.35); transform-origin: ${origin}; z-index: 30; }
      #mat-m { position: absolute; inset: ${RING}px; border-radius: 50%; overflow: hidden; background: #DDE3EA; }
      #mat-z { position: absolute; inset: 0; transform-origin: 50% 40%; }
      #mat-z video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${F.W}" data-height="${F.H}" data-fps="30">
      <div id="${v.ad.scene}" data-composition-id="${v.ad.scene}" data-composition-src="compositions/${v.ad.scene}.html" data-start="0" data-duration="${r3(total)}" data-track-index="1" data-track-kind="graphics" data-width="${F.W}" data-height="${F.H}"></div>
      <div id="mat"><div id="mat-m"><div id="mat-z" data-layout-allow-overflow>
          ${cam}
      </div></div></div>
      <div id="cap" data-composition-id="cap" data-composition-src="compositions/cap.html" data-start="0" data-duration="${total}" data-track-index="5" data-track-kind="captions" data-width="${F.W}" data-height="${F.H}"></div>
      ${audio.join("\n      ")}
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.fromTo("#mat", { scale: 1 }, { scale: ${sm}, duration: 0.4, ease: "power1.inOut", immediateRender: false }, ${BIG_S});
      ${zoomSets}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;
}

// ---------------------------------------------------------------- main
function segment(ad) {
  const seg = ad.key;
  const real = !FORCE_PLACEHOLDER && readJSON(P("data/timing", `${seg}.words.json`));
  const words = real && real.length ? real : placeholderWords(ad.script);
  const media = FORCE_PLACEHOLDER ? null : readJSON(P("data/media", `${seg}.json`));
  const tail = ad.tail ?? BODY_TAIL;
  const dur = media?.duration ? media.duration + tail : words.at(-1).end + tail;
  const spec = readJSON(P("src/scenes", `${ad.scene}.cues.json`), { cues: {} }) || { cues: {} };
  const { C, E, warn } = resolveCues(seg, spec, ad.script, words);
  return { seg, script: ad.script, words, media, dur: r3(dur), spec, C, E, warn, placeholder: !(real && real.length) };
}
function sfxFor(s) {
  const out = [];
  for (const x of s.spec.sfx || []) {
    const def = SFX[x.type];
    if (!def) { s.warn.push(`${s.seg}: unknown sfx type ${x.type}`); continue; }
    let t = x.t != null ? (typeof x.t === "number" ? x.t : new Function("C", "E", "DUR", `return (${x.t});`)(s.C, s.E, s.dur)) : s.C[x.at];
    if (t == null || Number.isNaN(t)) { if (!(x.at in s.C)) s.warn.push(`${s.seg}: sfx cue ${x.at} unresolved`); continue; }
    t += x.offset ?? 0;
    const take = def.takes[(x.take ?? out.length) % def.takes.length];
    out.push({ type: x.type, src: `assets/sfx/${take.file}`, start: Math.max(0, t - take.peak + 1 / 30), dur: take.dur, vol: def.vol, gainDb: def.gainDb ?? 0 });
  }
  return out;
}

fs.mkdirSync(OUT, { recursive: true });
const manifest = [];
const allWarn = new Set();
for (const ad of SEG.ads) {
  if (ONLY && !ONLY.includes(ad.key)) continue;
  const s = segment(ad);
  s.warn.forEach((w) => allWarn.add(w));
  const sfx = sfxFor(s);
  for (const fmt of FORMATS) {
    const name = `${ad.name}_${fmt}`;
    const L = layout(fmt, ad.circle);
    const FMTDATA = { fmt, W: L.F.W, H: L.F.H, hook: L.F.hook, motif: L.F.motif, more: L.F.more, big: L.big, small: L.small, cap: L.cap, circle: ad.circle };
    const music = `assets/music/${ad.key}.wav`;
    const dir = path.join(OUT, name);
    fs.mkdirSync(path.join(dir, "compositions"), { recursive: true });
    const assetsLink = path.join(dir, "assets");
    if (!fs.existsSync(assetsLink)) fs.symlinkSync(path.relative(dir, P("assets")), assetsLink);
    fs.writeFileSync(path.join(dir, "compositions", `${ad.scene}.html`), buildScene(ad.scene, { C: s.C, E: s.E, DUR: s.dur, WORDS: s.words, AD: ad, FMTDATA }));
    fs.writeFileSync(path.join(dir, "compositions", "cap.html"), captionsHtml(s.words, fmt, s.dur, ad));
    fs.writeFileSync(path.join(dir, "index.html"), rootHtml({ name, fmt, ad, seg: s, sfx, music }));
    fs.writeFileSync(path.join(dir, "hyperframes.json"), JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, media: { autoProxy: true } }, null, 2));
    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ id: name, name }, null, 2));
    fs.writeFileSync(path.join(dir, "mix.json"), JSON.stringify({
      name, duration: s.dur, tempo: ad.tempo, placeholder: s.placeholder,
      voice: s.media?.voiceWav ? [{ src: s.media.voiceWav, start: 0 }] : [],
      sfx: sfx.map((x) => ({ src: x.src, start: r3(x.start), gainDb: x.gainDb })), music: fs.existsSync(P(music)) ? music : null,
      ambience: ad.ambience && fs.existsSync(P(ad.ambience)) ? ad.ambience : null,
      cues: s.C,
    }, null, 2));
    manifest.push({ name, dir: path.relative(ROOT, dir), duration: s.dur, placeholder: s.placeholder });
  }
}
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
for (const w of allWarn) console.warn("⚠", w);
if (missing.size) console.warn(`⚠ ${missing.size} package graphics still come from the small PDF copies (assets/paket is missing them)`);
console.log(`built ${manifest.length} file(s) into ${path.relative(ROOT, OUT) || "."}`);
for (const m of manifest) console.log(`  ${m.name}  ${m.duration.toFixed(2)} s${m.placeholder ? "  (placeholder timing)" : ""}`);
