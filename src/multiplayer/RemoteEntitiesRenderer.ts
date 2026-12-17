import * as THREE from 'three';
import { NorthernAssembly } from '../models/aircraft/NorthernAssembly';
import { fleetSlot, isOriginal } from '../data/fleets';
import { AIRCRAFT_SPECS } from '../data/aircraftSpecs';
import { CombatModelCache } from '../sim/combat/CombatModelCache';
import { ENEMY_COMBAT_CATALOG } from '../sim/combat/combatCatalog';
import type { AircraftId, EnemyAircraftId } from '../types';
import type { MpPlaneState, TeamId } from './protocol';

interface RemotePlaneVisual {
  id: string;
  aircraftId: string;
  team: TeamId;
  root: THREE.Group;
  modelNode: THREE.Group;
  northern?: NorthernAssembly;
  farBeacon: THREE.Mesh;
  tagDot: THREE.Mesh;
  props: THREE.Object3D[];
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentQuat: THREE.Quaternion;
  targetQuat: THREE.Quaternion;
  velocity: THREE.Vector3;
  speedMps: number;
  downed: boolean;
}

interface RemoteTracer {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  ageSec: number;
  maxAgeSec: number;
}

/**
 * 멀티플레이 원격 기체(아군·적군·AI 호위기·AI 인계 기체) 및 예광탄 렌더러.
 * 방에서 실제로 사용 중인 기종 GLB만 CombatModelCache로 지연 로딩합니다.
 */
export class RemoteEntitiesRenderer {
  public readonly group = new THREE.Group();
  constructor(private readonly modelCache = new CombatModelCache()) {}
  private readonly planes = new Map<string, RemotePlaneVisual>();
  private readonly tracers: RemoteTracer[] = [];
  private readonly tracerGeo = new THREE.BoxGeometry(0.18, 0.18, 4.4);
  private readonly tracerMatA = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private readonly tracerMatB = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private hostPlaneId: string | null = null;

  public mobileLightMode = false;

  public setHostPlaneId(planeId: string | null): void {
    this.hostPlaneId = planeId;
  }

  public clear(): void {
    for (const p of this.planes.values()) {
      this.group.remove(p.root);
    }
    this.planes.clear();
    for (const t of this.tracers) {
      this.group.remove(t.mesh);
    }
    this.tracers.length = 0;
  }

  public syncPlanes(
    serverPlanes: MpPlaneState[],
    excludePlaneId: string | null,
    worldOffsetX: number,
    worldOffsetZ: number
  ): void {
    const seenIds = new Set<string>();

    for (const sp of serverPlanes) {
      if (excludePlaneId && sp.id === excludePlaneId) continue;
      seenIds.add(sp.id);

      let vis = this.planes.get(sp.id);
      if (!vis || vis.aircraftId !== sp.aircraftId || vis.team !== sp.team) {
        if (vis) this.group.remove(vis.root);
        vis = this.createPlaneVisual(sp, worldOffsetX, worldOffsetZ);
        this.planes.set(sp.id, vis);
        this.group.add(vis.root);
      }

      vis.targetPos.set(sp.x + worldOffsetX, sp.y, sp.z + worldOffsetZ);
      this.euler.set(sp.pitch, sp.yaw, sp.roll, 'YXZ');
      vis.targetQuat.setFromEuler(this.euler);
      vis.velocity.set(sp.vx, sp.vy, sp.vz);
      vis.speedMps = sp.speedMps;
      vis.northern?.setGearDeployed(sp.onGround ? 1 : 0);
      vis.downed = sp.downedSec > 0;
      vis.root.visible = !vis.downed;
    }

    for (const [id, vis] of Array.from(this.planes.entries())) {
      if (!seenIds.has(id)) {
        this.group.remove(vis.root);
        this.planes.delete(id);
      }
    }
  }

