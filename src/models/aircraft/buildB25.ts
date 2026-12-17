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

export class B25Assembly extends BaseAircraftAssembly {
  private readonly proceduralExterior = new THREE.Group();
  private readonly bayDoorL = new THREE.Group();
  private readonly bayDoorR = new THREE.Group();
  private readonly ladderGroup = new THREE.Group();
  private readonly propellers: THREE.Group[] = [];
  private readonly aileronL = new THREE.Group();
  private readonly aileronR = new THREE.Group();
  private readonly elevatorGroup = new THREE.Group();
  private readonly rudderL = new THREE.Group();
  private readonly rudderR = new THREE.Group();

  private glbLoaded = false;
  private glbGearGroup: THREE.Object3D | null = null;
  private glbGearDoors: THREE.Object3D | null = null;
  private glbBombDoorL: THREE.Object3D | null = null;
  private glbBombDoorR: THREE.Object3D | null = null;
  private glbPropL: THREE.Object3D | null = null;
  private glbPropR: THREE.Object3D | null = null;
  private glbRudderL: THREE.Object3D | null = null;
  private glbRudderR: THREE.Object3D | null = null;
  private glbElevator: THREE.Object3D | null = null;
  private glbAileronL: THREE.Object3D | null = null;
  private glbAileronR: THREE.Object3D | null = null;

