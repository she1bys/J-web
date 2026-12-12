import "@joanagame/shared/ui.css";
import "./styles.css";
import { App } from "./app/App";
import { watchControllers } from "@joanagame/shared/padNotice";

watchControllers();

const app = new App(document.getElementById("app")!);
// The loading screen (index.html) fades once the first frame is up.
const boot = document.getElementById("boot");
if (boot) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    boot.classList.add("gone");
    setTimeout(() => boot.remove(), 400);
  }));
}
// For automated browser tests.
(window as unknown as { pocketStars: App }).pocketStars = app;