  public spawnTracer(
    team: TeamId,
    pos: THREE.Vector3,
    vel: THREE.Vector3
  ): void {
    const mesh = new THREE.Mesh(
      this.tracerGeo,
      team === 'A' ? this.tracerMatA : this.tracerMatB
    );
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(vel));
    this.group.add(mesh);
    this.tracers.push({ mesh, velocity: vel.clone(), ageSec: 0, maxAgeSec: 1.4 });
  }

  public rebase(shiftX: number, shiftZ: number): void {
    for (const p of this.planes.values()) {
      p.currentPos.x += shiftX;
      p.currentPos.z += shiftZ;
      p.targetPos.x += shiftX;
      p.targetPos.z += shiftZ;
      p.root.position.copy(p.currentPos);
    }
    for (const t of this.tracers) {
      t.mesh.position.x += shiftX;
      t.mesh.position.z += shiftZ;
    }
  }

  public step(dt: number, cameraPos: THREE.Vector3): void {
    const alpha = Math.min(1, dt * 12);
    for (const p of this.planes.values()) {
      // 미세 외삽 + 부드러운 보간
      p.targetPos.addScaledVector(p.velocity, dt * 0.45);
      p.currentPos.lerp(p.targetPos, alpha);
      p.currentQuat.slerp(p.targetQuat, alpha);
      p.root.position.copy(p.currentPos);
      p.root.quaternion.copy(p.currentQuat);

      for (let i = 0; i < p.props.length; i++) {
        p.props[i].rotation.z += dt * 32 * (i % 2 === 0 ? 1 : -1);
      }

      const isHostPlane = this.hostPlaneId !== null && p.id === this.hostPlaneId;
      if (isHostPlane) {
        p.modelNode.visible = true;
        p.farBeacon.visible = false;
        p.tagDot.visible = false;
      } else if (this.mobileLightMode) {
        const dist = p.currentPos.distanceTo(cameraPos);
        const far = dist > 550;
        p.modelNode.visible = !far;
        p.farBeacon.visible = far;
        p.tagDot.visible = true;
      } else {
        p.modelNode.visible = true;
        p.farBeacon.visible = false;
        p.tagDot.visible = true;
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.ageSec += dt;
      t.mesh.position.addScaledVector(t.velocity, dt);
      if (t.ageSec >= t.maxAgeSec || t.mesh.position.y <= 0) {
        this.group.remove(t.mesh);
        this.tracers.splice(i, 1);
      }
    }
  }

  public getInterpolatedTransform(planeId: string): {
    aircraftId: string;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    velocity: THREE.Vector3;
    speedMps: number;
  } | null {
    const p = this.planes.get(planeId);
    if (!p) return null;
    return {
      aircraftId: p.aircraftId,
      position: p.currentPos,
      quaternion: p.currentQuat,
      velocity: p.velocity,
      speedMps: p.speedMps,
    };
  }

  private createPlaneVisual(
    sp: MpPlaneState,
    worldOffsetX: number,
    worldOffsetZ: number
  ): RemotePlaneVisual {
    const root = new THREE.Group();
    const northern = sp.team === 'B' && (sp.kind === 'human' || sp.kind === 'ai_takeover' || isOriginal(sp.aircraftId))
      ? new NorthernAssembly(fleetSlot(sp.aircraftId), this.modelCache, false) : undefined;
    const props: THREE.Object3D[] = northern?.props ?? [];
    const friendlySpec = AIRCRAFT_SPECS[sp.aircraftId as AircraftId];
    const enemySpec = ENEMY_COMBAT_CATALOG[sp.aircraftId as EnemyAircraftId];

    const wingspanM = friendlySpec?.wingspanM ?? enemySpec?.wingspanM ?? 14;
    const lengthM = friendlySpec?.lengthM ?? enemySpec?.lengthM ?? 16;
    const glbFile = enemySpec?.glbFile ?? `${sp.aircraftId}.glb`;
    const colorHex = sp.team === 'A' ? 0x3b82f6 : 0xef4444;

    const modelNode = northern?.root ?? this.modelCache.instantiate(
      glbFile,
      wingspanM,
      lengthM,
      enemySpec?.primaryColorHex ?? colorHex,
      sp.hasPropellers,
      (list) => props.push(...list)
    );
    root.add(modelNode);

    const farBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 6, 6),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    farBeacon.visible = false;
    root.add(farBeacon);

    // 팀 식별 상단 비콘
    const tagDot = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.35, 2.6),
      new THREE.MeshBasicMaterial({ color: sp.team === 'A' ? 0x38bdf8 : 0xf87171 })
    );
    tagDot.position.set(0, 4.2, 0);
    root.add(tagDot);

    const initPos = new THREE.Vector3(sp.x + worldOffsetX, sp.y, sp.z + worldOffsetZ);
    this.euler.set(sp.pitch, sp.yaw, sp.roll, 'YXZ');
    const initQuat = new THREE.Quaternion().setFromEuler(this.euler);
    root.position.copy(initPos);
    root.quaternion.copy(initQuat);

    return {
      id: sp.id,
      aircraftId: sp.aircraftId,
      team: sp.team,
      root,
      modelNode,
      northern,
      farBeacon,
      tagDot,
      props,
      currentPos: initPos.clone(),
      targetPos: initPos.clone(),
      currentQuat: initQuat.clone(),
      targetQuat: initQuat.clone(),
      velocity: new THREE.Vector3(sp.vx, sp.vy, sp.vz),
      speedMps: sp.speedMps,
      downed: sp.downedSec > 0,
    };
  }
}
