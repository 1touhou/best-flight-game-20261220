// Emberwing Courier: thread ten beacon rings over Ember Vale and land the
// mail plane back on the grass strip. Keyboard and mouse, chase or cockpit
// camera, fuel and hull that make every sortie a small set of decisions.

import { freshFlight, stepFlight, flightGrade } from './plane.js';
import { RINGS } from './world.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { drawScene } from './render.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const briefing = document.getElementById('briefing');
const debrief = document.getElementById('debrief');
const debriefTitle = document.getElementById('debrief-title');
const debriefBody = document.getElementById('debrief-body');
const input = makeInput(canvas);
const audio = makeAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let flight = freshFlight();
let mode = 'chase';
let started = false;
let paused = false;
let finished = false;
let lastRings = 0;
let wasAirborne = false;

// Screenshot poses: the maker stages the plane mid-sortie so each frame shows
// the game as it actually renders — terrain, rings, strip and lit HUD.
function stageShot(name) {
  flight = freshFlight();
  started = true;
  briefing.hidden = true;
  if (name === 'cover') {
    Object.assign(flight, {
      x: -18, y: 178, z: 628, heading: 0.05, pitch: 0.04, bank: -0.22,
      speed: 63, throttle: 0.72, fuel: 86, hull: 100, airborne: true,
      ringIndex: 0, ringsHit: 0, score: 240, time: 74,
      message: 'First beacon ring is dead ahead.', messageTime: 9,
    });
  } else if (name === 'rings') {
    const ring = RINGS[2];
    Object.assign(flight, {
      x: ring.x - 196, y: ring.y + 14, z: ring.z - 120, heading: 1.02, pitch: 0.02, bank: 0.36,
      speed: 71, throttle: 0.8, fuel: 64, hull: 92, airborne: true,
      ringIndex: 2, ringsHit: 2, score: 780, time: 196,
      message: 'Ring 2 of 10. Next beacon lit.', messageTime: 9,
    });
  } else if (name === 'cockpit') {
    mode = 'cockpit';
    Object.assign(flight, {
      x: 540, y: 345, z: 900, heading: 1.18, pitch: 0.03, bank: -0.28,
      speed: 68, throttle: 0.76, fuel: 71, hull: 100, airborne: true,
      ringIndex: 3, ringsHit: 3, score: 1120, time: 268,
      message: 'Instruments lit, vale below.', messageTime: 9,
    });
  } else if (name === 'landing') {
    Object.assign(flight, {
      x: 10, y: 96, z: -1120, heading: 0.01, pitch: -0.05, bank: 0.04,
      speed: 44, throttle: 0.3, fuel: 38, hull: 88, airborne: true,
      ringIndex: RINGS.length, ringsHit: RINGS.length, score: 1980, time: 402,
      message: 'Every ring threaded. Land on the strip to finish.', messageTime: 9,
    });
  }
  drawScene(ctx, canvas.width, canvas.height, flight, mode, 12.5);
}

function restart() {
  flight = freshFlight();
  started = true;
  finished = false;
  paused = false;
  lastRings = 0;
  wasAirborne = false;
  briefing.hidden = true;
  debrief.hidden = true;
}

function finish() {
  finished = true;
  const [title, body] = flightGrade(flight);
  debriefTitle.textContent = title;
  debriefBody.textContent = body;
  debrief.hidden = false;
  audio.thump(flight.crashed);
}

function handleEvents() {
  for (const code of input.takeEvents()) {
    if (!started && (code === 'Enter' || code === 'Space')) {
      started = true;
      briefing.hidden = true;
      audio.start();
    } else if (code === 'KeyR' && started) {
      restart();
      audio.start();
    } else if (code === 'KeyC') {
      mode = mode === 'chase' ? 'cockpit' : 'chase';
    } else if (code === 'KeyP' && started && !finished) {
      paused = !paused;
    } else if (code === 'KeyM') {
      audio.toggleMute();
    }
  }
}
canvas.addEventListener('click', () => {
  if (!started) {
    started = true;
    briefing.hidden = true;
    audio.start();
  }
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleEvents();
  if (started && !paused && !finished) {
    stepFlight(flight, input.poll(), dt);
    if (flight.ringsHit > lastRings) {
      lastRings = flight.ringsHit;
      audio.chime();
    }
    if (wasAirborne && !flight.airborne && !flight.crashed) audio.thump(false);
    wasAirborne = flight.airborne;
    audio.engine(flight.throttle, flight.speed);
    if (flight.landed || flight.crashed) finish();
  }
  drawScene(ctx, canvas.width, canvas.height, flight, mode, now / 1000);
  if (paused) {
    ctx.fillStyle = 'rgba(16,22,35,0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffe2ae';
    ctx.font = 'bold 44px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', canvas.width / 2, canvas.height / 2);
  }
  requestAnimationFrame(frame);
}

if (shot) {
  stageShot(shot);
} else {
  // Attract mode behind the briefing: parked on the strip at golden hour,
  // nose pointing down the runway toward the first ring.
  flight.throttle = 0;
  drawScene(ctx, canvas.width, canvas.height, flight, mode, 3);
  requestAnimationFrame(frame);
}
