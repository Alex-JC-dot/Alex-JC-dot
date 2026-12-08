// Genera dark.svg y light.svg del perfil de GitHub.
//   node generar.mjs <imagen> <carpeta salida> <ruta a sharp>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [, , IMAGEN, SALIDA, SHARP] = process.argv;
const sharp = createRequire(import.meta.url)(SHARP);

// ---------- 1. Retrato ASCII ----------
const ALTO_LINEA = 5.1, CW = 408 / 96; // alto de línea y ancho de cada carácter en px
const MAX_COLS = 96, MAX_FILAS = 44;    // lo que cabe en el panel (408 × 232 px)

const { data, info } = await sharp(IMAGEN).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
for (let y = 0; y < info.height; y++) for (let x = 0; x < W; x++) {
  if (data[(y * W + x) * 4 + 3] < 128) continue;
  x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
}
// columnas: las máximas que permiten que el retrato quepa también en alto
const COLS = Math.min(MAX_COLS, Math.floor(MAX_FILAS * ((x1 - x0 + 1) / (y1 - y0 + 1)) * (ALTO_LINEA / CW)));
const ANCHO_RETRATO = COLS * CW;
const celdaW = (x1 - x0 + 1) / COLS;
const celdaH = celdaW * (ALTO_LINEA / CW);
const FILAS = Math.ceil((y1 - y0 + 1) / celdaH);

const celdas = [];
for (let f = 0; f < FILAS; f++) {
  const fila = [];
  for (let c = 0; c < COLS; c++) {
    let r = 0, g = 0, b = 0, n = 0, tot = 0;
    for (let y = Math.floor(y0 + f * celdaH); y < Math.min(y1 + 1, y0 + (f + 1) * celdaH); y++)
      for (let x = Math.floor(x0 + c * celdaW); x < Math.min(x1 + 1, x0 + (c + 1) * celdaW); x++) {
        tot++; const i = (y * W + x) * 4;
        if (data[i + 3] < 128) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
    fila.push(n / Math.max(tot, 1) < 0.35 ? null : [r / n, g / n, b / n]);
  }
  celdas.push(fila);
}

// k-means pequeño para agrupar los tonos del sprite
const RAMPA = ["@", "#", "%", "&", "$", "8", "*", "+", "=", "~", "o", "O"]; // del tono más oscuro al más claro
const puntos = celdas.flat().filter(Boolean);
// inicio por punto más lejano: así un tono pequeño pero distinto (el blanco de los ojos) tiene su propio grupo
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
let centros = [puntos.reduce((m, p) => (lum(p) < lum(m) ? p : m))];
while (centros.length < RAMPA.length) {
  let lejos = puntos[0], dl = -1;
  for (const p of puntos) { const d = Math.min(...centros.map((c) => d2(p, c))); if (d > dl) { dl = d; lejos = p; } }
  centros.push(lejos);
}
for (let it = 0; it < 20; it++) {
  const sum = centros.map(() => [0, 0, 0, 0]);
  for (const p of puntos) { const k = cercano(p); sum[k][0] += p[0]; sum[k][1] += p[1]; sum[k][2] += p[2]; sum[k][3]++; }
  centros = sum.map((s, i) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centros[i]));
}
centros.sort((a, b) => lum(a) - lum(b));
function lum([r, g, b]) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function cercano(p) { let m = 0, d = 1e9; centros.forEach((c, i) => { const e = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (e < d) { d = e; m = i; } }); return m; }
const mapa = celdas.map((fila) => fila.map((p) => (p ? cercano(p) : -1)));

