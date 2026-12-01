/* Builds presentation/deck.pptx (17 slides): the 12-minute talk (PRESENTATION.md) in the dashboard's design language.
 *
 *   1. .venv/Scripts/python presentation/deck_data.py   -> deck_data.json (every number, copied from reports/)
 *   2. (optional) refresh assets/*.png from the dashboard: see the note at the bottom of this file
 *   3. cd presentation && npm install && npm run build   -> deck.pptx
 *
 * Language (same as the site): graphite and paper grounds, pink as the signal for model B, sage dot-grid plates for
 * figures, windows with black mono title bars that name the file their numbers came from, crop marks around display
 * titles. Fonts are Arial and Courier New so the deck renders the same on any presenter's machine.
 * Speaker notes are the scripts in PRESENTATION.md, read from that file so the two never drift apart. */
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");

const D = require("./deck_data.json");
const ROOT = path.resolve(__dirname, "..");
const OUT = process.env.DECK_OUT || path.join(__dirname, "deck.pptx");

/* ---------------------------------------------------------------- tokens */
const C = {
  ink: "1E1E1E", ink2: "4F4F4C", ink3: "6B6B67", paper: "FBFBFA", white: "F4F4F2", chrome: "DEDEDE", chrome2: "ECECEA",
  rule: "D4D4D0", pink: "F386A1", pinkS: "E8628A", pinkPale: "F0A3B8", pinkDeep: "D9577C", rose: "8E2448", sage: "ABBAB9",
  blue: "2F45E0", grey: "9A9A94", yellow: "F2D04B", green: "0B7A45", red: "C2341C", dim: "B9B9B4", black: "000000",
};
const SERIES = { B: C.pinkS, A: C.ink, R2: C.blue, C: C.pinkPale, R1: C.grey, B_lin: C.rose };
const NAMES = { B: "Model", A: "Top headline APY", R2: "Top base APY, TVL ≥ $10M", C: "Model, diversified", R1: "Largest TVL", B_lin: "Model, linear" };
const SHORT = { B: "B", A: "A", R2: "R2", C: "C", R1: "R1", B_lin: "B lin" };
const SANS = "Arial", MONO = "Courier New";
const W = 13.333, H = 7.5, M = 0.6, BAR = 0.34;
const THEME = {
  name: "Where To Deposit", headFontFace: SANS, bodyFontFace: SANS,
  colors: { dk1: C.ink, lt1: C.paper, dk2: "262626", lt2: C.chrome, accent1: C.pink, accent2: C.sage, accent3: C.blue,
    accent4: C.yellow, accent5: C.green, accent6: C.red, hlink: C.pinkDeep, folHlink: C.rose },
};

/* ---------------------------------------------------------------- number formats (as the dashboard formats them) */
const apy = (v, d = 1) => `${v.toFixed(d)}%`;
const pts = (v, d = 2) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const int = (v) => v.toLocaleString("en-US");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const mon = (iso) => `${MON[+iso.slice(5, 7) - 1]} ’${iso.slice(2, 4)}`;

/* ---------------------------------------------------------------- dot-grid textures (sharp renders an SVG pattern) */
const DPI = 150;
async function dots(w, h, bg, dot, opacity, step = 0.065) {
  const pw = Math.round(w * DPI), ph = Math.round(h * DPI), s = step * DPI, r = Math.max(1.1, s * 0.13);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}"><defs><pattern id="p" width="${s}" height="${s}" patternUnits="userSpaceOnUse">
    <circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="#${dot}" fill-opacity="${opacity}"/></pattern></defs>
    <rect width="100%" height="100%" fill="#${bg}"/><rect width="100%" height="100%" fill="url(#p)"/></svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
const cache = new Map();
async function tex(w, h, kind) {
  const key = `${kind}:${w.toFixed(2)}x${h.toFixed(2)}`;
  if (!cache.has(key)) {
    const spec = { sage: [C.sage, C.ink, 0.28], pink: [C.pink, C.ink, 0.42], dark: [C.ink, "FFFFFF", 0.12], chrome: [C.chrome, C.ink, 0.12] }[kind];
    cache.set(key, await dots(w, h, ...spec));
  }
  return cache.get(key);
}

/* ---------------------------------------------------------------- building blocks */
const shadow = () => ({ type: "outer", blur: 0, offset: 3, angle: 45, color: C.black, opacity: 0.85 });
const tb = (o) => ({ isTextBox: true, margin: 0, fontFace: SANS, color: C.ink, ...o });

/** A terminal window: black title bar (mono label left, source file right), a body, a hard offset shadow. */
function windowBox(s, { x, y, w, h, title, meta, body = C.chrome, bar = C.black, barText = C.white, drop = true, name }) {
  s.addShape("rect", { x, y, w, h, fill: { color: body }, line: { color: C.black, width: 1 }, shadow: drop ? shadow() : undefined, objectName: `${name ?? title} window` });
  s.addShape("rect", { x, y, w, h: BAR, fill: { color: bar }, line: { color: C.black, width: 1 }, objectName: `${name ?? title} title bar` });
  s.addText(title, tb({ x: x + 0.14, y, w: meta ? w * 0.5 : w - 0.6, h: BAR, fontFace: MONO, fontSize: 11, bold: true, color: barText, valign: "middle", fit: "shrink" }));
  if (meta) s.addText(meta, tb({ x: x + w * 0.5, y, w: w * 0.5 - 0.5, h: BAR, fontFace: MONO, fontSize: 8.5, color: barText === C.white ? C.dim : C.ink2, align: "right", valign: "middle" }));
  s.addText("▫ ×", tb({ x: x + w - 0.46, y, w: 0.36, h: BAR, fontFace: MONO, fontSize: 9, color: barText === C.white ? C.dim : C.ink2, align: "right", valign: "middle" }));
  return { x: x + 0.22, y: y + BAR + 0.16, w: w - 0.44, h: h - BAR - 0.32 };
}

/** A sage (or pink) hardware plate with a dot grid, holding one figure under a black label tab. */
async function plate(s, { x, y, w, h, label, value, foot, kind = "sage", valueSize = 34, valueColor = C.ink, name }) {
  s.addImage({ data: await tex(w, h, kind), x, y, w, h, altText: "", objectName: `${name ?? label} plate` });
  s.addShape("rect", { x, y, w, h, fill: { type: "none" }, line: { color: C.ink, width: 1 } });
  const lw = Math.min(w - 0.36, label.length * 0.083 + 0.2);
  s.addShape("rect", { x: x + 0.18, y: y + 0.18, w: lw, h: 0.27, fill: { color: C.ink }, line: { type: "none" } });
  s.addText(label, tb({ x: x + 0.18, y: y + 0.18, w: lw, h: 0.27, fontFace: MONO, fontSize: 10, color: C.white, align: "center", valign: "middle" }));
  s.addText(value, tb({ x: x + 0.18, y: y + 0.55, w: w - 0.36, h: valueSize / 72 * 1.15, fontSize: valueSize, color: valueColor, valign: "top" }));
  if (foot) s.addText(foot, tb({ x: x + 0.18, y: y + 0.6 + valueSize / 72 * 1.15, w: w - 0.36, h: h - 0.78 - valueSize / 72 * 1.15, fontSize: 12, color: C.ink2, valign: "top" }));
}

/** Crop marks: the reference's framing device for display type. */
function cropMarks(s, x, y, w, h, color = C.ink, len = 0.2) {
  const L = (x1, y1, dx, dy) => s.addShape("line", { x: x1, y: y1, w: dx, h: dy, line: { color, width: 1 } });
  L(x, y, len, 0); L(x, y, 0, len); L(x + w - len, y, len, 0); L(x + w, y, 0, len);
  L(x, y + h, len, 0); L(x, y + h - len, 0, len); L(x + w - len, y + h, len, 0); L(x + w, y + h - len, 0, len);
}

/** A black (or pink) chip with mono text, sized to its text. */
function chip(s, text, x, y, { bg = C.ink, fg = C.white, size = 10, h = 0.27, w } = {}) {
  const ww = w ?? text.length * size * 0.0083 + 0.22;
  s.addShape("rect", { x, y, w: ww, h, fill: { color: bg }, line: { type: "none" } });
  s.addText(text, tb({ x, y, w: ww, h, fontFace: MONO, fontSize: size, color: fg, align: "center", valign: "middle" }));
  return ww;
}

