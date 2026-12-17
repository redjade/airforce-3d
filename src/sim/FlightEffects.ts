import * as THREE from 'three';
import type { AircraftId } from '../types';
import { AIRCRAFT_SPECS } from '../data/aircraftSpecs';

interface SmokePuff {
  mesh: THREE.Mesh;
  ageSec: number;
  maxAgeSec: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  velocity: THREE.Vector3;
}

/**
 * 비행 사실성 이펙트 (고고도 비행운, 고중력 날개끝 응결 와류, 착륙 타이어 연기, 마하 1 음속 돌파 베이퍼 콘)
 */
export class FlightEffects {
  public readonly effectsGroup = new THREE.Group();

  private readonly sharedGeo = new THREE.SphereGeometry(1, 7, 7);
  private readonly puffs: SmokePuff[] = [];
  private readonly maxPuffs = 120;
  private spawnAccum = 0;

  private readonly vaporCone: THREE.Mesh;
  private vaporTimer = 0;

  private readonly tmpWorld = new THREE.Vector3();

  constructor() {
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xeef6ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vaporCone = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 8.2, 20, 1, true),
      coneMat
    );
    this.vaporCone.rotation.x = -Math.PI / 2;
    this.vaporCone.visible = false;
    this.effectsGroup.add(this.vaporCone);
  }

  public triggerMachCone(): void {
    this.vaporTimer = 1.25;
    this.vaporCone.visible = true;
  }

  public spawnTouchdownSmoke(planePos: THREE.Vector3, planeQuat: THREE.Quaternion, aircraftId: AircraftId): void {
    const offsets =
      aircraftId === 'b52'
        ? [new THREE.Vector3(-0.9, 0.3, 6), new THREE.Vector3(0.9, 0.3, 6)]
        : aircraftId === 'b17'
        ? [new THREE.Vector3(-3.15, 0.3, -5.45), new THREE.Vector3(3.15, 0.3, -5.45)]
        : aircraftId === 'b25'
        ? [new THREE.Vector3(-2.9, 0.3, -1.1), new THREE.Vector3(2.9, 0.3, -1.1)]
        : aircraftId === 'b2'
        ? [new THREE.Vector3(-4.4, 0.4, 1.2), new THREE.Vector3(4.4, 0.4, 1.2)]
        : aircraftId === 'a10'
        ? [new THREE.Vector3(-2.3, 0.3, 0.5), new THREE.Vector3(2.3, 0.3, 0.5)]
        : aircraftId === 'f80' ||
          aircraftId === 'p51d' ||
          aircraftId === 'f86' ||
          aircraftId === 'f16' ||
          aircraftId === 'f15' ||
          aircraftId === 'f22'
        ? [new THREE.Vector3(-1.5, 0.3, 0.5), new THREE.Vector3(1.5, 0.3, 0.5)]
        : [new THREE.Vector3(-2.1, 0.3, 0.5), new THREE.Vector3(2.1, 0.3, 0.5)];

    for (const local of offsets) {
      for (let i = 0; i < 4; i++) {
        this.tmpWorld.copy(local).applyQuaternion(planeQuat).add(planePos);
        this.spawnPuff(
          this.tmpWorld,
          new THREE.Vector3((Math.random() - 0.5) * 4, 0.8 + Math.random() * 1.5, 4 + Math.random() * 4),
          0xdbe2e8,
          0.9,
          4.2,
          1.1,
          0.55
        );
      }
    }
  }

  public update(
    dt: number,
    piloting: boolean,
    aircraftId: AircraftId,
    planePos: THREE.Vector3,
    planeQuat: THREE.Quaternion,
    altitudeM: number,
    speedMps: number,
    gLoad: number,
    onGround: boolean
  ): void {
    const clampedDt = Math.min(0.05, dt);

    // 1. 마하 1.0 천음속 베이퍼 콘
    if (this.vaporTimer > 0 && piloting) {
      this.vaporTimer = Math.max(0, this.vaporTimer - clampedDt);
      const t = this.vaporTimer / 1.25;
      this.vaporCone.position.copy(planePos);
      this.vaporCone.quaternion.copy(planeQuat);
      this.vaporCone.rotateX(-Math.PI / 2);
      const s = 1 + (1 - t) * 0.45;
      this.vaporCone.scale.set(s, s, s);
      (this.vaporCone.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.42;
      if (this.vaporTimer === 0) this.vaporCone.visible = false;
    } else if (this.vaporCone.visible) {
      this.vaporCone.visible = false;
    }

    // 2. 고고도 비행운(4,500m+) & 고중력(2.6G+) 날개끝 응결 와류
    if (piloting && !onGround && speedMps > 45) {
      this.spawnAccum += clampedDt;
      if (this.spawnAccum >= 0.055) {
        this.spawnAccum = 0;

        if (altitudeM > 4500) {
          const tailOffset =
            aircraftId === 'b52'
              ? 22
              : aircraftId === 'c130'
              ? 14
              : aircraftId === 'b17' || aircraftId === 'f15'
              ? 9.5
              : aircraftId === 'f22'
              ? 9.0
              : aircraftId === 'b25' || aircraftId === 'f16' || aircraftId === 'b2'
              ? 7.5
              : aircraftId === 'a10'
              ? 6.5
              : aircraftId === 'f80' || aircraftId === 'p51d' || aircraftId === 'f86'
              ? 6.2
              : 15;
          const offsetsX =
            aircraftId === 'f80' || aircraftId === 'p51d' || aircraftId === 'f86' || aircraftId === 'f16'
              ? [0]
              : aircraftId === 'f15' || aircraftId === 'f22'
              ? [-0.75, 0.75]
              : aircraftId === 'a10'
              ? [-1.05, 1.05]
              : aircraftId === 'b2'
              ? [-3.2, -1.8, 1.8, 3.2]
              : aircraftId === 'b17'
              ? [-6.5, -3.0, 3.0, 6.5]
              : aircraftId === 'b25'
              ? [-2.9, 2.9]
              : aircraftId === 'b52'
              ? [-8.5, 8.5]
              : aircraftId === 'sr71'
              ? [-3.9, 3.9]
              : [-5.4, 5.4];
          for (const sx of offsetsX) {
            this.tmpWorld.set(sx, 1.5, tailOffset).applyQuaternion(planeQuat).add(planePos);
            this.spawnPuff(
              this.tmpWorld,
              new THREE.Vector3(0, 0, 0),
              0xf1f5f9,
              1.6,
              7.5,
              3.4,
              0.38
            );
          }
        }

        if (gLoad >= 2.6) {
          const halfSpan = AIRCRAFT_SPECS[aircraftId].wingspanM * 0.48;
          const tipZ =
            aircraftId === 'b52'
              ? 12
              : aircraftId === 'sr71'
              ? 10
              : aircraftId === 'b2'
              ? 8.8
              : aircraftId === 'f22'
              ? 2.2
              : aircraftId === 'b17'
              ? -0.5
              : aircraftId === 'b25' || aircraftId === 'f80'
              ? 0.2
              : 0.5;
          for (const sx of [-halfSpan, halfSpan]) {
            this.tmpWorld.set(sx, 2.5, tipZ).applyQuaternion(planeQuat).add(planePos);
            this.spawnPuff(
              this.tmpWorld,
              new THREE.Vector3(0, 0, 0),
              0xf8fafc,
              0.45,
              1.6,
              0.9,
              0.42
            );
          }
        }
      }
    }

    // 3. 활성 연기/비행운 입자 업데이트
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.ageSec += clampedDt;
      const t = p.ageSec / p.maxAgeSec;
      if (t >= 1) {
        this.effectsGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.velocity, clampedDt);
      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.mesh.scale.setScalar(scale);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.baseOpacity * (1 - t);
    }
  }

  private spawnPuff(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxAgeSec: number,
    baseOpacity: number
  ): void {
    if (this.puffs.length >= this.maxPuffs) {
      const oldest = this.puffs.shift();
      if (oldest) {
        this.effectsGroup.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(startScale);
    this.effectsGroup.add(mesh);

    this.puffs.push({
      mesh,
      ageSec: 0,
      maxAgeSec,
      startScale,
      endScale,
      baseOpacity,
      velocity: vel,
    });
  }

  public rebase(shiftX: number, shiftZ: number): void {
    for (const p of this.puffs) {
      p.mesh.position.x += shiftX;
      p.mesh.position.z += shiftZ;
    }
  }

  public clearAll(): void {
    for (const p of this.puffs) {
      this.effectsGroup.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.puffs.length = 0;
    this.vaporCone.visible = false;
    this.vaporTimer = 0;
    this.spawnAccum = 0;
  }
}
