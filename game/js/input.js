// Keyboard and mouse controls. Keys set intentions; the flight model decides
// how much of each intention the little plane can actually deliver.

export function makeInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, active: false };
  const input = { pitch: 0, bank: 0, throttle: 0, events: [] };

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.events.push(e.code);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    mouse.active = true;
  });
  canvas.addEventListener('mouseleave', () => { mouse.active = false; });

  input.poll = () => {
    const has = (...codes) => codes.some((c) => keys.has(c)) ? 1 : 0;
    input.pitch = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
    input.bank = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
    input.throttle = has('ShiftLeft', 'ShiftRight', 'Equal') - has('ControlLeft', 'ControlRight', 'Minus');
    if (mouse.active && Math.abs(mouse.x) > 0.12 && input.bank === 0) {
      input.bank = Math.max(-1, Math.min(1, mouse.x * 1.4));
    }
    if (mouse.active && Math.abs(mouse.y) > 0.18 && input.pitch === 0) {
      input.pitch = Math.max(-1, Math.min(1, -mouse.y * 1.1));
    }
    return input;
  };
  input.takeEvents = () => input.events.splice(0);
  return input;
}
