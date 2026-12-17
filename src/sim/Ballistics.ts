import * as THREE from 'three';
import type { HitReport, TargetInfo, WeaponSpec } from '../types';
import { createParachuteMesh, createWeaponMesh } from '../models/weaponsMesh';

export interface ActiveProjectile {
  id: number;
  weapon: WeaponSpec;
  mesh: THREE.Group;
  parachute: THREE.Group | null;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  ageSec: number;
  target: TargetInfo | null;
  splitDone: boolean;
  isSubmunition: boolean;
}

interface ExplosionEffect {
  group: THREE.Group;
  fireball: THREE.Mesh;
  smoke: THREE.Mesh;
  ring: THREE.Mesh;
  ageSec: number;
  durationSec: number;
  maxRadiusM: number;
}

interface ReconPulseEffect {
  mesh: THREE.Mesh;
  ageSec: number;
}

/**
 * 실시간 CCIP (연속 계산 착탄점) 예측 함수.
 * 실제 투사체 적분과 동일한 중력/항력 식을 사용합니다.
 */
export function predictCCIP(
  origin: THREE.Vector3,
  initialVelocity: THREE.Vector3,
  weapon: Pick<WeaponSpec, 'dragCoeff' | 'thrustMps2' | 'maxSpeedMps' | 'dropBehavior'>,
  groundY = 0
): THREE.Vector3 | null {
  if (weapon.dropBehavior === 'recon_scan') {
    return new THREE.Vector3(origin.x, groundY, origin.z);
  }

  const pos = origin.clone();
  const vel = initialVelocity.clone();
  const dt = 0.05;
  const dir = new THREE.Vector3();

  for (let step = 0; step < 1200; step++) {
    const prevY = pos.y;
    const speed = vel.length();

    if (weapon.thrustMps2 > 0 && speed > 1 && speed < weapon.maxSpeedMps) {
      dir.copy(vel).divideScalar(speed);
      vel.addScaledVector(dir, weapon.thrustMps2 * dt);
    }

    // 공력 항력
    if (weapon.dragCoeff > 0 && speed > 0) {
      vel.addScaledVector(vel, -weapon.dragCoeff * speed * dt);
    }

    // 중력 (순항미사일/드론은 약한 양력 보정)
    const gravScale = weapon.thrustMps2 > 0 ? 0.35 : 1.0;
    vel.y -= 9.81 * gravScale * dt;

    pos.addScaledVector(vel, dt);

    if (pos.y <= groundY) {
      const denom = prevY - pos.y;
      const frac = denom > 0.0001 ? THREE.MathUtils.clamp((prevY - groundY) / denom, 0, 1) : 1;
      return new THREE.Vector3(
        THREE.MathUtils.lerp(pos.x - vel.x * dt, pos.x, frac),
        groundY,
        THREE.MathUtils.lerp(pos.z - vel.z * dt, pos.z, frac)
      );
    }
  }
  return null;
}

export class BallisticsSystem {
  public readonly group = new THREE.Group();
  public readonly projectiles: ActiveProjectile[] = [];
  private readonly explosions: ExplosionEffect[] = [];
  private readonly craters: THREE.Mesh[] = [];
  private readonly reconPulses: ReconPulseEffect[] = [];

  private nextId = 1;
  private salvoTimer = 0;
  private cameraShake = 0;
  private lastTrackedProjectile: ActiveProjectile | null = null;
  private lastImpactPos: THREE.Vector3 | null = null;
  private lastImpactHoldSec = 0;

  public consumeCameraShake(): number {
    const s = this.cameraShake;
    this.cameraShake = 0;
    return s;
  }

