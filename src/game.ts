import { GameEngine } from './engine/GameEngine';
import { HudController } from './ui/HudController';

const app = document.getElementById('app');
if (!app) {
  throw new Error('#app element not found');
}

app.innerHTML = `
  <div class="viewport-root">
    <div class="canvas-host" id="canvas-host"></div>
  </div>
`;

const viewportRoot = app.querySelector<HTMLElement>('.viewport-root')!;
const canvasHost = app.querySelector<HTMLElement>('#canvas-host')!;

let hud: HudController | null = null;

const engine = new GameEngine(canvasHost, () => {
  hud?.toggleLoadoutDrawer();
});

if (new URLSearchParams(window.location.search).get('team')?.toUpperCase() === 'B') {
  engine.selectTeam('B');
}

hud = new HudController(viewportRoot, engine);

engine.start((snapshot) => {
  hud?.update(snapshot);
});
