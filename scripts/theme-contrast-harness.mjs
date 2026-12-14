// Theme contrast harness.
//  1. Compiles the real app CSS (Tailwind v4 + globals.css + dark-extended.css).
//  2. Renders every distinct className string that uses palette colors, plus
//     the Wali Kelas "Sumber Data Nilai" panel, in light and dark mode in
//     headless Chrome, and measures text/background contrast with
//     getComputedStyle.
//  node scripts/theme-contrast-harness.mjs [outDir]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const outDir = path.resolve(process.argv[2] || "scratch-theme");
fs.mkdirSync(outDir, { recursive: true });

// ---- 1. compile css ---------------------------------------------------------
const cssPath = path.resolve("src/app/globals.css");
const compiled = await postcss([tailwind()]).process(fs.readFileSync(cssPath, "utf8"), { from: cssPath });
fs.writeFileSync(path.join(outDir, "app.css"), compiled.css);

// ---- 2. collect className strings ------------------------------------------
const colorRe = /(?<![\w:-])(?:text|bg|border)-(?:(?:slate|gray|red|rose|orange|amber|yellow|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-\d{2,3}|white|black|\[#[0-9a-fA-F]{3,8}\])|notice-|var\(--/;
const strings = new Map();
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!/landing/i.test(p)) walk(p); continue; }
    if (!/\.tsx$/.test(e.name) || /landing/i.test(p)) continue;
    const rel = path.relative("src", p);
    for (const m of fs.readFileSync(p, "utf8").matchAll(/(["'`])((?:(?!\1)[^\n$\\]){6,400})\1/g)) {
      const s = m[2].trim().replace(/\s+/g, " ");
      if (!colorRe.test(s)) continue;
      if (!/(?<![\w:-])(?:text|bg|border)-/.test(s)) continue;
      if (/[{}()]/.test(s) && !/var\(--/.test(s)) continue;
      // keep only plausible class lists (all tokens look like utilities)
      if (s.split(" ").some((t) => !/^[\w:/\[\]#.%!&>*()-]+$/.test(t))) continue;
      if (!strings.has(s)) strings.set(s, rel);
    }
  }
})("src");

// ---- 3. build html ----------------------------------------------------------
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const cases = [...strings].map(([cls, file], i) =>
  `<div data-case="${i}" data-file="${esc(file)}" class="bg-white p-1"><div class="${esc(cls)}" style="position:static;display:block;width:auto;height:auto;opacity:1;transform:none">Contoh Teks 123</div></div>`
);

const panel = `
<div class="notice-info flex items-start gap-3 rounded-2xl border p-4 text-xs" data-panel="sumber-data">
  <svg class="notice-icon mt-0.5 size-4 shrink-0" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
  <div class="space-y-0.5 leading-relaxed">
    <p class="notice-title font-semibold" data-role="title">Sumber Data Nilai &amp; Status Read-Only</p>
    <p class="notice-text" data-role="body">Nilai berasal dari pengumpulan Tugas dan Kuis yang telah berstatus dinilai (skala ternormalisasi 0–100) di seluruh mata pelajaran rombel. Rata-rata tugas dan rata-rata kuis ditampilkan terpisah. Siswa yang belum memiliki nilai ditandai secara eksplisit dan tidak dihitung sebagai nilai 0. Wali Kelas hanya dapat memantau nilai tanpa mengubah skor, status penilaian, atau umpan balik guru mata pelajaran.</p>
  </div>
</div>
<div class="mt-3 rounded-2xl border border-slate-200 bg-white p-4">
  <h1 class="text-2xl font-bold tracking-tight text-slate-900">Nilai Akademik</h1>
  <p class="mt-0.5 text-sm text-slate-500">Rombel <span class="font-semibold text-slate-700">XI RPL 1</span></p>
  <input class="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700" placeholder="Cari siswa..." />
  <table class="mt-2 w-full text-left text-xs"><thead><tr class="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500"><th class="px-3 py-2">Siswa</th><th>Tugas</th></tr></thead>
  <tbody><tr class="hover:bg-blue-50/25"><td class="px-3 py-2"><div class="font-semibold text-slate-900">Andi</div><div class="text-[11px] text-slate-400">NIS 1001</div></td><td><span class="text-[11px] italic text-slate-400">Belum ada nilai</span></td></tr></tbody></table>
</div>`;

const harness = (dark) => `<!doctype html><html lang="id" class="${dark ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head>
<body><main style="padding:12px;max-width:720px">${panel}<hr style="margin:16px 0"><div id="cases">${cases.join("\n")}</div></main>
<pre id="result" style="display:none"></pre>
<script>
const _cv=document.createElement("canvas");_cv.width=_cv.height=1;const _cx=_cv.getContext("2d",{willReadFrequently:true});
function parse(c){if(!c||c==="transparent")return[0,0,0,0];_cx.clearRect(0,0,1,1);_cx.fillStyle="#000";_cx.fillStyle=c;_cx.fillRect(0,0,1,1);const d=_cx.getImageData(0,0,1,1).data;return[d[0],d[1],d[2],d[3]/255]}
function over(top,bot){const a=top[3];return[top[0]*a+bot[0]*(1-a),top[1]*a+bot[1]*(1-a),top[2]*a+bot[2]*(1-a),1]}
function lum(c){const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2])}
function ratio(a,b){const l1=lum(a),l2=lum(b);return(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)}
function effBg(el){const chain=[];for(let e=el;e;e=e.parentElement)chain.push(e);let bg=parse(document.documentElement.classList.contains('dark')?'rgb(11,17,32)':'rgb(238,243,249)');
 for(let i=chain.length-1;i>=0;i--){const c=parse(getComputedStyle(chain[i]).backgroundColor);if(c[3]>0)bg=over(c,bg)}return bg}
function check(el){const cs=getComputedStyle(el);const fg0=parse(cs.color);const bg=effBg(el);const fg=over(fg0,bg);return ratio(fg,bg)}
const out={dark:${dark},fails:[],panel:{}, total:0};
for(const w of document.querySelectorAll('[data-case]')){const t=w.firstElementChild;if(!t.textContent.trim())continue;out.total++;const r=check(t);if(r<4.5)out.fails.push({file:w.dataset.file,cls:t.className,ratio:+r.toFixed(2)})}
for(const el of document.querySelectorAll('[data-role]'))out.panel[el.dataset.role]=+check(el).toFixed(2);
const ic=document.querySelector('.notice-icon');out.panel.icon=+ratio(over(parse(getComputedStyle(ic).color),effBg(ic)),effBg(ic)).toFixed(2);
const bd=document.querySelector('[data-panel]');out.panel.border=getComputedStyle(bd).borderTopColor;out.panel.bg=getComputedStyle(bd).backgroundColor;
document.getElementById('result').textContent=JSON.stringify(out);
</script></body></html>`;
fs.writeFileSync(path.join(outDir, "light.html"), harness(false));
fs.writeFileSync(path.join(outDir, "dark.html"), harness(true));
console.log("cases:", cases.length, "->", outDir);

// ---- 4. run chrome ----------------------------------------------------------
const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
const results = {};
for (const mode of ["light", "dark"]) {
  const file = path.join(outDir, `${mode}.html`);
  const r = spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-sandbox", "--allow-file-access-from-files", `--user-data-dir=${path.join(outDir, "profile-" + mode)}`, "--virtual-time-budget=4000", "--dump-dom", "file:///" + file.replace(/\\/g, "/")], { encoding: "utf8", maxBuffer: 1 << 28 });
  const m = r.stdout && r.stdout.match(/<pre id="result"[^>]*>([\s\S]*?)<\/pre>/);
  if (!m) { console.log(mode, "NO RESULT", (r.stderr || "").slice(0, 400)); continue; }
  results[mode] = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  fs.writeFileSync(path.join(outDir, `${mode}-result.json`), JSON.stringify(results[mode], null, 2));
  console.log(`\n== ${mode}: ${results[mode].fails.length} / ${results[mode].total} class strings below 4.5:1`);
  console.log("panel:", JSON.stringify(results[mode].panel));
}
