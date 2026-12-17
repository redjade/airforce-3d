import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from './aircraftSpecs.ts';
import { cabinLayout, handling } from './northernFlight.ts';
import { ENEMY_COMBAT_CATALOG, FRIENDLY_COMBAT_SPECS } from '../sim/combat/combatCatalog.ts';
import type { TeamId } from '../multiplayer/protocol.ts';
import type { AircraftId, AircraftSpec, EnemyAircraftId, NorthernOriginal, ClassicSlot, CombatEra } from '../types.ts';

// Keep the original 14 simulation slots and parking coordinates stable for saves,
// input bindings and multiplayer. Identity, display model and logbook are per fleet.
export const NORTH_MODELS = {
  b52: 'tu95', c130: 'he111', sr71: 'mig31', ju88: 'il2', f80: 'me262',
  b25: 'fw190', b17: 'bf109', p51d: 'a6m2', f86: 'mig15', f16: 'mig29',
  f15: 'su27', f22: 'su47', a10: 'su25', b2: 'mig21',
} as const satisfies Record<ClassicSlot, EnemyAircraftId>;

export const NEW_MODELS = {
  baekho44: { id:'baekho44', era:'ww2', lengthM:26, wingspanM:36, hasPropellers:true, y:4.2 },
  bulsae52: { id:'bulsae52', era:'korean', lengthM:21, wingspanM:24, hasPropellers:false, y:3.25 },
  heukryong9: { id:'heukryong9', era:'modern', lengthM:38, wingspanM:42, hasPropellers:false, y:5.25 },
} as const;

export function isOriginal(id: string): id is NorthernOriginal { return Object.hasOwn(NEW_MODELS, id); }
export const NORTH_ORDER: AircraftId[] = [...AIRCRAFT_ORDER, ...Object.values(NEW_MODELS).map(model => model.id)];
export function fleetOrder(team: TeamId): readonly AircraftId[] {
  return team === 'A' ? AIRCRAFT_ORDER : NORTH_ORDER;
}
export function fleetEra(team: TeamId, slot: AircraftId): CombatEra {
  if (isOriginal(slot)) return NEW_MODELS[slot].era;
  return team === 'B' ? ENEMY_COMBAT_CATALOG[NORTH_MODELS[slot]].era : FRIENDLY_COMBAT_SPECS[slot].era;
}
export const ERA_LABEL = {ww2:'2차대전', korean:'초기 제트', modern:'현대'};
const slotFor = new Map(AIRCRAFT_ORDER.map(slot => [NORTH_MODELS[slot], slot]));
export function fleetSlot(id: AircraftId | EnemyAircraftId): AircraftId {
  return slotFor.get(id as EnemyAircraftId) ?? id as AircraftId;
}

export function modelId(team: TeamId, slot: AircraftId) {
  return team === 'B' && !isOriginal(slot) ? NORTH_MODELS[slot] : slot;
}

// The northern GLBs were exported centred in flight with the wheels removed.
// Vertical offsets are measured from each model's origin to the apron.
const clearance: Record<EnemyAircraftId, number> = {
  tu95: 7.1, he111: 2.95, mig31: 3.1, il2: 2.45, me262: 2.1, fw190: 2.19, bf109: 1.75,
  a6m2: 2.04, mig15: 2.05, mig29: 2.3, su27: 3.05, su47: 3.2, su25: 2.85, mig21: 2.4,
};

const north = new Map<AircraftId, AircraftSpec>();
for (const slot of NORTH_ORDER) {
  const base = AIRCRAFT_SPECS[slot];
  const model = isOriginal(slot) ? { ...NEW_MODELS[slot], name:base.name,
    shortName:base.shortName, role:'bomber' as const } : ENEMY_COMBAT_CATALOG[NORTH_MODELS[slot]];
  const y = standHeight(slot);
  const large = model.role === 'bomber';
  const walkableSurfaces = cabinLayout(slot, model.shortName, model.lengthM, y, large);
  const [ramp, floor] = walkableSurfaces;
  north.set(slot, {
    ...base,
    name: model.name,
    shortName: model.shortName,
    manufacturer: isOriginal(slot) ? base.manufacturer : model.name.split(' ')[0],
    role: { fighter:'전투기', interceptor:'요격기', bomber:'폭격기', attacker:'공격기' }[model.role],
    crewText: 'B연합 · 북부기지 · ' + ERA_LABEL[model.era],
    bayActionLabel: '탑승 계단',
    lengthM: model.lengthM, wingspanM: model.wingspanM, heightM: 2 * y - .5,
    boardingPointLocal: [0,0,ramp.maxZ + .4], disembarkLocal: [0,0,ramp.maxZ + .8],
    boardingRadiusM: 5,
    cockpitEyeLocal: [0,y + .6,floor.minZ + .35], interiorViewLocal: [0,floor.yAtMinZ + 1.5,floor.minZ + .6],
    walkableSurfaces, hardpoints: [],
    physics: handling(model.id, model.hasPropellers),
  });
}

export function fleetSpec(team: TeamId, slot: AircraftId): AircraftSpec {
  return team === 'B' ? north.get(slot)! : AIRCRAFT_SPECS[slot];
}

export function standHeight(slot: AircraftId) {
  return isOriginal(slot) ? NEW_MODELS[slot].y : clearance[NORTH_MODELS[slot]];
}
