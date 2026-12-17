import * as THREE from 'three';
import { finishAirframe } from './finishes';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AircraftSpec, HardpointSpec, WalkableSurface, WeaponSpec } from '../../types';
import { createWeaponMesh } from '../weaponsMesh';

const PYLON_MAT = new THREE.MeshStandardMaterial({
  color: 0x334155,
  roughness: 0.45,
  metalness: 0.55,
});

export function createGlbCanopyGlassMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x8cc9ec,
    transparent: true,
    opacity: 0.3,
    roughness: 0.06,
    metalness: 0.1,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
  });
}

export function loadExternalAircraftGlb(
  modelFileName: string,
  onLoaded: (gltf: GLTF) => void
): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  const base = import.meta.env.BASE_URL ?? '/';
  const url = `${base.endsWith('/') ? base : `${base}/`}models/${modelFileName}`;
  const loader = new GLTFLoader();
  loader.load(url, gltf => {
    finishAirframe(gltf.scene, modelFileName);
    onLoaded(gltf);
  }, undefined, () => {
    // GLB 로드 실패 시 프로시저럴 외형 자동 유지
  });
}

export interface AircraftAssembly {
  readonly spec: AircraftSpec;
  readonly root: THREE.Group;
  readonly cockpitEyeAnchor: THREE.Object3D;
  readonly interiorCameraAnchor: THREE.Object3D;
  readonly hardpointMounts: Map<string, THREE.Object3D>;
  setBayOpen(amount: number): void;
  setGearDeployed(amount: number): void;
  setThrottle(throttle: number, afterburner: boolean, dt: number): void;
  setControlSurfaces(pitch: number, roll: number, yaw: number): void;
  setGroundStance?(onGround: boolean, speedMps: number, dt: number): void;
  mountWeapons(weapon: WeaponSpec, count: number): void;
  getWorldWalkableSurfaces(): Array<{
    surface: WalkableSurface;
    worldMatrixInv: THREE.Matrix4;
    worldMatrix: THREE.Matrix4;
  }>;
}

export abstract class BaseAircraftAssembly implements AircraftAssembly {
  public readonly spec: AircraftSpec;
  public readonly root = new THREE.Group();
  public readonly cockpitEyeAnchor = new THREE.Object3D();
  public readonly interiorCameraAnchor = new THREE.Object3D();
  public readonly hardpointMounts = new Map<string, THREE.Object3D>();
  private readonly hardpointSpecs = new Map<string, HardpointSpec>();

  protected readonly hardpointsGroup = new THREE.Group();
  protected gearGroup = new THREE.Group();
  protected bayAmount = 1;
  protected gearAmount = 1;
  protected hasSolidClosedBayGlb = false;

  private readonly tmpInv = new THREE.Matrix4();

  constructor(spec: AircraftSpec) {
    this.spec = spec;
    this.cockpitEyeAnchor.position.set(...spec.cockpitEyeLocal);
    this.interiorCameraAnchor.position.set(...spec.interiorViewLocal);
    this.root.add(this.cockpitEyeAnchor, this.interiorCameraAnchor, this.gearGroup, this.hardpointsGroup);

    for (const hp of spec.hardpoints) {
      const mount = new THREE.Object3D();
      mount.name = `hardpoint_${hp.id}`;
      mount.position.set(...hp.localPosition);
      this.hardpointsGroup.add(mount);
      this.hardpointMounts.set(hp.id, mount);
      this.hardpointSpecs.set(hp.id, hp);
    }
  }

  protected reparentHardpointsTo(parent: THREE.Object3D, offsetZ = 0): void {
    this.hardpointsGroup.position.set(0, 0, offsetZ);
    parent.add(this.hardpointsGroup);
  }

  protected syncBayWeaponVisibility(): void {
    for (const [id, mount] of this.hardpointMounts.entries()) {
      const hp = this.hardpointSpecs.get(id);
      if (!hp) continue;
      if (hp.zone === 'bay' && hp.pylonTopY === undefined) {
        // 외부 GLB 동체 하부가 막힌 폭탄창(B-52/B-2/F-22/SR-71/B-17/Ju88)은 외피 관통 방지
        mount.visible = !this.hasSolidClosedBayGlb && this.bayAmount > 0.18;
      } else if (hp.zone === 'cargo') {
        mount.visible = this.bayAmount > 0.18;
      } else {
        mount.visible = true;
      }
    }
  }

  public abstract setBayOpen(amount: number): void;
  public abstract setThrottle(throttle: number, afterburner: boolean, dt: number): void;
  public abstract setControlSurfaces(pitch: number, roll: number, yaw: number): void;
  public setGroundStance(_onGround: boolean, _speedMps: number, _dt: number): void {}

  public setGearDeployed(amount: number): void {
    this.gearAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this.gearGroup.visible = this.gearAmount > 0.08;
    this.gearGroup.scale.y = Math.max(0.05, this.gearAmount);
  }

  public mountWeapons(weapon: WeaponSpec, count: number): void {
    // 기존 장착 무장 제거
    for (const mount of this.hardpointMounts.values()) {
      while (mount.children.length > 0) {
        mount.remove(mount.children[0]);
      }
    }

    const matching = this.spec.hardpoints.filter((h) => h.zone === weapon.preferredZone);
    const others = this.spec.hardpoints.filter((h) => h.zone !== weapon.preferredZone);
    const ordered = [...matching, ...others];

    const toMount = Math.min(count, ordered.length);
    for (let i = 0; i < toMount; i++) {
      const hp = ordered[i];
      const mount = this.hardpointMounts.get(hp.id);
      if (!mount) continue;
      const storeMesh = createWeaponMesh(weapon.id);
      if (hp.pylonTopY !== undefined) {
        const dy = hp.pylonTopY - hp.localPosition[1];
        if (Math.abs(dy) > 0.08) {
          const strutLen = Math.abs(dy) + 0.08;
          const chord = hp.zone === 'dorsal' ? 1.85 : 0.92;
          const strut = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, strutLen, chord),
            PYLON_MAT
          );
          strut.position.y = dy * 0.5 + (dy > 0 ? 0.04 : -0.04);
          strut.castShadow = true;
          const brace = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.06, 0.42),
            PYLON_MAT
          );
          brace.position.y = dy > 0 ? 0.14 : -0.14;
          storeMesh.add(strut, brace);
        }
      }
      mount.add(storeMesh);
    }
    this.syncBayWeaponVisibility();
  }

  public getWorldWalkableSurfaces(): Array<{
    surface: WalkableSurface;
    worldMatrixInv: THREE.Matrix4;
    worldMatrix: THREE.Matrix4;
  }> {
    this.root.updateMatrixWorld(false);
    this.tmpInv.copy(this.root.matrixWorld).invert();
    return this.spec.walkableSurfaces.map((surface) => ({
      surface,
      worldMatrix: this.root.matrixWorld.clone(),
      worldMatrixInv: this.tmpInv.clone(),
    }));
  }
}
