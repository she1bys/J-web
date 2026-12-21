// The shared look: Barlow type, square menus and buttons.
import "@joanagame/shared/ui.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/views.css";
import "./styles/alive.css";
import "./styles/console.css";
// the home screen's dashboard: thin Barlow for its lowercase tabs and titles
import "@fontsource/barlow/300.css";
import "./styles/dash.css";
import "./styles/scenes.css";
import "./styles/pages.css";
// the controls in the Xbox 360 way (adapted from 360CSS, MIT)
import "./styles/x360.css";
import "./styles/system.css";
import "./styles/launch.css";
import "./styles/social.css";
import "./styles/forums.css";
import "./styles/badges.css";
import "./styles/trophies.css";
import "./styles/touch.css";
import "./styles/retro.css";
// the home dashboard's live tiles: gamercard, friends, forums, activity
import "./styles/home.css";
import "./styles/polish.css";
import { Launcher } from "./app/Launcher";
import { listenForInstall } from "./app/install";
import { currentRoute, startRouter } from "./app/router";
import { loadPage, loadPagesSoon } from "./app/pages";
import { startAutoUpdate } from "./components/autoUpdate";
import { finishIntro } from "./components/intro";
import { watchControllers } from "@joanagame/shared/padNotice";
import { registerOffline } from "@joanagame/shared/offline";

// iPhones only show what you're pressing (:active, styles/touch.css) once the page listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true });

// Errors from email links can arrive in the hash ("#error=…"); keep them out of the router.
if (/^#(error|access_token)=/.test(location.hash)) {
  const params = new URLSearchParams(location.hash.slice(1));
  const url = new URL(location.href);
  url.hash = "";
  const desc = params.get("error_description");
  if (desc) url.searchParams.set("error_description", desc);
  history.replaceState(null, "", url.toString());
}

startRouter();
listenForInstall();
watchControllers();
// (opened straight at a page that loads on its own: it's here before the launcher draws it)
await loadPage(currentRoute().parts[0] ?? "").catch(() => {});
new Launcher(document.getElementById("app")!);
loadPagesSoon();
// The intro (vite/intro.ts) hands over to the dashboard, now that it's there.
finishIntro();
// New versions load by themselves, at a moment that interrupts nothing.
startAutoUpdate();

// Starts fast and works offline (sw.js). (Main arrives after the page's load event, so this
// registers at once rather than waiting for it, which never came.)
registerOffline(`${import.meta.env.BASE_URL}sw.js`);
