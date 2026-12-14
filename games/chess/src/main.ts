// The tuckzed look (Barlow, square menus), then this game's own styles.
import "@joanagame/shared/ui.css";
import "./styles.css";
import { App } from "./app/App";
import { watchControllers } from "@joanagame/shared/padNotice";
import { registerOffline } from "@joanagame/shared/offline";

watchControllers();
// (plays offline once opened: sw.js)
registerOffline();

const app = new App(document.getElementById("app")!);
// For automated browser tests.
(window as unknown as { chess: App }).chess = app;
