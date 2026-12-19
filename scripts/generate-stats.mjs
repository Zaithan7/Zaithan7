// Génère stats.svg : un panneau "HUD" violet sombre avec les contributions GitHub.
// Usage :
//   GITHUB_TOKEN=xxx node scripts/generate-stats.mjs            -> vraies données
//   node scripts/generate-stats.mjs --demo                      -> fausses données (test)
// Options d'env : GH_USER (défaut Zaithan7), OUT (défaut stats.svg)

import { writeFileSync, readFileSync, existsSync } from "node:fs";

const USER = process.env.GH_USER || "Zaithan7";
const OUT = process.env.OUT || "stats.svg";
const DEMO = process.argv.includes("--demo");

// ─── Palette pourpre sombre ────────────────────────────────────────
const C = {
  bg0: "#07030f",
  bg1: "#160828",
  glowA: "#6d28d9",
  glowB: "#a21caf",
  accent: "#c084fc",
  accent2: "#e879f9",
  text: "#f5f0ff",
  muted: "#a99bc4",
  ok: "#4ade80",
  barTop: "#f0abfc",
  barBottom: "#6d28d9",
};

// ─── Données ───────────────────────────────────────────────────────
async function fetchDays() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN manquant (ou lance avec --demo)");
  const query = `query($login:String!){user(login:$login){contributionsCollection{
    contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const weeks = json.data.user.contributionsCollection.contributionCalendar.weeks;
  return weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount })));
}

function demoDays() {
  const days = [];
  const today = new Date();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 370; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const count = rnd() < 0.25 ? 0 : Math.floor(rnd() * rnd() * 25);
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  return days;
}

// ─── Calculs ───────────────────────────────────────────────────────
function computeStats(days) {
  const total = days.reduce((s, d) => s + d.count, 0);
  const active = days.filter((d) => d.count > 0).length;
  const busiest = days.reduce((a, b) => (b.count > a.count ? b : a), days[0]);

  let longest = 0, run = 0;
  for (const d of days) {
    run = d.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // Série en cours : si aujourd'hui est à 0, on part d'hier (la journée n'est pas finie).
  let i = days.length - 1;
  if (days[i].count === 0) i--;
  let current = 0;
  while (i >= 0 && days[i].count > 0) { current++; i--; }

  const weeks = [];
  for (let k = 0; k < days.length; k += 7) {
    weeks.push(days.slice(k, k + 7).reduce((s, d) => s + d.count, 0));
  }
  return { total, active, totalDays: days.length, busiest, longest, current, weeks: weeks.slice(-53) };
}

// ─── Rendu SVG ─────────────────────────────────────────────────────
const W = 1200, H = 340;
const FONT_TITLE = "'Orbitron','Arial Black',Inter,sans-serif";
const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";

const fmt = (n) => (n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K" : n.toLocaleString("en-US"));
const fmtDate = (iso) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

function stars() {
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let out = "";
  for (let i = 0; i < 70; i++) {
    const x = (rnd() * W).toFixed(1), y = (rnd() * H).toFixed(1);
    const r = (0.4 + rnd() * 1.2).toFixed(2);
    const delay = (rnd() * 5).toFixed(2);
    out += `<circle class="tw" style="animation-delay:${delay}s" cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`;
  }
  return out;
}

function statBlock(i, label, value, sub) {
  const x = 44 + i * 224;
  const sep = i > 0 ? `<rect x="${x - 22}" y="84" width="1" height="104" fill="#fff" opacity=".1"/>` : "";
  return `${sep}<g class="count" style="animation-delay:${(0.1 + i * 0.12).toFixed(2)}s">
