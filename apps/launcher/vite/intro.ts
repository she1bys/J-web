import type { Plugin } from "vite";
import { WORDMARK } from "../src/components/wordmark";

/**
 * The intro, written into index.html so it's there at the very first paint (before any script),
 * in the colours of the theme you chose: a light blooms, specks of light drift up, the wordmark's
 * letters rise one by one (a soft note each, src/components/sound.ts introChime) and the full
 * stop drops in with a ring of light, a shine sweeps across and glints on the dot, a ribbon draws
 * beneath, and it greets you (by name, when you're signed in). Should the launcher take longer,
 * three dots say it's still coming. Then src/components/intro.ts glides the wordmark into its
 * corner as the dashboard appears. Once a visit (each time the desktop app opens); any key,
 * click or button skips it, and it's only a short fade with reduced motion.
 */

/** Each theme's light (top, middle, foot), its colour ("r g b"), the greeting's ink and a second light. */
const THEMES: Record<string, [string, string, string, string, string, string]> = {
  ribbons: ["#fafbfc", "#e4e7ea", "#cfd4d9", "124 198 58", "#4d8a1f", "255 255 255"],
  meadow: ["#f8fbf2", "#dcebcb", "#b7d29a", "120 196 50", "#47851a", "232 240 120"],
  sky: ["#f6fbfe", "#d4e7f5", "#a8c8e1", "80 160 230", "#2b6aa3", "255 255 255"],
  dusk: ["#fef7f2", "#f2d9d6", "#cdbad8", "236 120 130", "#a14d67", "255 190 140"],
  orbs: ["#f8f9fa", "#dcdfe3", "#c8cdd3", "124 198 58", "#4d8a1f", "78 160 232"],
  silver: ["#fafbfb", "#d7dadd", "#b8bdc2", "150 160 172", "#56606a", "255 255 255"],
  mint: ["#f4fcf9", "#d3efe6", "#a9dccb", "40 190 150", "#1c8467", "255 255 255"],
  sunrise: ["#fffbf1", "#fde6bf", "#f5c48c", "245 150 40", "#a25b0c", "255 220 120"],
  blossom: ["#fff8fa", "#fbdde6", "#f0b9cb", "230 100 150", "#aa3c68", "255 255 255"],
  ocean: ["#f3fafc", "#c5e6ef", "#8cc3d8", "30 150 200", "#15648a", "180 240 255"],
  lavender: ["#fbf9fe", "#e3dcf6", "#c3b6e8", "140 100 225", "#5e44ab", "255 255 255"],
  aurora: ["#f4f8fc", "#d6e2f0", "#b7c8de", "80 210 150", "#26845f", "150 110 240"],
};

/** Specks of light: where each starts (% of the screen), its size, when, and where it drifts. */
function motes(): string {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.5;
    const r = 14 + rnd() * 30;
    const x = 50 + Math.cos(a) * r * 1.3;
    const y = 46 + Math.sin(a) * r * 0.75;
    const s = 5 + Math.round(rnd() * 9);
    const d = (0.1 + rnd() * 0.9).toFixed(2);
    const dx = Math.round(Math.cos(a) * (10 + rnd() * 30));
    const dy = -Math.round(30 + rnd() * 60);
    const alt = i % 3 === 0 ? " alt" : "";
    return `<i class="in-mote${alt}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--s:${s}px;--d:${d}s;--dx:${dx}px;--dy:${dy}px"></i>`;
  }).join("");
}

/** Streams of light that fly in and build each letter, just as it rises (the full stop drops in instead). */
function streams(): string {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return WORDMARK.letters
    .filter(l => l.ch !== ".")
    .flatMap((l, i) =>
      [0, 1, 2].map(k => {
        const a = -Math.PI / 2 + (k - 1) * 1.1 + (rnd() - 0.5) * 0.8;
        const d = 120 + rnd() * 110;
        const fx = Math.round(Math.cos(a) * d * 1.4);
        const fy = Math.round(Math.sin(a) * d);
        const r = (6 + rnd() * 5).toFixed(1);
        return `<circle cx="${l.cx}" cy="-26" r="${r}" style="--fx:${fx}px;--fy:${fy}px;--t:${(0.02 + i * 0.06 + k * 0.03).toFixed(2)}s"/>`;
      }),
    )
    .join("");
}

/** Light ribbons that sweep across behind the logo, as the dashboard's own do. */
const SWEEP = `<svg class="in-sweep" viewBox="0 0 1000 600" preserveAspectRatio="none"><defs>
<linearGradient id="in-sw" gradientUnits="userSpaceOnUse" x1="0" x2="1000"><stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset=".45" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
<path class="sw1" d="M-60 520C250 420 610 600 1060 450"/><path class="sw1b" d="M-60 520C250 420 610 600 1060 450"/><path class="sw2" d="M-60 560C300 480 660 640 1060 500"/><path class="sw2b" d="M-60 560C300 480 660 640 1060 500"/><path class="sw3" d="M-60 490C280 380 700 560 1060 420"/></svg>`;

