import * as THREE from 'three';
import type { RepairStatusItem } from '../../types';

export type AirDefenseFaction = 'friendly' | 'enemy';
export type AirDefenseKind = 'aaa' | 'sam';

export interface AirDefenseSite {
  id: string;
  name: string;
  faction: AirDefenseFaction;
  kind: AirDefenseKind;
  initialX: number;
  initialZ: number;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  repairRemainingSec: number;
  repairTotalSec: number;
  fireCooldown: number;
  lockAccumSec: number;
  lockedTargetId: string | null;
  group: THREE.Group;
  turretPivot: THREE.Object3D;
  radarPivot: THREE.Object3D | null;
  intactGroup: THREE.Group;
  wreckGroup: THREE.Group;
  repairGroup: THREE.Group;
  repairBeacon: THREE.Mesh;
  repairSpark: THREE.Mesh;
}

export interface DefenseTrackTarget {
  id: string;
  faction: AirDefenseFaction;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  altitudeM: number;
  isPlayer: boolean;
}

const SITE_BLUEPRINTS: Array<{
  id: string;
  name: string;
  faction: AirDefenseFaction;
  kind: AirDefenseKind;
  x: number;
  z: number;
  maxHp: number;
}> = [
  // 아군 기지 2계층 방공망 (근거리 AAA 2 + 중거리 SAM 2)
  { id: 'f_aaa_w', name: '아군 서부 40mm 대공포(AAA)', faction: 'friendly', kind: 'aaa', x: -180, z: -140, maxHp: 180 },
  { id: 'f_aaa_e', name: '아군 동부 40mm 대공포(AAA)', faction: 'friendly', kind: 'aaa', x: 195, z: -950, maxHp: 180 },
  { id: 'f_sam_n', name: '아군 북부 천궁 SAM 포대', faction: 'friendly', kind: 'sam', x: -70, z: -1350, maxHp: 220 },
  { id: 'f_sam_s', name: '아군 남부 천궁 SAM 포대', faction: 'friendly', kind: 'sam', x: -150, z: 290, maxHp: 220 },

  // 적군 북부 기지 2계층 방공망 (근거리 AAA 2 + 중거리 SAM 2)
  { id: 'e_aaa_w', name: '적 기지 서부 대공포(AAA)', faction: 'enemy', kind: 'aaa', x: 120, z: -17420, maxHp: 160 },
  { id: 'e_aaa_e', name: '적 기지 동부 대공포(AAA)', faction: 'enemy', kind: 'aaa', x: 490, z: -19480, maxHp: 160 },
  { id: 'e_sam_n', name: '적 기지 북부 SA-6 SAM 포대', faction: 'enemy', kind: 'sam', x: 140, z: -19350, maxHp: 200 },
  { id: 'e_sam_s', name: '적 기지 남부 SA-6 SAM 포대', faction: 'enemy', kind: 'sam', x: 470, z: -17650, maxHp: 200 },
];

export const AAA_RANGE_M = 3400;
export const AAA_MAX_ALT_M = 4600;
export const SAM_RANGE_M = 7800;
export const SAM_MIN_ALT_M = 90; // 초저고도 침투 시 지형 차폐로 SAM 락온 회피 가능
export const SAM_LOCK_DURATION_SEC = 2.6;
export const AAA_REPAIR_DURATION_SEC = 55;
export const SAM_REPAIR_DURATION_SEC = 65;

export class AirDefenseSystem {
  public readonly group = new THREE.Group();
  public readonly sites: AirDefenseSite[] = [];
  private worldOffsetX = 0;
  private worldOffsetZ = 0;
  private elapsed = 0;

  constructor() {
    for (const bp of SITE_BLUEPRINTS) {
      const site = this.createSiteVisual(bp);
      this.sites.push(site);
      this.group.add(site.group);
    }
  }