<text x="${x}" y="100" font-family="${FONT}" font-size="11" font-weight="600" letter-spacing="2" fill="${C.muted}">${label}</text>
<text x="${x - 2}" y="152" font-family="${FONT_TITLE}" font-size="40" font-weight="700" fill="${C.text}">${value}</text>
<text x="${x}" y="180" font-family="${FONT}" font-size="13" fill="${C.accent}">${sub}</text></g>`;
}

function bars(weeks) {
  const max = Math.max(1, ...weeks);
  const x0 = 40, span = 1120, base = 306, hMax = 66;
  const step = span / weeks.length, bw = step * 0.86;
  return weeks
    .map((v, i) => {
      const h = Math.max(v > 0 ? 3 : 1, (v / max) * hMax);
      return `<rect class="bar" style="animation-delay:${(0.4 + i * 0.018).toFixed(3)}s" x="${(x0 + i * step + 1.5).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="url(#barfill)" opacity="${v > 0 ? 1 : 0.35}"/>`;
    })
    .join("");
}

function render(s) {
  const peak = Math.max(...s.weeks);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${USER}: contribution stats">
<title>${USER}: contribution stats</title>
<style>
.tw{animation:tw 5s ease-in-out infinite both}
@keyframes tw{0%,100%{opacity:.15}50%{opacity:.9}}
.bar{transform-box:fill-box;transform-origin:50% 100%;animation:grow 1.2s cubic-bezier(.16,1,.3,1) both}
@keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.scan{animation:scan 7s linear infinite}
@keyframes scan{from{transform:translateX(-120px)}to{transform:translateX(${W + 80}px)}}
.blink{animation:tw 1.4s steps(2,jump-none) infinite}
.count{animation:fadein 1s ease-out both}
@keyframes fadein{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
</style>
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="28"/></clipPath>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg0}"/></linearGradient>
<radialGradient id="nebA" cx=".15" cy=".1" r=".6"><stop offset="0" stop-color="${C.glowA}" stop-opacity=".55"/><stop offset="1" stop-color="${C.glowA}" stop-opacity="0"/></radialGradient>
<radialGradient id="nebB" cx=".9" cy=".95" r=".55"><stop offset="0" stop-color="${C.glowB}" stop-opacity=".4"/><stop offset="1" stop-color="${C.glowB}" stop-opacity="0"/></radialGradient>
<linearGradient id="barfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.barTop}"/><stop offset="1" stop-color="${C.barBottom}"/></linearGradient>
<linearGradient id="scanfill" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.accent2}" stop-opacity="0"/><stop offset="1" stop-color="${C.accent2}" stop-opacity=".14"/></linearGradient>
<pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#fff" opacity=".03"/></pattern>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect width="${W}" height="${H}" fill="url(#nebA)"/>
<rect width="${W}" height="${H}" fill="url(#nebB)"/>
${stars()}
<rect width="${W}" height="${H}" fill="url(#lines)"/>
<rect class="scan" x="0" y="0" width="80" height="${H}" fill="url(#scanfill)"/>
<path d="M14 30V14H30 M1170 14H1186V30 M1186 310V326H1170 M30 326H14V310" fill="none" stroke="${C.accent}" stroke-opacity=".8" stroke-width="1.6"/>
<text x="40" y="52" font-family="${FONT_TITLE}" font-size="15" font-weight="700" letter-spacing="3" fill="${C.text}">${USER.toUpperCase()} · SYSTEM READOUT</text>
<circle class="blink" cx="938" cy="47" r="4.5" fill="${C.ok}"/>
<text x="1160" y="52" text-anchor="end" font-family="${FONT}" font-size="12" font-weight="600" letter-spacing="2" fill="${C.ok}">ALL SYSTEMS OPERATIONAL</text>
<rect x="40" y="66" width="1120" height="1" fill="#fff" opacity=".12"/>
${statBlock(0, "CONTRIBUTIONS", fmt(s.total), "commits &amp; co in 12 months")}
${statBlock(1, "ACTIVE DAYS", fmt(s.active), `of ${s.totalDays} days on duty`)}
${statBlock(2, "BUSIEST DAY", fmt(s.busiest.count), fmtDate(s.busiest.date))}
${statBlock(3, "CURRENT STREAK", fmt(s.current), "days unbroken")}
${statBlock(4, "LONGEST STREAK", fmt(s.longest), "days, personal record")}
<text x="40" y="222" font-family="${FONT}" font-size="11" font-weight="600" letter-spacing="2" fill="${C.muted}">VOID ACTIVITY · WEEKLY</text>
<text x="1160" y="222" text-anchor="end" font-family="${FONT}" font-size="11" font-weight="600" letter-spacing="2" fill="${C.muted}">PEAK ${fmt(peak)} / WEEK</text>
<rect x="40" y="306" width="1120" height="1" fill="${C.accent}" opacity=".35"/>
${bars(s.weeks)}
</g>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="28" fill="none" stroke="${C.accent}" stroke-opacity=".25"/>
</svg>
`;
}

// ─── Derniers dépôts dans le README ────────────────────────────────
// Remplace ce qui est entre <!-- LATEST-REPOS:START ... --> et <!-- LATEST-REPOS:END -->
// par les cartes des dépôts de ta liste d'étoiles publique WORKING_LIST
// (https://github.com/stars/<USER>/lists/<WORKING_LIST>), dans l'ordre de la liste.
// Les dépôts privés n'apparaissent pas sur la page publique de la liste, donc jamais ici.
const README = process.env.README || "README.md";
const REPO_COUNT = Number(process.env.REPO_COUNT || 4);
const WORKING_LIST = process.env.WORKING_LIST || "working-on";

async function fetchListRepos() {
  const url = `https://github.com/stars/${USER}/lists/${WORKING_LIST}`;
  const res = await fetch(url, { headers: { "User-Agent": "profile-readme-bot" } });
  if (!res.ok) throw new Error(`Liste d'étoiles ${url} : HTTP ${res.status}`);
  const html = await res.text();
  const repos = [];
  for (const m of html.matchAll(/<h2 class="h3">\s*<a href="\/([^/"]+)\/([^/"]+)">/g)) {
    const full = `${m[1]}/${m[2]}`;
    if (!repos.some((r) => r.full === full)) repos.push({ owner: m[1], name: m[2], full });
  }
  return repos.slice(0, REPO_COUNT);
}