  public getBombCamTarget(): {
    position: THREE.Vector3;
    velocity: THREE.Vector3;
    active: boolean;
  } | null {
    if (this.lastTrackedProjectile && this.projectiles.includes(this.lastTrackedProjectile)) {
      return {
        position: this.lastTrackedProjectile.position,
        velocity: this.lastTrackedProjectile.velocity,
        active: true,
      };
    }
    if (this.lastImpactPos && this.lastImpactHoldSec > 0) {
      return {
        position: this.lastImpactPos,
        velocity: new THREE.Vector3(0, 0, -1),
        active: false,
      };
    }
    return null;
  }

  public resetTimer(): void {
    this.salvoTimer = 0;
  }

  public tryFire(
    dt: number,
    firePressed: boolean,
    fireHeld: boolean,
    aircraftPos: THREE.Vector3,
    aircraftVel: THREE.Vector3,
    aircraftQuat: THREE.Quaternion,
    weapon: WeaponSpec,
    remainingAmmo: number,
    targets: TargetInfo[],
    onConsumeAmmo: () => void,
    onImpactFeedback: (
      distanceToPlayerM: number,
      blastRadiusM: number,
      report: HitReport | null
    ) => void,
    onReleaseSound: (isRecon: boolean) => void
  ): void {
    if (remainingAmmo <= 0) return;

    this.salvoTimer = Math.max(0, this.salvoTimer - dt);
    const wantsFire =
      firePressed || (weapon.dropBehavior === 'salvo' && fireHeld && this.salvoTimer <= 0);

    if (!wantsFire || this.salvoTimer > 0) return;

    this.salvoTimer = weapon.salvoIntervalSec;
    onConsumeAmmo();

    if (weapon.dropBehavior === 'recon_scan') {
      onReleaseSound(true);
      this.performReconScan(aircraftPos, weapon, targets, onImpactFeedback);
      return;
    }

    onReleaseSound(false);
    this.spawnProjectile(
      aircraftPos,
      aircraftVel,
      aircraftQuat,
      weapon,
      targets,
      false
    );
  }

