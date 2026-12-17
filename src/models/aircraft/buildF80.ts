import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../../data/aircraftSpecs';
import {
  createAircraftSkinTextures,
  createCockpitPanelTexture,
  createMetalGrateTexture,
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
  createJetExhaustPlume,
  createPilotSeatMesh,
  createSweptTailFinMesh,
  updateJetExhaustPlume,
  type JetExhaustPlume,
} from './aeroGeometry';

export class F80Assembly extends BaseAircraftAssembly {
  private readonly proceduralExterior = new THREE.Group();
  private readonly canopyGroup = new THREE.Group();
  private readonly boardingLadderGroup = new THREE.Group();
  private readonly elevatorGroup = new THREE.Group();
  private readonly rudderGroup = new THREE.Group();
  private readonly exhaustPlume: JetExhaustPlume;

  private glbLoaded = false;
  private glbGearGroup: THREE.Object3D | null = null;
  private glbGearDoors: THREE.Object3D | null = null;
  private glbCanopy: THREE.Object3D | null = null;
  private glbCanopyGlass: THREE.Object3D | null = null;
  private glbRudder: THREE.Object3D | null = null;
  private glbElevatorL: THREE.Object3D | null = null;
  private glbElevatorR: THREE.Object3D | null = null;
  private glbAileronL: THREE.Object3D | null = null;
  private glbAileronR: THREE.Object3D | null = null;
  private glbExhaustPlume: JetExhaustPlume | null = null;
  private pulsePhase = 0;