export function intro(): Plugin {
  const letters = WORDMARK.letters
    .map((l, i) => `<g class="in-l${l.ch === "." ? " in-dot" : ""}" style="--i:${i}"><path d="${l.d}"/></g>`)
    .join("");
  const clip = WORDMARK.letters.map(l => `<path d="${l.d}"/>`).join("");
  const [x, y, w, h] = WORDMARK.viewBox.split(" ").map(Number) as [number, number, number, number];
  const dot = WORDMARK.letters[WORDMARK.letters.length - 1]!;
  // a four-pointed glint, centred on the full stop
  const g = (cx: number, cy: number, r: number) =>
    `M${cx} ${cy - r}Q${cx + r * 0.12} ${cy - r * 0.12} ${cx + r} ${cy}Q${cx + r * 0.12} ${cy + r * 0.12} ${cx} ${cy + r}Q${cx - r * 0.12} ${cy + r * 0.12} ${cx - r} ${cy}Q${cx - r * 0.12} ${cy - r * 0.12} ${cx} ${cy - r}Z`;
  const html = `<div id="intro" aria-hidden="true">
<div class="in-bloom"></div>${SWEEP}<div class="in-motes">${motes()}</div>
<div class="in-mark">
<i class="in-ring"></i><i class="in-ring two"></i>
<svg class="in-word" viewBox="${WORDMARK.viewBox}"><defs><clipPath id="in-clip">${clip}</clipPath>
<radialGradient id="in-glow"><stop offset=".3" stop-color="#fff"/><stop offset=".55" style="stop-color:rgb(var(--a))"/><stop offset="1" style="stop-color:rgb(var(--a));stop-opacity:0"/></radialGradient>
<linearGradient id="in-shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<g class="in-streams">${streams()}</g>${letters}<g clip-path="url(#in-clip)"><rect class="in-sheen" x="${x}" y="${y}" width="${w / 4}" height="${h}" fill="url(#in-shine)"/></g>
<path class="in-glint" d="${g(dot.cx, -7, 26)}"/></svg>
<svg class="in-ribbon" viewBox="0 0 400 40" preserveAspectRatio="none"><path d="M4 30 C 120 4, 280 4, 396 22" pathLength="1"/></svg>
<div class="in-tag">play together</div>
<div class="in-wait"><i></i><i></i><i></i></div>
</div></div>
<script>(function(){try{var t=document.querySelector("#intro .in-tag"),p=JSON.parse(localStorage.getItem("joanagame.profile")||"null"),n=p&&(p.display_name||p.username);if(!n)return;var h=new Date().getHours(),b=document.createElement("b");b.textContent=String(n).slice(0,24);var hi=document.createElement("span");hi.className="in-hi";hi.textContent=(h<5?"hey night owl":h<12?"good morning":h<18?"good afternoon":"good evening")+", ";hi.appendChild(b);t.replaceChildren(hi);t.classList.add("named")}catch(e){}})()</script>`;
  const css = `<style>
#intro{display:none}
html.intro #intro{display:grid;place-items:center;position:fixed;inset:0;z-index:2147483000;overflow:hidden;--a:var(--in-a,124 198 58);--a2:var(--in-a2,255 255 255)}
#intro::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 80% 70% at 50% 42%,var(--in-bg1,#fafbfc) 0%,var(--in-bg2,#e4e7ea) 55%,var(--in-bg3,#cfd4d9) 100%);transition:opacity .55s ease .1s}
html.intro .corner-brand{visibility:hidden}
.in-bloom{position:absolute;left:50%;top:44%;width:120vmax;height:120vmax;margin:-60vmax 0 0 -60vmax;border-radius:50%;
 background:radial-gradient(closest-side,rgb(var(--a)/.4),rgb(var(--a)/.12) 45%,transparent 70%);transform:scale(0);opacity:0;animation:in-bloom 1.1s cubic-bezier(.2,.7,.2,1) .05s forwards,in-breathe 2.4s ease-in-out 1.15s infinite alternate}
.in-motes{position:absolute;inset:0;pointer-events:none}
.in-sweep{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;color:rgb(var(--a))}
.in-sweep path{fill:none;stroke:url(#in-sw);vector-effect:non-scaling-stroke;opacity:0;animation:in-sweep 1.6s cubic-bezier(.2,.7,.2,1) forwards,in-float 5s ease-in-out 1.6s infinite alternate}
.in-sweep .sw1{color:#fff;stroke-width:90px;--o:.45;animation-delay:.05s,1.6s}
.in-sweep .sw1b{color:#fff;stroke-width:40px;--o:.5;animation-delay:.05s,1.6s}
.in-sweep .sw2{stroke-width:20px;--o:.22;animation-delay:.2s,1.8s}
.in-sweep .sw2b{stroke-width:8px;--o:.3;animation-delay:.2s,1.8s}
.in-sweep .sw3{stroke-width:5px;--o:.6;animation-delay:.35s,2s}
.in-streams circle{fill:url(#in-glow);transform-box:fill-box;transform-origin:50% 50%;opacity:0;animation:in-stream .4s cubic-bezier(.55,0,.85,.45) var(--t) forwards}
.in-mote{position:absolute;width:var(--s);height:var(--s);border-radius:50%;background:radial-gradient(closest-side,#fff 20%,rgb(var(--a)) 50%,transparent);box-shadow:0 0 10px rgb(var(--a)/.5);opacity:0;animation:in-mote 2.6s cubic-bezier(.2,.6,.3,1) var(--d) forwards}
.in-mote.alt{background:radial-gradient(closest-side,#fff 20%,rgb(var(--a2)) 50%,transparent)}
.in-mark{position:relative;display:grid;justify-items:center;gap:clamp(10px,2vh,20px);width:min(560px,72vw)}
.in-ring{position:absolute;left:50%;top:32%;width:min(560px,72vw);aspect-ratio:1;margin:calc(min(560px,72vw)/-2) 0 0 calc(min(560px,72vw)/-2);border-radius:50%;
 border:2px solid rgb(var(--a)/.55);box-shadow:0 0 24px rgb(var(--a)/.35),inset 0 0 24px rgb(var(--a)/.25);transform:scale(.15);opacity:0;animation:in-ring 1.3s cubic-bezier(.15,.6,.3,1) 1.14s forwards;pointer-events:none}
.in-ring.two{animation-delay:1.3s;border-width:1px}
.in-word{position:relative;width:100%;height:auto;overflow:visible;fill:#111214;transform-origin:0 0;filter:drop-shadow(0 8px 20px rgb(0 0 0/.12))}
.in-l,.in-l path,.in-glint{transform-box:fill-box;transform-origin:50% 100%}
.in-l{opacity:0;animation:in-rise .7s cubic-bezier(.3,1.45,.5,1) calc(.22s + var(--i)*60ms) forwards}
.in-dot{animation:in-drop .85s cubic-bezier(.3,1.2,.5,1) calc(.36s + var(--i)*60ms) forwards}
.in-dot path{animation:in-dot-lit 1.2s ease 1.14s}
.in-sheen{transform:translateX(-30%);animation:in-sheen .8s ease-in-out 1s forwards}
.in-glint{fill:#fff;transform-origin:50% 50%;transform:scale(0) rotate(-45deg);filter:drop-shadow(0 0 6px rgb(var(--a)))drop-shadow(0 0 2px #fff);animation:in-glint .7s ease-out 1.62s}
.in-ribbon{width:86%;height:clamp(14px,3vh,26px);overflow:visible}
.in-ribbon path{fill:none;stroke:rgb(var(--a));stroke-width:5;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;filter:drop-shadow(0 0 6px rgb(var(--a)/.8));animation:in-draw .7s cubic-bezier(.5,0,.2,1) .75s forwards}
.in-tag{font:600 clamp(13px,1.6vw,17px)/1.2 "Barlow",system-ui,sans-serif;letter-spacing:.42em;text-transform:uppercase;color:var(--in-ink,#4d8a1f);opacity:0;transform:translateY(6px);animation:in-tag .5s ease 1.05s forwards;padding-left:.42em;text-align:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.in-tag.named{display:flex;align-items:center;justify-content:center;gap:12px;letter-spacing:.28em;padding-left:.28em;overflow:visible}
.in-hi{overflow:hidden;text-overflow:ellipsis}
.in-face{flex:none;width:30px;height:30px;border-radius:5px;box-shadow:0 2px 8px rgb(0 0 0/.2),0 0 0 2px #fff;opacity:0;transform:scale(.6);transition:opacity .3s,transform .4s cubic-bezier(.3,1.5,.5,1)}
.in-face.in{opacity:1;transform:none}
.in-tag b{font-weight:700;color:#111214}
.in-wait{position:absolute;top:100%;left:50%;display:flex;gap:7px;margin:clamp(14px,3vh,26px) 0 0 -19px;opacity:0;animation:in-tag .4s ease 2.6s forwards}
.in-wait i{width:8px;height:8px;border-radius:50%;background:rgb(var(--a));animation:in-wait 1s ease-in-out infinite alternate}
.in-wait i:nth-child(2){animation-delay:.2s}.in-wait i:nth-child(3){animation-delay:.4s}
@keyframes in-bloom{to{transform:scale(1);opacity:1}}
@keyframes in-stream{0%{opacity:0;transform:translate(var(--fx),var(--fy)) scale(.5)}25%{opacity:1}85%{opacity:1;transform:none}100%{opacity:0;transform:scale(2.6)}}
@keyframes in-sweep{from{opacity:0;transform:translateX(-35%)}to{opacity:var(--o);transform:none}}
@keyframes in-float{from{opacity:var(--o)}to{opacity:var(--o);transform:translateY(-14px)}}
@keyframes in-breathe{from{transform:scale(1);opacity:1}to{transform:scale(1.08);opacity:.8}}
@keyframes in-mote{0%{opacity:0;transform:translate(0,24px) scale(.3)}30%{opacity:1}70%{opacity:.8}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1)}}
@keyframes in-ring{0%{opacity:0;transform:scale(.15)}15%{opacity:1}100%{opacity:0;transform:scale(1.5)}}
@keyframes in-rise{from{opacity:0;transform:translateY(60%) scale(.85)}60%{opacity:1}to{opacity:1;transform:none}}
@keyframes in-drop{0%{opacity:0;transform:translateY(-300%)}45%{opacity:1;transform:translateY(0) scale(1.3,.7)}70%{opacity:1;transform:translateY(-55%) scale(.9,1.1)}85%{opacity:1;transform:translateY(0) scale(1.08,.92)}to{opacity:1;transform:none}}
@keyframes in-dot-lit{0%{fill:#111214}20%{fill:rgb(var(--a))}100%{fill:#111214}}
@keyframes in-sheen{to{transform:translateX(430%)}}
@keyframes in-glint{0%{transform:scale(0) rotate(-45deg);opacity:1}40%{transform:scale(1) rotate(0);opacity:1}100%{transform:scale(0) rotate(45deg);opacity:0}}
@keyframes in-draw{to{stroke-dashoffset:0}}
@keyframes in-tag{to{opacity:1;transform:none}}
@keyframes in-wait{from{opacity:.25;transform:translateY(2px)}to{opacity:1;transform:translateY(-2px)}}
/* leaving: the light and the rest fade while the wordmark glides to its corner (intro.ts) */
#intro.out{pointer-events:none}
#intro.out::before{opacity:0}
/* (as a filter: their own entrance animations hold their opacity) */
#intro.out .in-bloom,#intro.out .in-motes,#intro.out .in-sweep,#intro.out .in-ribbon,#intro.out .in-tag,#intro.out .in-wait,#intro.out .in-ring{transition:filter .3s;filter:opacity(0)}
#intro.out .in-tag,#intro.out .in-wait{transition-duration:.15s}
#intro.out .in-word{transition:transform .7s cubic-bezier(.55,0,.2,1)}
#intro.fade .in-word{transform-origin:50% 50%;transition:opacity .45s,transform .6s;opacity:0;transform:scale(.94)}
/* calm: no movement, just there and gone */
html.intro-calm #intro *,html.intro-calm #intro::before{animation-duration:.01s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}
html.intro-calm .in-motes,html.intro-calm .in-sweep,html.intro-calm .in-streams,html.intro-calm .in-ring,html.intro-calm .in-glint,html.intro-calm .in-wait{display:none}
html.intro-calm #intro.out{opacity:0;transition:opacity .2s}
/* (should the launcher not start, it goes by itself) */
html.intro #intro{animation:in-gone .5s ease 9s forwards}
@keyframes in-gone{to{opacity:0;visibility:hidden}}
</style>
<script>(function(){try{var d=document.documentElement;if(sessionStorage.getItem("jg.intro"))return;d.classList.add("intro");var p=JSON.parse(localStorage.getItem("joanagame.prefs")||"{}");if(p.motion==="less"||matchMedia("(prefers-reduced-motion: reduce)").matches)d.classList.add("intro-calm");var t=${JSON.stringify(THEMES)}[p.theme]||0;if(t){var s=d.style;s.setProperty("--in-bg1",t[0]);s.setProperty("--in-bg2",t[1]);s.setProperty("--in-bg3",t[2]);s.setProperty("--in-a",t[3]);s.setProperty("--in-ink",t[4]);s.setProperty("--in-a2",t[5])}}catch(e){}})()</script>`;
  return {
    name: "launcher-intro",
    transformIndexHtml: {
      order: "pre",
      handler: (page: string) => page.replace("</head>", `${css}\n</head>`).replace("<body>", `<body>\n${html}`),
    },
  };
}
