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

// 주륜 접지점(z=-5.45m) 기준 미륜(+5.986m, 높이 +1.45m)까지 자연스런 테일드래거 접지각 (7.28도)
const TAILDRAGGER_GROUND_PITCH_RAD = 0.1271;

export class B17Assembly extends BaseAircraftAssembly {
  private readonly proceduralExterior = new THREE.Group();
  private readonly glbTiltPivot = new THREE.Group();
  private readonly bayDoorL = new THREE.Group();
  private readonly bayDoorR = new THREE.Group();
  private readonly ladderGroup = new THREE.Group();
  private readonly propellers: THREE.Group[] = [];
  private readonly aileronL = new THREE.Group();
  private readonly aileronR = new THREE.Group();
  private readonly elevatorGroup = new THREE.Group();
  private readonly rudderGroup = new THREE.Group();

  private glbLoaded = false;
  private glbGearGroup: THREE.Object3D | null = null;
  private glbProps: Array<THREE.Object3D | null> = [null, null, null, null];
  private glbRudder: THREE.Object3D | null = null;
  private glbElevator: THREE.Object3D | null = null;
  private glbAileronL: THREE.Object3D | null = null;
  private glbAileronR: THREE.Object3D | null = null;
  private groundTiltAnim = TAILDRAGGER_GROUND_PITCH_RAD;

