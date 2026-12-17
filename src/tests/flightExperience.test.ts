import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../engine/GameEngine';
import { parking, apronPoint, BASES, onRunway } from '../data/airbases';
import { fleetSlot, modelId, fleetSpec, NORTH_ORDER, NEW_MODELS, fleetOrder, fleetEra } from '../data/fleets';
import { ALL_ENEMY_IDS } from '../sim/combat/combatCatalog';
import { NorthernAssembly } from '../models/aircraft/NorthernAssembly';
import { AIRCRAFT_SPECS, AIRCRAFT_ORDER } from '../data/aircraftSpecs';
import { FlightClub } from '../sim/FlightClub';
import { isInBaseServiceZone } from '../sim/GroundServiceManager';
import { BRIDGE, LIGHTHOUSE, mountainHeight } from '../world/CoastalScenery';
import { finishAirframe } from '../models/aircraft/finishes';
vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    domElement = Object.assign(new EventTarget(), { style: {}, clientWidth: 1200, clientHeight: 800 });
    shadowMap = {};
    setSize() {}
    setPixelRatio() {}
    dispose() {}
    render(scene: THREE.Scene) { scene.updateMatrixWorld(true); }
  },
  PMREMGenerator: class {
    fromScene() { return {texture:null}; }
    dispose() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

function setup() {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout: vi.fn() }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { createElement: () => ({ getContext: () => null }) }));
  vi.stubGlobal('fetch', undefined);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  let frame: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {frame = fn; return 1;});
  const engine = new GameEngine({ clientWidth: 1200, clientHeight: 800, appendChild: vi.fn() } as unknown as HTMLElement);
  engine.combat.setCombatEnabled(false);
  engine.start(() => {});
  let now = performance.now();
  const tick = (frames=1) => {
    for (let i=0;i<frames;i++) frame(now+=50);
  };
  tick();
  return { engine, tick };
}