/** The approach key used in the dashboard's tables: a coloured square and the short code in a chip. */
function key(s, a, x, y) {
  s.addShape("rect", { x, y: y + 0.06, w: 0.16, h: 0.16, fill: { color: SERIES[a] }, line: { color: C.ink, width: 0.75 } });
  return chip(s, SHORT[a], x + 0.24, y, { size: 10, h: 0.27 });
}

/** A gap and its 95% interval drawn against zero (the dashboard's CiBar). */
function ciBar(s, { x, y, w, lo, hi, mean, color = C.pinkS, ink = C.ink }) {
  const a = Math.min(0, lo), b = Math.max(0, hi), pad = (b - a) * 0.06, X = (v) => x + ((v - a + pad) / (b - a + 2 * pad)) * w;
  s.addShape("line", { x: X(0), y: y - 0.16, w: 0, h: 0.32, line: { color: ink, width: 1.25 } });
  s.addShape("line", { x: X(lo), y, w: X(hi) - X(lo), h: 0, line: { color, width: 4 } });
  s.addShape("ellipse", { x: X(mean) - 0.08, y: y - 0.08, w: 0.16, h: 0.16, fill: { color }, line: { color: C.paper, width: 1.5 } });
  s.addText("0", tb({ x: X(0) - 0.2, y: y + 0.2, w: 0.4, h: 0.22, fontFace: MONO, fontSize: 9, color: C.ink3, align: "center" }));
}

/* ---------------------------------------------------------------- chart styling, shared by every chart */
const axis = (dark = false) => ({
  catAxisLabelFontFace: MONO, valAxisLabelFontFace: MONO, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10,
  catAxisLabelColor: dark ? C.dim : C.ink2, valAxisLabelColor: dark ? C.dim : C.ink2,
  valGridLine: { color: dark ? "3A3A3A" : C.rule, size: 0.75, style: "dash" }, catGridLine: { style: "none" },
  catAxisLineShow: true, valAxisLineShow: false, catAxisLineColor: dark ? C.dim : C.ink,
  dataLabelFontFace: MONO, dataLabelFontSize: 10, dataLabelColor: C.ink,
  legendFontFace: MONO, legendFontSize: 10, legendColor: dark ? C.dim : C.ink2,
  valAxisTitleFontFace: MONO, catAxisTitleFontFace: MONO, valAxisTitleFontSize: 10, catAxisTitleFontSize: 10,
  valAxisTitleColor: C.ink2, catAxisTitleColor: C.ink2,
});