async function updateLatestRepos() {
  if (!existsSync(README)) return;
  let repos;
  try {
    repos = await fetchListRepos();
  } catch (e) {
    // On ne casse pas la carte de stats pour ça : le README garde ses projets actuels.
    console.warn(`⚠ Projets non mis à jour : ${e.message}`);
    return;
  }

  const card = ({ owner, name }) =>
    `  <a href="https://github.com/${owner}/${name}">\n` +
    `    <img src="https://github-readme-stats.vercel.app/api/pin/?username=${owner}&repo=${encodeURIComponent(name)}` +
    `&hide_border=true&bg_color=0d0716&title_color=c084fc&icon_color=a855f7&text_color=e9d5ff" alt="${name}" />\n  </a>`;
  const block = repos.length
    ? `<p align="center">\n${repos.map(card).join("\n")}\n</p>`
    : `<p align="center"><i>🛠️ Nothing in progress right now… something is brewing.</i></p>`;

  const text = readFileSync(README, "utf8");
  const re = /(<!-- LATEST-REPOS:START[^>]*-->)[\s\S]*?(<!-- LATEST-REPOS:END -->)/;
  if (!re.test(text)) return;
  writeFileSync(README, text.replace(re, `$1\n${block}\n$2`));
  console.log(`✔ ${README} : ${repos.map((r) => r.full).join(", ") || `liste ${WORKING_LIST} vide`}`);
}

const days = DEMO ? demoDays() : await fetchDays();
writeFileSync(OUT, render(computeStats(days)));
console.log(`✔ ${OUT} généré pour ${USER}${DEMO ? " (démo)" : ""}`);
if (!DEMO || process.argv.includes("--repos")) await updateLatestRepos();
