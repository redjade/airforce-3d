import * as THREE from 'three';
import { finishAirframe } from './finishes';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AIRCRAFT_SPECS } from '../../data/aircraftSpecs';
import {
  createAircraftSkinTextures,
  createCockpitPanelTexture,
  createMetalGrateTexture,
  createRokafRoundelTexture,
} from '../textures';
import { BaseAircraftAssembly } from './AircraftAssembly';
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

export class B52Assembly extends BaseAircraftAssembly {
  private readonly proceduralExterior = new THREE.Group();
  private readonly boardingStairGroup = new THREE.Group();
  private readonly bayDoorL = new THREE.Group();
  private readonly bayDoorR = new THREE.Group();
  private readonly elevatorGroup = new THREE.Group();
  private readonly rudderGroup = new THREE.Group();
  private readonly proceduralExhaustPlumes: JetExhaustPlume[] = [];
  private readonly glbExhaustPlumes: JetExhaustPlume[] = [];
  private pulsePhase = 0;

  private glbLoaded = false;
  private readonly glbGearNodes: THREE.Object3D[] = [];
  private glbRudder: THREE.Object3D | null = null;
  private readonly glbElevators: THREE.Object3D[] = [];

  constructor() {
    super(AIRCRAFT_SPECS.b52);

    this.root.add(this.proceduralExterior, this.boardingStairGroup);

    const skin = createAircraftSkinTextures({
      baseHex: '#757e86',
      panelDelta: 9,
      seamAlpha: 0.42,
      weathering: 0.45,
      repeatX: 4,
      repeatY: 3,
    });
    const gunshipMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.03,
      roughness: 0.56,
      metalness: 0.32,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x262b30,
      roughness: 0.48,
      metalness: 0.52,
    });
    const interiorMat = new THREE.MeshStandardMaterial({
      color: 0x3b4440,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: createMetalGrateTexture(),
      roughness: 0.65,
      metalness: 0.6,
      side: THREE.DoubleSide,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xa4d7f4,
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
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.18,
    });

    // 1. 48.5m 유선형 후방 동체 & 중앙 폭탄창 구역 (GLB 로드 전 즉시 표시되는 프로시저럴 외형)
    const aftFuselage = new THREE.Mesh(
      new THREE.CylinderGeometry(1.78, 1.25, 19.5, 22),
      gunshipMat
    );
    aftFuselage.rotation.x = Math.PI / 2;
    aftFuselage.scale.set(0.95, 1, 1.15);
    aftFuselage.position.set(0, 3.85, 14.7);
    aftFuselage.castShadow = true;

    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.25, 4.0, 18), darkMetalMat);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, 3.85, 26.2);
    this.proceduralExterior.add(aftFuselage, tailCone);

    const centerCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 1.8, 20.6, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
      gunshipMat
    );
    centerCrown.rotation.z = Math.PI / 2;
    centerCrown.rotation.y = Math.PI / 2;
    centerCrown.scale.set(1.0, 0.55, 1);
    centerCrown.position.set(0, 5.25, -5.2);
    centerCrown.castShadow = true;

    const centerSideL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.1, 20.6), interiorMat);
    centerSideL.position.set(-1.68, 3.7, -5.2);
    centerSideL.castShadow = true;
    const centerSideR = centerSideL.clone();
    centerSideR.position.x = 1.68;
    this.proceduralExterior.add(centerCrown, centerSideL, centerSideR);

    // 내부 상부 비행갑판 & 타공 금속 캣워크 (y=3.6, 하이브리드 내부 보행 유지)
    const deckFloor = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.16, 24.5), grateMat);
    deckFloor.position.set(0, 3.52, -7.6);
    this.root.add(deckFloor);

    const railYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    for (const rx of [-1.22, 1.22]) {
      const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 19.2, 6), railYellowMat);
      topRail.rotation.x = Math.PI / 2;
      topRail.position.set(rx, 4.45, -5.4);
      this.root.add(topRail);
      for (let rz = -14.5; rz <= 4.0; rz += 3.0) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 6), railYellowMat);
        post.position.set(rx, 4.0, rz);
        this.root.add(post);
      }
    }

    // 전방 조종실 & 유선형 기수 외피 (프로시저럴)
    const noseLower = new THREE.Mesh(new THREE.CylinderGeometry(1.56, 1.66, 6.4, 18), gunshipMat);
    noseLower.rotation.x = Math.PI / 2;
    noseLower.scale.set(0.98, 1.0, 0.72);
    noseLower.position.set(0, 2.75, -18.2);
    const cockpitAftBulkhead = new THREE.Mesh(new THREE.BoxGeometry(3.25, 2.45, 0.22), interiorMat);
    cockpitAftBulkhead.position.set(0, 3.3, -15.05);
    const noseProfile = [
      new THREE.Vector2(0.02, 2.6),
      new THREE.Vector2(0.75, 2.0),
      new THREE.Vector2(1.38, 0.6),
      new THREE.Vector2(1.62, -1.0),
    ];
    const noseCap = new THREE.Mesh(new THREE.LatheGeometry(noseProfile, 22), darkMetalMat);
    noseCap.rotation.x = -Math.PI / 2;
    noseCap.scale.set(0.95, 1.0, 0.9);
    noseCap.position.set(0, 3.45, -20.8);
    noseCap.castShadow = true;
    this.proceduralExterior.add(noseLower, cockpitAftBulkhead, noseCap);

    for (const tx of [-0.52, 0.52]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.4, 12), darkMetalMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(tx, 2.15, -19.8);
      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 10),
        new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.08, clearcoat: 1 })
      );
      lens.position.set(tx, 2.15, -20.5);
      this.proceduralExterior.add(pod, lens);
    }

    // 내부 조종석 사출좌석, 8발 스로틀, 계기판, 조명 (하이브리드 1인칭/도보 내부 공유)
    for (const sx of [-0.58, 0.58]) {
      const seat = createPilotSeatMesh(true);
      seat.position.set(sx, 3.6, -18.7);
      this.root.add(seat);
    }
    const throttleQuad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.58), darkMetalMat);
    throttleQuad.position.set(0, 3.82, -18.9);
    this.root.add(throttleQuad);
    for (let lv = 0; lv < 8; lv++) {
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), chromeMat);
      lever.position.set(-0.14 + lv * 0.04, 4.1, -18.92);
      lever.rotation.x = 0.25;
      this.root.add(lever);
    }

    const cockpitPanel = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.58, 0.5),
      new THREE.MeshBasicMaterial({ map: createCockpitPanelTexture() })
    );
    cockpitPanel.position.set(0, 4.18, -19.55);
    this.root.add(cockpitPanel);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.05, 0.08), glassMat);
    windshield.position.set(0, 5.05, -19.65);
    windshield.rotation.x = 0.55;
    const roofNose = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.24, 4.8), gunshipMat);
    roofNose.position.set(0, 5.95, -17.5);
    this.proceduralExterior.add(windshield, roofNose);
    for (const fx of [-1.35, -0.5, 0, 0.5, 1.35]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.08, 0.11), gunshipMat);
      frame.position.set(fx, 5.05, -19.65);
      frame.rotation.x = 0.55;
      this.proceduralExterior.add(frame);
    }

    const cabinLight = new THREE.PointLight(0x63f2a0, 1.5, 11);
    cabinLight.position.set(0, 5.4, -17.5);
    const bayLight = new THREE.PointLight(0xffb86b, 1.8, 12);
    bayLight.position.set(0, 3.4, -1.0);
    this.root.add(cabinLight, bayLight);

    // 2. 좌측 외부 승무원 탑승 계단 (지상에서 도보 진입용, 이륙 후 기어 수납 시 자동 숨김)
    const ladderYellow = new THREE.MeshStandardMaterial({ color: 0xe3a82b, roughness: 0.45 });
    const stairLen = Math.hypot(4.7, 3.6);
    const stairSlope = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.16, stairLen), grateMat);
    stairSlope.position.set(-1.65, 1.8, -15.15);
    stairSlope.rotation.x = Math.atan2(3.6, 4.7);
    const stairRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, stairLen), ladderYellow);
    stairRail.position.set(-2.3, 2.22, -15.15);
    stairRail.rotation.x = Math.atan2(3.6, 4.7);
    this.boardingStairGroup.add(stairSlope, stairRail);

    // 3. 개폐식 하부 폭탄창 도어 (프로시저럴 외형용)
    this.bayDoorL.position.set(-1.6, 2.0, -0.5);
    const doorMeshL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 10.2), gunshipMat);
    doorMeshL.position.set(0.8, 0, 0);
    this.bayDoorL.add(doorMeshL);

    this.bayDoorR.position.set(1.6, 2.0, -0.5);
    const doorMeshR = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 10.2), gunshipMat);
    doorMeshR.position.set(-0.8, 0, 0);
    this.bayDoorR.add(doorMeshR);
    this.proceduralExterior.add(this.bayDoorL, this.bayDoorR);

    // 4. 거대한 56.4m 후퇴 NACA 캠버 주익 + 8발 터보팬 나셀 (프로시저럴)
    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: 1.5,
        span: 26.7,
        rootChord: 7.4,
        tipChord: 2.8,
        rootZ: -6.2,
        sweepZ: 15.8,
        rootY: 4.65,
        dihedralY: -1.35,
        thicknessRatio: 0.125,
        camber: 0.025,
        material: gunshipMat,
      });
      this.proceduralExterior.add(wing);

      const wingTipTank = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 6.2, 8, 16), gunshipMat);
      wingTipTank.rotation.x = Math.PI / 2;
      wingTipTank.position.set(side * 25.2, 3.05, 11.2);
      wingTipTank.castShadow = true;
      this.proceduralExterior.add(wingTipTank);

      const roundel = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7), roundelMat);
      roundel.position.set(side * 18.0, 4.15, 4.2);
      roundel.rotation.x = -Math.PI / 2;
      this.proceduralExterior.add(roundel);

      const podPositions: Array<[number, number, number]> = [
        [side * 7.8, 3.35, -3.4],
        [side * 14.0, 2.95, 1.1],
      ];
      for (const [px, py, pz] of podPositions) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 3.6), darkMetalMat);
        pylon.position.set(px, py + 0.85, pz + 1.2);
        this.proceduralExterior.add(pylon);

        const podFairing = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.55, 3.8), gunshipMat);
        podFairing.position.set(px, py, pz + 0.2);
        this.proceduralExterior.add(podFairing);

        for (const offset of [-0.48, 0.48]) {
          const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.40, 4.9, 18), gunshipMat);
          eng.rotation.x = Math.PI / 2;
          eng.position.set(px + offset, py, pz);
          eng.castShadow = true;

          const lip = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.045, 8, 18), chromeMat);
          lip.position.set(px + offset, py, pz - 2.45);

          const intakeDisk = new THREE.Mesh(
            new THREE.CircleGeometry(0.42, 14),
            new THREE.MeshStandardMaterial({ color: 0x0e1115, metalness: 0.7, roughness: 0.35 })
          );
          intakeDisk.rotation.y = Math.PI;
          intakeDisk.position.set(px + offset, py, pz - 2.42);

          const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 10), chromeMat);
          spinner.rotation.x = -Math.PI / 2;
          spinner.position.set(px + offset, py, pz - 2.45);

          const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 14), darkMetalMat);
          exhaust.rotation.x = Math.PI / 2;
          exhaust.position.set(px + offset, py, pz + 2.65);

          const plume = createJetExhaustPlume({
            radius: 0.26,
            length: 1.7,
            hasAfterburner: false,
          });
          plume.group.position.set(px + offset, py, pz + 2.95);
          this.proceduralExterior.add(eng, lip, intakeDisk, spinner, exhaust, plume.group);
          this.proceduralExhaustPlumes.push(plume);
        }
      }
    }

    addNavLights(this.proceduralExterior, [-28.1, 4.85, 11.2], [28.1, 4.85, 11.2], [0, 14.5, 22.2]);

    // 5. 12.4m 테이퍼 수직 꼬리날개 & 수평 미익 (프로시저럴)
    const vTail = createSweptTailFinMesh({
      height: 7.9,
      rootChord: 5.8,
      tipChord: 2.8,
      sweepZ: 3.1,
      thicknessRatio: 0.085,
      material: gunshipMat,
    });
    vTail.position.set(0, 4.5, 17.5);
    this.proceduralExterior.add(vTail);

    this.rudderGroup.position.set(0, 8.6, 23.0);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.2, 6.4, 1.1), darkMetalMat);
    rudder.position.z = 0.55;
    this.rudderGroup.add(rudder);
    this.proceduralExterior.add(this.rudderGroup);

    for (const side of [-1, 1] as const) {
      const hStab = createAirfoilWingMesh({
        side,
        rootX: 0.3,
        span: 9.4,
        rootChord: 3.8,
        tipChord: 1.85,
        rootZ: 19.8,
        sweepZ: 2.6,
        rootY: 4.4,
        dihedralY: 0.1,
        thicknessRatio: 0.09,
        camber: 0,
        material: gunshipMat,
      });
      this.proceduralExterior.add(hStab);
    }

    this.elevatorGroup.position.set(0, 4.45, 23.8);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.16, 0.85), darkMetalMat);
    elev.position.z = 0.42;
    this.elevatorGroup.add(elev);
    this.proceduralExterior.add(this.elevatorGroup);

    // 6. 디테일 4트럭 탠덤 착륙장치 + 날개 아웃트리거 바퀴 (프로시저럴 폴백)
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xb0bac4, metalness: 0.78, roughness: 0.28 });

    const addTruck = (zCenter: number) => {
      for (const tx of [-0.9, 0.9]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.75, 10), hubMat);
        strut.position.set(tx, 1.48, zCenter);
        this.gearGroup.add(strut);
        for (const tz of [-0.65, 0.65]) {
          const wheel = createDetailedWheel(0.62, 0.36, tireMat, hubMat);
          wheel.position.set(tx, 0.62, zCenter + tz);
          this.gearGroup.add(wheel);
        }
      }
    };
    addTruck(-11.5);
    addTruck(7.8);

    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.75, 10), hubMat);
      strut.position.set(side * 25.2, 1.65, 10.6);
      const wheel = createDetailedWheel(0.38, 0.24, tireMat, hubMat);
      wheel.position.set(side * 25.2, 0.38, 10.6);
      this.gearGroup.add(strut, wheel);
    }

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;

    const base = import.meta.env.BASE_URL ?? '/';
    const url = `${base.endsWith('/') ? base : `${base}/`}models/b52.glb`;
    const loader = new GLTFLoader();

    loader.load(
      url,
      (gltf) => {
        finishAirframe(gltf.scene, 'b52.glb');
        const canopyGlassMat = new THREE.MeshPhysicalMaterial({
          color: 0x8cc9ec,
          transparent: true,
          opacity: 0.32,
          roughness: 0.06,
          metalness: 0.1,
          clearcoat: 1.0,
          side: THREE.DoubleSide,
        });

        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = obj.name !== 'Glass';
            obj.receiveShadow = true;
            if (obj.name === 'Glass') {
              obj.material = canopyGlassMat;
            }
          }
          if (
            obj.name.endsWith('Door') ||
            obj.name.endsWith('Tyre') ||
            obj.name.endsWith('Hub') ||
            obj.name.includes('Strut')
          ) {
            this.glbGearNodes.push(obj);
          } else if (obj.name === 'Rudder') {
            this.glbRudder = obj;
          } else if (obj.name === 'LTailPlane' || obj.name === 'RTailPlane') {
            this.glbElevators.push(obj);
          }
        });

        // GLB 8발 엔진 배기 노즐 실제 좌표 기반 플룸 정렬
        const glbPodNozzleCenters: Array<[number, number, number]> = [
          [-10.35, 2.42, -4.02],
          [10.35, 2.42, -4.02],
          [-18.15, 2.02, 2.06],
          [18.15, 2.02, 2.06],
        ];
        for (const [px, py, pz] of glbPodNozzleCenters) {
          for (const offset of [-0.46, 0.46]) {
            const plume = createJetExhaustPlume({
              radius: 0.24,
              length: 1.65,
              hasAfterburner: false,
            });
            plume.group.position.set(px + offset, py, pz);
            gltf.scene.add(plume.group);
            this.glbExhaustPlumes.push(plume);
          }
        }

        addGlbWingtipNavLights(gltf.scene);
        this.glbLoaded = true;
        this.hasSolidClosedBayGlb = true;
        this.proceduralExterior.visible = false;
        this.gearGroup.visible = false;
        this.root.add(gltf.scene);

        this.setGearDeployed(this.gearAmount);
        this.setBayOpen(this.bayAmount);
      },
      undefined,
      () => {
        // GLB 로드 실패 시 기존 프로시저럴 외형 자동 유지
      }
    );
  }

  public override setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.boardingStairGroup.visible = this.gearAmount > 0.5;

    if (this.glbLoaded) {
      this.gearGroup.visible = false;
      const showGear = this.gearAmount > 0.12;
      const retractY = (1 - this.gearAmount) * 1.35;
      for (const node of this.glbGearNodes) {
        node.visible = showGear;
        node.position.y = node.name.endsWith('Door') ? 0 : retractY;
      }
      return;
    }

    super.setGearDeployed(amount);
  }

  public setBayOpen(amount: number): void {
    this.bayAmount = THREE.MathUtils.clamp(amount, 0, 1);
    const angle = this.bayAmount * 1.45;
    this.bayDoorL.rotation.z = -angle;
    this.bayDoorR.rotation.z = angle;
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    this.pulsePhase += dt * 34;
    const list = this.glbLoaded ? this.glbExhaustPlumes : this.proceduralExhaustPlumes;
    for (const plume of list) {
      updateJetExhaustPlume(plume, throttle, false, this.pulsePhase);
    }
  }

  public setControlSurfaces(pitch: number, roll: number, yaw: number): void {
    if (this.glbLoaded) {
      if (this.glbRudder) {
        this.glbRudder.rotation.y = yaw * 0.35;
      }
      for (const elev of this.glbElevators) {
        const isLeft = elev.name.startsWith('L');
        elev.rotation.x = pitch * 0.25 + (isLeft ? roll : -roll) * 0.14;
      }
      return;
    }

    this.elevatorGroup.rotation.x = pitch * 0.32;
    this.elevatorGroup.rotation.z = roll * 0.18;
    this.rudderGroup.rotation.y = yaw * 0.35;
  }
}