/* ---------------------------------------------------------------- speaker notes, from PRESENTATION.md */
function notesBySlide() {
  const md = fs.readFileSync(path.join(ROOT, "PRESENTATION.md"), "utf8");
  const out = {};
  const parts = md.split(/\n### Slide /).slice(1);
  for (const p of parts) {
    const n = parseInt(p, 10);
    const head = p.split("\n")[0].replace(/^\d+\s*·\s*/, "").replace(/\*/g, "");
    const said = p.split("\n").filter((l) => l.startsWith(">")).map((l) => l.replace(/^>\s?/, "").replace(/^✂\s*/, "[Optional] ").replace(/\*\*/g, "").replace(/\*/g, ""))
      .filter((l) => l.trim()).join("\n\n");
    const who = n <= 5 ? "Parth" : n <= 12 ? "Ishan" : "Sarthak";
    out[n] = `${who}, ${head}\n\n${said}`;
  }
  return out;
}

/* ================================================================ the deck */
async function build() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.theme = { headFontFace: SANS, bodyFontFace: SANS };
  pres.title = "Picking Where to Deposit";
  pres.subject = "A one-time holdout test of ranking DeFi yield pools";
  pres.author = "Parth, Ishan, Sarthak";
  const NOTES = notesBySlide();
  const S = D.summary, G = D.gapB_A;

  /* layouts */
  const darkBg = await tex(W, H, "dark");
  const footer = (dark) => [
    { rect: { x: M, y: 7.06, w: 0.085, h: 0.085, fill: { color: dark ? C.white : C.ink } } },
    { rect: { x: M + 0.105, y: 7.06, w: 0.085, h: 0.085, fill: { color: dark ? C.white : C.ink } } },
    { rect: { x: M, y: 7.165, w: 0.085, h: 0.085, fill: { color: dark ? C.white : C.ink } } },
    { rect: { x: M + 0.105, y: 7.165, w: 0.085, h: 0.085, fill: { color: C.pink } } },
    { text: { text: "Where To Deposit, holdout scored " + new Date(D.stamp.scored + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
      options: { x: M + 0.32, y: 7.03, w: 6, h: 0.26, fontFace: MONO, fontSize: 9, color: dark ? C.dim : C.ink3, margin: 0, valign: "middle" } } },
  ];
  const num = (dark) => ({ x: W - M - 1, y: 7.03, w: 1, h: 0.26, fontFace: MONO, fontSize: 9, color: dark ? C.dim : C.ink3, align: "right", valign: "middle", margin: 0 });
  pres.defineSlideMaster({
    title: "WTD Light", background: { color: C.paper }, objects: [
      ...footer(false),
      { placeholder: { options: { name: "kicker", type: "body", x: M, y: 0.36, w: 9, h: 0.28, fontFace: MONO, fontSize: 11, color: C.ink2, margin: 0, valign: "middle" }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: M, y: 0.7, w: W - 2 * M, h: 0.85, fontFace: SANS, fontSize: 32, color: C.ink, margin: 0, valign: "top", bold: false, align: "left" }, text: "" } },
    ], slideNumber: num(false),
  });
  pres.defineSlideMaster({
    title: "WTD Dark", background: { data: darkBg }, objects: [
      ...footer(true),
      { placeholder: { options: { name: "kicker", type: "body", x: M, y: 0.36, w: 9, h: 0.28, fontFace: MONO, fontSize: 11, color: C.pink, margin: 0, valign: "middle" }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: M, y: 0.7, w: W - 2 * M, h: 0.85, fontFace: SANS, fontSize: 32, color: C.white, margin: 0, valign: "top", bold: false, align: "left" }, text: "" } },
    ], slideNumber: num(true),
  });
  pres.defineSlideMaster({
    title: "WTD Cover", background: { data: darkBg }, objects: [
      ...footer(true),
      { placeholder: { options: { name: "kicker", type: "body", x: 1.0, y: 1.0, w: 10, h: 0.3, fontFace: MONO, fontSize: 12, color: C.dim, margin: 0, valign: "middle" }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: 1.0, y: 1.5, w: 11.3, h: 2.6, fontFace: SANS, fontSize: 80, color: C.white, margin: 0, valign: "top", bold: false, lineSpacingMultiple: 0.85, align: "left" }, text: "" } },
    ], slideNumber: num(true),
  });
  const slide = (master, section, n, kicker, title) => {
    const s = pres.addSlide({ masterName: master, sectionTitle: section });
    if (kicker) s.addText(kicker, { placeholder: "kicker" });
    if (title) s.addText(title, { placeholder: "title" });
    if (NOTES[n]) s.addNotes(NOTES[n]);
    return s;
  };
  const P1 = "Parth: the problem and the theory", P2 = "Ishan: the technical build", P3 = "Sarthak: the experiment and the results";

  /* ---------------------------------------------------------------- 1. title */
  pres.addSection({ title: P1 });
  {
    const s = slide("WTD Cover", P1, 1, "Machine Learning for Business Analytics, Plaksha MS-AI, Monsoon 2026", "Picking Where\nTo Deposit");
    cropMarks(s, 0.7, 0.7, W - 1.4, 5.0, C.white);
    s.addText("15,000 places to earn yield. Room for 30.", tb({ x: 1.0, y: 4.35, w: 7.4, h: 0.5, fontFace: MONO, fontSize: 20, color: C.pink }));
    const b = windowBox(s, { x: 8.7, y: 4.25, w: 3.6, h: 1.25, title: "Team", body: C.chrome });
    s.addText([{ text: "Parth", options: { breakLine: true } }, { text: "Ishan", options: { breakLine: true } }, { text: "Sarthak" }],
      tb({ x: b.x, y: b.y - 0.06, w: b.w, h: b.h + 0.1, fontFace: MONO, fontSize: 12, color: C.ink, valign: "top", paraSpaceAfter: 2 }));
  }

  /* ---------------------------------------------------------------- 2. the decision */
  {
    const s = slide("WTD Light", P1, 2, "The decision", "Pick 30 Pools On The 1st. Judge Them By What They Paid");
    const steps = [
      ["1st of the month", "Every eligible pool, seen only as it looked before that day"],
      ["Pick 30", "Rule A: the 30 highest advertised APYs. Model B: its own 30"],
      ["Hold 30 days", "The money stays put; nothing is re-picked"],
      ["Judge", "What the 30 actually paid, and how many collapsed"],
    ];
    let y = 1.85;
    for (const [i, [t, d]] of steps.entries()) {
      await plate(s, { x: M, y, w: 4.7, h: 1.0, label: `Step ${i + 1}`, value: "", name: t });
      s.addText(t, tb({ x: M + 1.3, y: y + 0.14, w: 3.25, h: 0.34, fontSize: 17, bold: true }));
      s.addText(d, tb({ x: M + 1.3, y: y + 0.48, w: 3.25, h: 0.45, fontSize: 11.5, color: C.ink2, valign: "top" }));
      y += 1.12;
    }
    const img = { x: 5.75, y: 1.85, w: 6.98 };
    img.h = img.w * 1277 / 3040;
    s.addImage({ path: path.join(__dirname, "assets/landing-desk.png"), ...img, altText: "Dashboard landing page: every eligible pool of 1 Oct 2026 by headline APY and TVL, with rule A's picks in white, the model's in pink and shared picks in yellow" });
    s.addShape("rect", { ...img, fill: { type: "none" }, line: { color: C.ink, width: 1 } });
    s.addText("1 Oct 2026, from the dashboard: all 2,451 eligible pools by headline APY (right is higher). A's picks white, B's pink, both yellow; they share 22.",
      tb({ x: img.x, y: img.y + img.h + 0.12, w: img.w, h: 0.5, fontFace: MONO, fontSize: 10, color: C.ink2, valign: "top" }));
    s.addText([{ text: "Collapse: ", options: { bold: true, color: C.ink } }, { text: "the money in the pool falls below half within the 30 days, or the pool disappears." }],
      tb({ x: img.x, y: 5.85, w: img.w, h: 0.5, fontSize: 13, color: C.ink2, valign: "top" }));
  }

  /* ---------------------------------------------------------------- 3. where yield comes from */
  {
    const s = slide("WTD Light", P1, 3, "Where yield comes from", "An Advertised APY Has Two Parts");
    const y = 1.85, h = 2.5;
    const a = windowBox(s, { x: M, y, w: 3.7, h, title: "Base APY", meta: "real activity" });
    s.addText("Paid by real activity: borrowers paying interest, traders paying fees.", tb({ x: a.x, y: a.y, w: a.w, h: a.h, fontSize: 16, valign: "top" }));
    s.addText("+", tb({ x: 4.35, y: y + 0.8, w: 0.6, h: 0.9, fontSize: 48, align: "center", valign: "middle" }));
    const b = windowBox(s, { x: 5.0, y, w: 3.7, h, title: "Reward APY", meta: "a promotion", bar: C.pink, barText: C.ink });
    s.addText("Paid in the project's own token, to attract deposits. It destroys itself:", tb({ x: b.x, y: b.y, w: b.w, h: 0.95, fontSize: 16, valign: "top" }));
    chip(s, "dilution", b.x, b.y + 1.05, { size: 11, h: 0.3 });
    s.addText("more money splits the same rewards", tb({ x: b.x + 1.2, y: b.y + 1.05, w: b.w - 1.2, h: 0.3, fontSize: 11, color: C.ink2, valign: "middle" }));
    chip(s, "token selling", b.x, b.y + 1.45, { size: 11, h: 0.3 });
    s.addText("the reward token's price falls", tb({ x: b.x + 1.65, y: b.y + 1.45, w: b.w - 1.65, h: 0.3, fontSize: 11, color: C.ink2, valign: "middle" }));
    s.addText("=", tb({ x: 8.75, y: y + 0.8, w: 0.6, h: 0.9, fontSize: 48, align: "center", valign: "middle" }));
    await plate(s, { x: 9.45, y, w: 3.28, h, label: "Headline APY", value: "What the list shows", valueSize: 20, foot: "The number rule A sorts by." });
    s.addShape("rect", { x: M, y: 4.85, w: W - 2 * M, h: 1.75, fill: { color: C.ink }, line: { type: "none" } });
    s.addText("A rate far above its peers is either temporary or payment for risk.", tb({ x: M + 0.4, y: 4.98, w: W - 2 * M - 0.8, h: 1.1, fontSize: 28, color: C.white, valign: "middle" }));
    s.addText("If a safe deposit paid far more than every similar one, money would pour in until it didn't.", tb({ x: M + 0.4, y: 6.05, w: W - 2 * M - 0.8, h: 0.4, fontFace: MONO, fontSize: 11, color: C.pink, valign: "middle" }));
  }

  /* ---------------------------------------------------------------- 4. regression to the mean */
  {
    const s = slide("WTD Light", P1, 4, "Why the top of the list disappoints", "The Higher The Advertised Rate, The Less Of It Gets Paid");
    const b = windowBox(s, { x: M, y: 1.8, w: 8.1, h: 4.95, title: "Advertised against paid, by APY percentile", meta: "panel.parquet, 67,944 pool-months", body: C.paper });
    const labels = D.rtm.pct.map((p) => `${Math.round(p + 2.5)}`);
    s.addChart("line", [
      { name: "Advertised on the day", labels, values: D.rtm.adv },
      { name: "Paid over the next 30 days", labels, values: D.rtm.paid },
    ], { x: b.x - 0.05, y: b.y, w: b.w + 0.1, h: b.h, ...axis(), chartColors: [C.ink, C.pinkS], lineSize: 2.5, lineDataSymbol: "circle", lineDataSymbolSize: 5,
      valAxisLogScaleBase: 10, valAxisMinVal: 0.001, valAxisMaxVal: 1000, valAxisLabelFormatCode: '[<1]0.###"%";#,##0"%"', catAxisLineShow: false,
      showLegend: true, legendPos: "t", catAxisTitle: "APY percentile among that day's eligible pools (100 = highest)", showCatAxisTitle: true,
      valAxisTitle: "Mean APY, log scale", showValAxisTitle: true });
    await plate(s, { x: 9.05, y: 1.8, w: 3.68, h: 1.5, label: "Top 30, advertised", value: apy(S.A.headline) });
    await plate(s, { x: 9.05, y: 3.45, w: 3.68, h: 1.5, label: "Top 30, paid", value: apy(S.A.paid), kind: "pink" });
    s.addText([{ text: `Kept ${Math.round((S.A.paid / S.A.headline) * 100)}% of the promise. `, options: { bold: true, color: C.ink } },
      { text: "Pick the top of thousands and you mostly pick the biggest spikes and the luckiest noise. Next month they fade." }],
      tb({ x: 9.05, y: 5.15, w: 3.68, h: 1.6, fontSize: 13, color: C.ink2, valign: "top" }));
  }

  /* ---------------------------------------------------------------- 5. hypotheses */
  {
    const s = slide("WTD Light", P1, 5, "What we set out to test", "Three Things We Set Out To Test");
    const H3 = [
      ["H1", "More realised yield", "The model's top 30 earns more than rule A's top 30, judged by what the pools actually paid."],
      ["H2", "A lower collapse rate", "Its picks collapse less often than A's. That is what the collapse penalty λ is for."],
      ["H3", "Beats a strong simple rule", "It out-earns R2: the highest base APY among pools over $10M. If a one-liner did as well, the model wouldn't be worth it."],
    ];
    const w = (W - 2 * M - 0.5) / 3;
    H3.forEach(([k, t, d], i) => {
      const x = M + i * (w + 0.25);
      const b = windowBox(s, { x, y: 1.85, w, h: 3.0, title: `Hypothesis ${i + 1}`, meta: k });
      s.addText(t, tb({ x: b.x, y: b.y + 0.05, w: b.w, h: 0.9, fontSize: 24, valign: "top" }));
      s.addText(d, tb({ x: b.x, y: b.y + 1.0, w: b.w, h: b.h - 1.0, fontSize: 16, color: C.ink2, valign: "top" }));
    });
    s.addImage({ data: await tex(W - 2 * M, 1.15, "pink"), x: M, y: 5.3, w: W - 2 * M, h: 1.15, altText: "" });
    s.addShape("rect", { x: M, y: 5.3, w: W - 2 * M, h: 1.15, fill: { type: "none" }, line: { color: C.ink, width: 1 } });
    chip(s, "Spoiler", M + 0.25, 5.72, { size: 11, h: 0.3 });
    s.addText("Two of the three held, modestly. The one that failed is the most interesting.", tb({ x: M + 1.4, y: 5.4, w: W - 2 * M - 1.7, h: 0.95, fontSize: 22, valign: "middle" }));
  }

  /* ---------------------------------------------------------------- 6. the data */
  pres.addSection({ title: P2 });
  {
    const s = slide("WTD Light", P2, 6, "Ishan, the technical build", "Every Pool's History, Frozen Before Anything Was Fit");
    const steps = ["Fetch", "Freeze", "Panel", "Models", "Choose on 2024", "Lock", "Score once"];
    const gap = 0.12, w = (W - 2 * M - gap * (steps.length - 1)) / steps.length;
    steps.forEach((t, i) => {
      const x = M + i * (w + gap), hot = i >= 5;
      s.addShape("rect", { x, y: 1.85, w, h: 0.95, fill: { color: hot ? C.pink : C.chrome }, line: { color: C.ink, width: 1 } });
      s.addText(`Step ${String(i + 1).padStart(2, "0")}`, tb({ x: x + 0.12, y: 1.93, w: w - 0.24, h: 0.25, fontFace: MONO, fontSize: 9, color: C.ink2 }));
      s.addText(t, tb({ x: x + 0.12, y: 2.2, w: w - 0.24, h: 0.5, fontSize: 15, bold: true, valign: "top" }));
    });
    const pw = (W - 2 * M - 0.5) / 3;
    await plate(s, { x: M, y: 3.2, w: pw, h: 1.6, label: "Pools listed", value: int(D.manifest.pools_listed), foot: "Every listed pool, not just today's big ones" });
    await plate(s, { x: M + pw + 0.25, y: 3.2, w: pw, h: 1.6, label: "Daily rows", value: int(D.manifest.daily_rows), foot: "TVL, APY, base APY, reward APY" });
    await plate(s, { x: M + 2 * (pw + 0.25), y: 3.2, w: pw, h: 1.6, label: "History", value: "Feb 2022 – Nov 2026", valueSize: 26, foot: "DefiLlama's free yields API" });
    const b = windowBox(s, { x: M, y: 5.15, w: W - 2 * M, h: 1.5, title: "Two rules at load", meta: "data/frozen/MANIFEST.json", body: C.paper });
    s.addText([
      { text: "Frozen: ", options: { bold: true } }, { text: "two Parquet files with SHA-256 fingerprints; every later step reads only those.", options: { breakLine: true } },
      { text: "No look-ahead: ", options: { bold: true } }, { text: "the pool list's \"as of today\" statistics (today's APY, TVL) are dropped, because they would leak the future into a 2025 decision." },
    ], tb({ x: b.x, y: b.y, w: b.w, h: b.h, fontSize: 14, color: C.ink, valign: "top", paraSpaceAfter: 4 }));
  }

  /* ---------------------------------------------------------------- 7. the panel */
  {
    const s = slide("WTD Light", P2, 7, "The panel", "One Row Per Eligible Pool, Per Month");
    const b = windowBox(s, { x: M, y: 1.85, w: W - 2 * M, h: 3.35, title: "One row of the panel", meta: "data/work/frozen/panel.parquet", body: C.paper });
    const mid = M + (W - 2 * M) * 0.62;
    s.addShape("line", { x: mid, y: b.y - 0.1, w: 0, h: b.h + 0.15, line: { color: C.pinkS, width: 3 } });
    chip(s, "t, the 1st", mid - 1.25, b.y + b.h - 0.3, { bg: C.pink, fg: C.ink, size: 10, w: 1.12 });
    s.addText("22 features, from before t", tb({ x: b.x, y: b.y, w: mid - b.x - 0.3, h: 0.35, fontSize: 18, bold: true }));
    const feats = ["today's APY", "base / reward split", "7- and 30-day averages", "volatility", "trend", "age", "TVL and money flows", "chain", "project", "stablecoin", "percentile among that day's pools"];
    let fx = b.x, fy = b.y + 0.55;
    for (const f of feats) {
      const ww = f.length * 0.085 + 0.3;
      if (fx + ww > mid - 0.3) { fx = b.x; fy += 0.42; }
      s.addShape("rect", { x: fx, y: fy, w: ww, h: 0.32, fill: { color: C.chrome }, line: { color: C.ink, width: 0.75 } });
      s.addText(f, tb({ x: fx, y: fy, w: ww, h: 0.32, fontFace: MONO, fontSize: 10, align: "center", valign: "middle" }));
      fx += ww + 0.1;
    }
    s.addText("A high rate in 2022 and a high rate in 2026 are different numbers, so each pool's APY is also ranked within its day.", tb({ x: b.x, y: fy + 0.5, w: mid - b.x - 0.4, h: 0.6, fontSize: 12, color: C.ink2, valign: "top" }));
    s.addText("3 outcomes, from after t", tb({ x: mid + 0.3, y: b.y, w: W - M - mid - 0.5, h: 0.35, fontSize: 18, bold: true }));
    const outs = [["Realised yield", "what it paid; a dead pool earns zero"], ["Collapsed", "TVL below half, or gone"], ["Good", "above the month's median, not collapsed"]];
    outs.forEach(([t, d], i) => {
      const y = b.y + 0.55 + i * 0.72;
      s.addShape("rect", { x: mid + 0.3, y, w: W - M - mid - 0.55, h: 0.6, fill: { color: i === 0 ? C.pink : C.chrome }, line: { color: C.ink, width: 0.75 } });
      s.addText(t, tb({ x: mid + 0.45, y: y + 0.05, w: 2, h: 0.26, fontSize: 13, bold: true }));
      s.addText(d, tb({ x: mid + 0.45, y: y + 0.31, w: W - M - mid - 0.8, h: 0.24, fontFace: MONO, fontSize: 9.5, color: C.ink2 }));
    });
    const pw = (W - 2 * M - 0.5) / 3;
    await plate(s, { x: M, y: 5.45, w: pw, h: 1.25, label: "Pool-months", value: int(D.panel.rows), valueSize: 28 });
    await plate(s, { x: M + pw + 0.25, y: 5.45, w: pw, h: 1.25, label: "Decision dates", value: String(D.panel.dates), valueSize: 28 });
    await plate(s, { x: M + 2 * (pw + 0.25), y: 5.45, w: pw, h: 1.25, label: "Daily APY cap", value: "1,000%", valueSize: 28, kind: "pink" });
  }

  /* ---------------------------------------------------------------- 8. the models */
  {
    const s = slide("WTD Light", P2, 8, "The models", "Model B: Predicted Yield Minus The Price Of A Collapse");
    const b = windowBox(s, { x: M, y: 1.85, w: 5.7, h: 4.85, title: "Model B's score", meta: "picker/model.py", body: C.ink, bar: C.pink, barText: C.ink });
    s.addText("score = ŷ − λ·P(collapse)", tb({ x: b.x, y: b.y + 0.1, w: b.w, h: 0.9, fontFace: MONO, fontSize: 22, color: C.white, valign: "middle" }));
    const rows = [["ŷ", "predicted realised yield", "LightGBM, Huber loss: a few crazy pools can't dominate"], ["P", "predicted chance of collapse", "LightGBM classifier"], ["λ", `the price of a collapse, in APY points: ${D.lambda}`, "a visible dial between yield and safety, set on 2024"]];
    rows.forEach(([sym, t, d], i) => {
      const y = b.y + 1.3 + i * 0.95;
      s.addText(sym, tb({ x: b.x, y, w: 0.6, h: 0.5, fontFace: MONO, fontSize: 24, color: C.pink, valign: "top" }));
      s.addText(t, tb({ x: b.x + 0.7, y, w: b.w - 0.7, h: 0.32, fontSize: 15, color: C.white, bold: true }));
      s.addText(d, tb({ x: b.x + 0.7, y: y + 0.34, w: b.w - 0.7, h: 0.5, fontSize: 12, color: C.dim, valign: "top" }));
    });
    s.addText("Next: how LightGBM makes ŷ and P, and the motifs we tried.", tb({ x: b.x, y: b.y + b.h - 0.4, w: b.w, h: 0.38, fontFace: MONO, fontSize: 10, color: C.dim, valign: "bottom" }));
    const order = ["A", "R1", "R2", "B", "C", "B_lin"];
    const how = { A: "the 30 highest advertised APYs", R1: "the 30 largest pools by TVL", R2: "highest base APY among pools ≥ $10M", B: "ŷ − λ·P(collapse), LightGBM, λ = 40",
      C: "B, at most 3 pools per project", B_lin: "linear models; its λ came out 0, so yield alone" };
    const t = windowBox(s, { x: 6.65, y: 1.85, w: W - M - 6.65, h: 4.85, title: "Six ways to pick 30", meta: "config/default.yaml", body: C.paper });
    order.forEach((a, i) => {
      const y = t.y + i * 0.71;
      if (a === "B") s.addShape("rect", { x: t.x - 0.1, y: y - 0.08, w: t.w + 0.2, h: 0.66, fill: { color: C.pink, transparency: 55 }, line: { type: "none" } });
      key(s, a, t.x, y);
      s.addText(NAMES[a], tb({ x: t.x + 1.15, y: y - 0.02, w: t.w - 1.15, h: 0.3, fontSize: 14, bold: true }));
      s.addText(how[a], tb({ x: t.x + 1.15, y: y + 0.27, w: t.w - 1.15, h: 0.26, fontFace: MONO, fontSize: 9.5, color: C.ink2 }));
    });
  }


  /* ---------------------------------------------------------------- 9. LightGBM */
  {
    const s = slide("WTD Light", P2, 9, "LightGBM: how B predicts", "300 Small Trees, Each Correcting The Ones Before");
    const L = D.lgbm;
    const b = windowBox(s, { x: M, y: 1.85, w: 6.1, h: 2.8, title: "Gradient boosting", meta: "picker/model.py", body: C.paper });
    // a three-level decision tree drawn as square nodes, the site's pixel language
    const tree = (x, y, w, col) => {
      const n = (cx, cy) => s.addShape("rect", { x: cx - 0.07, y: cy - 0.07, w: 0.14, h: 0.14, fill: { color: col }, line: { type: "none" } });
      const e = (x1, y1, x2, y2) => s.addShape("line", { x: Math.min(x1, x2), y: y1, w: Math.abs(x2 - x1), h: y2 - y1, flipH: x2 < x1, line: { color: col, width: 1 } });
      const r = [x + w / 2, y], l1 = [x + w * 0.25, y + 0.32], r1 = [x + w * 0.75, y + 0.32], l2 = [x + w * 0.08, y + 0.64], l3 = [x + w * 0.42, y + 0.64];
      e(...r, ...l1); e(...r, ...r1); e(...l1, ...l2); e(...l1, ...l3);
      for (const pt of [r, l1, r1, l2, l3]) n(...pt);
    };
    const tw = 0.95, names = ["tree 1", "tree 2", "tree 3", `tree ${L.n_estimators}`];
    [0, 1, 2, 3].forEach((i) => {
      const x = b.x + 0.05 + i * 1.42 + (i === 3 ? 0.18 : 0);
      tree(x, b.y + 0.15, tw, i === 3 ? C.pinkS : C.ink);
      s.addText(names[i], tb({ x, y: b.y + 0.92, w: tw, h: 0.24, fontFace: MONO, fontSize: 10, color: C.ink2, align: "center" }));
      if (i < 3) s.addText(i === 2 ? "+ … +" : "+", tb({ x: x + tw, y: b.y + 0.3, w: i === 2 ? 0.65 : 0.47, h: 0.4, fontFace: MONO, fontSize: 14, color: C.ink3, align: "center", valign: "middle" }));
    });
    s.addText(`Each new tree is fitted to what the trees before it still get wrong; the prediction is their sum, each step scaled by a learning rate of ${L.learning_rate}.`,
      tb({ x: b.x, y: b.y + 1.25, w: b.w, h: 0.6, fontSize: 13, valign: "top" }));
    s.addText("Trees find combinations by themselves: a high reward share is risky mainly when money is also leaving.",
      tb({ x: b.x, y: b.y + 1.85, w: b.w, h: 0.4, fontFace: MONO, fontSize: 9.5, color: C.ink2, valign: "top" }));

    const g = windowBox(s, { x: M, y: 4.8, w: 6.1, h: 1.95, title: "Tuned on 2024: two knobs", meta: "reports/selection.json", body: C.paper });
    const grid = (x, title, pick, crit) => {
      s.addText(title, tb({ x, y: g.y - 0.05, w: 2.75, h: 0.26, fontSize: 12.5, bold: true }));
      L.grid.min_data_in_leaf.forEach((md, j) => s.addText(`${md} / leaf`, tb({ x: x + 0.72 + j * 1.0, y: g.y + 0.2, w: 0.92, h: 0.22, fontFace: MONO, fontSize: 9, color: C.ink2, align: "center" })));
      L.grid.num_leaves.forEach((nl, i) => {
        s.addText(`${nl} leaves`, tb({ x, y: g.y + 0.44 + i * 0.38, w: 0.7, h: 0.32, fontFace: MONO, fontSize: 9, color: C.ink2, valign: "middle" }));
        L.grid.min_data_in_leaf.forEach((md, j) => {
          const on = pick.num_leaves === nl && pick.min_data_in_leaf === md;
          s.addShape("rect", { x: x + 0.72 + j * 1.0, y: g.y + 0.44 + i * 0.38, w: 0.92, h: 0.32, fill: { color: on ? C.pink : C.chrome }, line: { color: C.ink, width: on ? 1.25 : 0.5 } });
          if (on) s.addText("chosen", tb({ x: x + 0.72 + j * 1.0, y: g.y + 0.44 + i * 0.38, w: 0.92, h: 0.32, fontFace: MONO, fontSize: 9.5, bold: true, align: "center", valign: "middle" }));
        });
      });
      s.addText(crit, tb({ x, y: g.y + 1.2, w: 2.75, h: 0.22, fontFace: MONO, fontSize: 9, color: C.ink3 }));
    };
    grid(g.x, "Yield model, Huber", L.regressor, "picked by within-month Spearman");
    grid(g.x + 2.95, "Collapse model, yes/no", L.classifier, "picked by log loss");

    const h = windowBox(s, { x: 6.95, y: 1.85, w: W - M - 6.95, h: 3.3, title: "The Huber loss", meta: `α = ${L.huber_alpha} APY points`, body: C.paper });
    const errs = Array.from({ length: 41 }, (_, i) => -40 + i * 2), a = L.huber_alpha;
    s.addChart("line", [
      { name: "Squared error", labels: errs.map(String), values: errs.map((e) => (e * e) / 2) },
      { name: `Huber, α = ${a}`, labels: errs.map(String), values: errs.map((e) => (Math.abs(e) <= a ? (e * e) / 2 : a * (Math.abs(e) - a / 2))) },
    ], { x: h.x - 0.1, y: h.y - 0.05, w: h.w + 0.2, h: 2.15, ...axis(), chartColors: [C.grey, C.pinkS], lineSize: 2.5, lineDataSymbol: "none",
      catAxisLabelFrequency: 10, valAxisHidden: true, valGridLine: { style: "none" }, showLegend: true, legendPos: "t",
      catAxisTitle: "Prediction error, APY points", showCatAxisTitle: true });
    s.addText(`Errors up to ${a} points count squared; bigger ones only linearly, so a few absurd pools can't dominate the fit.`,
      tb({ x: h.x, y: h.y + 2.15, w: h.w, h: 0.55, fontSize: 12, color: C.ink2, valign: "top" }));
    const pw = (W - M - 6.95 - 0.25) / 2;
    await plate(s, { x: 6.95, y: 5.35, w: pw, h: 1.4, label: "Spearman, LightGBM", value: L.regressor.spearman.toFixed(2), kind: "pink", foot: "2024, within each month", valueSize: 30 });
    await plate(s, { x: 6.95 + pw + 0.25, y: 5.35, w: pw, h: 1.4, label: "Spearman, linear", value: L.spearman_linear.toFixed(2), foot: "same features, ridge", valueSize: 30 });
  }

  /* ---------------------------------------------------------------- 10. e-means motifs */
  {
    const s = slide("WTD Light", P2, 10, "e-means: the shape of the last 30 days", "Motifs: 64 Recurring Shapes, Found In Under A Second");
    const Mo = D.motifs;
    const b = windowBox(s, { x: M, y: 1.85, w: 7.3, h: 3.4, title: `Two of the ${Mo.k} shapes`, meta: "motif_centroids_ho.npy", body: C.paper });
    const labels = Array.from({ length: 60 }, (_, i) => (i < 30 ? `APY d${i - 30}` : `TVL d${i - 60}`));
    s.addChart("line", [
      { name: `Least often followed by a collapse (${pct(Mo.lo.collapse)})`, labels, values: Mo.lo.shape },
      { name: `Most often (${pct(Mo.hi.collapse)})`, labels, values: Mo.hi.shape },
    ], { x: b.x - 0.1, y: b.y - 0.05, w: b.w + 0.2, h: 2.15, ...axis(), chartColors: [C.ink, C.pinkS], lineSize: 2, lineDataSymbol: "none",
      catAxisLabelFrequency: 15, valAxisLabelFormatCode: '+0"σ";-0"σ";0', showLegend: true, legendPos: "t" });
    s.addText([{ text: "Each pool-month becomes 60 numbers: ", options: { bold: true, color: C.ink } },
      { text: "30 days of APY, then 30 daily changes in TVL, each standardised so only the shape is left. Ink: a one-day APY spike a month ago, then a slow fade. Pink: flat APY while money drifts out." }],
      tb({ x: b.x, y: b.y + 2.15, w: b.w, h: 0.62, fontSize: 11.5, color: C.ink2, valign: "top" }));

    const e = windowBox(s, { x: 8.15, y: 1.85, w: W - M - 8.15, h: 3.4, title: "e-means vs k-means", meta: "motif_benchmark.json", body: C.paper });
    s.addText("A mini-batch k-means from Meta: it updates the centres from small batches with running averages, revives empty clusters, and sets its own step, so there is nothing to tune.",
      tb({ x: e.x, y: e.y, w: e.w, h: 1.1, fontSize: 12.5, valign: "top" }));
    s.addText(`Time to fit ${int(Mo.bench.rows)} windows`, tb({ x: e.x, y: e.y + 1.12, w: e.w, h: 0.24, fontFace: MONO, fontSize: 9.5, color: C.ink2 }));
    const bars = [[`e-means, ${Mo.bench.e_means.epochs} passes`, Mo.bench.e_means.seconds, C.pinkS], ["Lloyd k-means, 25 rounds", Mo.bench.lloyd_25_iter.seconds, C.grey]];
    const mx = Math.max(...bars.map((x) => x[1]));
    bars.forEach(([t, v, col], i) => {
      const y = e.y + 1.4 + i * 0.48;
      s.addText(t, tb({ x: e.x, y, w: e.w, h: 0.2, fontSize: 10.5 }));
      s.addShape("rect", { x: e.x, y: y + 0.22, w: (e.w - 0.75) * v / mx, h: 0.2, fill: { color: col }, line: { type: "none" } });
      s.addText(`${v.toFixed(2)} s`, tb({ x: e.x + (e.w - 0.75) * v / mx + 0.08, y: y + 0.18, w: 0.7, h: 0.28, fontSize: 11, bold: true, valign: "middle" }));
    });
    s.addText(`Error ${Mo.bench.e_means.test_mse.toFixed(2)} vs ${Mo.bench.lloyd_25_iter.test_mse.toFixed(2)}: practically the same (MSE on a sample of the training windows).`,
      tb({ x: e.x, y: e.y + 2.38, w: e.w, h: 0.4, fontFace: MONO, fontSize: 9, color: C.ink3, valign: "top" }));

    const wo = D.validation.without_motifs.precision * 360, wm = D.validation.with_motifs.precision * 360;
    const pw = (W - 2 * M - 0.5) / 3;
    await plate(s, { x: M, y: 5.45, w: pw, h: 1.3, label: "Shapes, two features", value: "id + distance", valueSize: 24, foot: "the nearest shape, and how near" });
    await plate(s, { x: M + pw + 0.25, y: 5.45, w: pw, h: 1.3, label: "Collapse after a shape", value: `${pct(Mo.lo.collapse)} – ${pct(Mo.hi.collapse)}`, valueSize: 24, foot: "training rows only" });
    await plate(s, { x: M + 2 * (pw + 0.25), y: 5.45, w: pw, h: 1.3, label: "2024 ablation: dropped", value: `${Math.round(wm)} vs ${Math.round(wo)}`, valueSize: 24, kind: "pink", foot: "good picks of 360, with vs without" });
  }

  /* ---------------------------------------------------------------- 11. keeping the test honest */
  {
    const s = slide("WTD Light", P2, 11, "Keeping the test honest", "Every Choice Made On 2024, Then Locked");
    const t0 = Date.parse("2022-02-11"), t1 = Date.parse("2026-11-24"), X = (d) => M + ((Date.parse(d) - t0) / (t1 - t0)) * (W - 2 * M);
    const segs = [["2022-02-11", "2024-01-01", C.chrome, "Training only", C.ink], ["2024-01-01", "2025-01-01", C.ink, "2024: every choice", C.white], ["2025-01-01", "2026-10-31", C.pink, "Jan 2025 – Oct 2026: holdout, scored once", C.ink]];
    for (const [a, b, fill, label, fg] of segs) {
      s.addShape("rect", { x: X(a), y: 1.95, w: X(b) - X(a), h: 0.95, fill: { color: fill }, line: { color: C.ink, width: 1 } });
      s.addText(label, tb({ x: X(a) + 0.14, y: 1.95, w: X(b) - X(a) - 0.28, h: 0.95, fontSize: 15, bold: true, color: fg, valign: "middle" }));
    }
    for (const yr of ["2023", "2024", "2025", "2026"]) s.addText(yr === "2025" ? "" : yr, tb({ x: X(`${yr}-01-01`) - 0.3, y: 2.98, w: 0.6, h: 0.25, fontFace: MONO, fontSize: 10, color: C.ink3, align: "center" }));
    s.addShape("line", { x: X("2025-01-01"), y: 1.7, w: 0, h: 1.2, line: { color: C.ink, width: 2.5 } });
    chip(s, "lock written here", X("2025-01-01") - 0.95, 1.52, { size: 9.5 });
    const cw = (W - 2 * M - 0.5) / 3, y = 3.5, h = 1.95;
    const c1 = windowBox(s, { x: M, y, w: cw, h, title: "Purged folds", meta: "picker/evaluate.py" });
    s.addText("Four quarterly folds in 2024, each training only on months whose 30-day outcome had already closed.", tb({ x: c1.x, y: c1.y, w: c1.w, h: c1.h, fontSize: 14, valign: "top" }));
    const c2 = windowBox(s, { x: M + cw + 0.25, y, w: cw, h, title: "The lock", meta: "frozen.lock.json", bar: C.pink, barText: C.ink });
    s.addText(`Config, every choice, and SHA-256 of the data and the code, like pre-registration. Lock ${D.stamp.lock.slice(0, 8)}…`, tb({ x: c2.x, y: c2.y, w: c2.w, h: c2.h, fontSize: 14, valign: "top" }));
    const c3 = windowBox(s, { x: M + 2 * (cw + 0.25), y, w: cw, h, title: "25 tests", meta: "tests/" });
    s.addText("One scrambles all future data and proves every feature stays bit-identical.", tb({ x: c3.x, y: c3.y, w: c3.w, h: c3.h, fontSize: 14, valign: "top" }));
    const wm = D.validation.with_motifs.precision * 360, wo = D.validation.without_motifs.precision * 360;
    s.addText([{ text: "Chosen on 2024: ", options: { bold: true, color: C.ink } }, { text: `the tree sizes, λ = ${D.lambda}, and no motifs (${Math.round(wo)} good picks of 360 without them, ${Math.round(wm)} with).` }],
      tb({ x: M, y: 5.8, w: W - 2 * M, h: 0.55, fontSize: 15, color: C.ink2, valign: "middle" }));
  }

  /* ---------------------------------------------------------------- 12. reproducible and explorable */
  {
    const s = slide("WTD Dark", P2, 12, "Reproducible, and explorable", "Rebuilds In Two Minutes. Every Month, Every Pool");
    const img = { x: M, y: 1.8, w: 8.75 };
    img.h = img.w * 1525 / 3000;
    s.addImage({ path: path.join(__dirname, "assets/explorer-3d.png"), ...img, altText: "Dashboard Explorer: every eligible pool of October 2026 in 3D by headline APY, TVL and reward share, coloured by who picked it" });
    s.addShape("rect", { ...img, fill: { type: "none" }, line: { color: C.dim, width: 1 } });
    s.addText("Dashboard, Explorer: October 2026 in 3D. Pink only B, white only A, yellow both.", tb({ x: img.x, y: img.y + img.h + 0.12, w: img.w, h: 0.3, fontFace: MONO, fontSize: 10, color: C.dim }));
    const t = windowBox(s, { x: 9.65, y: 1.8, w: W - M - 9.65, h: 2.6, title: "Terminal", body: "161616", bar: C.chrome, barText: C.ink });
    s.addText([
      { text: "$ python run_all.py --check", options: { color: C.white, breakLine: true } },
      { text: "25 tests ... ok", options: { color: "3FCF8E", breakLine: true } },
      { text: "panel, motifs, 2024 ... ok", options: { color: "3FCF8E", breakLine: true } },
      { text: "lock 8ee1021f ... ok", options: { color: "3FCF8E", breakLine: true } },
      { text: "holdout scored", options: { color: C.pink, breakLine: true } },
      { text: "~2 minutes, no network", options: { color: C.dim } },
    ], tb({ x: t.x, y: t.y, w: t.w, h: t.h, fontFace: MONO, fontSize: 11.5, valign: "top", paraSpaceAfter: 3 }));
    s.addText("Open any month, see every pool in 3D, and see what each method picked.", tb({ x: 9.65, y: 4.65, w: W - M - 9.65, h: 1.2, fontSize: 17, color: C.white, valign: "top" }));
  }

  /* ---------------------------------------------------------------- 13. the headline */
  pres.addSection({ title: P3 });
  {
    const s = slide("WTD Dark", P3, 13, "Sarthak, the experiment and the results", `${G.n} Held-Out Months, Scored Once`);
    const line = (y, code, bg, fg, text) => {
      s.addShape("rect", { x: M, y: y + 0.1, w: 0.62, h: 0.62, fill: { color: bg }, line: { type: "none" } });
      s.addText(code, tb({ x: M, y: y + 0.1, w: 0.62, h: 0.62, fontFace: MONO, fontSize: 26, bold: true, color: fg, align: "center", valign: "middle" }));
      s.addText(text, tb({ x: M + 0.8, y, w: 4.2, h: 0.85, fontSize: 46, color: C.white, valign: "middle" }));
    };
    line(1.75, "B", C.pink, C.ink, `Paid ${apy(S.B.paid)}`);
    line(2.65, "A", C.white, C.ink, `Paid ${apy(S.A.paid)}`);
    await plate(s, { x: M, y: 3.75, w: 4.55, h: 1.5, label: "B − A, APY points", value: pts(G.mean), kind: "pink", foot: `95% interval ${pts(G.ci[0])} to ${pts(G.ci[1])}` });
    s.addText([
      { text: `B won ${G.won} of ${G.n} months`, options: { bold: true, color: C.white, breakLine: true } },
      { text: `Wilcoxon p = ${G.p.toPrecision(2)}`, options: { color: C.dim, breakLine: true } },
      { text: `On 2024, where the choices were made: ${pts(D.validation.without_motifs.paid - D.val_A)}`, options: { color: C.dim } },
    ], tb({ x: M, y: 5.45, w: 4.6, h: 1.25, fontSize: 14, valign: "top", paraSpaceAfter: 3 }));
    const b = windowBox(s, { x: 5.55, y: 1.75, w: W - M - 5.55, h: 4.95, title: "What each list paid, and the gap", meta: "reports/tables/monthly.csv", body: C.paper, drop: false });
    const labels = D.months.map(mon);
    s.addChart("line", ["B", "A", "R2"].map((a) => ({ name: `${SHORT[a]}, ${NAMES[a]}`, labels, values: D.series[a] })),
      { x: b.x - 0.1, y: b.y, w: b.w + 0.2, h: 2.85, ...axis(), chartColors: [C.pinkS, C.ink, C.blue], lineSize: 2.25, lineDataSymbol: "none",
        valAxisLabelFormatCode: '0"%"', catAxisLabelFrequency: 3, showLegend: true, legendPos: "t", valAxisMinVal: 0,
        valAxisTitle: "Realised APY", showValAxisTitle: true });
    s.addChart("bar", [{ name: "B − A", labels, values: D.gap }],
      { x: b.x - 0.1, y: b.y + 2.85, w: b.w + 0.2, h: 1.6, ...axis(), barDir: "col", chartColors: [C.pinkS], invertedColors: [C.ink], barGapWidthPct: 35,
        valAxisLabelFormatCode: '+0;-0;0', catAxisLabelFrequency: 3, showLegend: false, valAxisTitle: "B − A, pts", showValAxisTitle: true });
  }

  /* ---------------------------------------------------------------- 14. how it wins */
  {
    const s = slide("WTD Light", P3, 14, "How it wins", "B Advertised Less, And Kept More Of It");
    const b = windowBox(s, { x: M, y: 1.85, w: 7.2, h: 4.85, title: "Promised against paid, top 30", meta: "reports/metrics.json", body: C.paper });
    const order = ["A", "B", "R2"];
    s.addChart("bar", [
      { name: "Advertised on the day", labels: order.map((a) => `${SHORT[a]}, kept ${Math.round((S[a].paid / S[a].headline) * 100)}%`), values: order.map((a) => S[a].headline) },
      { name: "Paid over the next 30 days", labels: order.map((a) => `${SHORT[a]}, kept ${Math.round((S[a].paid / S[a].headline) * 100)}%`), values: order.map((a) => S[a].paid) },
    ], { x: b.x - 0.1, y: b.y, w: b.w + 0.2, h: b.h, ...axis(), barDir: "col", barGrouping: "clustered", chartColors: [C.chrome, C.pinkS],
      showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: '0.0"%"', valAxisLabelFormatCode: '0"%"', valAxisMinVal: 0, valAxisMaxVal: 250, valAxisMajorUnit: 50, barGapWidthPct: 60,
      showLegend: true, legendPos: "t" });
    const sw = windowBox(s, { x: 8.15, y: 1.85, w: W - M - 8.15, h: 4.85, title: "The swap", meta: "reports/metrics.json", body: C.paper });
    s.addText(`A and B share about 23 of their 30 pools each month (Jaccard ${D.swap.jaccard.toFixed(2)}). B's whole edge is in swapping about seven.`,
      tb({ x: sw.x, y: sw.y, w: sw.w, h: 1.05, fontSize: 14, color: C.ink2, valign: "top" }));
    const bars = [["Dropped from A", D.swap.dropped.mean_yield, C.ink], ["Added by B", D.swap.added.mean_yield, C.pinkS]];
    s.addText("Realised APY of the swapped pools", tb({ x: sw.x, y: sw.y + 1.2, w: sw.w, h: 0.3, fontFace: MONO, fontSize: 10, color: C.ink2 }));
    bars.forEach(([t, v, col], i) => {
      const y = sw.y + 1.6 + i * 0.95;
      s.addText(t, tb({ x: sw.x, y, w: sw.w, h: 0.28, fontSize: 13, bold: true }));
      s.addShape("rect", { x: sw.x, y: y + 0.33, w: (sw.w - 1.0) * v / 100, h: 0.36, fill: { color: col }, line: { type: "none" } });
      s.addText(apy(v), tb({ x: sw.x + (sw.w - 1.0) * v / 100 + 0.1, y: y + 0.33, w: 0.95, h: 0.36, fontSize: 16, bold: true, valign: "middle" }));
    });
    s.addText(`${D.swap.dropped.pools} pool-months each way over the holdout.`, tb({ x: sw.x, y: sw.y + sw.h - 0.35, w: sw.w, h: 0.3, fontFace: MONO, fontSize: 9.5, color: C.ink3 }));
  }

  /* ---------------------------------------------------------------- 15. what did not work */
  {
    const s = slide("WTD Light", P3, 15, "What did not work", "What Did Not Work, Stated Plainly");
    const order = ["B_lin", "B", "A", "C", "R2", "R1"];
    const b = windowBox(s, { x: M, y: 1.85, w: 6.3, h: 4.85, title: "Every approach, top 30", meta: "reports/metrics.json", body: C.paper });
    const labels = order.map((a) => SHORT[a]);
    s.addChart("bar", [{ name: "Paid", labels, values: order.map((a) => S[a].paid) }], { x: b.x - 0.1, y: b.y, w: b.w * 0.56, h: b.h, ...axis(), barDir: "bar",
      chartColors: order.map((a) => SERIES[a]), showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: '0.0"%"', valAxisHidden: true, valGridLine: { style: "none" },
      valAxisMaxVal: 250, catAxisOrientation: "maxMin", showLegend: false, showTitle: true, title: "Realised APY", titleFontFace: MONO, titleFontSize: 11, titleColor: C.ink2, barGapWidthPct: 45 });
    s.addChart("bar", [{ name: "Collapsed", labels, values: order.map((a) => S[a].collapse * 100) }], { x: b.x + b.w * 0.55, y: b.y, w: b.w * 0.47, h: b.h, ...axis(), barDir: "bar",
      chartColors: order.map((a) => SERIES[a]), showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: '0.0"%"', valAxisHidden: true, valGridLine: { style: "none" },
      valAxisMaxVal: 25, catAxisOrientation: "maxMin", catAxisHidden: true, showLegend: false, showTitle: true, title: "Collapsed in 30 days", titleFontFace: MONO, titleFontSize: 11, titleColor: C.ink2, barGapWidthPct: 45 });
    const rows = [
      ["✗", C.pink, "Not safer", `${pct(S.B.collapse)} of B's picks collapsed, against ${pct(S.A.collapse)} of A's. The gain is yield, not avoided disasters.`],
      ["✗", C.pink, "Trees not needed", `B lin paid ${apy(S.B_lin.paid)} (${pts(D.gapBlin_A.mean)} vs A) with λ = 0, and still collapsed exactly as often: ${pct(S.B_lin.collapse)}. The penalty bought no safety.`],
      ["~", C.chrome, "R2: less yield, less risk", `R2 paid only ${apy(S.R2.paid)}, but collapsed ${pct(S.R2.collapse)}. Consistent with a risk premium.`],
      ["~", C.chrome, "Diversifying costs yield", `C collapsed ${pct(S.C.collapse)} of the time, but paid ${pts(D.gapC_A.mean, 1)} points vs A.`],
    ];
    rows.forEach(([m, bg, t, d], i) => {
      const y = 1.85 + i * 1.23;
      s.addShape("rect", { x: 7.2, y, w: 0.5, h: 0.5, fill: { color: bg }, line: { color: C.ink, width: 1 } });
      s.addText(m, tb({ x: 7.2, y, w: 0.5, h: 0.5, fontSize: 20, bold: true, align: "center", valign: "middle" }));
      s.addText(t, tb({ x: 7.9, y: y - 0.02, w: W - M - 7.9, h: 0.32, fontSize: 16, bold: true }));
      s.addText(d, tb({ x: 7.9, y: y + 0.32, w: W - M - 7.9, h: 0.8, fontSize: 12.5, color: C.ink2, valign: "top" }));
    });
  }

  /* ---------------------------------------------------------------- 16. robustness */
  {
    const s = slide("WTD Light", P3, 16, "Does it survive other choices?", "The Edge Lives Mostly In Small Pools");
    const runs = [
      ["Main result", G.mean, G.ci, "every eligible pool, APY capped at 1,000%", "metrics.json", C.pinkS],
      ["Only pools ≥ $10M", D.sensitivity.min_tvl_10m.mean, D.sensitivity.min_tvl_10m.ci, "the kind a real treasury could use: barely above zero", "min_tvl_10m", C.ink],
      ["No APY cap", D.sensitivity.no_apy_cap.mean, D.sensitivity.no_apy_cap.ci, "a few absurd outliers dominate: noise", "no_apy_cap", C.grey],
    ];
    const cw = (W - 2 * M - 0.5) / 3;
    runs.forEach(([t, mean, ci, d, src, col], i) => {
      const x = M + i * (cw + 0.25);
      const b = windowBox(s, { x, y: 1.85, w: cw, h: 2.8, title: t, meta: src, bar: i === 0 ? C.pink : C.black, barText: i === 0 ? C.ink : C.white, body: C.paper });
      s.addText(`${pts(mean)} pts`, tb({ x: b.x, y: b.y, w: b.w, h: 0.7, fontSize: 32, valign: "top" }));
      s.addText(`95% interval ${pts(ci[0])} to ${pts(ci[1], ci[1] > 100 ? 1 : 2)}`, tb({ x: b.x, y: b.y + 0.72, w: b.w, h: 0.28, fontFace: MONO, fontSize: 10, color: C.ink2 }));
      ciBar(s, { x: b.x + 0.1, y: b.y + 1.35, w: b.w - 0.2, lo: ci[0], hi: ci[1], mean, color: col });
      s.addText(d, tb({ x: b.x, y: b.y + 1.75, w: b.w, h: 0.55, fontSize: 12.5, color: C.ink2, valign: "top" }));
    });
    s.addText("Each card has its own scale; the line marks zero.", tb({ x: M, y: 4.78, w: 6, h: 0.25, fontFace: MONO, fontSize: 9.5, color: C.ink3 }));
    const pw = (W - 2 * M - 0.25) / 2;
    await plate(s, { x: M, y: 5.25, w: pw, h: 1.35, label: "Top 10", value: `B ${apy(D.by_k[10].B)}  ·  A ${apy(D.by_k[10].A)}`, valueSize: 24 });
    await plate(s, { x: M + pw + 0.25, y: 5.25, w: pw, h: 1.35, label: "Top 50", value: `B ${apy(D.by_k[50].B)}  ·  A ${apy(D.by_k[50].A)}`, valueSize: 24 });
  }

  /* ---------------------------------------------------------------- 17. conclusion */
  {
    const s = slide("WTD Dark", P3, 17, "Conclusion", "");
    cropMarks(s, 0.7, 0.75, W - 1.4, 4.55, C.white);
    const lines = ["Headline Rates Overstate What Pools Pay.", "Reading A Pool's History Beats The Naive Rule: Reliably, Modestly.", "Through Yield, Not Safety. A Simple Model Is Enough."];
    lines.forEach((t, i) => s.addText(t, tb({ x: 1.0, y: 1.05 + i * 1.33, w: W - 2.0, h: 1.2, fontSize: i === 0 ? 40 : 32, color: i === 0 ? C.white : C.dim, valign: "middle" })));
    let x = 1.0;
    chip(s, "Limits", x, 5.7, { bg: C.pink, fg: C.ink, size: 11, h: 0.32 });
    x += 1.05;
    for (const l of ["survivorship bias: collapse rates are lower bounds", "APY is not total return", "edge mostly in small pools"]) {
      x += chip(s, l, x, 5.7, { bg: C.chrome, fg: C.ink, size: 10.5, h: 0.32 }) + 0.12;
    }
    s.addText("The real test is a live ledger going forward. Thank you: questions welcome.", tb({ x: 1.0, y: 6.2, w: W - 2.0, h: 0.45, fontFace: MONO, fontSize: 14, color: C.pink, valign: "middle" }));
  }

  await pres.writeFile({ fileName: OUT });
  // Optional: write THEME's palette and fonts into the deck's theme (PowerPoint's colour picker then offers the brand
  // colours). Every colour on the slides is explicit, so the deck looks the same without it.
  if (process.env.PPTX_SKILL) {
    const { applyTheme } = require(path.join(process.env.PPTX_SKILL, "scripts/apply_theme.js"));
    await applyTheme(OUT, THEME);
  }
  console.log("wrote", OUT);
}

build().catch((e) => { console.error(e); process.exit(1); });

/* Refreshing the dashboard screenshots (assets/explorer-3d.png, assets/landing-desk.png): with `npm run dev` running in
   dashboard/, capture http://localhost:5173/#/explore/2026-10-01 and http://localhost:5173/#/ with headless Chrome
   (--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --force-prefers-reduced-motion --window-size=1600,1500
   --force-device-scale-factor=2 --timeout=15000 --screenshot=...), then crop the 3D stage and the pink desktop. */
