import type { TeamId } from '../multiplayer/protocol';
import type { AircraftSpec } from '../types';

// Logical coordinates stay fixed when the renderer rebases its origin.
export const BASES = {
  A: { x: 60, z: -1150, halfLength: 1600, spawnZ: 340, yaw: 0, dir: -1, label: '남부기지' },
  B: { x: 300, z: -18500, halfLength: 1400, spawnZ: -18200, yaw: Math.PI, dir: 1, label: '북부기지' },
} as const;

export function apronPoint(team: TeamId, x: number, z: number) {
  // North apron faces south. Leave the hangars and tower clear.
  return team === 'A' ? { x, z } : { x: 412 - x, z: -18435 - z };
}

export function parking(team: TeamId, spec: AircraftSpec) {
  const [x, , z] = spec.parkedPosition;
  return { ...apronPoint(team, x, z), yaw: spec.parkedYawRad + BASES[team].yaw };
}

export function departure(team: TeamId, index: number, airborne = false) {
  const b = BASES[team];
  const slot = Math.max(0, index) % 4;
  return {
    x: b.x + (airborne ? (slot - 1.5) * 90 : 0),
    z: b.spawnZ + b.dir * (airborne ? 2400 : slot * 85),
  };
}

export function onRunway(team: TeamId, x: number, z: number) {
  const b = BASES[team];
  return Math.abs(x - b.x) <= (team === 'A' ? 30 : 28) && Math.abs(z - b.z) <= b.halfLength;
}