  constructor() {
    super(AIRCRAFT_SPECS.f80);
    this.root.add(this.proceduralExterior);

    const aluSkin = createAircraftSkinTextures({
      baseHex: '#f9f8f2',
      panelDelta: 10,
      seamAlpha: 0.42,
      weathering: 0.25,
      repeatX: 4,
      repeatY: 3,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      map: aluSkin.map,
      bumpMap: aluSkin.bumpMap,
      bumpScale: 0.02,
      metalness: 0.13,
      roughness: 0.48,
    });
    const noseRedMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      metalness: 0.35,
      roughness: 0.36,
    });
    const yellowBandMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.4,
      metalness: 0.15,
    });
    const blackStripeMat = new THREE.MeshStandardMaterial({
      color: 0x16191e,
      roughness: 0.65,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x242a31,
      metalness: 0.68,
      roughness: 0.42,
    });
    const interiorMat = new THREE.MeshStandardMaterial({
      color: 0x2f3b32,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x99d6f2,
      transparent: true,
      opacity: 0.32,
      roughness: 0.05,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
    });
    const roundelMat = new THREE.MeshBasicMaterial({
      map: createRokafRoundelTexture(),
      transparent: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: createMetalGrateTexture(),
      roughness: 0.65,
      metalness: 0.58,
      side: THREE.DoubleSide,
    });

    // 1. 유선형 은빛 알루미늄 동체 (10.49m, LatheGeometry) + 붉은 6·25 참전 기수
    const noseConePts = [
      new THREE.Vector2(0.015, -5.25),
      new THREE.Vector2(0.18, -5.05),
      new THREE.Vector2(0.36, -4.68),
      new THREE.Vector2(0.49, -4.18),
    ];
    const redNose = new THREE.Mesh(new THREE.LatheGeometry(noseConePts, 24), noseRedMat);
    redNose.rotation.x = Math.PI / 2;
    redNose.scale.set(0.95, 1.0, 1.06);
    redNose.position.set(0, 1.30, 0);
    redNose.castShadow = true;

    const fusePts = [
      new THREE.Vector2(0.49, -4.18),
      new THREE.Vector2(0.58, -3.25),
      new THREE.Vector2(0.62, -2.10),
      new THREE.Vector2(0.63, -0.45),
      new THREE.Vector2(0.57, 1.45),
      new THREE.Vector2(0.47, 3.15),
      new THREE.Vector2(0.39, 4.35),
      new THREE.Vector2(0.33, 5.24),
    ];
    const mainFuselage = new THREE.Mesh(new THREE.LatheGeometry(fusePts, 24), metalMat);
    mainFuselage.rotation.x = Math.PI / 2;
    mainFuselage.scale.set(0.95, 1.0, 1.08);
    mainFuselage.position.set(0, 1.30, 0);
    mainFuselage.castShadow = true;
    mainFuselage.receiveShadow = true;

    // 기수 검은색 방현 도색(조종석 전방) & 황색 식별 띠
    const antiGlare = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 1.45), blackStripeMat);
    antiGlare.position.set(0, 1.91, -3.72);
    antiGlare.rotation.x = 0.14;

    const idBandF = new THREE.Mesh(
      new THREE.CylinderGeometry(0.50, 0.51, 0.34, 20),
      yellowBandMat
    );
    idBandF.rotation.x = Math.PI / 2;
    idBandF.scale.set(0.96, 1.0, 1.09);
    idBandF.position.set(0, 1.30, 3.05);

    this.proceduralExterior.add(redNose, mainFuselage, antiGlare, idBandF);

    // 기수 좌우 6정 12.7mm(.50구경 M3) 기관총구
    for (const side of [-1, 1] as const) {
      for (let g = 0; g < 3; g++) {
        const gun = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.025, 0.36, 8),
          darkMetalMat
        );
        gun.rotation.x = Math.PI / 2;
        gun.position.set(side * (0.14 + g * 0.085), 1.36 - g * 0.075, -4.78 + g * 0.08);
        this.proceduralExterior.add(gun);
      }
    }

    // 2. 좌우 Flush 제트 공기흡입구 (경계층 분리판 & 유선형 후방 페어링)
    for (const side of [-1, 1] as const) {
      const intakeShell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.29, 1.75, 16),
        metalMat
      );
      intakeShell.rotation.x = Math.PI / 2;
      intakeShell.scale.set(0.75, 1.0, 1.15);
      intakeShell.position.set(side * 0.63, 1.24, -1.45);
      intakeShell.castShadow = true;

      const intakeTaper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.34, 1.35, 16),
        metalMat
      );
      intakeTaper.rotation.x = Math.PI / 2;
      intakeTaper.scale.set(0.75, 1.0, 1.15);
      intakeTaper.position.set(side * 0.59, 1.24, 0.08);
      intakeTaper.castShadow = true;

      const intakeHole = new THREE.Mesh(
        new THREE.CircleGeometry(0.24, 12),
        new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.9 })
      );
      intakeHole.rotation.y = Math.PI;
      intakeHole.scale.set(0.78, 1.15, 1.0);
      intakeHole.position.set(side * 0.63, 1.24, -2.33);

      const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.32), darkMetalMat);
      splitter.position.set(side * 0.56, 1.24, -2.34);

      this.proceduralExterior.add(intakeShell, intakeTaper, intakeHole, splitter);
    }

    // 3. 조종석 (사출좌석 · 계기판 · K-14 조준기 · 경사 방풍창 & 개폐식 버블 캐노피)
    const tubFloor = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 1.4), interiorMat);
    tubFloor.position.set(0, 1.05, -2.28);

    const seat = createPilotSeatMesh(true);
    seat.scale.setScalar(0.82);
    seat.position.set(0, 1.06, -2.18);

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.34, 0.24),
      new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
    );
    panel.position.set(0, 1.46, -2.84);

    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.38, 8), darkMetalMat);
    stick.position.set(0, 1.24, -2.55);
    stick.rotation.x = 0.14;

    const sightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.02), glassMat);
    sightGlass.position.set(0, 1.72, -2.78);
    sightGlass.rotation.x = 0.55;

    const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.05), glassMat);
    windscreen.position.set(0, 1.92, -2.92);
    windscreen.rotation.x = 0.62;

    const frontBow = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 0.08), darkMetalMat);
    frontBow.position.set(0, 2.08, -2.75);

    this.proceduralExterior.add(tubFloor, seat, panel, stick, sightGlass, windscreen, frontBow);

    // 개폐식 물방울 버블 캐노피 (후방 힌지 z=-1.45, y=1.68 기준 위로 회전 개방)
    this.canopyGroup.position.set(0, 1.68, -1.45);
    const bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      glassMat
    );
    bubble.scale.set(0.68, 0.92, 1.58);
    bubble.position.set(0, 0.04, -0.68);

    const canopyFrame = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.028, 6, 16, Math.PI),
      darkMetalMat
    );
    canopyFrame.position.set(0, 0.06, -1.25);

    const aftRim = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.14), metalMat);
    aftRim.position.set(0, 0.04, -0.02);

    this.canopyGroup.add(bubble, canopyFrame, aftRim);
    this.proceduralExterior.add(this.canopyGroup);

    // 좌측 탑승 사다리 (지상 정지/기어 전개 시 표시)
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
    const lLen = Math.hypot(1.3, 1.04);
    const lStair = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, lLen), grateMat);
    lStair.position.set(-1.12, 0.52, -1.85);
    lStair.rotation.x = Math.atan2(1.04, 1.3);
    const lRailL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, lLen, 6), ladderMat);
    lRailL.rotation.x = Math.PI / 2 - Math.atan2(1.04, 1.3);
    lRailL.position.set(-1.38, 0.72, -1.85);
    this.boardingLadderGroup.add(lStair, lRailL);
    this.root.add(this.boardingLadderGroup);

    // 4. 직선 테이퍼 저익 (11.81m) + 미사와 빨간 윙팁 연료탱크 + 식별 띠 & 라운델
    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: 0.56,
        span: 4.92,
        rootChord: 2.38,
        tipChord: 1.22,
        rootZ: -0.95,
        sweepZ: 0.35,
        rootY: 0.92,
        dihedralY: 0.32,
        thicknessRatio: 0.13,
        camber: 0.022,
        material: metalMat,
      });
      this.proceduralExterior.add(wing);

      // 윙팁 연료 탱크 (은빛 본체 + 붉은 전후 팁)
      const tipBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 2.25, 16), metalMat);
      tipBody.rotation.x = Math.PI / 2;
      tipBody.position.set(side * 5.72, 1.22, 0.05);
      tipBody.castShadow = true;

      const tipNose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.62, 14), noseRedMat);
      tipNose.rotation.x = -Math.PI / 2;
      tipNose.position.set(side * 5.72, 1.22, -1.38);

      const tipTail = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.55, 14), noseRedMat);
      tipTail.rotation.x = Math.PI / 2;
      tipTail.position.set(side * 5.72, 1.22, 1.44);

      const wingRoundel = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.58), roundelMat);
      wingRoundel.position.set(side * 3.25, 1.24, 0.18);
      wingRoundel.rotation.x = -Math.PI / 2;

      const fuseRoundel = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.46), roundelMat);
      fuseRoundel.position.set(side * 0.56, 1.32, 1.65);
      fuseRoundel.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;

      this.proceduralExterior.add(tipBody, tipNose, tipTail, wingRoundel, fuseRoundel);
    }

    addNavLights(this.proceduralExterior, [-5.90, 1.24, 0.05], [5.90, 1.24, 0.05], [0, 3.43, 4.95]);

    // 5. 단발 J33 터보제트 배기구 & 글로우
    const tailPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.30, 0.65, 18),
      darkMetalMat
    );
    tailPipe.rotation.x = Math.PI / 2;
    tailPipe.position.set(0, 1.30, 5.15);

    this.exhaustPlume = createJetExhaustPlume({
      radius: 0.27,
      length: 1.9,
      hasAfterburner: false,
    });
    this.exhaustPlume.group.position.set(0, 1.30, 5.40);
    this.proceduralExterior.add(tailPipe, this.exhaustPlume.group);

    // 6. 3.43m 수직 꼬리날개 + 가동 러더 & 수평 미익 + 가동 엘리베이터
    const vTail = createSweptTailFinMesh({
      height: 1.71,
      rootChord: 2.15,
      tipChord: 0.92,
      sweepZ: 0.85,
      thicknessRatio: 0.09,
      material: metalMat,
    });
    vTail.position.set(0, 1.72, 2.85);
    this.proceduralExterior.add(vTail);

    this.rudderGroup.position.set(0, 2.58, 4.75);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 0.45), noseRedMat);
    rudder.position.z = 0.22;
    this.rudderGroup.add(rudder);
    this.proceduralExterior.add(this.rudderGroup);

    for (const side of [-1, 1] as const) {
      const hStab = createAirfoilWingMesh({
        side,
        rootX: 0.25,
        span: 1.85,
        rootChord: 1.18,
        tipChord: 0.56,
        rootZ: 3.45,
        sweepZ: 0.35,
        rootY: 1.56,
        dihedralY: 0.02,
        thicknessRatio: 0.09,
        camber: 0,
        material: metalMat,
      });
      this.proceduralExterior.add(hStab);
    }

    this.elevatorGroup.position.set(0, 1.56, 4.65);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.08, 0.38), darkMetalMat);
    elev.position.z = 0.19;
    this.elevatorGroup.add(elev);
    this.proceduralExterior.add(this.elevatorGroup);

    // 7. 3점식 상세 랜딩기어 (지상 바퀴 바닥 y = 0.00)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.24 });

    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.65, 10), hubMat);
    noseStrut.position.set(0, 0.55, -3.45);
    const noseWheel = createDetailedWheel(0.23, 0.14, tireMat, hubMat);
    noseWheel.position.set(0, 0.23, -3.45);
    this.gearGroup.add(noseStrut, noseWheel);

    for (const side of [-1, 1] as const) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.72, 10), hubMat);
      strut.position.set(side * 1.45, 0.62, 0.52);
      const wheel = createDetailedWheel(0.31, 0.18, tireMat, hubMat);
      wheel.position.set(side * 1.45, 0.31, 0.52);
      this.gearGroup.add(strut, wheel);
    }

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb('f80.glb', (gltf) => {
      const glassMat = createGlbCanopyGlassMaterial();

      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isGlass = obj.name === 'Glass' || obj.name === 'CanopyGlass';
          obj.castShadow = !isGlass;
          obj.receiveShadow = true;
          if (isGlass) {
            obj.material = glassMat;
          }
        }
        if (obj.name === 'GearGroup') this.glbGearGroup = obj;
        else if (obj.name === 'GearDoors') this.glbGearDoors = obj;
        else if (obj.name === 'Canopy') this.glbCanopy = obj;
        else if (obj.name === 'CanopyGlass') this.glbCanopyGlass = obj;
        else if (obj.name === 'Rudder') this.glbRudder = obj;
        else if (obj.name === 'ElevatorL') this.glbElevatorL = obj;
        else if (obj.name === 'ElevatorR') this.glbElevatorR = obj;
        else if (obj.name === 'AileronL') this.glbAileronL = obj;
        else if (obj.name === 'AileronR') this.glbAileronR = obj;
      });

      this.glbExhaustPlume = createJetExhaustPlume({
        radius: 0.27,
        length: 1.9,
        hasAfterburner: false,
      });
      this.glbExhaustPlume.group.position.set(0, 1.83, 5.40);
      gltf.scene.add(this.glbExhaustPlume.group);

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
    this.boardingLadderGroup.visible = this.gearAmount > 0.5;
    if (this.glbLoaded) {
      this.gearGroup.visible = false;
      const showGear = this.gearAmount > 0.12;
      const retractY = (1 - this.gearAmount) * 0.95;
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
    this.canopyGroup.rotation.x = 0.65 * this.bayAmount;
    const slideZ = this.bayAmount * 0.85;
    if (this.glbCanopy) this.glbCanopy.position.z = slideZ;
    if (this.glbCanopyGlass) this.glbCanopyGlass.position.z = slideZ;
  }

  public setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    this.pulsePhase += dt * 34;
    const target = this.glbLoaded && this.glbExhaustPlume ? this.glbExhaustPlume : this.exhaustPlume;
    updateJetExhaustPlume(target, throttle, false, this.pulsePhase);
  }

  public setControlSurfaces(pitch: number, roll: number, yaw: number): void {
    if (this.glbLoaded) {
      if (this.glbRudder) this.glbRudder.rotation.y = yaw * 0.38;
      if (this.glbElevatorL) this.glbElevatorL.rotation.x = pitch * 0.35;
      if (this.glbElevatorR) this.glbElevatorR.rotation.x = pitch * 0.35;
      if (this.glbAileronL) this.glbAileronL.rotation.x = -roll * 0.35;
      if (this.glbAileronR) this.glbAileronR.rotation.x = roll * 0.35;
      return;
    }
    this.elevatorGroup.rotation.x = pitch * 0.35;
    this.elevatorGroup.rotation.z = roll * 0.22;
    this.rudderGroup.rotation.y = yaw * 0.38;
  }
}
