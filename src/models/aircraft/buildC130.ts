import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../../data/aircraftSpecs';
import {
  createAircraftSkinTextures,
  createCockpitPanelTexture,
  createRokafRoundelTexture,
} from '../textures';
import {
  BaseAircraftAssembly,
  createGlbCanopyGlassMaterial,
  loadExternalAircraftGlb,
} from './AircraftAssembly';
import {
  addGlbWingtipNavLights,
  addNavLights,
  createAirfoilWingMesh,
  createDetailedWheel,
  createPilotSeatMesh,
  createSweptTailFinMesh,
} from './aeroGeometry';

export class C130Assembly extends BaseAircraftAssembly {
  private readonly proceduralExterior = new THREE.Group();
  private readonly rearRampPivot = new THREE.Group();
  private readonly upperAftDoorPivot = new THREE.Group();
  private readonly propellers: THREE.Group[] = [];
  private readonly aileronL = new THREE.Group();
  private readonly aileronR = new THREE.Group();
  private readonly elevatorGroup = new THREE.Group();
  private readonly rudderGroup = new THREE.Group();

  private glbLoaded = false;
  private glbGearGroup: THREE.Object3D | null = null;
  private glbGearDoors: THREE.Object3D | null = null;
  private readonly glbProps: THREE.Object3D[] = [];
  private glbRampLower: THREE.Object3D | null = null;
  private glbRampUpper: THREE.Object3D | null = null;
  private glbRudder: THREE.Object3D | null = null;
  private glbElevator: THREE.Object3D | null = null;
  private glbAileronL: THREE.Object3D | null = null;
  private glbAileronR: THREE.Object3D | null = null;

