// Reports light-palette color utilities used in src/ that have no dark-mode
// mapping in globals.css / dark-extended.css. Saturated fills (bg-*-500..900,
// text-white, overlays) are theme-neutral and ignored.
//   node scripts/audit-theme-classes.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("src");
const css =
  fs.readFileSync(path.join(root, "app/globals.css"), "utf8") +
  fs.readFileSync(path.join(root, "app/dark-extended.css"), "utf8");
const palette =
  "slate|gray|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink";
const re = new RegExp(
  `(?<![\\w:-])((?:text|bg|border|divide|ring|placeholder)-(?:(?:${palette})-\\d{2,3}|white|black)(?:/\\d+)?)(?![\\w-])`,
  "g"
);
const esc = (c) => c.replace(/([:/\[\]#.%])/g, "\\$1");
const counts = new Map();
const where = new Map();
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/landing/i.test(p)) walk(p); continue; }
    if (!/\.(tsx|ts)$/.test(e.name) || /landing/i.test(p)) continue;
    for (const m of fs.readFileSync(p, "utf8").matchAll(re)) {
      counts.set(m[1], (counts.get(m[1]) || 0) + 1);
      if (!where.has(m[1])) where.set(m[1], path.relative(root, p));
    }
  }
})(root);

function covered(cls) {
  if (css.includes("." + esc(cls))) return true;
  const base = cls.split("/")[0];
  if (cls.includes("/") && (css.includes(`" ${base}/"`) || css.includes(`"${base}/"`))) return true;
  return false;
}
// Light-tint roles that need a dark mapping.
function needsMapping(cls) {
  const m = cls.match(/^(text|bg|border|divide|ring|placeholder)-([a-z]+)-(\d+)/);
  if (cls.startsWith("bg-white/")) { const a = Number(cls.split("/")[1]); return a >= 55; }
  if (!m) return cls === "bg-white" || cls === "border-white";
  const [, kind, hue, shadeStr] = m;
  const shade = Number(shadeStr);
  if (kind === "bg") return shade <= 200;
  if (kind === "text") return shade >= 500 || shade <= 100 ? shade >= 500 : false;
  if (kind === "border" || kind === "divide" || kind === "ring") return shade <= 300 && hue !== "white";
  if (kind === "placeholder") return true;
  return false;
}
const gaps = [...counts].filter(([c]) => needsMapping(c) && !covered(c)).sort((a, b) => b[1] - a[1]);
console.log(`distinct classes: ${counts.size}; light-tint classes without dark mapping: ${gaps.length}`);
for (const [c, n] of gaps) console.log(String(n).padStart(5), c.padEnd(28), where.get(c));