  private performReconScan(
    aircraftPos: THREE.Vector3,
    weapon: WeaponSpec,
    targets: TargetInfo[],
    onImpactFeedback: (d: number, b: number, r: HitReport | null) => void
  ): void {
    const height = Math.max(40, aircraftPos.y);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(280, height, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    cone.position.set(aircraftPos.x, height * 0.5, aircraftPos.z);
    this.group.add(cone);
    this.reconPulses.push({ mesh: cone, ageSec: 0 });

    let bestTarget: TargetInfo | null = null;
    let bestDist = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.x - aircraftPos.x, t.z - aircraftPos.z);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = t;
      }
    }

    const total = targets.length;
    const destroyedCount = targets.filter((t) => t.destroyed).length;
    const scannedName =
      bestTarget && bestDist <= weapon.blastRadiusM ? bestTarget.name : null;

    onImpactFeedback(0, 0, {
      weaponName: weapon.shortName,
      targetName: scannedName ? `${scannedName} 정찰 촬영 완료` : '광학/SAR 지형 스캔 완료',
      cepMeters: Math.round(bestDist),
      destroyedCount,
      totalTargets: total,
      isRecon: true,
      timestampMs: Date.now(),
    });
  }

  private pickBestTarget(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    targets: TargetInfo[],
    excludeIds?: Set<string>
  ): TargetInfo | null {
    const fwd = velocity.lengthSq() > 1 ? velocity.clone().normalize() : new THREE.Vector3(0, 0, -1);
    let best: TargetInfo | null = null;
    let bestScore = Infinity;

    for (const t of targets) {
      if (excludeIds?.has(t.id)) continue;
      const toT = new THREE.Vector3(t.x - origin.x, 0, t.z - origin.z);
      const dist = toT.length();
      if (dist < 1) return t;
      toT.normalize();
      const dot = fwd.x * toT.x + fwd.z * toT.z;
      if (dot < 0.15) continue; // 전방 반구 위주
      const intactBonus = t.destroyed ? 4500 : 0;
      const score = dist + (1 - dot) * 3000 + intactBonus;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  private spawnProjectile(
    aircraftPos: THREE.Vector3,
    aircraftVel: THREE.Vector3,
    aircraftQuat: THREE.Quaternion,
    weapon: WeaponSpec,
    targets: TargetInfo[],
    isSubmunition: boolean,
    explicitTarget: TargetInfo | null = null
  ): ActiveProjectile {
    const mesh = createWeaponMesh(weapon.id);
    const pos = aircraftPos.clone();
    const vel = aircraftVel.clone();

    let parachute: THREE.Group | null = null;

    if (weapon.dropBehavior === 'moab_chute' || weapon.dropBehavior === 'rapid_dragon') {
      // C-130 후방 화물 램프(+Z)로 낙하산 인출
      const aft = new THREE.Vector3(0, 0.2, 8.5).applyQuaternion(aircraftQuat);
      pos.add(aft);
      const ejectVel = new THREE.Vector3(0, -2.5, 11).applyQuaternion(aircraftQuat);
      vel.add(ejectVel);

      parachute = createParachuteMesh();
      mesh.add(parachute);
    } else if (weapon.dropBehavior === 'drone_launch') {
      // SR-71 등쪽 파일론(+Y)에서 상승 분리
      const up = new THREE.Vector3(0, 3.2, 1.0).applyQuaternion(aircraftQuat);
      pos.add(up);
      const sepVel = new THREE.Vector3(0, 12, -25).applyQuaternion(aircraftQuat);
      vel.add(sepVel);
    } else if (!isSubmunition) {
      const down = new THREE.Vector3(0, -1.8, 0).applyQuaternion(aircraftQuat);
      pos.add(down);
      vel.y -= 4.5;
    }

    mesh.position.copy(pos);
    this.group.add(mesh);

    const target = weapon.guided
      ? explicitTarget ?? this.pickBestTarget(pos, vel, targets)
      : null;

    const proj: ActiveProjectile = {
      id: this.nextId++,
      weapon,
      mesh,
      parachute,
      position: pos,
      velocity: vel,
      ageSec: 0,
      target,
      splitDone: false,
      isSubmunition,
    };

    this.projectiles.push(proj);
    this.lastTrackedProjectile = proj;
    return proj;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    targets: TargetInfo[],
    onImpactFeedback: (
      distanceToPlayerM: number,
      blastRadiusM: number,
      report: HitReport | null,
      impactPos?: THREE.Vector3
    ) => void
  ): void {
    const clampedDt = Math.min(0.05, dt);
    if (this.lastImpactHoldSec > 0) {
      this.lastImpactHoldSec = Math.max(0, this.lastImpactHoldSec - clampedDt);
    }

    const toTarget = new THREE.Vector3();
    const desiredDir = new THREE.Vector3();
    const currentDir = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.ageSec += clampedDt;
      const w = p.weapon;

      // Rapid Dragon 공중 분리 이벤트 (1.6초 후 JASSM 4발 분리!)
      if (w.dropBehavior === 'rapid_dragon' && !p.splitDone && p.ageSec >= 1.55) {
        p.splitDone = true;
        const usedIds = new Set<string>();
        const subSpec: WeaponSpec = {
          ...w,
          id: 'agm158_jassm',
          shortName: 'Rapid Dragon JASSM',
          dropBehavior: 'guided',
          thrustMps2: 44,
          maxSpeedMps: 320,
          dragCoeff: 0.00008,
          blastRadiusM: 68,
          guided: true,
        };
        for (let k = 0; k < 4; k++) {
          const picked = this.pickBestTarget(p.position, p.velocity, targets, usedIds);
          if (picked) usedIds.add(picked.id);
          const offsetPos = p.position.clone().add(
            new THREE.Vector3((k - 1.5) * 2.2, -1.2 - k * 0.5, 0)
          );
          const subVel = p.velocity.clone().add(new THREE.Vector3((k - 1.5) * 14, -4, -35));
          this.spawnProjectile(
            offsetPos,
            subVel,
            new THREE.Quaternion(),
            subSpec,
            targets,
            true,
            picked
          );
        }
        // 빈 팔레트 제거
        this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      // 추력 적용
      const speed = p.velocity.length();
      if (w.thrustMps2 > 0 && speed > 0.5 && speed < w.maxSpeedMps) {
        currentDir.copy(p.velocity).divideScalar(speed);
        p.velocity.addScaledVector(currentDir, w.thrustMps2 * clampedDt);
      }

      // 유도탄 비례 선회 (표적 또는 지상 목표 추적)
      if (w.guided && p.target && p.ageSec > 0.35 && speed > 5) {
        toTarget.set(p.target.x - p.position.x, p.target.y - p.position.y, p.target.z - p.position.z);
        const dist = toTarget.length();
        if (dist > 5) {
          desiredDir.copy(toTarget).divideScalar(dist);
          currentDir.copy(p.velocity).divideScalar(speed);
          const turnRate = w.thrustMps2 > 0 ? 2.4 : 1.35;
          currentDir.lerp(desiredDir, Math.min(1, turnRate * clampedDt)).normalize();
          p.velocity.copy(currentDir).multiplyScalar(speed);
        }
      }

      // 항력 & 중력
      if (w.dragCoeff > 0 && speed > 0) {
        p.velocity.addScaledVector(p.velocity, -w.dragCoeff * speed * clampedDt);
      }
      const gravScale = w.thrustMps2 > 0 ? 0.3 : w.dropBehavior === 'moab_chute' ? 0.68 : 1.0;
      p.velocity.y -= 9.81 * gravScale * clampedDt;

      p.position.addScaledVector(p.velocity, clampedDt);
      p.mesh.position.copy(p.position);

      if (p.velocity.lengthSq() > 4) {
        lookTarget.copy(p.position).add(p.velocity);
        p.mesh.lookAt(lookTarget);
      }

      // 지면 착탄 판정
      if (p.position.y <= 0.1 || p.ageSec > 60) {
        const impactPos = new THREE.Vector3(p.position.x, 0, p.position.z);
        this.lastImpactPos = impactPos.clone();
        this.lastImpactHoldSec = 2.2;

        this.spawnExplosion(impactPos, w.blastRadiusM);
        const distPlayer = impactPos.distanceTo(playerPos);
        this.cameraShake = Math.max(
          this.cameraShake,
          THREE.MathUtils.clamp((w.blastRadiusM / 120) * (1 - distPlayer / 5500), 0.1, 1.5)
        );

        // 표적 명중 & 오차(CEP) 계산
        let hitTarget: TargetInfo | null = null;
        let nearestDist = Infinity;
        for (const t of targets) {
          const d = Math.hypot(t.x - impactPos.x, t.z - impactPos.z);
          if (d < nearestDist) {
            nearestDist = d;
            hitTarget = t;
          }
          if (d <= t.radiusM + w.blastRadiusM) {
            if (t.hp !== undefined) {
              t.hp = Math.max(0, t.hp - Math.max(120, w.blastRadiusM * 2.2));
              if (t.hp <= 0) t.destroyed = true;
            } else {
              t.destroyed = true;
            }
          }
        }

        const destroyedCount = targets.filter((t) => t.destroyed).length;
        const report: HitReport = {
          weaponName: w.shortName,
          targetName: hitTarget && nearestDist < 1200 ? hitTarget.name : null,
          cepMeters: Math.round(nearestDist),
          destroyedCount,
          totalTargets: targets.length,
          timestampMs: Date.now(),
        };

        onImpactFeedback(distPlayer, w.blastRadiusM, report, impactPos);
        this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 폭발 이펙트 애니메이션
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.ageSec += clampedDt;
      const t = ex.ageSec / ex.durationSec;

      const fireScale = Math.min(1, t * 4.5) * ex.maxRadiusM * 0.42;
      ex.fireball.scale.setScalar(Math.max(1, fireScale));
      (ex.fireball.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.45);

      const smokeScale = (0.4 + t * 1.1) * ex.maxRadiusM * 0.48;
      ex.smoke.scale.set(smokeScale, smokeScale * (1 + t * 1.4), smokeScale);
      ex.smoke.position.y = ex.maxRadiusM * (0.15 + t * 0.95);
      (ex.smoke.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.72 * (1 - t));

      const ringScale = Math.max(1, t * ex.maxRadiusM * 1.35);
      ex.ring.scale.setScalar(ringScale);
      (ex.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - t * 1.2));

      if (t >= 1) {
        this.group.remove(ex.group);
        this.explosions.splice(i, 1);
      }
    }

    // 정찰 스캔 펄스 애니메이션
    for (let i = this.reconPulses.length - 1; i >= 0; i--) {
      const rp = this.reconPulses[i];
      rp.ageSec += clampedDt;
      const mat = rp.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.28 * (1 - rp.ageSec / 1.4));
      if (rp.ageSec >= 1.4) {
        this.group.remove(rp.mesh);
        this.reconPulses.splice(i, 1);
      }
    }
  }

  public spawnExplosionEffect(pos: THREE.Vector3, blastRadiusM: number): void {
    this.spawnExplosion(pos, blastRadiusM);
  }

  private spawnExplosion(pos: THREE.Vector3, blastRadiusM: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const fireball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xff7b1a, transparent: true, opacity: 1 })
    );
    fireball.position.y = 4;

    const smoke = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0x22201e,
        roughness: 1,
        transparent: true,
        opacity: 0.72,
      })
    );
    smoke.position.y = 8;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.0, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfef3c7,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.6;

    group.add(fireball, smoke, ring);
    this.group.add(group);

    this.explosions.push({
      group,
      fireball,
      smoke,
      ring,
      ageSec: 0,
      durationSec: Math.min(6.5, 2.2 + blastRadiusM / 80),
      maxRadiusM: Math.max(25, blastRadiusM),
    });

    // 지면 분화구 데칼 (최대 40개 유지)
    const crater = new THREE.Mesh(
      new THREE.CircleGeometry(Math.min(65, Math.max(6, blastRadiusM * 0.25)), 16),
      new THREE.MeshBasicMaterial({
        color: 0x161412,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      })
    );
    crater.rotation.x = -Math.PI / 2;
    crater.position.set(pos.x, 0.08, pos.z);
    this.group.add(crater);
    this.craters.push(crater);
    if (this.craters.length > 40) {
      const old = this.craters.shift();
      if (old) this.group.remove(old);
    }
  }

  public rebase(shiftX: number, shiftZ: number): void {
    for (const p of this.projectiles) {
      p.position.x += shiftX;
      p.position.z += shiftZ;
      p.mesh.position.copy(p.position);
    }
    for (const ex of this.explosions) {
      ex.group.position.x += shiftX;
      ex.group.position.z += shiftZ;
    }
    for (const c of this.craters) {
      c.position.x += shiftX;
      c.position.z += shiftZ;
    }
    if (this.lastImpactPos) {
      this.lastImpactPos.x += shiftX;
      this.lastImpactPos.z += shiftZ;
    }
  }

  public clearAll(): void {
    for (const p of this.projectiles) this.group.remove(p.mesh);
    for (const ex of this.explosions) this.group.remove(ex.group);
    for (const c of this.craters) this.group.remove(c);
    for (const rp of this.reconPulses) this.group.remove(rp.mesh);

    this.projectiles.length = 0;
    this.explosions.length = 0;
    this.craters.length = 0;
    this.reconPulses.length = 0;

    this.salvoTimer = 0;
    this.cameraShake = 0;
    this.lastTrackedProjectile = null;
    this.lastImpactPos = null;
    this.lastImpactHoldSec = 0;
  }
}