  constructor() {
    super(AIRCRAFT_SPECS.c130);
    this.root.add(this.proceduralExterior);

    const skin = createAircraftSkinTextures({
      baseHex: '#7d8890',
      panelDelta: 10,
      seamAlpha: 0.36,
      weathering: 0.38,
      repeatX: 3,
      repeatY: 3,
    });
    const hullMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.025,
      roughness: 0.56,
      metalness: 0.28,
    });
    const darkGrayMat = new THREE.MeshStandardMaterial({
      color: 0x3b4248,
      roughness: 0.6,
      metalness: 0.35,
    });
    const radomeBlackMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.45,
      metalness: 0.2,
    });
    const interiorWallMat = new THREE.MeshStandardMaterial({
      color: 0x5c665d,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const quiltMat = new THREE.MeshStandardMaterial({
      color: 0x6c756b,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x30363c,
      roughness: 0.82,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x99d6f2,
      transparent: true,
      opacity: 0.34,
      roughness: 0.05,
      metalness: 0.1,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
    });
    const redSeatMat = new THREE.MeshStandardMaterial({ color: 0xa12828, roughness: 0.8 });
    const roundelMat = new THREE.MeshBasicMaterial({
      map: createRokafRoundelTexture(),
      transparent: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const hazardRedMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

    // 1. Walk-in 중앙 화물칸 (내부 치수 유지: floor y=1.35, roof y=4.15, x=-1.65..1.65, z=-6.2..5.5)
    const holdFloor = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.22, 12.2), floorMat);
    holdFloor.position.set(0, 1.24, -0.5);
    holdFloor.receiveShadow = true;

    const holdRoof = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.18, 12.4), interiorWallMat);
    holdRoof.position.set(0, 4.22, -0.5);
    holdRoof.castShadow = true;

    // 둥근 상부 등뼈 페어링 + 하부 선체 페어링 (외관을 유선형 원통에 가깝게)
    const upperCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.75, 12.6, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
      hullMat
    );
    upperCrown.rotation.z = Math.PI / 2;
    upperCrown.rotation.y = Math.PI / 2;
    upperCrown.scale.set(1.0, 0.52, 1.0);
    upperCrown.position.set(0, 4.25, -0.5);
    upperCrown.castShadow = true;

    const lowerBelly = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.75, 13.8, 16, 1, false, Math.PI * 0.55, Math.PI * 0.9),
      hullMat
    );
    lowerBelly.rotation.z = Math.PI / 2;
    lowerBelly.rotation.y = Math.PI / 2;
    lowerBelly.scale.set(1.02, 0.42, 1.0);
    lowerBelly.position.set(0, 1.15, -1.2);
    lowerBelly.castShadow = true;

    const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.85, 12.2), hullMat);
    wallL.position.set(-1.74, 2.75, -0.5);
    wallL.castShadow = true;
    const wallR = wallL.clone();
    wallR.position.x = 1.74;

    // 내부 방음 패딩 패널
    const padL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.4, 11.4), quiltMat);
    padL.position.set(-1.62, 2.72, -0.4);
    const padR = padL.clone();
    padR.position.x = 1.62;

    this.proceduralExterior.add(holdFloor, holdRoof, upperCrown, lowerBelly, wallL, wallR, padL, padR);

    // 공기역학적 측면 바퀴 수납부(Sponson) + 전후 테이퍼 페어링
    for (const side of [-1, 1]) {
      const sponson = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.38, 7.6), hullMat);
      sponson.position.set(side * 2.08, 1.82, -0.2);
      sponson.castShadow = true;
      const fairF = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.4, 10), hullMat);
      fairF.rotation.x = -Math.PI / 2;
      fairF.scale.set(0.55, 1, 1);
      fairF.position.set(side * 2.06, 1.82, -5.2);
      const fairR = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.4, 10), hullMat);
      fairR.rotation.x = Math.PI / 2;
      fairR.scale.set(0.55, 1, 1);
      fairR.position.set(side * 2.06, 1.82, 4.8);
      this.proceduralExterior.add(sponson, fairF, fairR);

      // 측면 원형 창문 & 프로펠러 경고 적색 라인
      const propWarn = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.8, 0.14), hazardRedMat);
      propWarn.position.set(side * 1.85, 2.8, -4.3);
      this.proceduralExterior.add(propWarn);

      for (const wz of [-4.5, -1.5, 1.8]) {
        const win = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 12), glassMat);
        win.rotation.z = Math.PI / 2;
        win.position.set(side * 1.84, 3.05, wz);
        this.proceduralExterior.add(win);
      }
    }

    // 화물칸 내부 갈비뼈 아치, 화물 롤러 레일, 관형 병력 벤치, 실내등
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb2bac2, metalness: 0.78, roughness: 0.3 });
    for (const rx of [-0.96, 0.96]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 11.4), railMat);
      rail.position.set(rx, 1.37, -0.3);
      this.root.add(rail);
    }
    for (let z = -5.4; z <= 4.8; z += 1.65) {
      const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 0.14), darkGrayMat);
      ribL.position.set(-1.56, 2.75, z);
      const ribR = ribL.clone();
      ribR.position.x = 1.56;
      const ribTop = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.12, 0.14), darkGrayMat);
      ribTop.position.set(0, 4.06, z);
      this.proceduralExterior.add(ribL, ribR, ribTop);
    }
    for (const side of [-1, 1]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 9.6), redSeatMat);
      bench.position.set(side * 1.34, 1.85, -0.4);
      this.root.add(bench);
      for (let bz = -4.5; bz <= 3.8; bz += 2.0) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 6), railMat);
        leg.position.set(side * 1.15, 1.61, bz);
        this.root.add(leg);
      }
    }

    const lightGreen = new THREE.PointLight(0x52ff8a, 1.35, 9);
    lightGreen.position.set(0, 3.88, 1.5);
    const lightWarm = new THREE.PointLight(0xffe0a3, 1.25, 8);
    lightWarm.position.set(0, 3.88, -3.5);
    this.root.add(lightGreen, lightWarm);

    // 2. 전방 조종석 데크 (y=2.35, z=-12.3..-8.6) + 계단 + 다면체 윈드실드 + 레이돔
    for (let s = 0; s < 5; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.52), floorMat);
      step.position.set(0, 1.44 + s * 0.2, -6.45 - s * 0.48);
      this.root.add(step);
    }

    const deckFloor = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.22, 4.2), floorMat);
    deckFloor.position.set(0, 2.24, -10.5);
    const lowerNoseHull = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.72, 6.2, 16), hullMat);
    lowerNoseHull.rotation.x = Math.PI / 2;
    lowerNoseHull.scale.set(1.0, 0.72, 1);
    lowerNoseHull.position.set(0, 2.05, -9.2);
    const deckSideL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 4.2), hullMat);
    deckSideL.position.set(-1.46, 2.9, -10.5);
    const deckSideR = deckSideL.clone();
    deckSideR.position.x = 1.46;
    const deckRoof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.22, 3.6), hullMat);
    deckRoof.position.set(0, 4.35, -9.8);
    this.root.add(deckFloor);
    this.proceduralExterior.add(lowerNoseHull, deckSideL, deckSideR, deckRoof);

    // SATCOM 안테나 & 등쪽 블레이드 안테나
    const satcom = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 10), hullMat);
    satcom.scale.set(0.95, 0.52, 1.35);
    satcom.position.set(0, 4.55, -8.2);
    const bladeAnt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.35), darkGrayMat);
    bladeAnt.position.set(0, 4.78, -3.0);
    this.proceduralExterior.add(satcom, bladeAnt);

    // 조종사 좌석, 4발 스로틀 쿼드런트, 조종간, 계기판, C-130 다면체 유리창 + 프레임
    for (const sx of [-0.55, 0.55]) {
      const seat = createPilotSeatMesh(false);
      seat.position.set(sx, 2.35, -11.35);
      const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 8), darkGrayMat);
      yoke.position.set(sx, 2.68, -11.82);
      const yokeWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 14, Math.PI), darkGrayMat);
      yokeWheel.position.set(sx, 3.02, -11.82);
      this.root.add(seat, yoke, yokeWheel);
    }

    // 4-레버 중앙 스로틀 콘솔
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.55), darkGrayMat);
    pedestal.position.set(0, 2.56, -11.55);
    this.root.add(pedestal);
    for (let lv = 0; lv < 4; lv++) {
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), railMat);
      lever.position.set(-0.075 + lv * 0.05, 2.84, -11.58);
      lever.rotation.x = 0.25;
      this.root.add(lever);
    }

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.56, 0.48),
      new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
    );
    panel.position.set(0, 2.86, -12.15);
    this.root.add(panel);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.96, 0.06), glassMat);
    windshield.position.set(0, 3.72, -12.35);
    windshield.rotation.x = 0.42;
    this.proceduralExterior.add(windshield);
    for (const fx of [-1.28, -0.45, 0, 0.45, 1.28]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.98, 0.09), hullMat);
      mullion.position.set(fx, 3.72, -12.35);
      mullion.rotation.x = 0.42;
      this.proceduralExterior.add(mullion);
    }

    // 유선형 기수 레이돔 (LatheGeometry + 방현 블랙 팁)
    const noseProfile = [
      new THREE.Vector2(0.02, 2.4),
      new THREE.Vector2(0.55, 2.0),
      new THREE.Vector2(1.05, 1.2),
      new THREE.Vector2(1.38, 0.1),
      new THREE.Vector2(1.48, -0.8),
    ];
    const noseCone = new THREE.Mesh(new THREE.LatheGeometry(noseProfile, 22), hullMat);
    noseCone.rotation.x = -Math.PI / 2;
    noseCone.scale.set(1.0, 1.0, 0.88);
    noseCone.position.set(0, 2.26, -12.5);
    noseCone.castShadow = true;

    const radomeTip = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), radomeBlackMat);
    radomeTip.scale.set(0.95, 0.85, 1.55);
    radomeTip.position.set(0, 2.26, -14.2);
    this.proceduralExterior.add(noseCone, radomeTip);

    // 3. 후방 테이퍼 동체 & 테이퍼 캠버 꼬리날개 (+Z)
    const aftCeiling = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.25, 8.8), hullMat);
    aftCeiling.position.set(0, 4.18, 9.6);
    aftCeiling.rotation.x = -0.14;
    const tailBoom = new THREE.Mesh(new THREE.ConeGeometry(1.55, 8.8, 16), hullMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 3.65, 14.0);
    tailBoom.castShadow = true;
    this.proceduralExterior.add(aftCeiling, tailBoom);

    // 도살 필렛 + 11.8m 테이퍼 수직 미익
    const vTail = createSweptTailFinMesh({
      height: 7.7,
      rootChord: 4.9,
      tipChord: 2.3,
      sweepZ: 2.5,
      thicknessRatio: 0.08,
      material: hullMat,
    });
    vTail.position.set(0, 4.1, 9.5);
    this.proceduralExterior.add(vTail);

    this.rudderGroup.position.set(0, 7.8, 14.1);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.2, 1.0), darkGrayMat);
    rudder.position.z = 0.5;
    this.rudderGroup.add(rudder);
    this.proceduralExterior.add(this.rudderGroup);

    // 수평 미익 (좌우 캠버 에어포일)
    for (const side of [-1, 1] as const) {
      const hWing = createAirfoilWingMesh({
        side,
        rootX: 0.3,
        span: 7.8,
        rootChord: 3.1,
        tipChord: 1.55,
        rootZ: 11.2,
        sweepZ: 1.2,
        rootY: 3.9,
        dihedralY: 0.15,
        thicknessRatio: 0.09,
        camber: 0,
        material: hullMat,
      });
      this.proceduralExterior.add(hWing);
    }

    this.elevatorGroup.position.set(0, 3.95, 14.1);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.14, 0.72), darkGrayMat);
    elev.position.z = 0.36;
    this.elevatorGroup.add(elev);
    this.proceduralExterior.add(this.elevatorGroup);

    // 4. 애니메이션 후방 화물 램프 & 상단 도어
    this.rearRampPivot.position.set(0, 1.35, 5.5);
    const rampLen = Math.hypot(6.7, 1.35);
    const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, rampLen), floorMat);
    rampDeck.position.set(0, -0.09, rampLen * 0.5);
    rampDeck.receiveShadow = true;
    this.rearRampPivot.add(rampDeck);
    this.proceduralExterior.add(this.rearRampPivot);

    this.upperAftDoorPivot.position.set(0, 4.1, 11.5);
    const upperDoor = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.18, 5.9), hullMat);
    upperDoor.position.set(0, -0.1, -2.95);
    this.upperAftDoorPivot.add(upperDoor);
    this.proceduralExterior.add(this.upperAftDoorPivot);

    // 5. 40.4m NACA 캠버 테이퍼 고익 + 외부 연료탱크 + T56 터보프롭 4발 + 시미터 6엽 프로펠러
    const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.62, 4.8), hullMat);
    wingCenter.position.set(0, 4.46, -0.8);
    wingCenter.castShadow = true;
    this.proceduralExterior.add(wingCenter);

    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: 1.7,
        span: 18.5,
        rootChord: 4.8,
        tipChord: 2.35,
        rootZ: -3.2,
        sweepZ: 1.35,
        rootY: 4.42,
        dihedralY: 0.45,
        thicknessRatio: 0.13,
        camber: 0.025,
        material: hullMat,
      });
      this.proceduralExterior.add(wing);

      // 외부 보조 연료탱크 (날개 외측 하부)
      const tankPylon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.6, 1.8), darkGrayMat);
      tankPylon.position.set(side * 15.2, 4.25, -0.5);
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 4.4, 8, 14), hullMat);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(side * 15.2, 3.72, -0.6);
      tank.castShadow = true;
      this.proceduralExterior.add(tankPylon, tank);

      const roundel = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), roundelMat);
      roundel.position.set(side * 15.8, 4.82, -0.8);
      roundel.rotation.x = -Math.PI / 2;
      this.proceduralExterior.add(roundel);

      const fuseRoundel = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), roundelMat);
      fuseRoundel.position.set(side * 1.85, 3.0, -3.5);
      fuseRoundel.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.proceduralExterior.add(fuseRoundel);
    }

    addNavLights(this.proceduralExterior, [-20.2, 4.87, -0.8], [20.2, 4.87, -0.8], [0, 11.7, 14.5]);

    this.aileronL.position.set(-15.5, 4.55, 1.3);
    this.aileronR.position.set(15.5, 4.55, 1.3);
    const ailGeo = new THREE.BoxGeometry(6.0, 0.12, 0.72);
    const ailMeshL = new THREE.Mesh(ailGeo, darkGrayMat);
    ailMeshL.position.z = 0.36;
    const ailMeshR = ailMeshL.clone();
    this.aileronL.add(ailMeshL);
    this.aileronR.add(ailMeshR);
    this.proceduralExterior.add(this.aileronL, this.aileronR);

    const engineXs = [-10.8, -5.4, 5.4, 10.8];
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.42, metalness: 0.25 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const spinnerMat = new THREE.MeshStandardMaterial({
      color: 0xc8d2dc,
      metalness: 0.78,
      roughness: 0.22,
    });

    for (const ex of engineXs) {
      // 컨투어 T56 나셀 + 하단 공기흡입구
      const nacBody = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.44, 4.3, 16), hullMat);
      nacBody.rotation.x = Math.PI / 2;
      nacBody.position.set(ex, 4.18, -2.0);
      nacBody.castShadow = true;

      const intakeScoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 1.4), darkGrayMat);
      intakeScoop.position.set(ex, 3.68, -3.15);
      const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.85, 10), darkGrayMat);
      exhaustPipe.rotation.x = Math.PI / 2;
      exhaustPipe.position.set(ex, 4.02, 0.35);
      this.proceduralExterior.add(nacBody, intakeScoop, exhaustPipe);

      const propGroup = new THREE.Group();
      propGroup.position.set(ex, 4.22, -4.35);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 14), spinnerMat);
      spinner.rotation.x = -Math.PI / 2;
      propGroup.add(spinner);

      for (let b = 0; b < 6; b++) {
        const bladeHolder = new THREE.Group();
        bladeHolder.rotation.z = (b / 6) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.85, 0.035), bladeMat);
        blade.position.y = 1.02;
        blade.rotation.y = 0.28;
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.038), tipMat);
        tip.position.y = 1.98;
        tip.rotation.y = 0.28;
        bladeHolder.add(blade, tip);
        propGroup.add(bladeHolder);
      }
      this.proceduralExterior.add(propGroup);
      this.propellers.push(propGroup);
    }

    // 6. 디테일 착륙장치 (올레오 스트럿 + 둥근 타이어 + 휠 허브)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xbac4ce, metalness: 0.78, roughness: 0.28 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.12 });

    const addGearWheel = (x: number, r: number, w: number, z: number) => {
      const wheel = createDetailedWheel(r, w, tireMat, hubMat);
      wheel.position.set(x, r, z);
      const upperStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10), hubMat);
      upperStrut.position.set(x, r + 0.9, z);
      const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.55, 10), chromeMat);
      oleo.position.set(x, r + 0.35, z);
      this.gearGroup.add(wheel, upperStrut, oleo);
    };
    addGearWheel(-0.28, 0.42, 0.26, -10.3);
    addGearWheel(0.28, 0.42, 0.26, -10.3);
    for (const mx of [-2.05, 2.05]) {
      addGearWheel(mx, 0.68, 0.42, -1.0);
      addGearWheel(mx, 0.68, 0.42, 0.7);
    }

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb('c130.glb', (gltf) => {
      const glassMat = createGlbCanopyGlassMaterial();
      const propsUnsorted: THREE.Object3D[] = [];

      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = obj.name !== 'Glass';
          obj.receiveShadow = true;
          if (obj.name === 'Glass') {
            obj.material = glassMat;
          }
        }
        if (obj.name === 'GearGroup') this.glbGearGroup = obj;
        else if (obj.name === 'GearDoors') this.glbGearDoors = obj;
        else if (obj.name === 'CargoRampLower') this.glbRampLower = obj;
        else if (obj.name === 'CargoRampUpper') this.glbRampUpper = obj;
        else if (obj.name === 'Rudder') this.glbRudder = obj;
        else if (obj.name === 'Elevator') this.glbElevator = obj;
        else if (obj.name === 'AileronL') this.glbAileronL = obj;
        else if (obj.name === 'AileronR') this.glbAileronR = obj;
        else if (/^Prop[1-4]$/.test(obj.name)) propsUnsorted.push(obj);
      });

      propsUnsorted.sort((a, b) => a.name.localeCompare(b.name));
      this.glbProps.push(...propsUnsorted);

      addGlbWingtipNavLights(gltf.scene);
      this.glbLoaded = true;
      this.proceduralExterior.visible = false;
      this.gearGroup.visible = false;
      this.root.add(gltf.scene);

      this.setGearDeployed(this.gearAmount);
      this.setBayOpen(this.bayAmount);
    });
  }

  public override setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    if (this.glbLoaded) {
      this.gearGroup.visible = false;
      const showGear = this.gearAmount > 0.12;
      const retractY = (1 - this.gearAmount) * 1.15;
      if (this.glbGearGroup) {
        this.glbGearGroup.visible = showGear;
        this.glbGearGroup.position.y = retractY;
      }
      if (this.glbGearDoors) {
        this.glbGearDoors.visible = showGear;
      }
      return;
    }
    super.setGearDeployed(amount);
  }

  public setBayOpen(amount: number): void {
    this.bayAmount = THREE.MathUtils.clamp(amount, 0, 1);
    const openAngle = Math.atan2(1.35, 6.7);
    const closedAngle = -0.22;
    this.rearRampPivot.rotation.x = THREE.MathUtils.lerp(closedAngle, openAngle, this.bayAmount);
    this.upperAftDoorPivot.rotation.x = THREE.MathUtils.lerp(0.22, -0.35, this.bayAmount);
    if (this.glbRampLower) {
      this.glbRampLower.rotation.x = this.bayAmount * 0.66;
    }
    if (this.glbRampUpper) {
      this.glbRampUpper.rotation.x = this.bayAmount * 0.44;
    }
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    const spinSpeed = 8 + throttle * 38;
    const props = this.glbLoaded ? this.glbProps : this.propellers;
    for (let i = 0; i < props.length; i++) {
      props[i].rotation.z += spinSpeed * dt * (i % 2 === 0 ? 1 : -1);
    }
  }

  public setControlSurfaces(pitch: number, roll: number, yaw: number): void {
    if (this.glbLoaded) {
      if (this.glbElevator) this.glbElevator.rotation.x = pitch * 0.32;
      if (this.glbAileronL) this.glbAileronL.rotation.x = -roll * 0.35;
      if (this.glbAileronR) this.glbAileronR.rotation.x = roll * 0.35;
      if (this.glbRudder) this.glbRudder.rotation.y = yaw * 0.35;
      return;
    }
    this.elevatorGroup.rotation.x = pitch * 0.35;
    this.aileronL.rotation.x = -roll * 0.35;
    this.aileronR.rotation.x = roll * 0.35;
    this.rudderGroup.rotation.y = yaw * 0.35;
  }
}