// ---------- utilidades de color ----------
const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
function aHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function deHsl([h, s, l]) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
const ajustar = (c, lmin, lmax) => { const [h, s, l] = aHsl(c); return hex(deHsl([h, s, Math.max(lmin, Math.min(lmax, l))])); };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---------- 2. Datos del perfil (solo lo que dio Alex) ----------
const PERFIL = {
  usuario: "alex@usfx",
  nombre: "Alex Calatayud",
  roles: ["Systems Engineering Student", "Computer Science Student (CICO)"],
  filas: [
    ["UNIVERSITY", "USFX · Sucre, Bolivia"],
    ["DEGREES", "Systems Eng. · Computer Science Eng."],
    ["FOCUS", "Full-stack web · Android · Databases"],
    ["PROJECTS", "SIGA · Grano y Aroma · Bomberman FanGame"],
    ["GITHUB", "github.com/Alex-JC-dot"],
  ],
  stack: [
    ["Languages", ["C++", "Java", "JavaScript", "Python", "SQL"]],
    ["Web", ["React", "Node.js", "Tailwind"]],
    ["Mobile", ["Android Studio"]],
    ["Data", ["PostgreSQL", "MySQL", "SQLite", "Supabase", "Firebase"]],
    ["Tools", ["Docker", "GitHub", "VS Code"]],
  ],
};

// ---------- 3. Temas ----------
const TEMAS = {
  dark: {
    fondo1: "#030712", fondo2: "#07111F", fondo3: "#0B1A30",
    panel: "#0F172A", panelOp: 0.55, borde: "#1E3A5F", bordeOp: 0.9,
    texto: "#F8FAFC", suave: "#94A3B8", tenue: "#475569",
    acento: "#22D3EE", acento2: "#60A5FA", rosa: "#F472B6", verde: "#34D399", violeta: "#A78BFA",
    grilla: "#1E293B", grillaOp: 0.35, brillo: 0.9, sombra: "#000000", sombraOp: 0.5,
    retrato: (c) => ajustar(c, 0.42, 0.88), cajaPrompt: "#020617", cajaPromptOp: 0.7,
  },
  light: {
    fondo1: "#FFFFFF", fondo2: "#F1F6FD", fondo3: "#E3EEFB",
    panel: "#FFFFFF", panelOp: 0.62, borde: "#BFD3EA", bordeOp: 1,
    texto: "#0F172A", suave: "#475569", tenue: "#94A3B8",
    acento: "#0891B2", acento2: "#2563EB", rosa: "#DB2777", verde: "#059669", violeta: "#7C3AED",
    grilla: "#CBD5E1", grillaOp: 0.35, brillo: 0.35, sombra: "#1E3A5F", sombraOp: 0.12,
    // fondo claro: oscurecer todo el rango (manteniendo el orden de tonos) y saturar más, para que contraste
    retrato: (c) => { const [h, s, l] = aHsl(c); return hex(deHsl([h, Math.min(1, s * 1.35), 0.16 + l * 0.5])); },
    cajaPrompt: "#0F172A", cajaPromptOp: 0.04,
  },
};

const MONO = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

