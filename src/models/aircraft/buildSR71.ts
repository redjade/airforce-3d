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
  createJetExhaustPlume,
  createPilotSeatMesh,
  createSweptTailFinMesh,
  updateJetExhaustPlume,
  type JetExhaustPlume,
} from './aeroGeometry';

export class SR71Assembly extends BaseAircraftAssembly {
  private readonly proceduralExterior = new THREE.Group();
  private readonly canopyFrontPivot = new THREE.Group();
  private readonly canopyRearPivot = new THREE.Group();
  private readonly ladderGroup = new THREE.Group();
  private readonly bayDoorL = new THREE.Group();
  private readonly bayDoorR = new THREE.Group();
  private readonly shockConeL: THREE.Mesh;
  private readonly shockConeR: THREE.Mesh;
  private readonly proceduralPlumes: JetExhaustPlume[] = [];
  private readonly rudderL = new THREE.Group();
  private readonly rudderR = new THREE.Group();

  private glbLoaded = false;
  private glbGearGroup: THREE.Object3D | null = null;
  private glbGearDoors: THREE.Object3D | null = null;
  private glbCanopyFront: THREE.Object3D | null = null;
  private glbCanopyFrontGlass: THREE.Object3D | null = null;
  private glbCanopyRear: THREE.Object3D | null = null;
  private glbShockCones: THREE.Object3D | null = null;
  private glbRudderL: THREE.Object3D | null = null;
  private glbRudderR: THREE.Object3D | null = null;
  private glbElevonL: THREE.Object3D | null = null;
  private glbElevonR: THREE.Object3D | null = null;
  private readonly glbPlumes: JetExhaustPlume[] = [];

  private pulsePhase = 0;

