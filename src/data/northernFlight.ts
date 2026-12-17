import type { AircraftId, EnemyAircraftId, NorthernOriginal, FlightPhysicsParams, WalkableSurface } from '../types.ts';

// Deliberately scaled for this game's short runways and 18 km map.
type Handling = [rotation: number, cruise: number, top: number, acceleration: number,
  roll: number, pitch: number, ceilingKm: number, spool: number, boost?: number];
const profiles: Record<EnemyAircraftId | NorthernOriginal, Handling> = {
  bf109: [42,121,185,13,2.26,1.38,10,2.3], fw190:[46,132,190,14,2.65,1.22,10,2.1],
  a6m2:[35,103,165,12,2.12,1.6,9,2.6], he111:[47,91,126,8.8,.9,.68,7,1.28],
  il2:[44,98,145,10.8,1.35,.98,6,1.75], me262:[61,176,245,14.9,1.86,1.02,11,1.1],
  mig15:[54,207,295,19,2.05,1.42,14,1.56], mig21:[69,254,365,22,2.8,1.52,16,1.84,420],
  mig29:[63,273,389,25,3.12,1.76,17,2.2,460], mig31:[85,352,465,21,1.37,.92,20,1.28,560],
  tu95:[74,195,245,10,.62,.49,12,.83], su25:[53,184,265,17.5,1.68,1.16,8,1.7],
  su27:[64,295,403,23.5,2.56,1.71,18,1.96,470], su47:[59,306,416,26,3.28,1.96,18,2.25,495],
  baekho44:[54,112,154,9.2,.73,.57,9,1.05], bulsae52:[65,194,261,14,1.15,.84,11,1.2],
  heukryong9:[77,278,371,16.8,1.06,.77,15,1.37,429],
};

export function handling(id: keyof typeof profiles, prop: boolean): FlightPhysicsParams {
  const [vr, cruise, max, accel, roll, pitch, km, spoolRate, boost] = profiles[id];
  return {
    stallSpeedMps: vr * .76, takeoffSpeedMps: vr, cruiseSpeedMps: cruise,
    maxSpeedMps: max, afterburnerMaxSpeedMps: boost ?? max, serviceCeilingM: km * 1000,
    dryAccelMps2: accel, afterburnerAccelMps2: boost ? accel * 1.5 : accel,
    dragFactor: accel * .91 / (max * max), pitchRateRad: pitch, rollRateRad: roll,
    yawRateRad: .18 + pitch * .33, turnAuthority: .2 + pitch * .59, hasAfterburner: !!boost,
    hasPropellers: prop, gearHeightM: 1, brakeDecelMps2: 12 + accel * .52, spoolRate,
  };
}

export function cabinLayout(slot: AircraftId, name: string, length: number, y: number, large: boolean) {
  const floor = Math.max(.83, y - (length > 30 ? 2.8 : large ? 1.34 : .92));
  const half = large ? Math.min(1.46, length * .058) : .66;
  const front = -length * (large ? .34 : .29);
  const door = large ? length * .16 : -length * .08;
  const bottom = door + floor * 1.7;
  const ceilingY = floor + (large ? 2.34 : 1.94);
  const surface = (id: string, label: string, minZ: number, maxZ: number,
    yAtMinZ: number, yAtMaxZ: number, inside: boolean): WalkableSurface => ({
    id: slot + '_' + id, aircraftId: slot, label: name + ' · ' + label,
    minX: -half, maxX: half, minZ, maxZ, yAtMinZ, yAtMaxZ, ceilingY,
    isInterior: inside, requiresBayOpen: true,
  });
  return [
    surface('ramp','탑승 계단', door,bottom,floor,0,false),
    surface('cabin',large ? '객실 통로' : '조종석 발판',front,door,floor,floor,true),
  ];
}