function svg(nombreTema) {
  const T = TEMAS[nombreTema];
  const colCat = { Languages: T.rosa, Web: T.acento, Mobile: T.verde, Data: T.acento2, Tools: T.violeta };
  const coloresRetrato = centros.map((c) => T.retrato(c));
  const o = [];
  const aparecer = (inicio, dur = 0.5) =>
    `<animate attributeName="opacity" values="0;0;1" keyTimes="0;${(inicio / (inicio + dur)).toFixed(3)};1" dur="${(inicio + dur).toFixed(2)}s" fill="freeze"/>`;

  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="610" viewBox="0 0 1180 610" role="img" aria-labelledby="titulo desc">`);
  o.push(`<title id="titulo">Alex Calatayud — GitHub profile</title>`);
  o.push(`<desc id="desc">Systems Engineering and Computer Science student at USFX, Sucre, Bolivia. Stack: C++, Java, JavaScript, Python, SQL, React, Node.js, Tailwind, Android Studio, PostgreSQL, MySQL, SQLite, Supabase, Firebase, Docker, GitHub and VS Code. Projects: SIGA, Grano y Aroma, Bomberman FanGame. ASCII portrait of a Slowpoke.</desc>`);
  o.push(`<defs>
  <linearGradient id="fondo" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${T.fondo1}"/><stop offset=".55" stop-color="${T.fondo2}"/><stop offset="1" stop-color="${T.fondo3}"/>
  </linearGradient>
  <radialGradient id="halo1" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(250 230) scale(380)">
    <stop offset="0" stop-color="${T.rosa}" stop-opacity="${0.16 * T.brillo}"/><stop offset="1" stop-color="${T.rosa}" stop-opacity="0"/>
    <animateTransform attributeName="gradientTransform" type="translate" additive="sum" values="0 0;30 20;0 0" dur="14s" repeatCount="indefinite"/>
  </radialGradient>
  <radialGradient id="halo2" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(980 520) scale(460)">
    <stop offset="0" stop-color="${T.acento}" stop-opacity="${0.18 * T.brillo}"/><stop offset="1" stop-color="${T.acento}" stop-opacity="0"/>
    <animateTransform attributeName="gradientTransform" type="translate" additive="sum" values="0 0;-40 -24;0 0" dur="18s" repeatCount="indefinite"/>
  </radialGradient>
  <linearGradient id="bordeBrillo" gradientUnits="userSpaceOnUse" x1="-600" y1="0" x2="0" y2="0">
    <stop offset="0" stop-color="${T.acento}" stop-opacity="0"/>
    <stop offset=".5" stop-color="${T.acento}" stop-opacity="${nombreTema === "dark" ? 0.95 : 0.7}"/>
    <stop offset="1" stop-color="${T.rosa}" stop-opacity="0"/>
    <animate attributeName="x1" values="-600;1180" dur="7s" repeatCount="indefinite"/>
    <animate attributeName="x2" values="0;1780" dur="7s" repeatCount="indefinite"/>
  </linearGradient>
  <linearGradient id="vidrio" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${nombreTema === "dark" ? "#FFFFFF" : "#FFFFFF"}" stop-opacity="${nombreTema === "dark" ? 0.06 : 0.5}"/>
    <stop offset=".25" stop-color="#FFFFFF" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="nombreGrad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="${T.texto}"/><stop offset=".6" stop-color="${T.texto}"/><stop offset="1" stop-color="${T.acento}"/>
  </linearGradient>
  <linearGradient id="barrido" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${T.acento}" stop-opacity="0"/><stop offset=".5" stop-color="${T.acento}" stop-opacity="${nombreTema === "dark" ? 0.22 : 0.12}"/><stop offset="1" stop-color="${T.acento}" stop-opacity="0"/>
  </linearGradient>
  <pattern id="grilla" width="24" height="24" patternUnits="userSpaceOnUse">
    <path d="M24 0H0V24" fill="none" stroke="${T.grilla}" stroke-width=".6" stroke-opacity="${T.grillaOp}"/>
  </pattern>
  <pattern id="lineas" width="4" height="4" patternUnits="userSpaceOnUse">
    <rect width="4" height="1" fill="${T.texto}" fill-opacity="${nombreTema === "dark" ? 0.035 : 0.025}"/>
  </pattern>
  <filter id="sombra" x="-10%" y="-10%" width="120%" height="130%">
    <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="${T.sombra}" flood-opacity="${T.sombraOp}"/>
  </filter>
  <filter id="resplandor" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur stdDeviation="${nombreTema === "dark" ? 2.2 : 0.8}" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <clipPath id="marco"><rect width="1180" height="610" rx="24"/></clipPath>
  <clipPath id="zonaRetrato"><rect x="40" y="118" width="424" height="232" rx="10"/></clipPath>
</defs>`);

  // Fondo
  o.push(`<g clip-path="url(#marco)">
  <rect width="1180" height="610" fill="url(#fondo)"/>
  <rect width="1180" height="610" fill="url(#grilla)"/>
  <rect width="1180" height="610" fill="url(#halo1)"/>
  <rect width="1180" height="610" fill="url(#halo2)"/>`);
  // Partículas
  const parts = [[120, 560, 9], [430, 40, 12], [620, 600, 10], [900, 60, 13], [1100, 300, 11], [760, 330, 15], [60, 300, 12]];
  parts.forEach(([x, y, d], i) => {
    o.push(`  <circle cx="${x}" cy="${y}" r="${i % 2 ? 1.4 : 1}" fill="${i % 3 ? T.acento : T.rosa}" opacity="0">
    <animate attributeName="opacity" values="0;${(0.7 * T.brillo + 0.2).toFixed(2)};0" dur="${d}s" begin="${i * 0.9}s" repeatCount="indefinite"/>
    <animateTransform attributeName="transform" type="translate" values="0 0;${i % 2 ? 14 : -12} -30" dur="${d}s" begin="${i * 0.9}s" repeatCount="indefinite"/>
  </circle>`);
  });
  o.push(`</g>`);
  o.push(`<rect x=".75" y=".75" width="1178.5" height="608.5" rx="23.5" fill="none" stroke="${T.borde}" stroke-opacity="${T.bordeOp}"/>`);
  o.push(`<rect x=".75" y=".75" width="1178.5" height="608.5" rx="23.5" fill="none" stroke="url(#bordeBrillo)" stroke-width="1.5"/>`);

  // Barra superior
  o.push(`<g font-family="${MONO}">
  <circle cx="30" cy="25" r="6" fill="#FF5F57"/><circle cx="50" cy="25" r="6" fill="#FEBC2E"/><circle cx="70" cy="25" r="6" fill="#28C840"/>
  <text x="590" y="29.5" text-anchor="middle" font-size="12.5" fill="${T.suave}">${esc(PERFIL.usuario)}: ~/profile <tspan fill="${T.tenue}">— zsh</tspan></text>
  <g transform="translate(1150 25)">
    <circle cx="-110" cy="0" r="3.5" fill="${T.verde}"><animate attributeName="opacity" values="1;.25;1" dur="2.4s" repeatCount="indefinite"/></circle>
    <text x="0" y="4" text-anchor="end" font-size="11.5" letter-spacing="1.5" fill="${T.verde}">[ ONLINE ]</text>
  </g>
  <line x1="0" y1="48" x2="1180" y2="48" stroke="${T.borde}" stroke-opacity="${T.bordeOp * 0.8}"/>
</g>`);

  // Paneles
  const panel = (x, y, w, h, titulo, nota) => `<g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${T.panel}" fill-opacity="${T.panelOp}" filter="url(#sombra)"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="url(#vidrio)"/>
  <rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="15.5" fill="none" stroke="${T.borde}" stroke-opacity="${T.bordeOp}"/>
  <text x="${x + 20}" y="${y + 28}" font-family="${MONO}" font-size="11.5" font-weight="700" letter-spacing="2.5" fill="${T.acento}">${titulo}</text>
  <text x="${x + w - 20}" y="${y + 28}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${T.tenue}">${nota}</text>
  <line x1="${x + 20}" y1="${y + 42}" x2="${x + w - 20}" y2="${y + 42}" stroke="${T.borde}" stroke-opacity="${T.bordeOp * 0.7}"/>
</g>`;
  o.push(`<g>${aparecer(0.05, 0.5)}${panel(28, 68, 448, 514, "VISUAL.MAP", "slowpoke.png → ascii")}${panel(500, 68, 652, 514, "SYSTEM.INFO", "profile.sh")}</g>`);

  // Retrato ASCII
  const altoRetrato = FILAS * ALTO_LINEA;
  const yRet = 118 + (232 - altoRetrato) / 2 + ALTO_LINEA * 0.8;
  const xRet = 252 - ANCHO_RETRATO / 2;
  o.push(`<g clip-path="url(#zonaRetrato)">`);
  o.push(`<g font-family="${MONO}" font-size="6.6" font-weight="700">
  <animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" dur="6s" begin="2s" repeatCount="indefinite"/>`);
  mapa.forEach((fila, f) => {
    if (fila.every((k) => k < 0)) return;
    // tramos del mismo color
    const tramos = []; let actual = null;
    fila.forEach((k, c) => {
      const ch = k < 0 ? " " : RAMPA[k] || "*";
      const color = k < 0 ? null : coloresRetrato[k];
      if (actual && (actual.color === color || k < 0 || actual.color === null)) {
        if (actual.color === null && color) actual.color = color;
        actual.txt += ch;
      } else { actual = { color, txt: ch }; tramos.push(actual); }
    });
    const ini = 0.35 + f * 0.035;
    const ultimo = fila.findLastIndex((k) => k >= 0) + 1;
    let usado = 0;
    const partes = [];
    for (const t of tramos) {
      if (usado >= ultimo) break;
      const txt = t.txt.slice(0, ultimo - usado); usado += t.txt.length;
      partes.push(t.color ? `<tspan fill="${t.color}">${esc(txt)}</tspan>` : esc(txt));
    }
    o.push(`  <text x="${xRet.toFixed(1)}" y="${(yRet + f * ALTO_LINEA).toFixed(1)}" xml:space="preserve" textLength="${(ultimo * CW).toFixed(1)}" lengthAdjust="spacingAndGlyphs">${partes.join("")}${aparecer(ini, 0.25)}</text>`);
  });
  o.push(`</g>`);
  // línea de escaneo
  o.push(`<rect x="40" y="118" width="424" height="34" fill="url(#barrido)" opacity="0">
  <animate attributeName="opacity" values="0;0;1" keyTimes="0;.99;1" dur="1.6s" fill="freeze"/>
  <animateTransform attributeName="transform" type="translate" values="0 -40;0 240" dur="4.5s" begin="1.6s" repeatCount="indefinite"/>
</rect>
<rect x="40" y="118" width="424" height="232" fill="url(#lineas)"/>
</g>`);

  // Identidad bajo el retrato
  o.push(`<g font-family="${MONO}" text-anchor="middle">${aparecer(1.5, 0.6)}
  <text x="252" y="392" font-size="11" letter-spacing="3" fill="${T.acento}">[ PROFILE / ENGINEERING ]</text>
  <text x="252" y="424" font-size="19" font-weight="700" fill="${T.texto}">Engineering Student</text>
  <text x="252" y="450" font-size="12.5" fill="${T.suave}">Systems · Computer Science</text>
</g>`);
  // Caja del prompt
  const cmd = 'git commit -m "slow but steady"';
  const pre = "~/alex $ ";
  const cwP = 7.2;
  const anchoCmd = (pre.length + cmd.length) * cwP;
  const xCmd = 252 - anchoCmd / 2;
  o.push(`<g font-family="${MONO}" font-size="12">${aparecer(1.8, 0.6)}
  <rect x="48" y="490" width="408" height="56" rx="10" fill="${T.cajaPrompt}" fill-opacity="${T.cajaPromptOp}" stroke="${T.borde}" stroke-opacity="${T.bordeOp * 0.8}"/>
  <text x="${xCmd.toFixed(1)}" y="522" xml:space="preserve" textLength="${anchoCmd.toFixed(1)}" lengthAdjust="spacingAndGlyphs"><tspan fill="${T.verde}">~/alex</tspan><tspan fill="${T.acento}"> $ </tspan><tspan fill="${T.texto}">git commit -m </tspan><tspan fill="${T.rosa}">"slow but steady"</tspan></text>
  <rect x="${(xCmd + anchoCmd + 3).toFixed(1)}" y="511" width="7" height="14" fill="${T.acento}"><animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.5;.5;1" dur="1.1s" repeatCount="indefinite"/></rect>
</g>`);

  // ---- Panel derecho ----
  const XR = 524;
  o.push(`<g font-family="${MONO}">${aparecer(0.6, 0.5)}
  <text x="${XR}" y="142" font-size="13"><tspan fill="${T.verde}">${esc(PERFIL.usuario)}</tspan><tspan fill="${T.suave}">:</tspan><tspan fill="${T.acento2}">~</tspan><tspan fill="${T.suave}">$ </tspan><tspan fill="${T.texto}">./profile.sh</tspan></text>
</g>`);
  o.push(`<g font-family="${MONO}">${aparecer(0.9, 0.6)}
  <text x="${XR}" y="186" font-size="32" font-weight="800" fill="url(#nombreGrad)" filter="url(#resplandor)" letter-spacing="-.5">${esc(PERFIL.nombre)}</text>
</g>`);

  // Roles con efecto de escritura (carácter a carácter)
  const CWR = 8.7, YR = 216, FS = 14.5;
  const roles = PERFIL.roles;
  const CICLO = 13;
  const frames = []; // [t, rolIndex, chars]
  let t = 0;
  roles.forEach((r, i) => {
    const n = [...r].length;
    for (let k = 0; k <= n; k++) { frames.push([t, i, k]); t += 0.055; }
    t += 3.2; frames.push([t, i, n]);
    for (let k = n - 1; k >= 0; k--) { t += 0.022; frames.push([t, i, k]); }
    t += 0.45;
  });
  const total = Math.max(t, CICLO);
  const kt = frames.map((f) => (f[0] / total).toFixed(4));
  // keyTimes deben empezar en 0 y ser crecientes
  const keyTimes = kt.join(";");
  roles.forEach((r, i) => {
    const vals = frames.map((f) => (f[1] === i ? f[2] * CWR : 0).toFixed(1)).join(";");
    o.push(`<clipPath id="rol${i}"><rect x="${XR - 2}" y="${YR - 18}" width="0" height="26"><animate attributeName="width" values="${vals}" keyTimes="${keyTimes}" calcMode="discrete" dur="${total.toFixed(2)}s" begin="1.2s" repeatCount="indefinite"/></rect></clipPath>`);
    o.push(`<text x="${XR}" y="${YR}" font-family="${MONO}" font-size="${FS}" font-weight="600" fill="${i ? T.rosa : T.acento}" xml:space="preserve" textLength="${([...r].length * CWR).toFixed(1)}" lengthAdjust="spacingAndGlyphs" clip-path="url(#rol${i})">${esc(r)}</text>`);
  });
  const xs = frames.map((f) => (XR + f[2] * CWR + 2).toFixed(1)).join(";");
  o.push(`<rect x="${XR + 2}" y="${YR - 13}" width="8" height="16" fill="${T.acento}" opacity="0">
  <animate attributeName="opacity" values="0;0;1" keyTimes="0;.99;1" dur="1.2s" fill="freeze"/>
  <animate attributeName="x" values="${xs}" keyTimes="${keyTimes}" calcMode="discrete" dur="${total.toFixed(2)}s" begin="1.2s" repeatCount="indefinite"/>
  <animate attributeName="fill-opacity" values="1;1;.15;.15" keyTimes="0;.5;.5;1" dur="1s" repeatCount="indefinite"/>
</rect>`);

  // Filas de datos: etiqueta alineada a la derecha, valor a la izquierda
  const XL = 640, XV = 656;
  PERFIL.filas.forEach(([et, val], i) => {
    const y = 262 + i * 27;
    o.push(`<g font-family="${MONO}" font-size="12.5">${aparecer(1.4 + i * 0.12, 0.4)}
  <text x="${XR}" y="${y}" fill="${T.acento}">&gt;</text>
  <text x="${XL}" y="${y}" text-anchor="end" font-size="11.5" letter-spacing="1.2" fill="${T.suave}">${esc(et)}</text>
  <text x="${XV}" y="${y}" fill="${T.texto}">${esc(val)}</text>
</g>`);
  });

  // Stack
  const YS = 410;
  o.push(`<g font-family="${MONO}">${aparecer(2.1, 0.4)}
  <line x1="${XR}" y1="${YS - 22}" x2="1128" y2="${YS - 22}" stroke="${T.borde}" stroke-opacity="${T.bordeOp * 0.7}" stroke-dasharray="3 5"/>
  <text x="${XR}" y="${YS}" font-size="11.5" font-weight="700" letter-spacing="2.5" fill="${T.acento}">STACK</text>
  ${Object.entries(colCat).map(([cat, col], i, arr) => {
    // leyenda a la derecha
    return "";
  }).join("")}
</g>`);
  // leyenda alineada a la derecha
  let xLeg = 1128;
  const ley = Object.entries(colCat).reverse().map(([cat, col]) => {
    const w = cat.length * 6.6 + 14;
    xLeg -= w;
    const s = `<circle cx="${(xLeg + 4).toFixed(1)}" cy="${YS - 4}" r="3" fill="${col}"/><text x="${(xLeg + 12).toFixed(1)}" y="${YS}" font-size="11" fill="${T.suave}">${esc(cat)}</text>`;
    xLeg -= 12;
    return s;
  });
  o.push(`<g font-family="${MONO}">${aparecer(2.1, 0.4)}${ley.join("")}</g>`);

  // Píldoras
  const pills = PERFIL.stack.flatMap(([cat, items]) => items.map((n) => [cat, n]));
  const PH = 28, GAP = 8, ANCHO = 1128 - XR;
  const fs = 12.5, cwp = 7.55;
  const medidas = pills.map(([cat, n]) => ({ cat, n, w: [...n].length * cwp + 34 }));
  // repartir en filas
  const filasP = [[]]; let acc = 0;
  for (const m of medidas) {
    if (acc + m.w > ANCHO && filasP.at(-1).length) { filasP.push([]); acc = 0; }
    filasP.at(-1).push(m); acc += m.w + GAP;
  }
  let idx = 0;
  filasP.forEach((fila, f) => {
    // estirar para justificar cada fila al ancho completo (salvo la última)
    const suma = fila.reduce((s, m) => s + m.w, 0) + GAP * (fila.length - 1);
    const extra = f < filasP.length - 1 ? (ANCHO - suma) / fila.length : 0;
    let x = XR;
    fila.forEach((m) => {
      const w = m.w + extra, y = YS + 20 + f * (PH + 10);
      const col = colCat[m.cat];
      const ini = 2.3 + idx * 0.05;
      o.push(`<g font-family="${MONO}">${aparecer(ini, 0.35)}
  <g><animateTransform attributeName="transform" type="translate" values="0 0;0 -1.5;0 0" dur="${(4 + (idx % 5) * 0.6).toFixed(1)}s" begin="${(idx * 0.3).toFixed(1)}s" repeatCount="indefinite"/>
  <rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${PH}" rx="${PH / 2}" fill="${col}" fill-opacity="${nombreTema === "dark" ? 0.09 : 0.07}" stroke="${col}" stroke-opacity="${nombreTema === "dark" ? 0.45 : 0.4}"/>
  <circle cx="${(x + 14).toFixed(1)}" cy="${y + PH / 2}" r="3" fill="${col}"/>
  <text x="${(x + 24 + (w - m.w) / 2).toFixed(1)}" y="${y + 18.5}" font-size="${fs}" fill="${T.texto}">${esc(m.n)}</text></g>
</g>`);
      x += w + GAP; idx++;
    });
  });

  // Barrido de reflejo sobre todo
  o.push(`<rect width="1180" height="610" rx="24" fill="url(#lineas)" opacity=".6" pointer-events="none"/>`);
  o.push(`</svg>`);
  return o.join("\n");
}

fs.mkdirSync(SALIDA, { recursive: true });
for (const tema of ["dark", "light"]) {
  const s = svg(tema);
  fs.writeFileSync(path.join(SALIDA, `${tema}.svg`), s);
  console.log(tema, (Buffer.byteLength(s) / 1024).toFixed(1), "KB", "filas retrato:", FILAS);
}
console.log("tonos:", centros.map(hex).join(" "));
