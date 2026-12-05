// The Joana's Games look (Barlow, square menus), then this game's own styles.
import "@joanagame/shared/ui.css";
import "./styles.css";
import { App } from "./app/App";

const app = new App(document.getElementById("app")!);
// For automated browser tests.
(window as unknown as { chess: App }).chess = app;