  constructor() {
    super(AIRCRAFT_SPECS.b17);
    this.glbTiltPivot.position.set(0, 0, -5.45);
    this.glbTiltPivot.rotation.x = TAILDRAGGER_GROUND_PITCH_RAD;
    this.root.add(this.proceduralExterior, this.glbTiltPivot, this.ladderGroup);

    const skin = createAircraftSkinTextures({
      baseHex: '#b4bec8',
      panelDelta: 11,
      seamAlpha: 0.42,
      weathering: 0.35,
      repeatX: 4,
      repeatY: 3,
    });
    const alloyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.025,
      roughness: 0.36,
      metalness: 0.62,
    });
    const olivePanelMat = new THREE.MeshStandardMaterial({
      color: 0x4b5643,
      roughness: 0.56,
      metalness: 0.25,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x262b30,
      roughness: 0.48,
      metalness: 0.52,
    });
    const interiorMat = new THREE.MeshStandardMaterial({
      color: 0x3b443e,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x2c3235,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xa4daf2,
      transparent: true,
      opacity: 0.34,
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

    // 1. 22.66m 은백색 하늘의 요새 동체 & 플렉시글라스 폭격수실 + Bendix 턱 포탑
    const fuseProfile = [
      new THREE.Vector2(0.02, -10.8),
      new THREE.Vector2(0.68, -10.2),
      new THREE.Vector2(1.08, -8.5),
      new THREE.Vector2(1.16, -6.2),
      new THREE.Vector2(1.18, 1.8),
      new THREE.Vector2(0.9, 6.2),
      new THREE.Vector2(0.55, 9.6),
      new THREE.Vector2(0.05, 11.3),
    ];
    const fuselage = new THREE.Mesh(new THREE.LatheGeometry(fuseProfile, 24), alloyMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.scale.set(0.95, 1.0, 1.12);
    fuselage.position.set(0, 3.13, 0);
    fuselage.castShadow = true;
    this.proceduralExterior.add(fuselage);

    const glassNose = new THREE.Mesh(new THREE.SphereGeometry(0.76, 14, 10), glassMat);
    glassNose.scale.set(0.9, 0.9, 1.55);
    glassNose.position.set(0, 3.05, -10.2);

    const cockpitDome = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 2.2), glassMat);
    cockpitDome.position.set(0, 4.12, -7.2);
    const chinTurret = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), darkMetalMat);
    chinTurret.position.set(0, 1.95, -9.9);
    const dorsalTurret = new THREE.Mesh(
      new THREE.SphereGeometry(0.47, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      glassMat
    );
    dorsalTurret.position.set(0, 4.48, -6.02);
    const ballTurret = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), darkMetalMat);
    ballTurret.position.set(0, 1.65, -0.16);
    this.proceduralExterior.add(glassNose, cockpitDome, chinTurret, dorsalTurret, ballTurret);

    // 반사 방지 올리브 안티글레어 패치 & 실내 바닥/조종석
    const antiGlare = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 2.1), olivePanelMat);
    antiGlare.position.set(0, 3.92, -8.8);
    const catwalk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 10.5), floorMat);
    catwalk.position.set(0, 2.12, -3.1);
    const pilotSeat = createPilotSeatMesh(false);
    pilotSeat.position.set(-0.38, 3.1, -6.9);
    const copilotSeat = createPilotSeatMesh(false);
    copilotSeat.position.set(0.38, 3.1, -6.9);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.45, 0.3),
      new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
    );
    panel.position.set(0, 3.6, -7.65);
    const cabinLight = new THREE.PointLight(0x88f5b8, 1.2, 8);
    cabinLight.position.set(0, 3.8, -5.5);
    this.proceduralExterior.add(antiGlare, catwalk, pilotSeat, copilotSeat, panel);
    this.root.add(cabinLight);

    // 2. 하부 폭탄창 도어 + 후방 승무원 도어 탑승 사다리
    this.bayDoorL.position.set(-0.78, 1.85, -2.5);
    const bdL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 3.4), alloyMat);
    bdL.position.x = 0.38;
    this.bayDoorL.add(bdL);
    this.bayDoorR.position.set(0.78, 1.85, -2.5);
    const bdR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 3.4), alloyMat);
    bdR.position.x = -0.38;
    this.bayDoorR.add(bdR);
    this.proceduralExterior.add(this.bayDoorL, this.bayDoorR);

    const ladderYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const lLen = Math.hypot(2.4, 1.55);
    const lRamp = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.09, lLen), interiorMat);
    lRamp.position.set(-1.1, 0.78, 3.9);
    lRamp.rotation.x = Math.atan2(1.55, 2.4);
    const lRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, lLen), ladderYellow);
    lRail.position.set(-1.48, 1.12, 3.9);
    lRail.rotation.x = Math.atan2(1.55, 2.4);
    this.ladderGroup.add(lRamp, lRail);

    // 3. 31.62m 4발 중폭격기 대스팬 주익 + 보조익
    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: 1.0,
        span: 14.8,
        rootChord: 5.8,
        tipChord: 2.35,
        rootZ: -6.4,
        sweepZ: 1.65,
        rootY: 2.52,
        dihedralY: 0.85,
        thicknessRatio: 0.13,
        camber: 0.025,
        material: alloyMat,
      });
      this.proceduralExterior.add(wing);

      const roundel = new THREE.Mesh(new THREE.CircleGeometry(1.15, 20), roundelMat);
      roundel.rotation.x = -Math.PI / 2;
      roundel.position.set(side * 10.6, 3.42, -2.4);
      this.proceduralExterior.add(roundel);
    }

    addNavLights(this.proceduralExterior, [-15.76, 3.7, -3.28], [15.76, 3.7, -3.28], [0, 7.83, 7.99]);

    this.aileronL.position.set(-11.76, 3.38, -1.96);
    this.aileronR.position.set(11.76, 3.38, -1.96);
    const ailGeo = new THREE.BoxGeometry(5.2, 0.1, 0.55);
    const ailMesh = new THREE.Mesh(ailGeo, darkMetalMat);
    ailMesh.position.z = 0.28;
    this.aileronL.add(ailMesh);
    this.aileronR.add(ailMesh.clone());
    this.proceduralExterior.add(this.aileronL, this.aileronR);

    // 4. 4발 Wright R-1820 Cyclone 성형 엔진 & 3엽 프로펠러
    const propMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.4 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.24 });

    const engPositions: Array<[number, number, number]> = [
      [-6.505, 2.946, -7.839],
      [-3.021, 2.545, -8.42],
      [3.021, 2.545, -8.42],
      [6.505, 2.946, -7.839],
    ];
    for (const [ex, ey, ez] of engPositions) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.58, 3.85, 18), alloyMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(ex, ey, ez + 2.0);
      nac.castShadow = true;
      const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.075, 10, 20), olivePanelMat);
      cowl.position.set(ex, ey, ez + 0.15);
      this.proceduralExterior.add(nac, cowl);

      const propGroup = new THREE.Group();
      propGroup.position.set(ex, ey, ez);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 12), hubMat);
      spinner.rotation.x = -Math.PI / 2;
      propGroup.add(spinner);

      for (let b = 0; b < 3; b++) {
        const holder = new THREE.Group();
        holder.rotation.z = (b / 3) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.48, 0.035), propMat);
        blade.position.y = 0.84;
        blade.rotation.y = 0.25;
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.038), tipMat);
        tip.position.y = 1.62;
        tip.rotation.y = 0.25;
        holder.add(blade, tip);
        propGroup.add(holder);
      }
      this.proceduralExterior.add(propGroup);
      this.propellers.push(propGroup);
    }

    // 5. 대형 도살 핀(Dorsal Fin) 포함 수직 꼬리날개 & 수평 미익
    const vTail = createSweptTailFinMesh({
      height: 4.35,
      rootChord: 4.4,
      tipChord: 1.55,
      sweepZ: 2.2,
      thicknessRatio: 0.09,
      material: alloyMat,
    });
    vTail.position.set(0, 3.48, 5.4);
    this.proceduralExterior.add(vTail);

    this.rudderGroup.position.set(0, 5.4, 8.79);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.55, 0.95), alloyMat);
    rudder.position.z = 0.48;
    this.rudderGroup.add(rudder);
    this.proceduralExterior.add(this.rudderGroup);

    for (const side of [-1, 1] as const) {
      const hWing = createAirfoilWingMesh({
        side,
        rootX: 0.25,
        span: 5.35,
        rootChord: 2.65,
        tipChord: 1.2,
        rootZ: 6.2,
        sweepZ: 0.9,
        rootY: 3.48,
        dihedralY: 0.08,
        thicknessRatio: 0.08,
        camber: 0,
        material: alloyMat,
      });
      this.proceduralExterior.add(hWing);
    }

    this.elevatorGroup.position.set(0, 3.49, 8.0);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.1, 0.72), alloyMat);
    elev.position.z = 0.35;
    this.elevatorGroup.add(elev);
    this.proceduralExterior.add(this.elevatorGroup);

    // 6. 테일드래거 메인/후방 랜딩기어
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.88 });
    for (const mx of [-3.15, 3.15]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.85, 10), hubMat);
      strut.position.set(mx, 1.4, -5.45);
      const wheel = createDetailedWheel(0.72, 0.42, tireMat, hubMat);
      wheel.position.set(mx, 0.72, -5.45);
      this.gearGroup.add(strut, wheel);
    }
    const tailStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8), hubMat);
    tailStrut.position.set(0, 1.9, 5.98);
    const tailWheel = createDetailedWheel(0.28, 0.18, tireMat, hubMat);
    tailWheel.position.set(0, 1.45, 5.98);
    this.gearGroup.add(tailStrut, tailWheel);

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb('b17.glb', (gltf) => {
      const glassMat = createGlbCanopyGlassMaterial();

      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isGlass = obj.name === 'Glass';
          obj.castShadow = !isGlass;
          obj.receiveShadow = true;
          if (isGlass) {
            obj.material = glassMat;
          }
        }
        if (obj.name === 'GearGroup') this.glbGearGroup = obj;
        else if (obj.name === 'Prop1') this.glbProps[0] = obj;
        else if (obj.name === 'Prop2') this.glbProps[1] = obj;
        else if (obj.name === 'Prop3') this.glbProps[2] = obj;
        else if (obj.name === 'Prop4') this.glbProps[3] = obj;
        else if (obj.name === 'Rudder') this.glbRudder = obj;
        else if (obj.name === 'Elevator') this.glbElevator = obj;
        else if (obj.name === 'AileronL') this.glbAileronL = obj;
        else if (obj.name === 'AileronR') this.glbAileronR = obj;
      });

      addGlbWingtipNavLights(gltf.scene);
      gltf.scene.position.set(0, 0, 5.45);
      this.glbTiltPivot.rotation.x = this.groundTiltAnim;
      this.glbTiltPivot.add(gltf.scene);
      // 1인칭 조종석 시점이 지상 테일드래거 피치 각도(+0.1271 rad)와 함께 회전·상승하도록 동기화
      this.cockpitEyeAnchor.position.set(-0.36, 4.08, -1.95);
      this.glbTiltPivot.add(this.cockpitEyeAnchor);
      this.glbLoaded = true;
      this.hasSolidClosedBayGlb = true;
      this.reparentHardpointsTo(this.glbTiltPivot, 5.45);
      this.proceduralExterior.visible = false;
      this.gearGroup.visible = false;

      this.setGearDeployed(this.gearAmount);
      this.setBayOpen(this.bayAmount);
    });
  }

  private updateLadderVisibility(): void {
    this.ladderGroup.visible = this.bayAmount > 0.35 && this.gearAmount > 0.5;
  }

  public override setGroundStance(onGround: boolean, speedMps: number, dt: number): void {
    const target = onGround
      ? THREE.MathUtils.clamp(1 - (speedMps - 16) / 26, 0, 1) * TAILDRAGGER_GROUND_PITCH_RAD
      : 0;
    this.groundTiltAnim = THREE.MathUtils.lerp(
      this.groundTiltAnim,
      target,
      Math.min(1, Math.max(0.02, dt * 6))
    );
    if (this.glbLoaded) {
      this.glbTiltPivot.rotation.x = this.groundTiltAnim;
    }
  }

  public override setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.updateLadderVisibility();
    if (this.glbLoaded) {
      this.gearGroup.visible = false;
      const showGear = this.gearAmount > 0.12;
      const retractY = (1 - this.gearAmount) * 1.45;
      if (this.glbGearGroup) {
        this.glbGearGroup.visible = showGear;
        this.glbGearGroup.position.y = retractY;
      }
      return;
    }
    super.setGearDeployed(amount);
  }

  public setBayOpen(amount: number): void {
    this.bayAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.bayDoorL.rotation.z = -this.bayAmount * 1.42;
    this.bayDoorR.rotation.z = this.bayAmount * 1.42;
    this.updateLadderVisibility();
    this.ladderGroup.scale.y = Math.max(0.05, this.bayAmount);
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    const spinSpeed = 7 + throttle * 38;
    if (this.glbLoaded) {
      for (let i = 0; i < this.glbProps.length; i++) {
        const p = this.glbProps[i];
        if (p) p.rotation.z += spinSpeed * dt * (i % 2 === 0 ? 1 : -1);
      }
      return;
    }
    for (let i = 0; i < this.propellers.length; i++) {
      this.propellers[i].rotation.z += spinSpeed * dt * (i % 2 === 0 ? 1 : -1);
    }
  }

  public setControlSurfaces(pitch: number, roll: number, yaw: number): void {
    if (this.glbLoaded) {
      if (this.glbElevator) this.glbElevator.rotation.x = pitch * 0.32;
      if (this.glbAileronL) this.glbAileronL.rotation.x = -roll * 0.32;
      if (this.glbAileronR) this.glbAileronR.rotation.x = roll * 0.32;
      if (this.glbRudder) this.glbRudder.rotation.y = yaw * 0.34;
      return;
    }
    this.elevatorGroup.rotation.x = pitch * 0.32;
    this.aileronL.rotation.x = -roll * 0.32;
    this.aileronR.rotation.x = roll * 0.32;
    this.rudderGroup.rotation.y = yaw * 0.34;
  }
}
