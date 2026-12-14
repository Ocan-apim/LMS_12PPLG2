// Generates src/app/dark-extended.css: the extended dark-mode coverage layer.
//
// Learnix themes by toggling `html.dark`; light-palette utility classes used in
// components are re-mapped to dark equivalents by CSS in globals.css. That layer
// only covered a hand-picked list of classes, so anything outside it (opacity
// variants such as `text-blue-800/90`, other hues like purple/indigo, hover
// variants, arbitrary hex colors, ...) kept its light-mode color on dark
// surfaces. This script emits rules for those gaps. Classes that globals.css
// already maps are skipped so the existing behaviour (incl. the intentional
// `.bg-white.text-blue-700` exclusion) is untouched.
//
// Run: node scripts/generate-dark-theme.mjs   (then commit the output)
import fs from "node:fs";
import path from "node:path";

const outFile = path.resolve("src/app/dark-extended.css");
const baseCss = fs.readFileSync(path.resolve("src/app/globals.css"), "utf8");

const esc = (s) => s.replace(/([:/\[\]#.%])/g, "\\$1");
const alreadyCovered = (token) => baseCss.includes("." + esc(token));

// Only emit rules for classes that are actually used in the app (keeps the
// generated stylesheet small). Re-run this script when new palette classes are
// introduced; `node scripts/audit-theme-classes.mjs` reports any gaps.
const used = new Set();
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/landing/i.test(p)) scan(p); continue; }
    if (!/\.(tsx|ts)$/.test(e.name) || /landing/i.test(p)) continue;
    for (const m of fs.readFileSync(p, "utf8").matchAll(/[A-Za-z0-9_:\/\[\]#.%-]+/g)) used.add(m[0]);
  }
})(path.resolve("src"));
const usedAlpha = (t) => { for (const u of used) if (u.startsWith(t + "/")) return true; return false; };

// hue: [r,g,b, text300, text400]
const HUES = {
  blue: [59, 130, 246, "#93c5fd", "#60a5fa"],
  indigo: [99, 102, 241, "#a5b4fc", "#818cf8"],
  violet: [139, 92, 246, "#c4b5fd", "#a78bfa"],
  purple: [168, 85, 247, "#d8b4fe", "#c084fc"],
  fuchsia: [217, 70, 239, "#f0abfc", "#e879f9"],
  pink: [236, 72, 153, "#f9a8d4", "#f472b6"],
  rose: [244, 63, 94, "#fda4af", "#fb7185"],
  red: [239, 68, 68, "#fca5a5", "#f87171"],
  orange: [249, 115, 22, "#fdba74", "#fb923c"],
  amber: [245, 158, 11, "#fcd34d", "#fbbf24"],
  yellow: [234, 179, 8, "#fde047", "#facc15"],
  green: [34, 197, 94, "#86efac", "#4ade80"],
  emerald: [16, 185, 129, "#6ee7b7", "#34d399"],
  teal: [20, 184, 166, "#5eead4", "#2dd4bf"],
  cyan: [6, 182, 212, "#67e8f9", "#22d3ee"],
  sky: [14, 165, 233, "#7dd3fc", "#38bdf8"],
};

const PREFIX = 'html.dark body:not(:has([data-landing-page="true"]))';
const GUARD = ':not([data-sidebar="true"] *)';

const rules = []; // { selectors: string[], decl: string }
function add(selectors, decl) {
  if (selectors.length) rules.push({ selectors, decl });
}

// ---- selector helpers -------------------------------------------------------
const cls = (t) => "." + esc(t);
// opacity-suffixed family: bg-blue-50/70, bg-blue-50/25 ... (not hover:bg-blue-50/..)
const alpha = (t) => (usedAlpha(t) ? [`[class*=" ${t}/"]`, `[class^="${t}/"]`] : []);
const exact = (t) => (alreadyCovered(t) || !used.has(t) ? [] : [cls(t)]);
const hov = (t) => (used.has(`hover:${t}`) ? [`.hover\\:${esc(t)}:hover`] : []);
const ghov = (t) => (used.has(`group-hover:${t}`) ? [`.group:hover .group-hover\\:${esc(t)}`] : []);
const act = (t) => (used.has(`active:${t}`) ? [`.active\\:${esc(t)}:active`] : []);

// ---- per-hue tinted backgrounds / text / borders ---------------------------
for (const [hue, [r, g, b, t300, t400]] of Object.entries(HUES)) {
  const tint = (a) => `background-color: rgba(${r}, ${g}, ${b}, ${a}) !important;`;
  const border = `border-color: rgba(${r}, ${g}, ${b}, 0.38) !important;`;

  // soft backgrounds (50/100/200) incl. opacity variants
  for (const shade of [50, 100, 200]) {
    const t = `bg-${hue}-${shade}`;
    const a = shade === 50 ? 0.14 : shade === 100 ? 0.2 : 0.26;
    add([...exact(t), ...alpha(t)], tint(a));
    add([...hov(t), ...(shade === 50 ? [...hov(`${t}/25`), ...hov(`${t}/30`), ...hov(`${t}/40`), ...hov(`${t}/50`), ...hov(`${t}/60`)] : [])], tint(a + 0.06));
    add(ghov(t), tint(a + 0.06));
    add(act(t), tint(a + 0.06));
  }
  // saturated text accents
  for (const shade of [500, 600]) {
    const t = `text-${hue}-${shade}`;
    add([...exact(t), ...alpha(t)], `color: ${t400} !important;`);
    add([...hov(t), ...ghov(t)], `color: ${t400} !important;`);
  }
  for (const shade of [700, 800, 900, 950]) {
    const t = `text-${hue}-${shade}`;
    // existing blue-700 handling in globals.css keeps its `.bg-white` exclusion
    add([...exact(t), ...alpha(t)], `color: ${t300} !important;`);
    add([...hov(t), ...ghov(t)], `color: ${t300} !important;`);
  }
  // soft borders
  for (const shade of [100, 200, 300]) {
    const t = `border-${hue}-${shade}`;
    add([...exact(t), ...alpha(t)], border);
    add(hov(t), border);
  }
  // ring tints (focus rings) stay visible but not glaring
  for (const shade of [100, 200, 300]) {
    const t = `ring-${hue}-${shade}`;
    add([...exact(t), ...alpha(t)], `--tw-ring-color: rgba(${r}, ${g}, ${b}, 0.4) !important;`);
  }
}

// ---- slate / gray neutrals ---------------------------------------------------
for (const n of ["slate", "gray", "zinc", "neutral", "stone"]) {
  for (const s of [50, 100]) {
    const t = `bg-${n}-${s}`;
    add([...(n === "slate" ? [] : exact(t)), ...alpha(t)], "background-color: var(--surface-subtle) !important;");
  }
  add([...(n === "slate" ? [] : exact(`bg-${n}-200`)), ...alpha(`bg-${n}-200`)], "background-color: #26344f !important;");
  if (n !== "slate") add(exact(`bg-${n}-100`), "background-color: #1e293b !important;");
  for (const s of [100, 200, 300]) {
    const t = `border-${n}-${s}`;
    add([...(n === "slate" ? [] : exact(t)), ...alpha(t)], "border-color: var(--border) !important;");
  }
  for (const s of [800, 900, 950]) {
    const t = `text-${n}-${s}`;
    add([...(n === "slate" ? [] : exact(t)), ...alpha(t)], "color: #f1f5f9 !important;");
  }
  for (const s of [600, 700]) {
    const t = `text-${n}-${s}`;
    add([...(n === "slate" ? [] : exact(t)), ...alpha(t)], "color: #cbd5e1 !important;");
  }
  for (const s of [400, 500]) {
    const t = `text-${n}-${s}`;
    add([...(n === "slate" ? [] : exact(t)), ...alpha(t)], "color: #a3b1c6 !important;");
  }
}

// neutral hover / focus / disabled / placeholder variants
add([...hov("bg-slate-50/70"), ...hov("bg-slate-50/60"), ...hov("bg-slate-50/50")], "background-color: #1e293b !important;");
add([...hov("bg-slate-200"), ...hov("bg-slate-200/80"), ...hov("bg-slate-200/70"), ...act("bg-slate-200")], "background-color: #2b3a57 !important;");
add(hov("bg-white"), "background-color: #1e293b !important;");
add([...hov("text-slate-600"), ...hov("text-slate-700"), ...hov("text-slate-800"), ...hov("text-slate-900")], "color: #f8fafc !important;");
add([...hov("border-slate-200"), ...hov("border-slate-300"), ...hov("border-slate-400")], "border-color: #3b4c6e !important;");
add([...hov("text-white")], "color: #ffffff !important;");
add([".disabled\\:bg-slate-100:disabled", ".disabled\\:bg-slate-300:disabled"], "background-color: #243149 !important;");
add([".disabled\\:text-slate-500:disabled"], "color: #8794ab !important;");
add([".placeholder\\:text-slate-400::placeholder", ".placeholder\\:text-slate-500::placeholder", ".placeholder-slate-400::placeholder", ".placeholder-slate-500::placeholder"], "color: #94a3b8 !important;");
add([".placeholder-rose-400::placeholder"], "color: #fb7185 !important;");
add([".placeholder-blue-200::placeholder"], "color: #bfdbfe !important;");

// translucent "glass" white panels on light pages -> translucent surface
// (bg-white/10..35 are overlays on blue heroes and are intentionally untouched)
for (const a of [60, 65, 70, 72, 75, 80, 85].filter((x) => used.has(`bg-white/${x}`))) {
  add([`.bg-white\\/${a}`], `background-color: color-mix(in srgb, var(--surface) ${a}%, transparent) !important;`);
}

// ---- arbitrary hex accents used by the purple/mint/blue guru & student themes
const hexRules = [
  [["text-[#674ce7]", "text-[#6f56dc]", "text-[#6d4ee9]"], "color: #b7a6ff !important;"],
  [["text-[#0066FF]", "text-[#1355FF]", "text-[#2563EB]", "text-[#2563eb]"], "color: #7cb0ff !important;"],
  [["border-[#674ce7]"], "border-color: #8f7bff !important;"],
];
for (const [tokens, decl] of hexRules) add(tokens.filter((t) => used.has(t) && !alreadyCovered(t)).map(cls), decl);
add(
  ["bg-[#f3edff]", "bg-[#e6ddff]", "bg-[#ede9fe]", "bg-[#fbf2ff]", "bg-[#ded8ff]", "bg-[#e9e2f8]", "bg-[#e3ddec]"]
    .filter((t) => used.has(t) && !alreadyCovered(t)).map(cls),
  "background-color: rgba(139, 92, 246, 0.18) !important;"
);
add(
  ["bg-[#d4f8ec]", "bg-[#cff9ef]", "bg-[#f2f8f6]", "bg-[#50e5c0]"].filter((t) => used.has(t) && !alreadyCovered(t)).map(cls),
  "background-color: rgba(16, 185, 129, 0.16) !important;"
);
add(["bg-[#e7ebf5]"].filter((t) => used.has(t)).map(cls), "background-color: #1e293b !important;");
add(["border-[#e5e7ef]", "border-[#cfd3df]"].filter((t) => used.has(t) && !alreadyCovered(t)).map(cls), "border-color: var(--border) !important;");

// ---- emit -------------------------------------------------------------------
let css = `/* AUTO-GENERATED by scripts/generate-dark-theme.mjs - do not edit by hand.
   Extended dark-mode coverage for light-palette utility classes that the
   hand-written layer in globals.css does not map. Scoped like that layer:
   internal LMS pages only (landing page and the Learnix-blue sidebar excluded). */\n`;
for (const { selectors, decl } of rules) {
  if (!decl) continue;
  const list = [...new Set(selectors)];
  const isPseudo = (s) => s.startsWith("input:") || s.startsWith("select:") || s.startsWith("textarea:") || s.includes("::placeholder");
  const direct = list.filter((s) => !isPseudo(s));
  const pseudo = list.filter(isPseudo);
  if (direct.length) {
    css += `${PREFIX} :is(\n  ${direct.join(",\n  ")}\n)${GUARD} {\n  ${decl}\n}\n`;
  }
  if (pseudo.length) {
    css += `${pseudo.map((s) => `${PREFIX} ${s}`).join(",\n")} {\n  ${decl}\n}\n`;
  }
}
fs.writeFileSync(outFile, css);
console.log("wrote", outFile, "rules:", rules.length, "bytes:", css.length);
