// Comic Sans where the device has it; Comic Neue (an open look-alike) everywhere else.
import "@fontsource/comic-neue/400.css";
import "@fontsource/comic-neue/700.css";
import "./styles.css";
import { App } from "./app/App";

const app = new App(document.getElementById("app")!);
// For automated browser tests.
(window as unknown as { pocketStars: App }).pocketStars = app;