  private createSiteVisual(bp: (typeof SITE_BLUEPRINTS)[number]): AirDefenseSite {
    const g = new THREE.Group();
    g.position.set(bp.x, 0, bp.z);

    const padColor = bp.faction === 'friendly' ? 0x6b7280 : 0x5c5346;
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.8, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: padColor, roughness: 0.9 })
    );
    pad.position.y = 0.25;
    pad.receiveShadow = true;
    g.add(pad);

    const intactGroup = new THREE.Group();
    const wreckGroup = new THREE.Group();
    wreckGroup.visible = false;

    const accentHex = bp.faction === 'friendly' ? 0x3b6e52 : 0x6b3a3a;
    const bodyMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.65, metalness: 0.25 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.45, metalness: 0.6 });

    const turretPivot = new THREE.Group();
    turretPivot.position.y = 1.6;
    // Decorative rest pose, independent of simulation state.
    if (bp.kind === 'aaa') {
      turretPivot.userData.restYaw = bp.faction === 'friendly' ? 0 : Math.PI;
      turretPivot.rotation.y = turretPivot.userData.restYaw;
    }
    let radarPivot: THREE.Object3D | null = null;

    if (bp.kind === 'aaa') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.2, 1.4, 8), bodyMat);
      base.position.y = 0.9;
      intactGroup.add(base);

      const turret = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 3.2), bodyMat);
      const barrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.4, 8), steelMat);
      barrelL.rotation.x = -Math.PI * 0.34;
      barrelL.position.set(-0.48, 1.15, -1.65);
      const barrelR = barrelL.clone();
      barrelR.position.x = 0.48;
      turretPivot.add(turret, barrelL, barrelR);
      intactGroup.add(turretPivot);
    } else {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 7.6), bodyMat);
      chassis.position.y = 1.3;
      intactGroup.add(chassis);

      // 4연장 SAM 발사관 포대
      for (const lx of [-0.95, -0.32, 0.32, 0.95]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.4, 10), steelMat);
        tube.rotation.x = Math.PI * 0.28;
        tube.position.set(lx, 2.2, -0.6);
        turretPivot.add(tube);
      }
      intactGroup.add(turretPivot);

      // 회전식 추적 레이더 안테나
      const radarMast = new THREE.Group();
      radarMast.position.set(5.2, 2.4, 1.8);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 3.6, 8), steelMat);
      tower.position.y = -0.8;
      const dish = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 1.4, 0.45),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.45 })
      );
      dish.position.y = 1.2;
      radarMast.add(tower, dish);
      intactGroup.add(radarMast);
      radarPivot = radarMast;
    }

    // 파괴 후 잔해 분화구
    const crater = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 3.5, 1.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x1a1715, roughness: 0.96 })
    );
    crater.position.y = 0.55;
    const charBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 3.2, 6), steelMat);
    charBarrel.position.set(1.2, 1.1, 0);
    charBarrel.rotation.z = 0.8;
    wreckGroup.add(crater, charBarrel);

    // 포대 파괴 후 긴급 복구 공병 차량 · 인원 · 용접 스파크
    const repairGroup = new THREE.Group();
    repairGroup.visible = false;
    const srvMat = new THREE.MeshStandardMaterial({
      color: bp.faction === 'friendly' ? 0x3b4d3b : 0x574c41,
      roughness: 0.72,
    });
    const repairTruck = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 3.8), srvMat);
    repairTruck.position.set(5.4, 0.85, 1.4);
    const repairBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    repairBeacon.position.set(5.4, 1.85, 0.2);
    const workerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
    for (const [wx, wz] of [[-2.4, -1.6], [2.6, 0.8]]) {
      const wBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.4, 8), workerMat);
      wBody.position.set(wx, 0.85, wz);
      const wHelmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      wHelmet.position.set(wx, 1.65, wz);
      repairGroup.add(wBody, wHelmet);
    }
    const repairSpark = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    repairSpark.position.set(0.4, 1.4, -0.3);
    repairGroup.add(repairTruck, repairBeacon, repairSpark);

    g.add(intactGroup, wreckGroup, repairGroup);

    return {
      id: bp.id,
      name: bp.name,
      faction: bp.faction,
      kind: bp.kind,
      initialX: bp.x,
      initialZ: bp.z,
      position: new THREE.Vector3(bp.x, 1.8, bp.z),
      hp: bp.maxHp,
      maxHp: bp.maxHp,
      destroyed: false,
      repairRemainingSec: 0,
      repairTotalSec: 0,
      fireCooldown: bp.kind === 'aaa' ? 0.6 : 2.5,
      lockAccumSec: 0,
      lockedTargetId: null,
      group: g,
      turretPivot,
      radarPivot,
      intactGroup,
      wreckGroup,
      repairGroup,
      repairBeacon,
      repairSpark,
    };
  }

  public reset(team: 'A' | 'B' = 'A'): void {
    this.worldOffsetX = 0;
    this.worldOffsetZ = 0;
    this.elapsed = 0;
    for (const s of this.sites) {
      const original = SITE_BLUEPRINTS.find(bp => bp.id === s.id)!;
      s.faction = team === 'A' ? original.faction : original.faction === 'friendly' ? 'enemy' : 'friendly';
      s.name = team === 'A' ? original.name : original.name.replace(/^아군|^적 기지/, s.faction === 'friendly' ? '아군' : '적 기지');
      s.hp = s.maxHp;
      s.destroyed = false;
      s.repairRemainingSec = 0;
      s.repairTotalSec = 0;
      s.fireCooldown = s.kind === 'aaa' ? 0.6 : 2.5;
      s.lockAccumSec = 0;
      s.lockedTargetId = null;
      s.position.set(s.initialX, 1.8, s.initialZ);
      s.group.position.set(s.initialX, 0, s.initialZ);
      s.intactGroup.visible = true;
      if (s.kind === 'aaa') s.turretPivot.rotation.y = s.turretPivot.userData.restYaw;
      s.wreckGroup.visible = false;
      s.repairGroup.visible = false;
    }
  }

  public rebase(shiftX: number, shiftZ: number): void {
    this.worldOffsetX += shiftX;
    this.worldOffsetZ += shiftZ;
    for (const s of this.sites) {
      s.position.x += shiftX;
      s.position.z += shiftZ;
      s.group.position.x += shiftX;
      s.group.position.z += shiftZ;
    }
  }

  public applyDamageNear(
    pos: THREE.Vector3,
    blastRadiusM: number,
    damage: number,
    targetFaction?: AirDefenseFaction
  ): AirDefenseSite[] {
    const destroyedNow: AirDefenseSite[] = [];
    for (const s of this.sites) {
      if (s.destroyed) continue;
      if (targetFaction && s.faction !== targetFaction) continue;
      const dist = Math.hypot(s.position.x - pos.x, s.position.z - pos.z);
      if (dist <= Math.max(26, blastRadiusM * 0.72)) {
        const falloff = Math.max(0.35, 1 - dist / Math.max(30, blastRadiusM * 0.85));
        s.hp = Math.max(0, s.hp - damage * falloff);
        if (s.hp <= 0) {
          s.destroyed = true;
          s.lockAccumSec = 0;
          s.lockedTargetId = null;
          s.repairTotalSec = s.kind === 'sam' ? SAM_REPAIR_DURATION_SEC : AAA_REPAIR_DURATION_SEC;
          s.repairRemainingSec = s.repairTotalSec;
          s.intactGroup.visible = false;
          s.wreckGroup.visible = true;
          s.repairGroup.visible = true;
          destroyedNow.push(s);
        }
      }
    }
    return destroyedNow;
  }

  public step(
    dt: number,
    combatEnabled: boolean,
    targets: DefenseTrackTarget[],
    onFireAaa: (site: AirDefenseSite, target: DefenseTrackTarget) => void,
    onLaunchSam: (site: AirDefenseSite, target: DefenseTrackTarget) => void,
    onSiteRepaired?: (site: AirDefenseSite) => void
  ): { playerRwrWarning: boolean; playerRwrLocked: boolean } {
    this.elapsed += dt;
    let playerRwrWarning = false;
    let playerRwrLocked = false;

    for (const site of this.sites) {
      if (site.destroyed) {
        if (combatEnabled && site.repairRemainingSec > 0) {
          site.repairGroup.visible = true;
          site.repairBeacon.visible = Math.sin(this.elapsed * 8) > 0;
          site.repairSpark.visible = Math.sin(this.elapsed * 26) > 0.25;
          site.repairRemainingSec = Math.max(0, site.repairRemainingSec - dt);
          if (site.repairRemainingSec === 0) {
            site.destroyed = false;
            site.hp = site.maxHp;
            site.repairTotalSec = 0;
            site.fireCooldown = 1.5;
            site.lockAccumSec = 0;
            site.lockedTargetId = null;
            site.intactGroup.visible = true;
            site.wreckGroup.visible = false;
            site.repairGroup.visible = false;
            onSiteRepaired?.(site);
          }
        }
        continue;
      }
      if (site.radarPivot) {
        site.radarPivot.rotation.y += dt * 1.9;
      }
      if (!combatEnabled) {
        site.lockAccumSec = 0;
        site.lockedTargetId = null;
        continue;
      }

      site.fireCooldown = Math.max(0, site.fireCooldown - dt);
      const hostileFaction: AirDefenseFaction = site.faction === 'friendly' ? 'enemy' : 'friendly';
      const maxRange = site.kind === 'aaa' ? AAA_RANGE_M : SAM_RANGE_M;

      let bestTarget: DefenseTrackTarget | null = null;
      let bestDist = Infinity;

      for (const t of targets) {
        if (t.faction !== hostileFaction) continue;
        // 활주로 지상(고도 18m 미만) 상태에서는 포대가 직접 스폰킬하지 않음
        if (t.altitudeM < (site.kind === 'sam' ? SAM_MIN_ALT_M : 18)) continue;
        if (site.kind === 'aaa' && t.altitudeM > AAA_MAX_ALT_M) continue;

        const d = site.position.distanceTo(t.position);
        if (d <= maxRange && d < bestDist) {
          bestDist = d;
          bestTarget = t;
        }
      }

      if (!bestTarget) {
        if (site.kind === 'aaa') site.turretPivot.rotation.y = site.turretPivot.userData.restYaw;
        site.lockAccumSec = Math.max(0, site.lockAccumSec - dt * 1.5);
        if (site.lockAccumSec === 0) site.lockedTargetId = null;
        continue;
      }

      // 포탑 선회
      const dx = bestTarget.position.x - site.position.x;
      const dz = bestTarget.position.z - site.position.z;
      site.turretPivot.rotation.y = Math.atan2(-dx, -dz);

      if (site.kind === 'aaa') {
        if (site.fireCooldown <= 0) {
          site.fireCooldown = 0.72 + Math.random() * 0.38;
          onFireAaa(site, bestTarget);
        }
      } else {
        // SAM 추적 & 발사 시퀀스 (저고도 < 90m 진입 시 락온 해제)
        if (bestTarget.isPlayer) {
          playerRwrWarning = true;
        }
        if (site.lockedTargetId !== bestTarget.id) {
          site.lockedTargetId = bestTarget.id;
          site.lockAccumSec = 0;
        }
        site.lockAccumSec += dt;
        if (site.lockAccumSec >= SAM_LOCK_DURATION_SEC * 0.72 && bestTarget.isPlayer) {
          playerRwrLocked = true;
        }
        if (site.lockAccumSec >= SAM_LOCK_DURATION_SEC && site.fireCooldown <= 0) {
          site.lockAccumSec = 0;
          site.fireCooldown = 11.5;
          onLaunchSam(site, bestTarget);
        }
      }
    }

    return { playerRwrWarning, playerRwrLocked };
  }

  public getEnemyAirDefenseIntegrityPct(): number {
    const enemySites = this.sites.filter((s) => s.faction === 'enemy');
    const alive = enemySites.filter((s) => !s.destroyed).length;
    return Math.round((alive / Math.max(1, enemySites.length)) * 100);
  }

  public getAliveCounts(): {
    friendlyAlive: number;
    friendlyTotal: number;
    enemyAlive: number;
    enemyTotal: number;
  } {
    const friendly = this.sites.filter((s) => s.faction === 'friendly');
    const enemy = this.sites.filter((s) => s.faction === 'enemy');
    return {
      friendlyAlive: friendly.filter((s) => !s.destroyed).length,
      friendlyTotal: friendly.length,
      enemyAlive: enemy.filter((s) => !s.destroyed).length,
      enemyTotal: enemy.length,
    };
  }

  public getRepairStatuses(): RepairStatusItem[] {
    const out: RepairStatusItem[] = [];
    for (const s of this.sites) {
      if (s.destroyed && s.repairRemainingSec > 0) {
        out.push({
          id: s.id,
          name: s.name,
          faction: s.faction,
          kind: 'turret',
          remainingSec: Math.ceil(s.repairRemainingSec),
          totalSec: s.repairTotalSec || AAA_REPAIR_DURATION_SEC,
        });
      }
    }
    return out;
  }
}
