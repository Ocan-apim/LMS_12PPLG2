// Finds class strings pairing a mid-tone (300/400) fill with dark-tinted text
// (600-950). The dark-mode layer lightens such text, which would make it vanish
// on the (theme-neutral) fill, so those spots need an explicit exemption.
import fs from "node:fs";
import path from "node:path";

function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!/landing/i.test(p)) walk(p); continue; }
    if (!/\.tsx$/.test(e.name)) continue;
    fs.readFileSync(p, "utf8").split(/\r?\n/).forEach((l, i) => {
      for (const m of l.matchAll(/["'`]([^"'`]*)["'`]/g)) {
        const s = m[1];
        if (
          /(?<![:\w-])bg-(?:[a-z]+)-(?:200|300|400)(?![\w/])/.test(s) &&
          /(?<![:\w-])text-(?:[a-z]+)-(?:600|700|800|900|950)(?![\w/])/.test(s)
        ) {
          console.log(`${path.relative("src", p)}:${i + 1}: ${s.slice(0, 150)}`);
        }
      }
    });
  }
}
walk("src");