  constructor() {
    super(AIRCRAFT_SPECS.sr71);
    this.root.add(this.proceduralExterior);

    const titaniumSkin = createAircraftSkinTextures({
      baseHex: '#181c22',
      panelDelta: 6,
      seamAlpha: 0.45,
      corrugation: true,
      weathering: 0.25,
      repeatX: 4,
      repeatY: 4,
    });
    const blackMat = new THREE.MeshStandardMaterial({
      map: titaniumSkin.map,
      bumpMap: titaniumSkin.bumpMap,
      bumpScale: 0.025,
      roughness: 0.44,
      metalness: 0.48,
    });
    const darkTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x2b323b,
      roughness: 0.32,
      metalness: 0.72,
    });
    const redStripeMat = new THREE.MeshStandardMaterial({ color: 0xc21e1e, roughness: 0.5 });
    const cockpitInteriorMat = new THREE.MeshStandardMaterial({
      color: 0x1e242c,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x8fd4f5,
      transparent: true,
      opacity: 0.34,
      roughness: 0.05,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
    });

    // 1. 32.7m 블렌디드 차인(Chine) 동체 & 유선형 기수 + 피토관
    const aftBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.98, 0.72, 19.6, 22),
      blackMat
    );
    aftBody.rotation.x = Math.PI / 2;
    aftBody.scale.set(1.18, 0.88, 1);
    aftBody.position.set(0, 2.05, 4.4);
    aftBody.castShadow = true;

    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.72, 2.6, 16), blackMat);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.scale.set(1.18, 0.88, 1);
    tailCone.position.set(0, 2.05, 15.3);
    this.proceduralExterior.add(aftBody, tailCone);

    // 유선형 기수 스파이크 (LatheGeometry + 피토관 바늘)
    const noseProfile = [
      new THREE.Vector2(0.015, 4.2),
      new THREE.Vector2(0.32, 2.4),
      new THREE.Vector2(0.72, 0.2),
      new THREE.Vector2(0.95, -2.8),
    ];
    const noseCone = new THREE.Mesh(new THREE.LatheGeometry(noseProfile, 22), blackMat);
    noseCone.rotation.x = -Math.PI / 2;
    noseCone.scale.set(1.12, 0.84, 1);
    noseCone.position.set(0, 2.02, -13.4);
    noseCone.castShadow = true;

    const pitotBoom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.032, 1.85, 8),
      darkTitaniumMat
    );
    pitotBoom.rotation.x = -Math.PI / 2;
    pitotBoom.position.set(0, 2.02, -18.4);
    this.proceduralExterior.add(noseCone, pitotBoom);

    // 곡선 차인(Chine) 블렌드 & 캠버 크롭트 델타 주익 (16.9m 폭)
    for (const side of [-1, 1] as const) {
      const chineShape = new THREE.BufferGeometry();
      const v = new Float32Array([
        0, 2.0, -17.3,
        side * 2.05, 1.95, -5.2,
        side * 0.85, 2.0, -5.2,
      ]);
      chineShape.setAttribute('position', new THREE.BufferAttribute(v, 3));
      chineShape.computeVertexNormals();
      const chine = new THREE.Mesh(
        chineShape,
        new THREE.MeshStandardMaterial({
          map: titaniumSkin.map,
          side: THREE.DoubleSide,
          roughness: 0.44,
          metalness: 0.48,
        })
      );
      this.proceduralExterior.add(chine);

      // 주익 에어포일 (블렌디드 루트 -> 크롭트 델타 팁)
      const deltaWing = createAirfoilWingMesh({
        side,
        rootX: 0.9,
        span: 7.55,
        rootChord: 16.5,
        tipChord: 2.2,
        rootZ: -5.2,
        sweepZ: 13.8,
        rootY: 1.95,
        dihedralY: -0.05,
        thicknessRatio: 0.055,
        camber: 0.01,
        material: blackMat,
      });
      this.proceduralExterior.add(deltaWing);

      // 레드 NO-STEP 스트라이프 & 저시도 ROKAF 라운델
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 13.4), redStripeMat);
      stripe.position.set(side * 2.1, 2.06, 3.2);
      this.proceduralExterior.add(stripe);

      const roundel = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 0.85),
        new THREE.MeshBasicMaterial({
          map: createRokafRoundelTexture(),
          transparent: true,
          opacity: 0.72,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      roundel.position.set(side * 5.2, 2.1, 7.6);
      roundel.rotation.x = -Math.PI / 2;
      this.proceduralExterior.add(roundel);
    }

    addNavLights(this.proceduralExterior, [-8.45, 1.95, 10.6], [8.45, 1.95, 10.6], [0, 2.1, 16.6]);

    // 2. 거대 J58 엔진 나셀 + 리브 스파이크 쇼크콘 + 안쪽 기울어진 테이퍼 쌍수직 미익 + 다층 쇼크 다이아몬드
    const buildNacelle = (side: -1 | 1): THREE.Mesh => {
      const nx = side * 3.95;
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.80, 14.5, 22), blackMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(nx, 2.02, 4.3);
      nac.castShadow = true;

      // 인렛 메탈 링 & 노즐 링
      const intakeLip = new THREE.Mesh(new THREE.TorusGeometry(0.87, 0.045, 10, 24), darkTitaniumMat);
      intakeLip.position.set(nx, 2.02, -2.95);
      const exhaustNozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.66, 1.2, 20),
        darkTitaniumMat
      );
      exhaustNozzle.rotation.x = Math.PI / 2;
      exhaustNozzle.position.set(nx, 2.02, 12.05);
      this.proceduralExterior.add(nac, intakeLip, exhaustNozzle);

      // 가동식 J58 쇼크 콘
      const shockCone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.45, 20), darkTitaniumMat);
      shockCone.rotation.x = -Math.PI / 2;
      shockCone.position.set(nx, 2.02, -3.5);
      this.proceduralExterior.add(shockCone);

      // 개방형 다층 애프터버너 플룸 + 마하 쇼크 다이아몬드 3단
      const burnerPlume = createJetExhaustPlume({
        radius: 0.60,
        length: 5.8,
        hasAfterburner: true,
        shockDiamondCount: 3,
      });
      burnerPlume.group.position.set(nx, 2.02, 12.6);
      this.proceduralExterior.add(burnerPlume.group);
      this.proceduralPlumes.push(burnerPlume);

      // 안쪽(15도)으로 기울어진 사다리꼴 테이퍼 수직 꼬리날개
      const finPivot = new THREE.Group();
      finPivot.position.set(nx, 2.75, 5.4);
      finPivot.rotation.z = side * 0.26;
      const finMesh = createSweptTailFinMesh({
        height: 3.05,
        rootChord: 5.1,
        tipChord: 2.2,
        sweepZ: 2.3,
        thicknessRatio: 0.065,
        material: blackMat,
      });
      finPivot.add(finMesh);

      const rudder = new THREE.Group();
      rudder.position.set(0, 1.5, 4.9);
      const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.55, 0.8), darkTitaniumMat);
      rudderMesh.position.z = 0.4;
      rudder.add(rudderMesh);
      finPivot.add(rudder);
      if (side < 0) this.rudderL.add(rudder);
      else this.rudderR.add(rudder);

      this.proceduralExterior.add(finPivot);
      return shockCone;
    };

    this.shockConeL = buildNacelle(-1);
    this.shockConeR = buildNacelle(1);

    // 3. 전방 조종사 & 후방 RSO 탠덤 조종석 내부 + C-2 사출좌석 + 프레임 캐노피 + 황색 탑승 사다리
    const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 5.4), cockpitInteriorMat);
    pitFloor.position.set(0, 1.98, -8.0);
    const pitWallL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 5.4), cockpitInteriorMat);
    pitWallL.position.set(-0.78, 2.38, -8.0);
    const pitWallR = pitWallL.clone();
    pitWallR.position.x = 0.78;
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 0.16), cockpitInteriorMat);
    bulkhead.position.set(0, 2.38, -7.8);
    this.proceduralExterior.add(pitFloor, pitWallL, pitWallR, bulkhead);

    for (const sz of [-9.05, -6.75]) {
      const seat = createPilotSeatMesh(true);
      seat.position.set(0, 2.02, sz);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.42, 0.3),
        new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
      );
      panel.position.set(0, 2.45, sz - 0.65);
      this.proceduralExterior.add(seat, panel);
    }

    const pitLight = new THREE.PointLight(0x38bdf8, 1.35, 6);
    pitLight.position.set(0, 2.9, -8.3);
    this.root.add(pitLight);

    // 전방 V형 윈드실드 + 후방 클램쉘 캐노피
    this.canopyFrontPivot.position.set(0, 2.75, -8.1);
    const frontCanopy = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.65, 2.4), glassMat);
    frontCanopy.position.set(0, 0.25, -1.2);
    frontCanopy.rotation.x = 0.18;
    const frontSpine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 2.42), blackMat);
    frontSpine.position.set(0, 0.26, -1.2);
    frontSpine.rotation.x = 0.18;
    const frontBrace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.08), blackMat);
    frontBrace.position.set(0, 0.45, -1.65);
    this.canopyFrontPivot.add(frontCanopy, frontSpine, frontBrace);

    this.canopyRearPivot.position.set(0, 2.75, -5.6);
    const rearCanopy = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.58, 2.1), glassMat);
    rearCanopy.position.set(0, 0.22, -1.05);
    const rearFrame = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.08, 2.12), blackMat);
    rearFrame.position.set(0, 0.50, -1.05);
    this.canopyRearPivot.add(rearCanopy, rearFrame);
    this.proceduralExterior.add(this.canopyFrontPivot, this.canopyRearPivot);

    // 황색 미공군/기지 스타일 계단형 탑승 사다리 (walkable: x=-2.4..-0.7, z=-10..-6.2, y=2.05->0)
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42 });
    const ladderLen = Math.hypot(3.8, 2.05);
    const ladderBeam = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, ladderLen), ladderMat);
    ladderBeam.position.set(-1.35, 1.02, -8.1);
    ladderBeam.rotation.x = Math.atan2(2.05, 3.8);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, ladderLen), ladderMat);
    rail.position.set(-1.8, 1.45, -8.1);
    rail.rotation.x = Math.atan2(2.05, 3.8);
    this.ladderGroup.add(ladderBeam, rail);
    for (let st = 0; st < 7; st++) {
      const f = (st + 0.5) / 7;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.06, 0.24), darkTitaniumMat);
      tread.position.set(-1.35, THREE.MathUtils.lerp(2.02, 0.08, f), THREE.MathUtils.lerp(-9.9, -6.3, f));
      this.ladderGroup.add(tread);
    }
    this.root.add(this.ladderGroup);

    // 하부 정찰/무장창 도어
    this.bayDoorL.position.set(-0.6, 1.25, -0.5);
    const bdL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 6.8), blackMat);
    bdL.position.x = 0.3;
    this.bayDoorL.add(bdL);
    this.bayDoorR.position.set(0.6, 1.25, -0.5);
    const bdR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 6.8), blackMat);
    bdR.position.x = -0.3;
    this.bayDoorR.add(bdR);
    this.proceduralExterior.add(this.bayDoorL, this.bayDoorR);

    // 4. 디테일 티타늄 실버 착륙장치 (전방 이중 + 좌우 3연장 메인기어)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.78 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, metalness: 0.85, roughness: 0.2 });

    for (const nx of [-0.22, 0.22]) {
      const nw = createDetailedWheel(0.32, 0.16, tireMat, hubMat);
      nw.position.set(nx, 0.32, -10.8);
      this.gearGroup.add(nw);
    }
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 10), hubMat);
    noseStrut.position.set(0, 0.95, -10.8);
    this.gearGroup.add(noseStrut);

    for (const side of [-1, 1]) {
      const mx = side * 2.4;
      const mStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.35, 10), hubMat);
      mStrut.position.set(mx, 0.95, 2.8);
      this.gearGroup.add(mStrut);
      for (const ox of [-0.22, 0, 0.22]) {
        const mw = createDetailedWheel(0.36, 0.15, tireMat, hubMat);
        mw.position.set(mx + ox, 0.36, 2.8);
        this.gearGroup.add(mw);
      }
    }

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb('sr71.glb', (gltf) => {
      const glassMat = createGlbCanopyGlassMaterial();

      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isGlass = obj.name === 'Glass' || obj.name === 'CanopyFrontGlass';
          obj.castShadow = !isGlass;
          obj.receiveShadow = true;
          if (isGlass) {
            obj.material = glassMat;
          }
        }
        if (obj.name === 'GearGroup') this.glbGearGroup = obj;
        else if (obj.name === 'GearDoors') this.glbGearDoors = obj;
        else if (obj.name === 'CanopyFront') this.glbCanopyFront = obj;
        else if (obj.name === 'CanopyFrontGlass') this.glbCanopyFrontGlass = obj;
        else if (obj.name === 'CanopyRear') this.glbCanopyRear = obj;
        else if (obj.name === 'ShockCones') this.glbShockCones = obj;
        else if (obj.name === 'RudderL') this.glbRudderL = obj;
        else if (obj.name === 'RudderR') this.glbRudderR = obj;
        else if (obj.name === 'ElevonL') this.glbElevonL = obj;
        else if (obj.name === 'ElevonR') this.glbElevonR = obj;
      });

      // GLB J58 노즐 중심(-4.09 / +4.09, y=2.77, z=14.08) 개방형 애프터버너 플룸 + 쇼크 다이아몬드
      for (const nx of [-4.09, 4.09]) {
        const plume = createJetExhaustPlume({
          radius: 0.60,
          length: 5.8,
          hasAfterburner: true,
          shockDiamondCount: 3,
        });
        plume.group.position.set(nx, 2.77, 14.08);
        gltf.scene.add(plume.group);
        this.glbPlumes.push(plume);
      }

      addGlbWingtipNavLights(gltf.scene);
      this.glbLoaded = true;
      this.hasSolidClosedBayGlb = true;
      this.proceduralExterior.visible = false;
      this.gearGroup.visible = false;
      this.root.add(gltf.scene);

      this.setGearDeployed(this.gearAmount);
      this.setBayOpen(this.bayAmount);
    });
  }

  private updateLadderVisibility(): void {
    this.ladderGroup.visible = this.bayAmount > 0.4 && this.gearAmount > 0.5;
  }

  public override setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.updateLadderVisibility();
    if (this.glbLoaded) {
      this.gearGroup.visible = false;
      const showGear = this.gearAmount > 0.12;
      const retractY = (1 - this.gearAmount) * 1.1;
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
    this.canopyFrontPivot.rotation.x = this.bayAmount * 0.95;
    this.canopyRearPivot.rotation.x = this.bayAmount * 0.9;
    this.updateLadderVisibility();
    this.ladderGroup.scale.y = Math.max(0.05, this.bayAmount);
    this.bayDoorL.rotation.z = -this.bayAmount * 1.4;
    this.bayDoorR.rotation.z = this.bayAmount * 1.4;
    if (this.glbCanopyFront) this.glbCanopyFront.rotation.x = this.bayAmount * 0.85;
    if (this.glbCanopyFrontGlass) this.glbCanopyFrontGlass.rotation.x = this.bayAmount * 0.85;
    if (this.glbCanopyRear) this.glbCanopyRear.rotation.x = this.bayAmount * 0.8;
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, afterburner: boolean, dt: number): void {
    this.pulsePhase += dt * 32;
    const coneZ = -3.5 + throttle * 0.72;
    this.shockConeL.position.z = coneZ;
    this.shockConeR.position.z = coneZ;
    if (this.glbShockCones) {
      this.glbShockCones.position.z = throttle * 0.72;
    }

    const plumes = this.glbLoaded ? this.glbPlumes : this.proceduralPlumes;
    for (const plume of plumes) {
      updateJetExhaustPlume(plume, throttle, afterburner, this.pulsePhase);
    }
  }

  public setControlSurfaces(pitch: number, roll: number, yaw: number): void {
    if (this.glbLoaded) {
      if (this.glbRudderL) this.glbRudderL.rotation.y = yaw * 0.35;
      if (this.glbRudderR) this.glbRudderR.rotation.y = yaw * 0.35;
      if (this.glbElevonL) this.glbElevonL.rotation.x = pitch * 0.28 - roll * 0.22;
      if (this.glbElevonR) this.glbElevonR.rotation.x = pitch * 0.28 + roll * 0.22;
      return;
    }
    this.rudderL.rotation.y = yaw * 0.35;
    this.rudderR.rotation.y = yaw * 0.35;
  }
}
