// Keyboard and mouse input. This module only translates raw events into
// named game actions; main.js decides what each action does in each state.
//
//   WASD / arrow keys   step the spark along lit copper
//   mouse click         rotate the clicked conductor tile clockwise
//   right-click / wheel rotate it counter-clockwise
//   Q / E               rotate the hovered tile
//   R restart board     P pause     M mute     Enter / Space advance
//   H hint (pulse next route tile)     U / Z undo last step or rotation

const MOVE_KEYS = {
  ArrowUp: 0,
  KeyW: 0,
  ArrowRight: 1,
  KeyD: 1,
  ArrowDown: 2,
  KeyS: 2,
  ArrowLeft: 3,
  KeyA: 3,
};

function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

export function attachInput(canvas, handlers) {
  window.addEventListener('keydown', (event) => {
    if (event.repeat && !(event.code in MOVE_KEYS)) return;
    if (event.code in MOVE_KEYS) {
      event.preventDefault();
      handlers.onMove(MOVE_KEYS[event.code]);
    } else if (event.code === 'KeyQ') handlers.onRotateHovered(-1);
    else if (event.code === 'KeyE') handlers.onRotateHovered(1);
    else if (event.code === 'KeyR') handlers.onRestart();
    else if (event.code === 'KeyP') handlers.onPause();
    else if (event.code === 'KeyM') handlers.onMute();
    else if (event.code === 'KeyH') handlers.onHint();
    else if (event.code === 'KeyU' || event.code === 'KeyZ') handlers.onUndo();
    else if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      handlers.onAdvance();
    }
  });

  canvas.addEventListener('mousemove', (event) => {
    const point = canvasPoint(canvas, event);
    handlers.onHover(point.x, point.y);
  });
  canvas.addEventListener('mouseleave', () => handlers.onHover(-1, -1));
  canvas.addEventListener('click', (event) => {
    const point = canvasPoint(canvas, event);
    handlers.onClick(point.x, point.y, 1);
  });
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const point = canvasPoint(canvas, event);
    handlers.onClick(point.x, point.y, -1);
  });
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const point = canvasPoint(canvas, event);
      handlers.onHover(point.x, point.y);
      handlers.onRotateHovered(event.deltaY > 0 ? 1 : -1);
    },
    { passive: false },
  );
}