describe('두 연합 주기장과 귀환', () => {
  it('남부와 북부 주기장의 모델이 중복되지 않고 진영 전환 후에도 복원된다', () => {
    const {engine, tick} = setup();
    const south = engine.aircrafts;
    const names = new Set(AIRCRAFT_ORDER.map(id => AIRCRAFT_SPECS[id].shortName));
    engine.selectTeam('B');
    tick();
    const north = engine.aircrafts;
    const models = new Set<string>();
    for (const [slot, rt] of north) {
      const assembly = rt.assembly;
      expect(assembly).toBeInstanceOf(NorthernAssembly);
      const id = (assembly as NorthernAssembly).modelId;
      models.add(id);
      expect(modelId('B', slot)).toBe(id);
      expect(fleetSlot(modelId('B', slot))).toBe(slot);
      expect(names.has(assembly.spec.shortName)).toBe(false);
      expect(assembly.root.parent).toBe(engine.scene);
      if (south.has(slot)) expect(south.get(slot)!.assembly.root.parent).toBeNull();
    }
    expect(models).toEqual(new Set([...ALL_ENEMY_IDS,...Object.keys(NEW_MODELS)]));
    engine.combat.setCombatEnabled(true);
    expect(engine.combat.escorts).toHaveLength(4);
    expect(engine.combat.escorts.every(p => !names.has(p.shortName))).toBe(true);
    expect(engine.combat.enemies.every(p => names.has(p.shortName))).toBe(true);
    engine.selectTeam('A');
    tick();
    expect(engine.aircrafts).toBe(south);
    expect(engine.aircrafts.get('f16')!.assembly.spec.shortName).toBe('F-16V');
    engine.selectTeam('B');
    expect(engine.aircrafts).toBe(north);
    expect(engine.aircrafts.get('f16')!.assembly.spec.shortName).toBe('MiG-29');
    engine.dispose();
  });

  it.each([
    ['baekho44', '백호 44'], ['bulsae52', '불새 52'], ['heukryong9', '흑룡 9'],
  ] as const)('창작 기체 %s의 모델 ID와 제조사, 실내 표시가 일치한다', (slot, shortName) => {
    const spec = fleetSpec('B',slot);
    expect(modelId('B',slot)).toBe(slot);
    expect(spec.shortName).toBe(shortName);
    expect(spec.manufacturer).toBe('세종영실 항공우주');
    expect(spec.name).toContain(spec.manufacturer + ' ' + shortName);
    expect(spec.walkableSurfaces.every(surface => surface.label.startsWith(shortName))).toBe(true);
  });

  it('시대별 편성과 폭격기 비율, 비행 특성을 검증한다', () => {
    for (const team of ['A','B'] as const) {
      const order = fleetOrder(team);
      expect(order.filter(id => fleetSpec(team,id).role.includes('폭격기'))).toHaveLength(5);
      expect(new Set(order.map(id => fleetEra(team,id)))).toEqual(new Set(['ww2','korean','modern']));
    }
    expect(new Set(NORTH_ORDER.map(id => fleetSpec('B',id).physics.rollRateRad)).size).toBe(17);
  });

  it('북부 기체 17종 모두 계단에서 객실까지 걸어 들어가 탐험 도장을 받는다', () => {
    const {engine,tick} = setup();
    engine.selectTeam('B');
    for (const slot of NORTH_ORDER) {
      engine.teleportNearAircraft(slot);
      tick(2);
      engine.input.touchMoveY = 1;
      for (let i=0;i<100 && !engine.characterCtrl.currentIsInterior;i++) tick();
      engine.input.touchMoveY = 0;
      expect(engine.characterCtrl.currentAircraftId,slot).toBe(slot);
      expect(engine.characterCtrl.currentIsInterior,slot).toBe(true);
      expect(engine.club.stamps.has('cabin:'+modelId('B',slot))).toBe(true);
    }
    expect(engine.club.badges).toContain('북부 탐험가');
    engine.selectTeam('A');
    tick();
    engine.dispose();
  },15000);

  it.each(['A','B'] as const)('%s 기지 도보 탑승 → 이륙 → 자동 착륙 → 20초 보급', team => {
    const { engine, tick } = setup();
    engine.selectTeam(team);
    tick(2);
    const offset = engine.world.worldGroup.position;
    const start = apronPoint(team,-68,196);
    expect(engine.characterCtrl.position.z-offset.z).toBeCloseTo(start.z);
    for (const id of fleetOrder(team)) {
      const spec = AIRCRAFT_SPECS[id];
      const p = engine.aircrafts.get(id)!.physics.position;
      const stand = parking(team,spec);
      expect(p.x-offset.x).toBeCloseTo(stand.x);
      expect(p.z-offset.z).toBeCloseTo(stand.z);
      expect(isInBaseServiceZone(stand.x,stand.z,team)).toBe(true);
      expect(isInBaseServiceZone(stand.x,stand.z,team==='A'?'B':'A')).toBe(false);
    }
    for (const id of fleetOrder(team)) {
      engine.teleportNearAircraft(id);
      tick(2);
      expect(engine.characterCtrl.nearbyAircraftId).toBe(id);
    }
    const rt = engine.aircrafts.get('c130')!;
    const spec = rt.assembly.spec;
    engine.characterCtrl.position.set(...spec.boardingPointLocal).applyMatrix4(rt.assembly.root.matrixWorld);
    tick();
    expect(engine.characterCtrl.nearbyAircraftId).toBe('c130');
    rt.fuelPct = 72;
    engine.input.triggerAction('boardOrExit');
    tick();
    const plane = rt.physics;
    expect(plane.position.x-offset.x).toBeCloseTo(BASES[team].x);
    expect(plane.position.z-offset.z).toBeCloseTo(BASES[team].spawnZ);
    expect(rt.fuelPct).toBe(72);
    engine.setSingleDifficulty('easy');
    engine.toggleTakeoffAssist();
    tick(300);
    expect(plane.onGround).toBe(false);
    expect(plane.position.y).toBeGreaterThan(25);
    engine.toggleAutoLand();
    for (let n=0;n<5000 && !plane.onGround;n++) tick();
    expect(plane.onGround).toBe(true);
    expect(onRunway(team,plane.position.x-offset.x,plane.position.z-offset.z)).toBe(true);
    tick(161);
    expect(engine.groundService.isActive()).toBe(true);
    tick(239);
    expect(engine.autoLand.isActive()).toBe(false);
    expect(engine.groundService.isActive()).toBe(false);
    expect(plane.position.z-offset.z).toBeCloseTo(parking(team,spec).z);
    expect(rt.fuelPct).toBe(100);
    engine.dispose();
  }, 20000);
  it('B → A → B 변경과 초기화 후에도 기체와 기지 기준이 일치한다', () => {
    const { engine, tick } = setup();
    for (const team of ['B','A','B'] as const) {
      engine.selectTeam(team);
      tick(2);
      engine.resetSimulation();
      tick(2);
      const offset = engine.world.worldGroup.position;
      const destination = engine.world.targets.find(t => t.id === 'enemy_base_runway')!;
      expect(destination.z-offset.z).toBeCloseTo(team==='B' ? BASES.A.z : BASES.B.z);
      engine.teleportNearAircraft('f80');
      tick();
      const p = engine.characterCtrl.position;
      expect(isInBaseServiceZone(p.x-offset.x,p.z-offset.z,team)).toBe(true);
    }
    engine.dispose();
  });
});

