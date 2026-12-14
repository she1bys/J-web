import type { Plugin } from "vite";
import { WORDMARK } from "../src/components/wordmark";

/**
 * The intro, written into index.html so it's there at the very first paint (before any script):
 * on the dashboard's silver, a green light blooms, the wordmark's letters rise one by one with a
 * shine across them, and a green ribbon draws beneath. It covers the moment the launcher takes to
 * start, then src/components/intro.ts sends the wordmark gliding into its corner as the dashboard
 * appears. Once a visit (each time the desktop app opens); any key, click or button skips it.
 */
export function intro(): Plugin {
  const letters = WORDMARK.letters
    .map((l, i) => `<g class="in-l${l.ch === "." ? " in-dot" : ""}" style="--i:${i}"><path d="${l.d}"/></g>`)
    .join("");
  const clip = WORDMARK.letters.map(l => `<path d="${l.d}"/>`).join("");
  const [x, y, w, h] = WORDMARK.viewBox.split(" ").map(Number);
  const html = `<div id="intro" aria-hidden="true">
<div class="in-bloom"></div>
<div class="in-mark">
<svg class="in-word" viewBox="${WORDMARK.viewBox}"><defs><clipPath id="in-clip">${clip}</clipPath>
<linearGradient id="in-shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
${letters}<g clip-path="url(#in-clip)"><rect class="in-sheen" x="${x}" y="${y}" width="${w! / 4}" height="${h}" fill="url(#in-shine)"/></g></svg>
<svg class="in-ribbon" viewBox="0 0 400 40" preserveAspectRatio="none"><path d="M4 30 C 120 4, 280 4, 396 22" pathLength="1"/></svg>
<div class="in-tag">play together</div>
</div></div>`;
  const css = `<style>
#intro{display:none}
html.intro #intro{display:grid;place-items:center;position:fixed;inset:0;z-index:2147483000;overflow:hidden}
#intro::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 80% 70% at 50% 42%,#fafbfc 0%,#e4e7ea 55%,#cfd4d9 100%);transition:opacity .55s ease .1s}
html.intro .corner-brand{visibility:hidden}
.in-bloom{position:absolute;left:50%;top:44%;width:120vmax;height:120vmax;margin:-60vmax 0 0 -60vmax;border-radius:50%;
 background:radial-gradient(closest-side,rgb(142 219 70/.42),rgb(142 219 70/.12) 45%,transparent 70%);transform:scale(0);opacity:0;animation:in-bloom 1.1s cubic-bezier(.2,.7,.2,1) .05s forwards}
.in-mark{position:relative;display:grid;justify-items:center;gap:clamp(10px,2vh,20px);width:min(560px,72vw)}
.in-word{width:100%;height:auto;overflow:visible;fill:#111214;transform-origin:0 0;filter:drop-shadow(0 8px 20px rgb(0 0 0/.12))}
.in-l,.in-l path{transform-box:fill-box;transform-origin:50% 100%}
.in-l{opacity:0;animation:in-rise .7s cubic-bezier(.3,1.45,.5,1) calc(.22s + var(--i)*60ms) forwards}
.in-dot{animation:in-drop .85s cubic-bezier(.3,1.2,.5,1) calc(.36s + var(--i)*60ms) forwards}
.in-sheen{transform:translateX(-30%);animation:in-sheen .8s ease-in-out 1s forwards}
.in-ribbon{width:86%;height:clamp(14px,3vh,26px);overflow:visible}
.in-ribbon path{fill:none;stroke:#7cc63a;stroke-width:5;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;filter:drop-shadow(0 0 6px rgb(142 219 70/.8));animation:in-draw .7s cubic-bezier(.5,0,.2,1) .75s forwards}
.in-tag{font:600 clamp(13px,1.6vw,17px)/1 "Barlow",system-ui,sans-serif;letter-spacing:.42em;text-transform:uppercase;color:#4d8a1f;opacity:0;transform:translateY(6px);animation:in-tag .5s ease 1.05s forwards;padding-left:.42em}
@keyframes in-bloom{to{transform:scale(1);opacity:1}}
@keyframes in-rise{from{opacity:0;transform:translateY(60%) scale(.85)}60%{opacity:1}to{opacity:1;transform:none}}
@keyframes in-drop{0%{opacity:0;transform:translateY(-300%)}45%{opacity:1;transform:translateY(0) scale(1.3,.7)}70%{opacity:1;transform:translateY(-55%) scale(.9,1.1)}85%{opacity:1;transform:translateY(0) scale(1.08,.92)}to{opacity:1;transform:none}}
@keyframes in-sheen{to{transform:translateX(430%)}}
@keyframes in-draw{to{stroke-dashoffset:0}}
@keyframes in-tag{to{opacity:1;transform:none}}
/* leaving: the light and the rest fade while the wordmark glides to its corner (intro.ts) */
#intro.out{pointer-events:none}
#intro.out::before{opacity:0}
#intro.out .in-bloom,#intro.out .in-ribbon,#intro.out .in-tag{transition:opacity .3s;opacity:0}
#intro.out .in-word{transition:transform .7s cubic-bezier(.55,0,.2,1)}
#intro.fade .in-word{transform-origin:50% 50%;transition:opacity .45s,transform .6s;opacity:0;transform:scale(.94)}
html.intro-leaving #app{animation:in-app .7s cubic-bezier(.2,.7,.2,1) both}
@keyframes in-app{from{opacity:0;transform:scale(1.025)}}
/* calm: no movement, just there and gone */
html.intro-calm #intro *,html.intro-calm #intro::before{animation-duration:.01s!important;animation-delay:0s!important;transition:none!important}
html.intro-calm #intro.out{opacity:0;transition:opacity .2s}
html.intro-calm.intro-leaving #app{animation:none}
/* (should the launcher not start, it goes by itself) */
html.intro #intro{animation:in-gone .5s ease 7s forwards}
@keyframes in-gone{to{opacity:0;visibility:hidden}}
</style>
<script>(function(){try{var d=document.documentElement;if(sessionStorage.getItem("jg.intro"))return;d.classList.add("intro");var p=JSON.parse(localStorage.getItem("joanagame.prefs")||"{}");if(p.motion==="less"||matchMedia("(prefers-reduced-motion: reduce)").matches)d.classList.add("intro-calm")}catch(e){}})()</script>`;
  return {
    name: "launcher-intro",
    transformIndexHtml: {
      order: "pre",
      handler: (page: string) => page.replace("</head>", `${css}\n</head>`).replace("<body>", `<body>\n${html}`),
    },
  };
}
