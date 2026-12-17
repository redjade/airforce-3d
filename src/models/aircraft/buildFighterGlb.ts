import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../../data/aircraftSpecs';
import { createAircraftSkinTextures, createRokafRoundelTexture } from '../textures';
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
  createSweptTailFinMesh,
  updateJetExhaustPlume,
  type JetExhaustPlume,
} from './aeroGeometry';

interface NozzleSpec {
  x: number;
  y: number;
  z: number;
  radius: number;
  length: number;
  stealthSubtle?: boolean;
}

interface FighterConfig {
  id: 'p51d' | 'f86' | 'f16' | 'f15' | 'f22' | 'a10' | 'b2';
  glbFile: string;
  baseHex: string;
  metalness: number;
  roughness: number;
  wingSpanHalf: number;
  length: number;
  hasProp: boolean;
  noseY: number;
  nozzles: NozzleSpec[];
  wingTipPos: [number, number, number];
  tailTipPos: [number, number, number];
}

const FIGHTER_CONFIGS: Record<FighterConfig['id'], FighterConfig> = {
  p51d: {
    id: 'p51d',
    glbFile: 'p51d.glb',
    baseHex: '#9da7b2',
    metalness: 0.65,
    roughness: 0.28,
    wingSpanHalf: 5.64,
    length: 9.83,
    hasProp: true,
    noseY: 1.85,
    nozzles: [],
    wingTipPos: [-5.64, 1.5, -0.5],
    tailTipPos: [0, 3.8, 4.4],
  },
  f86: {
    id: 'f86',
    glbFile: 'f86.glb',
    baseHex: '#b8c3ce',
    metalness: 0.72,
    roughness: 0.26,
    wingSpanHalf: 5.65,
    length: 11.43,
    hasProp: false,
    noseY: 1.35,
    nozzles: [{ x: 0, y: 1.69, z: 4.82, radius: 0.30, length: 2.0 }],
    wingTipPos: [-5.65, 1.4, 0.9],
    tailTipPos: [0, 4.35, 5.1],
  },
  f16: {
    id: 'f16',
    glbFile: 'f16.glb',
    baseHex: '#6c7782',
    metalness: 0.36,
    roughness: 0.44,
    wingSpanHalf: 4.98,
    length: 15.06,
    hasProp: false,
    noseY: 1.5,
    nozzles: [{ x: 0, y: 1.80, z: 4.26, radius: 0.42, length: 3.4 }],
    wingTipPos: [-4.95, 1.5, 1.4],
    tailTipPos: [0, 4.9, 6.9],
  },
  f15: {
    id: 'f15',
    glbFile: 'f15.glb',
    baseHex: '#737f8c',
    metalness: 0.4,
    roughness: 0.42,
    wingSpanHalf: 6.52,
    length: 19.43,
    hasProp: false,
    noseY: 1.75,
    nozzles: [
      { x: -0.72, y: 2.02, z: 7.45, radius: 0.44, length: 3.8 },
      { x: 0.72, y: 2.02, z: 7.45, radius: 0.44, length: 3.8 },
    ],
    wingTipPos: [-6.5, 1.6, 1.8],
    tailTipPos: [0, 5.5, 8.8],
  },
  f22: {
    id: 'f22',
    glbFile: 'f22.glb',
    baseHex: '#7d8894',
    metalness: 0.42,
    roughness: 0.44,
    wingSpanHalf: 6.78,
    length: 18.92,
    hasProp: false,
    noseY: 1.65,
    nozzles: [
      { x: -0.69, y: 1.88, z: 6.95, radius: 0.42, length: 3.6 },
      { x: 0.69, y: 1.88, z: 6.95, radius: 0.42, length: 3.6 },
    ],
    wingTipPos: [-6.78, 1.5, 2.2],
    tailTipPos: [-1.45, 4.9, 8.2],
  },
  a10: {
    id: 'a10',
    glbFile: 'a10.glb',
    baseHex: '#7c858e',
    metalness: 0.26,
    roughness: 0.52,
    wingSpanHalf: 8.76,
    length: 16.26,
    hasProp: false,
    noseY: 1.45,
    nozzles: [
      { x: -1.47, y: 2.15, z: 4.90, radius: 0.36, length: 1.4, stealthSubtle: true },
      { x: 1.47, y: 2.15, z: 4.90, radius: 0.36, length: 1.4, stealthSubtle: true },
    ],
    wingTipPos: [-8.76, 1.4, 0.4],
    tailTipPos: [-2.2, 4.3, 7.6],
  },
  b2: {
    id: 'b2',
    glbFile: 'b2.glb',
    baseHex: '#3f4750',
    metalness: 0.3,
    roughness: 0.56,
    wingSpanHalf: 26.2,
    length: 21.0,
    hasProp: false,
    noseY: 1.85,
    nozzles: [
      { x: -4.56, y: 2.58, z: 2.55, radius: 0.20, length: 0.95, stealthSubtle: true },
      { x: -3.45, y: 2.58, z: 2.55, radius: 0.20, length: 0.95, stealthSubtle: true },
      { x: 3.45, y: 2.58, z: 2.55, radius: 0.20, length: 0.95, stealthSubtle: true },
      { x: 4.56, y: 2.58, z: 2.55, radius: 0.20, length: 0.95, stealthSubtle: true },
    ],
    wingTipPos: [-26.2, 1.4, 8.8],
    tailTipPos: [0, 2.2, 10.2],
  },
};