  constructor() {
    super(AIRCRAFT_SPECS.b25);
    this.root.add(this.proceduralExterior, this.ladderGroup);

    const skin = createAircraftSkinTextures({
      baseHex: '#59614b',
      panelDelta: 10,
      seamAlpha: 0.35,
      weathering: 0.42,
      repeatX: 3,
      repeatY: 2,
    });
    const oliveMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.025,
      roughness: 0.56,
      metalness: 0.28,
    });
    const neutralBellyMat = new THREE.MeshStandardMaterial({
      color: 0x8d979e,
      roughness: 0.58,
      metalness: 0.22,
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

    // 1. 기수 폭격수실 · 조종실 · 중앙 동체 (16.13m 실측 스케일)
    const fuselageProfile = [
      new THREE.Vector2(0.02, -7.75),
      new THREE.Vector2(0.58, -7.2),
      new THREE.Vector2(0.78, -5.8),
      new THREE.Vector2(0.84, -3.5),
      new THREE.Vector2(0.86, 1.5),
      new THREE.Vector2(0.7, 4.4),
      new THREE.Vector2(0.45, 7.2),
      new THREE.Vector2(0.04, 8.0),
    ];
    const fuselage = new THREE.Mesh(new THREE.LatheGeometry(fuselageProfile, 22), oliveMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.scale.set(0.92, 1.0, 1.18);
    fuselage.position.set(0, 2.28, 0);
    fuselage.castShadow = true;
    this.proceduralExterior.add(fuselage);

    const glassNose = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.65, 10), glassMat);
    glassNose.rotation.x = -Math.PI / 2;
    glassNose.position.set(0, 2.25, -7.05);
    const cockpitCanopy = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.62, 1.9), glassMat);
    cockpitCanopy.position.set(0, 3.12, -4.65);
    const dorsalDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      glassMat
    );
    dorsalDome.position.set(0, 3.25, -2.5);
    this.proceduralExterior.add(glassNose, cockpitCanopy, dorsalDome);

    // 내부 조종실 바닥 · 좌석 · 계기판
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.1, 3.8), floorMat);
    cabinFloor.position.set(0, 1.46, -3.65);
    const pilotSeat = createPilotSeatMesh(false);
    pilotSeat.position.set(-0.33, 1.52, -4.45);
    const copilotSeat = createPilotSeatMesh(false);
    copilotSeat.position.set(0.33, 1.52, -4.45);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.4, 0.28),
      new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
    );
    panel.position.set(0, 2.02, -5.05);
    const cabinLight = new THREE.PointLight(0x88f5b8, 1.15, 6);
    cabinLight.position.set(0, 2.85, -4.1);
    this.proceduralExterior.add(cabinFloor, pilotSeat, copilotSeat, panel);
    this.root.add(cabinLight);

    // 2. 하부 폭탄창 도어 + 전방 승무원 탑승 사다리
    this.bayDoorL.position.set(-0.49, 1.3, -1.05);
    const bdL = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.06, 2.3), neutralBellyMat);
    bdL.position.x = 0.245;
    this.bayDoorL.add(bdL);
    this.bayDoorR.position.set(0.49, 1.3, -1.05);
    const bdR = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.06, 2.3), neutralBellyMat);
    bdR.position.x = -0.245;
    this.bayDoorR.add(bdR);
    this.proceduralExterior.add(this.bayDoorL, this.bayDoorR);

    const ladderYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const lLen = Math.hypot(1.35, 1.52);
    const lRamp = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, lLen), interiorMat);
    lRamp.position.set(0, 0.76, -2.55);
    lRamp.rotation.x = Math.atan2(1.52, 1.35);
    const lRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.65, lLen), ladderYellow);
    lRail.position.set(-0.34, 1.08, -2.55);
    lRail.rotation.x = Math.atan2(1.52, 1.35);
    this.ladderGroup.add(lRamp, lRail);

    // 3. 20.6m NACA 에어포일 주익 + 보조익
    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: 0.72,
        span: 9.58,
        rootChord: 3.8,
        tipChord: 1.7,
        rootZ: -2.4,
        sweepZ: 0.9,
        rootY: 2.32,
        dihedralY: 0.42,
        thicknessRatio: 0.12,
        camber: 0.024,
        material: oliveMat,
      });
      this.proceduralExterior.add(wing);

      const roundel = new THREE.Mesh(new THREE.CircleGeometry(0.78, 18), roundelMat);
      roundel.rotation.x = -Math.PI / 2;
      roundel.position.set(side * 6.8, 2.75, -0.45);
      this.proceduralExterior.add(roundel);
    }

    addNavLights(this.proceduralExterior, [-10.26, 2.72, -0.1], [10.26, 2.72, -0.1], [0, 2.8, 7.6]);

    this.aileronL.position.set(-7.89, 2.67, -0.33);
    this.aileronR.position.set(7.89, 2.67, -0.33);
    const ailGeo = new THREE.BoxGeometry(3.4, 0.09, 0.46);
    const ailMesh = new THREE.Mesh(ailGeo, darkMetalMat);
    ailMesh.position.z = 0.22;
    this.aileronL.add(ailMesh);
    this.aileronR.add(ailMesh.clone());
    this.proceduralExterior.add(this.aileronL, this.aileronR);

    // 4. 쌍발 Wright R-2600 성형 엔진 나셀 & 3엽 프로펠러
    const propMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.4 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.75, roughness: 0.28 });

    for (const nx of [-2.89, 2.89]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.52, 4.4, 18), oliveMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(nx, 2.18, -1.65);
      nac.castShadow = true;
      const cowlFront = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 10, 20), darkMetalMat);
      cowlFront.position.set(nx, 2.18, -3.85);
      this.proceduralExterior.add(nac, cowlFront);

      const propGroup = new THREE.Group();
      propGroup.position.set(nx, 2.18, -4.06);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 14), hubMat);
      spinner.rotation.x = -Math.PI / 2;
      propGroup.add(spinner);

      for (let b = 0; b < 3; b++) {
        const holder = new THREE.Group();
        holder.rotation.z = (b / 3) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.52, 0.035), propMat);
        blade.position.y = 0.85;
        blade.rotation.y = 0.24;
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.038), tipMat);
        tip.position.y = 1.64;
        tip.rotation.y = 0.24;
        holder.add(blade, tip);
        propGroup.add(holder);
      }
      this.proceduralExterior.add(propGroup);
      this.propellers.push(propGroup);
    }

    // 5. 특징적인 H형 쌍수직 꼬리날개 + 수평 꼬리날개
    for (const side of [-1, 1] as const) {
      const hStab = createAirfoilWingMesh({
        side,
        rootX: 0.2,
        span: 3.15,
        rootChord: 1.5,
        tipChord: 1.15,
        rootZ: 5.5,
        sweepZ: 0.2,
        rootY: 2.75,
        dihedralY: 0,
        thicknessRatio: 0.08,
        camber: 0,
        material: oliveMat,
      });
      this.proceduralExterior.add(hStab);

      const vFin = createSweptTailFinMesh({
        height: 2.45,
        rootChord: 1.85,
        tipChord: 1.05,
        sweepZ: 0.4,
        thicknessRatio: 0.08,
        material: oliveMat,
      });
      vFin.position.set(side * 3.36, 1.95, 5.45);
      this.proceduralExterior.add(vFin);
    }

    this.rudderL.position.set(-3.36, 3.25, 6.79);
    this.rudderR.position.set(3.36, 3.25, 6.79);
    const rudMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.25, 0.65), oliveMat);
    rudMesh.position.z = 0.32;
    this.rudderL.add(rudMesh);
    this.rudderR.add(rudMesh.clone());

    this.elevatorGroup.position.set(0, 2.76, 6.8);
    const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.09, 0.55), oliveMat);
    elevMesh.position.z = 0.27;
    this.elevatorGroup.add(elevMesh);
    this.proceduralExterior.add(this.rudderL, this.rudderR, this.elevatorGroup);

    // 6. 3점식 랜딩기어 (바퀴 바닥 y = 0.00)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.88 });
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.15, 10), hubMat);
    noseStrut.position.set(0, 0.9, -6.05);
    const noseWheel = createDetailedWheel(0.37, 0.2, tireMat, hubMat);
    noseWheel.position.set(0, 0.37, -6.12);
    this.gearGroup.add(noseStrut, noseWheel);

    for (const mx of [-2.95, 2.95]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.35, 10), hubMat);
      strut.position.set(mx, 1.1, -1.12);
      const wheel = createDetailedWheel(0.58, 0.32, tireMat, hubMat);
      wheel.position.set(mx, 0.58, -1.12);
      this.gearGroup.add(strut, wheel);
    }

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb('b25.glb', (gltf) => {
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
        else if (obj.name === 'GearDoors') this.glbGearDoors = obj;
        else if (obj.name === 'BombDoorL') this.glbBombDoorL = obj;
        else if (obj.name === 'BombDoorR') this.glbBombDoorR = obj;
        else if (obj.name === 'PropL') this.glbPropL = obj;
        else if (obj.name === 'PropR') this.glbPropR = obj;
        else if (obj.name === 'RudderL') this.glbRudderL = obj;
        else if (obj.name === 'RudderR') this.glbRudderR = obj;
        else if (obj.name === 'Elevator') this.glbElevator = obj;
        else if (obj.name === 'AileronL') this.glbAileronL = obj;
        else if (obj.name === 'AileronR') this.glbAileronR = obj;
      });

      addGlbWingtipNavLights(gltf.scene);
      this.root.add(gltf.scene);
      this.glbLoaded = true;
      this.proceduralExterior.visible = false;
      this.gearGroup.visible = false;

      this.setGearDeployed(this.gearAmount);
      this.setBayOpen(this.bayAmount);
    });
  }

  private updateLadderVisibility(): void {
    this.ladderGroup.visible = this.bayAmount > 0.35 && this.gearAmount > 0.5;
  }

  public override setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.updateLadderVisibility();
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
    const doorAngle = this.bayAmount * 1.48;
    this.bayDoorL.rotation.z = -doorAngle;
    this.bayDoorR.rotation.z = doorAngle;
    if (this.glbBombDoorL) this.glbBombDoorL.rotation.z = -doorAngle;
    if (this.glbBombDoorR) this.glbBombDoorR.rotation.z = doorAngle;
    this.updateLadderVisibility();
    this.ladderGroup.scale.y = Math.max(0.05, this.bayAmount);
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    const spinSpeed = 7 + throttle * 40;
    if (this.glbLoaded) {
      if (this.glbPropL) this.glbPropL.rotation.z += spinSpeed * dt;
      if (this.glbPropR) this.glbPropR.rotation.z -= spinSpeed * dt;
      return;
    }
    for (let i = 0; i < this.propellers.length; i++) {
      this.propellers[i].rotation.z += spinSpeed * dt * (i % 2 === 0 ? 1 : -1);
    }
  }

  public setControlSurfaces(pitch: number, roll: number, yaw: number): void {
    if (this.glbLoaded) {
      if (this.glbElevator) this.glbElevator.rotation.x = pitch * 0.35;
      if (this.glbAileronL) this.glbAileronL.rotation.x = -roll * 0.35;
      if (this.glbAileronR) this.glbAileronR.rotation.x = roll * 0.35;
      if (this.glbRudderL) this.glbRudderL.rotation.y = yaw * 0.35;
      if (this.glbRudderR) this.glbRudderR.rotation.y = yaw * 0.35;
      return;
    }
    this.elevatorGroup.rotation.x = pitch * 0.35;
    this.aileronL.rotation.x = -roll * 0.35;
    this.aileronR.rotation.x = roll * 0.35;
    this.rudderL.rotation.y = yaw * 0.35;
    this.rudderR.rotation.y = yaw * 0.35;
  }
}
