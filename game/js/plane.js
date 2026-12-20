// The mail plane: a forgiving but honest little flight model.
// Throttle sets power, pitch trades speed for height, bank turns the nose,
// and the ground is unforgiving about arriving too fast or too steep.

import { RUNWAY, RINGS, terrainHeight } from './world.js';

export const PLANE = {
  maxSpeed: 92,        // m/s at full throttle, level
  stallSpeed: 26,      // below this the nose drops on its own
  cruiseThrottle: 0.62,
  fuelBurn: 0.55,      // percent per second at full throttle
  turnRate: 0.62,      // rad/s at full bank
  pitchRate: 0.55,     // rad/s
};

export function freshFlight() {
  return {
    x: 0, y: RUNWAY.elevation + 2, z: RUNWAY.z0 + 60,
    heading: 0,            // radians, 0 = north (+z)
    pitch: 0,              // radians, + = nose up
    bank: 0,               // radians, + = right wing down
    speed: 0,              // m/s
    throttle: 0,           // 0..1
    fuel: 100,             // percent
    hull: 100,             // percent
    airborne: false,
    landed: false,
    crashed: false,
    ringIndex: 0,
    ringsHit: 0,
    score: 0,
    time: 0,
    message: 'Throttle up with Shift and lift off down the strip.',
    messageTime: 6,
    shake: 0,
  };
}

export function headingDegrees(flight) {
  const deg = (flight.heading * 180 / Math.PI) % 360;
  return (deg + 360) % 360;
}

export function altitudeAboveGround(flight) {
  return flight.y - terrainHeight(flight.x, flight.z);
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function say(flight, text) {
  flight.message = text;
  flight.messageTime = 4.5;
}

export function stepFlight(flight, input, dt) {
  if (flight.crashed || flight.landed) return;
  flight.time += dt;
  flight.messageTime = Math.max(0, flight.messageTime - dt);
  flight.shake = Math.max(0, flight.shake - dt * 2.2);

  // Throttle and fuel: no fuel, no power, and the valley gets very quiet.
  flight.throttle = clamp(flight.throttle + input.throttle * dt * 0.55, 0, 1);
  if (flight.fuel <= 0) flight.throttle = 0;
  flight.fuel = Math.max(0, flight.fuel - PLANE.fuelBurn * flight.throttle * dt);
  if (flight.fuel === 0 && flight.airborne && flight.messageTime === 0) {
    say(flight, 'Tank dry — glide her home.');
  }

  // Pitch and bank answer less at low speed, like real control surfaces.
  const authority = clamp(flight.speed / 45, 0.25, 1);
  flight.pitch = clamp(flight.pitch + input.pitch * PLANE.pitchRate * authority * dt, -0.62, 0.58);
  const targetBank = input.bank * 1.05;
  flight.bank += (targetBank - flight.bank) * Math.min(1, dt * 3.2);
  if (flight.airborne) {
    flight.heading += Math.sin(flight.bank) * PLANE.turnRate * authority * dt;
  }

  // Speed: engine thrust against drag, gravity along the flight path, stall sink.
  const thrust = flight.throttle * 15.5;
  const drag = 0.0019 * flight.speed * flight.speed + 0.6;
  const gravity = -9.81 * Math.sin(flight.pitch) * (flight.airborne ? 1 : 0.25);
  flight.speed = clamp(flight.speed + (thrust - drag + gravity) * dt, 0, 118);
  if (flight.airborne && flight.speed < PLANE.stallSpeed) {
    flight.pitch = clamp(flight.pitch - dt * 0.7, -0.62, 0.58);
    if (flight.messageTime === 0) say(flight, 'Stall — nose down, build speed.');
  }

  const climb = Math.sin(flight.pitch) * flight.speed;
  const groundSpeed = Math.cos(flight.pitch) * flight.speed;
  flight.x += Math.sin(flight.heading) * groundSpeed * dt;
  flight.z += Math.cos(flight.heading) * groundSpeed * dt;
  flight.y += climb * dt;
  flight.y = Math.min(flight.y, 1150);

  // Lift-off and touchdown.
  const ground = terrainHeight(flight.x, flight.z);
  const onStrip = Math.abs(flight.x - RUNWAY.x) < RUNWAY.halfWidth
    && flight.z > RUNWAY.z0 && flight.z < RUNWAY.z1;
  if (!flight.airborne && flight.speed > 34 && flight.pitch > 0.05) {
    flight.airborne = true;
    say(flight, 'Airborne. First beacon ring is dead ahead.');
  }
  if (flight.y <= ground + 1.6) {
    flight.y = ground + 1.6;
    if (flight.airborne) {
      const gentle = climb > -6.5 && Math.abs(flight.bank) < 0.35;
      if (onStrip && gentle && flight.speed < 62) {
        if (flight.ringIndex >= RINGS.length) {
          flight.landed = true;
          flight.score += 400 + Math.round(flight.fuel * 4) + Math.round(flight.hull * 2);
          say(flight, 'Touchdown. The mail is home.');
        } else {
          flight.airborne = false;
          flight.pitch = 0;
          say(flight, 'Down safe — but rings remain. Take off again.');
        }
      } else if (gentle && flight.speed < 44) {
        flight.airborne = false;
        flight.pitch = 0;
        flight.hull -= 12;
        flight.shake = 0.7;
        say(flight, 'Rough field landing. Hull dented, pride intact.');
      } else {
        flight.crashed = true;
        flight.hull = 0;
        flight.shake = 1.4;
        say(flight, 'That arrival was more geology than aviation.');
      }
    } else {
      // Rolling on the ground: bleed speed unless the throttle says otherwise.
      if (flight.throttle < 0.25) flight.speed = Math.max(0, flight.speed - 9 * dt);
      flight.pitch = clamp(flight.pitch, -0.04, 0.5);
    }
  }

  // Beacon rings: pass through the hoop, in order, for points and a fuel top-up
  // from the vale's famously generous ring-keepers.
  const ring = RINGS[flight.ringIndex];
  if (ring && flight.airborne) {
    const d = Math.hypot(flight.x - ring.x, flight.y - ring.y, flight.z - ring.z);
    if (d < ring.r) {
      flight.ringIndex += 1;
      flight.ringsHit += 1;
      flight.score += 150;
      flight.fuel = Math.min(100, flight.fuel + 7);
      say(flight, flight.ringIndex >= RINGS.length
        ? 'Every ring threaded. Land on the strip to finish.'
        : `Ring ${flight.ringsHit} of ${RINGS.length}. Next beacon lit.`);
    }
  }
  flight.score += flight.airborne ? dt * 2 : 0;
}

export function flightGrade(flight) {
  if (flight.crashed) return ['Wrecked in the vale', 'The mail is scattered over Ember Vale. The ring-keepers send their regards and a shovel.'];
  if (!flight.landed) return ['Still flying', 'The sortie is not over yet.'];
  const minutes = Math.floor(flight.time / 60);
  const seconds = Math.floor(flight.time % 60).toString().padStart(2, '0');
  const verdict = flight.hull > 85 && flight.fuel > 35
    ? 'Airmail ace material.'
    : flight.hull > 55 ? 'A solid courier run.' : 'Delivered, mostly in one piece.';
  return ['Mail delivered', `${verdict}\nRings ${flight.ringsHit}/${RINGS.length} · Time ${minutes}:${seconds} · Fuel ${Math.round(flight.fuel)}% · Hull ${Math.round(flight.hull)}%\nScore ${Math.round(flight.score)}`];
}
