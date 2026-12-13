// Keyboard and mouse, translated into intentions for the world.
// Held movement keys win in the order they were pressed, so changing
// direction mid-corridor feels instant rather than queued.

const KEY_DIRS = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3,
};

export function createInput(canvas, handlers) {
  const held = []; // direction indices, most recent last
  const input = {
    get dir() {
      return held.length ? held[held.length - 1] : null;
    },
  };

  window.addEventListener('keydown', (event) => {
    handlers.anyInput();
    const dir = KEY_DIRS[event.code];
    if (dir !== undefined) {
      event.preventDefault();
      if (!held.includes(dir)) held.push(dir);
      return;
    }
    if (event.repeat) return;
    switch (event.code) {
      case 'Enter':
      case 'NumpadEnter':
        handlers.confirm();
        break;
      case 'Space':
        event.preventDefault();
        handlers.crack();
        break;
      case 'KeyF':
        handlers.flare();
        break;
      case 'KeyC':
        handlers.chalkHere();
        break;
      case 'KeyR':
        handlers.restart();
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRS[event.code];
    if (dir === undefined) return;
    const at = held.indexOf(dir);
    if (at >= 0) held.splice(at, 1);
  });

  window.addEventListener('blur', () => { held.length = 0; });

  // Clicks are reported in canvas pixels; main decides what a click on a
  // given cell means (walk there, chalk it, crack its wall, start...).
  canvas.addEventListener('pointerdown', (event) => {
    handlers.anyInput();
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    handlers.click(x, y, event.button);
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return input;
}
