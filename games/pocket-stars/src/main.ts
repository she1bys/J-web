import "@joanagame/shared/ui.css";
import "./styles.css";
import { App } from "./app/App";

const app = new App(document.getElementById("app")!);
// For automated browser tests.
(window as unknown as { pocketStars: App }).pocketStars = app;