export class FighterGlbAssembly extends BaseAircraftAssembly {
  private readonly cfg: FighterConfig;
  private readonly proceduralExterior = new THREE.Group();
  private readonly ladderGroup = new THREE.Group();
  private readonly exhaustPlumes: JetExhaustPlume[] = [];
  private propFallback: THREE.Group | null = null;
  private pulsePhase = 0;

  private glbLoaded = false;
  private glbGearGroup: THREE.Object3D | null = null;
  private glbProp: THREE.Object3D | null = null;

  constructor(id: FighterConfig['id']) {
    super(AIRCRAFT_SPECS[id]);
    this.cfg = FIGHTER_CONFIGS[id];
    this.root.add(this.proceduralExterior, this.ladderGroup);

    const skin = createAircraftSkinTextures({
      baseHex: this.cfg.baseHex,
      panelDelta: 9,
      seamAlpha: 0.35,
      weathering: 0.3,
      repeatX: 2,
      repeatY: 2,
    });
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.02,
      metalness: this.cfg.metalness,
      roughness: this.cfg.roughness,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x222830,
      metalness: 0.5,
      roughness: 0.45,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x99d6f2,
      transparent: true,
      opacity: 0.36,
      roughness: 0.05,
      clearcoat: 1,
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

    const halfL = this.cfg.length * 0.5;
    const rad =
      id === 'b2'
        ? 1.35
        : id === 'f15' || id === 'f22'
        ? 0.92
        : id === 'a10'
        ? 0.85
        : id === 'f16'
        ? 0.65
        : 0.68;
    const fuseProfile = [
      new THREE.Vector2(0.02, -halfL),
      new THREE.Vector2(rad * 0.62, -halfL * 0.62),
      new THREE.Vector2(rad, -halfL * 0.2),
      new THREE.Vector2(rad, halfL * 0.5),
      new THREE.Vector2(rad * 0.72, halfL * 0.95),
      new THREE.Vector2(rad * 0.4, halfL),
    ];
    const fuse = new THREE.Mesh(new THREE.LatheGeometry(fuseProfile, 18), bodyMat);
    fuse.rotation.x = Math.PI / 2;
    fuse.position.set(0, this.cfg.noseY, 0);
    fuse.castShadow = true;
    this.proceduralExterior.add(fuse);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.72, 12, 8), glassMat);
    canopy.scale.set(0.82, 0.75, 2.25);
    canopy.position.set(0, this.cfg.noseY + rad * 0.85, -halfL * 0.35);
    this.proceduralExterior.add(canopy);

    for (const side of [-1, 1] as const) {
      const wing = createAirfoilWingMesh({
        side,
        rootX: rad * 0.75,
        span: this.cfg.wingSpanHalf - rad * 0.75,
        rootChord: this.cfg.length * 0.32,
        tipChord: this.cfg.length * 0.14,
        rootZ: -this.cfg.length * 0.1,
        sweepZ: id === 'p51d' ? 0.35 : 1.75,
        rootY: this.cfg.noseY - 0.08,
        dihedralY: id === 'p51d' ? 0.32 : -0.05,
        thicknessRatio: 0.08,
        camber: 0.015,
        material: bodyMat,
      });
      this.proceduralExterior.add(wing);

      const roundel = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), roundelMat);
      roundel.rotation.x = -Math.PI / 2;
      roundel.position.set(side * this.cfg.wingSpanHalf * 0.6, this.cfg.noseY + 0.12, 0.2);
      this.proceduralExterior.add(roundel);

      if (id === 'f15' || id === 'f22' || id === 'a10') {
        const fin = createSweptTailFinMesh({
          height: id === 'a10' ? 2.65 : 3.1,
          rootChord: id === 'a10' ? 2.1 : 2.8,
          tipChord: 1.0,
          sweepZ: id === 'a10' ? 0.45 : 1.15,
          thicknessRatio: 0.07,
          material: bodyMat,
        });
        fin.position.set(
          side * (id === 'a10' ? 2.15 : 1.45),
          this.cfg.noseY + 0.45,
          halfL * (id === 'a10' ? 0.72 : 0.45)
        );
        this.proceduralExterior.add(fin);
      }
    }

    if (id !== 'f15' && id !== 'f22' && id !== 'a10' && id !== 'b2') {
      const vTail = createSweptTailFinMesh({
        height: 2.6,
        rootChord: 2.3,
        tipChord: 0.9,
        sweepZ: 1.0,
        thicknessRatio: 0.07,
        material: bodyMat,
      });
      vTail.position.set(0, this.cfg.noseY + rad * 0.5, halfL * 0.52);
      this.proceduralExterior.add(vTail);
    }

    if (this.cfg.hasProp) {
      const propG = new THREE.Group();
      propG.position.set(0, this.cfg.noseY, -halfL - 0.15);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 14), darkMat);
      spinner.rotation.x = -Math.PI / 2;
      propG.add(spinner);
      const tipMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      for (let b = 0; b < 4; b++) {
        const holder = new THREE.Group();
        holder.rotation.z = (b / 4) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.45, 0.03), darkMat);
        blade.position.y = 0.85;
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.032), tipMat);
        tip.position.y = 1.6;
        holder.add(blade, tip);
        propG.add(holder);
      }
      this.proceduralExterior.add(propG);
      this.propFallback = propG;
    }

    // 착륙장치 폴백
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.25 });
    for (const mx of [-1.45, 1.45]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), hubMat);
      strut.position.set(mx, 0.72, 0.2);
      const wheel = createDetailedWheel(0.32, 0.18, tireMat, hubMat);
      wheel.position.set(mx, 0.32, 0.2);
      this.gearGroup.add(strut, wheel);
    }
    const auxWheel = createDetailedWheel(0.22, 0.14, tireMat, hubMat);
    auxWheel.position.set(0, 0.22, id === 'p51d' ? halfL * 0.75 : -halfL * 0.55);
    this.gearGroup.add(auxWheel);

    // 제트 후연 & 애프터버너 플룸 (개방형 테이퍼 가산 혼합 플룸)
    for (const nozzle of this.cfg.nozzles) {
      const plume = createJetExhaustPlume({
        radius: nozzle.radius,
        length: nozzle.length,
        hasAfterburner: this.spec.physics.hasAfterburner,
        stealthSubtle: nozzle.stealthSubtle,
        shockDiamondCount: this.spec.physics.hasAfterburner ? 2 : 0,
      });
      plume.group.position.set(nozzle.x, nozzle.y, nozzle.z);
      this.root.add(plume.group);
      this.exhaustPlumes.push(plume);
    }

    // 조종석 노란 탑승 사다리
    const [bx, , bz] = this.spec.boardingPointLocal;
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 });
    const railL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 6), ladderMat);
    railL.position.set(bx + 0.1, 0.75, bz - 0.16);
    railL.rotation.z = -0.22;
    const railR = railL.clone();
    railR.position.z = bz + 0.16;
    this.ladderGroup.add(railL, railR);

    addNavLights(
      this.proceduralExterior,
      this.cfg.wingTipPos,
      [-this.cfg.wingTipPos[0], this.cfg.wingTipPos[1], this.cfg.wingTipPos[2]],
      this.cfg.tailTipPos
    );

    this.setBayOpen(1);
    this.loadGlbExterior();
  }

  private loadGlbExterior(): void {
    loadExternalAircraftGlb(this.cfg.glbFile, (gltf) => {
      const glassMat = createGlbCanopyGlassMaterial();
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isGlass = obj.name === 'Glass' || obj.parent?.name === 'Glass';
          const isGear = obj.name === 'GearGroup' || obj.parent?.name === 'GearGroup';
          obj.castShadow = !isGlass;
          obj.receiveShadow = true;
          if (isGlass) {
            obj.material = glassMat;
          }
          // f16.glb 양면(DoubleSide) 잔여 배기 원판/튜브(z=2.75~8.75) 및 단면 잔여 삼각형(z>5.8) 제거
          if (this.cfg.id === 'f16' && !isGear && !isGlass) {
            const mat = obj.material;
            const isDoubleSided = Array.isArray(mat)
              ? mat.some((m) => m.side === THREE.DoubleSide)
              : mat.side === THREE.DoubleSide;
            const zCutoff = isDoubleSided ? 2.0 : 5.8;
            const geo = obj.geometry;
            const idx = geo.getIndex();
            const pos = geo.getAttribute('position');
            if (idx && pos) {
              const kept: number[] = [];
              let stripped = false;
              for (let i = 0; i < idx.count; i += 3) {
                const a = idx.getX(i);
                const b = idx.getX(i + 1);
                const c = idx.getX(i + 2);
                if (pos.getZ(a) > zCutoff || pos.getZ(b) > zCutoff || pos.getZ(c) > zCutoff) {
                  stripped = true;
                } else {
                  kept.push(a, b, c);
                }
              }
              if (stripped) {
                geo.setIndex(kept);
                geo.computeBoundingBox();
                geo.computeBoundingSphere();
              }
            }
          }
        }
        if (obj.name === 'GearGroup') this.glbGearGroup = obj;
        else if (obj.name === 'Prop') this.glbProp = obj;
      });
      addGlbWingtipNavLights(gltf.scene);
      this.root.add(gltf.scene);
      this.glbLoaded = true;
      if (this.spec.id === 'b2' || this.spec.id === 'f22') {
        this.hasSolidClosedBayGlb = true;
      }
      this.proceduralExterior.visible = false;
      this.gearGroup.visible = false;
      this.setGearDeployed(this.gearAmount);
      this.setBayOpen(this.bayAmount);
    });
  }

  public override setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.ladderGroup.visible = this.bayAmount > 0.35 && this.gearAmount > 0.5;
    if (this.glbLoaded) {
      this.gearGroup.visible = false;
      const show = this.gearAmount > 0.12;
      if (this.glbGearGroup) {
        this.glbGearGroup.visible = show;
        this.glbGearGroup.position.y = (1 - this.gearAmount) * 1.1;
      }
      return;
    }
    super.setGearDeployed(amount);
  }

  public setBayOpen(amount: number): void {
    this.bayAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.ladderGroup.visible = this.bayAmount > 0.35 && this.gearAmount > 0.5;
    this.ladderGroup.scale.y = Math.max(0.05, this.bayAmount);
    this.syncBayWeaponVisibility();
  }

  public setThrottle(throttle: number, afterburner: boolean, dt: number): void {
    if (this.cfg.hasProp) {
      const spin = 9 + throttle * 45;
      if (this.glbLoaded && this.glbProp) {
        this.glbProp.rotation.z += spin * dt;
      } else if (this.propFallback) {
        this.propFallback.rotation.z += spin * dt;
      }
      return;
    }
    this.pulsePhase += dt * 34;
    for (const plume of this.exhaustPlumes) {
      updateJetExhaustPlume(plume, throttle, afterburner, this.pulsePhase);
    }
  }

  public setControlSurfaces(_pitch: number, _roll: number, _yaw: number): void {}
}

export class P51DAssembly extends FighterGlbAssembly {
  constructor() {
    super('p51d');
  }
}

export class F86Assembly extends FighterGlbAssembly {
  constructor() {
    super('f86');
  }
}

export class F16Assembly extends FighterGlbAssembly {
  constructor() {
    super('f16');
  }
}

export class F15Assembly extends FighterGlbAssembly {
  constructor() {
    super('f15');
  }
}

export class F22Assembly extends FighterGlbAssembly {
  constructor() {
    super('f22');
  }
}

export class A10Assembly extends FighterGlbAssembly {
  constructor() {
    super('a10');
  }
}

export class B2Assembly extends FighterGlbAssembly {
  constructor() {
    super('b2');
  }
}
