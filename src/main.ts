import './style.css';
import { Engine } from './core/Engine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Элемент #game-canvas не найден в DOM');
}

const engine = new Engine(canvas);
engine.start();

window.addEventListener('beforeunload', () => {
  engine.dispose();
});
