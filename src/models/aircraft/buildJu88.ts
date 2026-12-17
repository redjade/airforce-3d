import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../../data/aircraftSpecs';
import {
  createBalkenkreuzTexture,
  createCockpitPanelTexture,
  createJu88SplinterTextures,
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

const TAILDRAGGER_GROUND_PITCH_RAD = 0.2016;

export class Ju88Assembly extends BaseAircraftAssembly {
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
  private glbGearDoors: THREE.Object3D | null = null;
  private glbPropL: THREE.Object3D | null = null;
  private glbPropR: THREE.Object3D | null = null;
  private glbRudder: THREE.Object3D | null = null;
  private glbElevator: THREE.Object3D | null = null;
  private glbAileronL: THREE.Object3D | null = null;
  private glbAileronR: THREE.Object3D | null = null;
  private groundTiltAnim = TAILDRAGGER_GROUND_PITCH_RAD;

  constructor() {
    super(AIRCRAFT_SPECS.ju88);
    this.glbTiltPivot.position.set(0, 0, -3.87);
    this.glbTiltPivot.rotation.x = TAILDRAGGER_GROUND_PITCH_RAD;
    this.root.add(this.proceduralExterior, this.glbTiltPivot);

    const camo = createJu88SplinterTextures();
    const camoMat = new THREE.MeshStandardMaterial({
      map: camo.map,
      bumpMap: camo.bumpMap,
      bumpScale: 0.025,
      roughness: 0.58,
      metalness: 0.22,
    });
    const bellyBlueMat = new THREE.MeshStandardMaterial({
      color: 0x8ea9b8,
      roughness: 0.62,
      metalness: 0.15,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x262b30,
      roughness: 0.48,
      metalness: 0.5,
    });
    const interiorMat = new THREE.MeshStandardMaterial({
      color: 0x3b413d,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x2b3033,
      roughness: 0.85,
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
    const crossMat = new THREE.MeshBasicMaterial({
      map: createBalkenkreuzTexture(),
      transparent: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // 1. Walk-in 글라스 노즈 조종실 (z: -5.8 .. -1.8, floor y=1.48, roof y=3.18)
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 4.1), floorMat);
    cabinFloor.position.set(0, 1.41, -3.8);
    const cabinWallL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 3.8), camoMat);
    cabinWallL.position.set(-0.86, 1.84, -3.7);
    const cabinWallR = cabinWallL.clone();
    cabinWallR.position.x = 0.86;
    const cabinBelly = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.28, 4.0), bellyBlueMat);
    cabinBelly.position.set(0, 1.24, -3.8);
    this.proceduralExterior.add(cabinFloor, cabinWallL, cabinWallR, cabinBelly);

    // 상징적인 다면 '딱정벌레 눈(Beetle-Eye)' 글라스 노즈 캐노피 & 프레임
    const roofGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 3.2), glassMat);
    roofGlass.position.set(0, 3.16, -3.65);
    const frontSlopeGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.55), glassMat);
    frontSlopeGlass.position.set(0, 2.55, -5.65);
    frontSlopeGlass.rotation.x = 0.72;
    const sideGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 3.3), glassMat);
    sideGlassL.position.set(-0.82, 2.66, -3.65);
    const sideGlassR = sideGlassL.clone();
    sideGlassR.position.x = 0.82;
    this.proceduralExterior.add(roofGlass, frontSlopeGlass, sideGlassL, sideGlassR);

    // 캐노피 금속 격자 프레임 스트럿
    for (const fz of [-4.9, -4.1, -3.3, -2.5]) {
      const hoopTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.06), darkSteelMat);
      hoopTop.position.set(0, 3.17, fz);
      const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.96, 0.06), darkSteelMat);
      strutL.position.set(-0.83, 2.68, fz);
      const strutR = strutL.clone();
      strutR.position.x = 0.83;
      this.proceduralExterior.add(hoopTop, strutL, strutR);
    }

    // 글라스 노즈 끝단 + Lotfe 7 폭격 조준기 실루엣 + 하부 곤돌라(Bola)
    const glassNoseCone = new THREE.Mesh(new THREE.ConeGeometry(0.78, 1.45, 8), glassMat);
    glassNoseCone.rotation.x = -Math.PI / 2;
    glassNoseCone.position.set(0, 1.92, -6.55);
    const noseRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.04, 6, 8), darkSteelMat);
    noseRing.position.set(0, 1.92, -5.85);
    const bombsight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.55, 10), darkSteelMat);
    bombsight.position.set(0.28, 1.85, -5.45);
    const bola = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.52, 2.55), bellyBlueMat);
    bola.position.set(0.18, 1.02, -3.5);
    const bolaGlass = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 8), glassMat);
    bolaGlass.rotation.x = -Math.PI / 2;
    bolaGlass.position.set(0.18, 1.02, -4.95);
    this.proceduralExterior.add(glassNoseCone, noseRing, bombsight, bola, bolaGlass);

    // 조종사 좌석, 스로틀, 계기판, 후방 사수석, 실내등
    const pilotSeat = createPilotSeatMesh(false);
    pilotSeat.position.set(-0.32, 1.48, -3.55);
    const gunnerSeat = createPilotSeatMesh(false);
    gunnerSeat.position.set(0.28, 1.48, -2.55);
    gunnerSeat.rotation.y = Math.PI;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.62, 8), darkSteelMat);
    stick.position.set(-0.32, 1.78, -4.02);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.44, 0.35),
      new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
    );
    panel.position.set(0, 2.02, -4.45);
    const cabinLight = new THREE.PointLight(0x88f5b8, 1.2, 6);
    cabinLight.position.set(0, 2.95, -3.5);
    this.proceduralExterior.add(pilotSeat, gunnerSeat, stick, panel);
    this.root.add(cabinLight);

    // 2. 유선형 중앙/후방 동체 (z: -1.85 .. +9.35 연속 테이퍼) + 개폐식 하부 폭탄창 + 탑승 사다리
    const fuseProfile = [
      new THREE.Vector2(0.02, 0.0),
      new THREE.Vector2(0.9, 0.02),
      new THREE.Vector2(0.9, 2.2),
      new THREE.Vector2(0.84, 4.2),
      new THREE.Vector2(0.66, 6.8),
      new THREE.Vector2(0.42, 9.6),
      new THREE.Vector2(0.02, 11.2),
    ];
    const aftFuselage = new THREE.Mesh(new THREE.LatheGeometry(fuseProfile, 22), camoMat);
    aftFuselage.rotation.x = Math.PI / 2;
    aftFuselage.scale.set(0.96, 1.0, 1.04);
    aftFuselage.position.set(0, 2.26, -1.85);
    aftFuselage.castShadow = true;
    this.proceduralExterior.add(aftFuselage);

    // 하부 내부 폭탄창 도어
    this.bayDoorL.position.set(-0.72, 1.42, 0.1);
    const bdL = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 3.4), bellyBlueMat);
    bdL.position.x = 0.36;
    this.bayDoorL.add(bdL);
    this.bayDoorR.position.set(0.72, 1.42, 0.1);
    const bdR = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 3.4), bellyBlueMat);
    bdR.position.x = -0.36;
    this.bayDoorR.add(bdR);
    this.proceduralExterior.add(this.bayDoorL, this.bayDoorR);

    // 하부 승무원 탑승 사다리 (z: -1.8 .. 1.5 -> y: 1.48 -> 0.0)
    const ladderYellow = new THREE.MeshStandardMaterial({ color: 0xd9a226, roughness: 0.45 });
    const lLen = Math.hypot(3.3, 1.48);
    const lRamp = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, lLen), interiorMat);
    lRamp.position.set(0, 0.74, -0.15);
    lRamp.rotation.x = Math.atan2(1.48, 3.3);
    const lRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.75, lLen), ladderYellow);
    lRail.position.set(-0.46, 1.1, -0.15);
    lRail.rotation.x = Math.atan2(1.48, 3.3);
    this.ladderGroup.add(lRamp, lRail);
    this.root.add(this.ladderGroup);

    // 3. 20.08m NACA 캠버 테이퍼 저익 + 급강하 브레이크 + 발켄크로이츠 마킹
    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: 0.78,
        span: 9.26,
        rootChord: 3.7,
        tipChord: 1.65,
        rootZ: -1.9,
        sweepZ: 1.1,
        rootY: 1.92,
        dihedralY: 0.55,
        thicknessRatio: 0.12,
        camber: 0.025,
        material: camoMat,
      });
      this.proceduralExterior.add(wing);

      // 주익 하부 급강하 제동판(Dive Brake Louvers)
      const diveBrake = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.35), darkSteelMat);
      diveBrake.position.set(side * 4.5, 1.82, -1.05);
      diveBrake.rotation.x = 0.28;
      this.proceduralExterior.add(diveBrake);

      // 날개 상면 & 동체 측면 발켄크로이츠
      const wingCross = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), crossMat);
      wingCross.position.set(side * 6.4, 2.48, -0.1);
      wingCross.rotation.x = -Math.PI / 2;
      const fuseCross = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), crossMat);
      fuseCross.position.set(side * 0.92, 2.28, 3.4);
      fuseCross.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.proceduralExterior.add(wingCross, fuseCross);
    }

    addNavLights(this.proceduralExterior, [-10.04, 2.48, 0.1], [10.04, 2.48, 0.1], [0, 2.32, 9.4]);

    this.aileronL.position.set(-7.6, 2.3, 0.75);
    this.aileronR.position.set(7.6, 2.3, 0.75);
    const ailGeo = new THREE.BoxGeometry(3.2, 0.09, 0.45);
    const ailML = new THREE.Mesh(ailGeo, darkSteelMat);
    ailML.position.z = 0.22;
    this.aileronL.add(ailML);
    this.aileronR.add(ailML.clone());
    this.proceduralExterior.add(this.aileronL, this.aileronR);

    // 4. 쌍발 Jumo 211J 엔진 나셀 (환형 라디에이터 카울링 + 배기 스텁 + 3엽 패들 프로펠러)
    const propBladeMat = new THREE.MeshStandardMaterial({ color: 0x1b261d, roughness: 0.42 });
    const propTipMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const spinnerMat = new THREE.MeshStandardMaterial({
      color: 0x191d22,
      roughness: 0.3,
      metalness: 0.45,
    });
    const spinnerBandMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    for (const nx of [-2.55, 2.55]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.42, 3.65, 18), camoMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(nx, 1.98, -1.85);
      nac.castShadow = true;

      // Ju 88 시그니처 원형 환형 라디에이터 카울링
      const cowlRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.065, 10, 20), darkSteelMat);
      cowlRing.position.set(nx, 1.98, -3.65);
      const radiatorFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.51, 16),
        new THREE.MeshStandardMaterial({ color: 0x121518, metalness: 0.65, roughness: 0.4 })
      );
      radiatorFace.rotation.y = Math.PI;
      radiatorFace.position.set(nx, 1.98, -3.62);

      // 배기관 스텁 6쌍 실루엣
      const exhaustBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 1.65), darkSteelMat);
      exhaustBar.position.set(nx, 1.95, -2.1);

      this.proceduralExterior.add(nac, cowlRing, radiatorFace, exhaustBar);

      const propGroup = new THREE.Group();
      propGroup.position.set(nx, 1.98, -3.95);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 16), spinnerMat);
      spinner.rotation.x = -Math.PI / 2;
      const whiteTip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 16), spinnerBandMat);
      whiteTip.rotation.x = -Math.PI / 2;
      whiteTip.position.z = -0.22;
      propGroup.add(spinner, whiteTip);

      for (let b = 0; b < 3; b++) {
        const holder = new THREE.Group();
        holder.rotation.z = (b / 3) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.48, 0.035), propBladeMat);
        blade.position.y = 0.82;
        blade.rotation.y = 0.25;
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.038), propTipMat);
        tip.position.y = 1.60;
        tip.rotation.y = 0.25;
        holder.add(blade, tip);
        propGroup.add(holder);
      }
      this.proceduralExterior.add(propGroup);
      this.propellers.push(propGroup);
    }

    // 5. 유선형 수직/수평 꼬리날개 (+Z)
    const vTail = createSweptTailFinMesh({
      height: 2.85,
      rootChord: 2.35,
      tipChord: 1.05,
      sweepZ: 0.95,
      thicknessRatio: 0.08,
      material: camoMat,
    });
    vTail.position.set(0, 2.32, 6.2);
    this.proceduralExterior.add(vTail);

    this.rudderGroup.position.set(0, 3.7, 8.45);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.65), camoMat);
    rudder.position.z = 0.32;
    this.rudderGroup.add(rudder);
    this.proceduralExterior.add(this.rudderGroup);

    for (const side of [-1, 1] as const) {
      const hWing = createAirfoilWingMesh({
        side,
        rootX: 0.2,
        span: 3.1,
        rootChord: 1.55,
        tipChord: 0.82,
        rootZ: 6.8,
        sweepZ: 0.55,
        rootY: 2.4,
        dihedralY: 0.08,
        thicknessRatio: 0.08,
        camber: 0,
        material: camoMat,
      });
      this.proceduralExterior.add(hWing);
    }

    this.elevatorGroup.position.set(0, 2.42, 8.35);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.09, 0.48), camoMat);
    elev.position.z = 0.24;
    this.elevatorGroup.add(elev);
    this.proceduralExterior.add(this.elevatorGroup);

    // 6. 테일드래거 스타일 메인 착륙장치 + 후방 미륜 (y = 0 접지)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.72, roughness: 0.3 });

    for (const mx of [-2.55, 2.55]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 1.55, 10), hubMat);
      strut.position.set(mx, 1.05, -1.45);
      const wheel = createDetailedWheel(0.44, 0.26, tireMat, hubMat);
      wheel.position.set(mx, 0.44, -1.45);
      this.gearGroup.add(strut, wheel);
    }
    const tailStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.85, 8), hubMat);
    tailStrut.position.set(0, 1.15, 6.2);
    const tailWheel = createDetailedWheel(0.22, 0.14, tireMat, hubMat);
    tailWheel.position.set(0, 0.22, 6.2);
    this.gearGroup.add(tailStrut, tailWheel);

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb('ju88.glb', (gltf) => {
      const glassMat = createGlbCanopyGlassMaterial();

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
        else if (obj.name === 'PropL') this.glbPropL = obj;
        else if (obj.name === 'PropR') this.glbPropR = obj;
        else if (obj.name === 'Rudder') this.glbRudder = obj;
        else if (obj.name === 'Elevator') this.glbElevator = obj;
        else if (obj.name === 'AileronL') this.glbAileronL = obj;
        else if (obj.name === 'AileronR') this.glbAileronR = obj;
      });

      addGlbWingtipNavLights(gltf.scene);
      gltf.scene.position.set(0, 0, 3.87);
      this.glbTiltPivot.rotation.x = this.groundTiltAnim;
      this.glbTiltPivot.add(gltf.scene);
      // 1인칭 조종석 시점이 지상 테일드래거 피치 각도(+0.2016 rad)와 함께 회전·상승하도록 동기화
      this.cockpitEyeAnchor.position.set(-0.22, 3.55, -1.08);
      this.glbTiltPivot.add(this.cockpitEyeAnchor);
      this.glbLoaded = true;
      this.hasSolidClosedBayGlb = true;
      this.reparentHardpointsTo(this.glbTiltPivot, 3.87);
      this.proceduralExterior.visible = false;
      this.gearGroup.visible = false;

      this.setGearDeployed(this.gearAmount);
      this.setBayOpen(this.bayAmount);
    });
  }

  private updateLadderVisibility(): void {
    this.ladderGroup.visible = this.bayAmount > 0.35 && this.gearAmount > 0.5;
  }

  public setGroundStance(onGround: boolean, speedMps: number, dt: number): void {
    const target = onGround
      ? THREE.MathUtils.clamp(1 - (speedMps - 14) / 22, 0, 1) * TAILDRAGGER_GROUND_PITCH_RAD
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
      const retractY = (1 - this.gearAmount) * 1.25;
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
    this.bayDoorL.rotation.z = -this.bayAmount * 1.4;
    this.bayDoorR.rotation.z = this.bayAmount * 1.4;
    this.updateLadderVisibility();
    this.ladderGroup.scale.y = Math.max(0.05, this.bayAmount);
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    const spinSpeed = 8 + throttle * 42;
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
      if (this.glbRudder) this.glbRudder.rotation.y = yaw * 0.35;
      return;
    }
    this.elevatorGroup.rotation.x = pitch * 0.35;
    this.aileronL.rotation.x = -roll * 0.35;
    this.aileronR.rotation.x = roll * 0.35;
    this.rudderGroup.rotation.y = yaw * 0.35;
  }
}
