import './ui/styles.css';
import { GameEngine } from './core/GameEngine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

if (canvas && uiRoot) {
  const engine = new GameEngine(canvas, uiRoot);
  void engine.init();
}
