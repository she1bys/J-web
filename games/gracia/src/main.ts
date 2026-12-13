import "@fontsource/silkscreen/400.css";
// tuckzed's menu look (the launcher's colours and the Barlow faces), under the game's own styles
import "@joanagame/shared/ui.css";
import "./styles/base.css";
import "./styles/title.css";
import "./styles/menu.css";
import "./styles/cinematic.css";
import "./styles/game.css";
import "./styles/touch.css";
import "./styles/inventory.css";
import "./styles/commands.css";
import { App } from "./app/App";
import { watchControllers } from "@joanagame/shared/padNotice";
import { blockZoomGestures } from "./core/mobile";
import { enableOffline } from "./core/offline";

blockZoomGestures();
enableOffline();
watchControllers();
new App(document.getElementById("app")!);
