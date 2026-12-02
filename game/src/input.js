// Keyboard input: arrows + WASD, R to restart, M to mute. Also exposes a
// tiny helper so the staged screenshot states can pretend keys are held.
export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get up() { return this.keys.has('KeyW') || this.keys.has('ArrowUp'); }
  get down() { return this.keys.has('KeyS') || this.keys.has('ArrowDown'); }
  get left() { return this.keys.has('KeyA') || this.keys.has('ArrowLeft'); }
  get right() { return this.keys.has('KeyD') || this.keys.has('ArrowRight'); }

  wasPressed(code) {
    const hit = this.pressed.has(code);
    this.pressed.delete(code);
    return hit;
  }

  // Called once per frame after the game reads the edge-triggered keys.
  endFrame() { this.pressed.clear(); }

  // Used by staged screenshots: hold a virtual key for one frame.
  hold(code) { this.keys.add(code); }
  release(code) { this.keys.delete(code); }
}