describe('비행 수첩', () => {
  const sample = {team:'A', id:'f80', ground:false, altitude:300, x:60,z:0, heading:0,sink:-2,
    manual:true, peers:[],playerId:null} as const;
  it('이전 수첩만 지우고 새 비행·실내 기록과 착륙 점수는 다시 열어도 보존한다', () => {
    const values = new Map([
      ['airforce3d.flightLog.v1', JSON.stringify({stamps:['f16','tour'],bestLanding:100})],
      ['airforce3d_touch_stick_side','right'],
    ]);
    vi.stubGlobal('window', {localStorage:{
      getItem: (key:string) => values.get(key) ?? null,
      setItem: (key:string, value:string) => values.set(key,value),
      removeItem: (key:string) => values.delete(key),
    }});
    const club = new FlightClub();
    expect(club.stamps.size).toBe(0);
    expect(club.bestLanding).toBeNull();
    expect(values.has('airforce3d.flightLog.v1')).toBe(false);
    expect(values.get('airforce3d_touch_stick_side')).toBe('right');
    club.explore('baekho44');
    club.start('landing');
    const flight = {...sample,team:'B' as const,id:'bulsae52' as const,peers:[],...BASES.B};
    club.step(flight);
    club.step({...flight,ground:true});
    expect(JSON.parse(values.get('airforce3d.flightLog.v2')!).stamps)
      .toEqual(['cabin:baekho44','bulsae52','landing']);
    const next = new FlightClub();
    expect(next.hasExplored('baekho44')).toBe(true);
    expect(next.hasFlown('B','bulsae52')).toBe(true);
    expect(next.bestLanding).toBe(90);
  });
  it('두 연합의 도장을 개별 모델로 저장한다', () => {
    const c = new FlightClub();
    c.step({...sample, id:'f16', peers:[]});
    expect(c.stamps).toEqual(new Set(['f16']));
    c.step({...sample, team:'B', id:'f16', peers:[]});
    expect(c.stamps).toEqual(new Set(['f16','mig29']));
  });
  it('등대와 다리를 지나 본 기지에서만 완주', () => {
    const c = new FlightClub();
    c.start('tour');
    c.step({...sample, peers:[], ...LIGHTHOUSE});
    c.step({...sample, peers:[], ...BRIDGE});
    c.step({...sample, peers:[], ...BASES.B, ground:true});
    expect(c.course).toBe('tour');
    c.step({...sample, peers:[], ground:true});
    expect(c.badges).toHaveLength(1);
    expect(c.stamps.has('f80')).toBe(true);
  });
  it('자동 착륙은 기록에서 제외하고 수동 착륙 최고점 보존', () => {
    const c = new FlightClub();
    for (const manual of [false,true]) {
      c.start('landing');
      c.step({...sample, peers:[]});
      c.step({...sample, peers:[], ground:true,manual});
      expect(c.bestLanding).toBe(manual ? 90 : null);
    }
  });
  it('산지는 양쪽 활주로를 침범하지 않는다', () => {
    for (const base of Object.values(BASES)) {
      for(let dz=-3200;dz<=3200;dz+=100) expect(mountainHeight(base.x,base.z+dz)).toBe(0);
    }
  });
  it('도색 적용시 유리는 보존하고 C-130 프로펠러는 6엽으로 변경', () => {
    const group = new THREE.Group();
    const prop = new THREE.Mesh();
    prop.name='Prop1';
    group.add(prop);
    finishAirframe(group,'c130.glb');
    expect(group.getObjectByName('Prop1')!.children).toHaveLength(7);
    const glass = new THREE.MeshStandardMaterial({map:new THREE.Texture(), transparent:true});
    group.add(new THREE.Mesh(new THREE.BoxGeometry(),glass));
    finishAirframe(group,'f80.glb');
    expect(glass.roughness).toBe(1);
  });
});
