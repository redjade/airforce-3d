import * as THREE from 'three';

export interface AirfoilWingParams {
  side: -1 | 1;
  rootX: number;
  span: number;
  rootChord: number;
  tipChord: number;
  rootZ: number;
  sweepZ: number;
  rootY: number;
  dihedralY: number;
  thicknessRatio?: number;
  camber?: number;
  material: THREE.Material;
}

/**
 * NACA 스타일 캠버 에어포일 주익 생성 (스팬 테이퍼, 후퇴각, 상반/하반각 지원)
 */
export function createAirfoilWingMesh(p: AirfoilWingParams): THREE.Mesh {
  const spanSegs = 6;
  const ringPts = 18;
  const thick = p.thicknessRatio ?? 0.12;
  const camber = p.camber ?? 0.025;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= spanSegs; s++) {
    const t = s / spanSegs;
    const x = p.side * (p.rootX + t * p.span);
    const chord = THREE.MathUtils.lerp(p.rootChord, p.tipChord, t);
    const zLE = p.rootZ + t * p.sweepZ;
    const yBase = p.rootY + t * p.dihedralY;

    for (let i = 0; i <= ringPts; i++) {
      const theta = (i / ringPts) * Math.PI * 2;
      const u = 0.5 * (1 - Math.cos(theta)); // 0(앞전) -> 1(뒷전) -> 0
      const sign = theta <= Math.PI ? 1 : -1;

      // NACA 4자리 두께 분포
      const yt =
        5 *
        thick *
        chord *
        (0.2969 * Math.sqrt(Math.max(0, u)) -
          0.126 * u -
          0.3516 * u * u +
          0.2843 * u * u * u -
          0.1015 * u * u * u * u);
      const yc = camber * chord * Math.sin(Math.PI * u);

      const y = yBase + yc + sign * yt;
      const z = zLE + u * chord;

      positions.push(x, y, z);
      uvs.push(t * 2.5, u * 1.4);
    }
  }

  const stride = ringPts + 1;
  for (let s = 0; s < spanSegs; s++) {
    for (let i = 0; i < ringPts; i++) {
      const a = s * stride + i;
      const b = s * stride + i + 1;
      const c = (s + 1) * stride + i;
      const d = (s + 1) * stride + i + 1;

      if (p.side > 0) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  // 윙팁 캡
  const tipStart = spanSegs * stride;
  const tipCenterIdx = positions.length / 3;
  const tipX = p.side * (p.rootX + p.span);
  const tipY = p.rootY + p.dihedralY;
  const tipZ = p.rootZ + p.sweepZ + p.tipChord * 0.45;
  positions.push(tipX, tipY, tipZ);
  uvs.push(1, 0.5);

  for (let i = 0; i < ringPts; i++) {
    const a = tipStart + i;
    const b = tipStart + i + 1;
    if (p.side > 0) {
      indices.push(a, b, tipCenterIdx);
    } else {
      indices.push(a, tipCenterIdx, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, p.material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface SweptTailParams {
  height: number;
  rootChord: number;
  tipChord: number;
  sweepZ: number;
  thicknessRatio?: number;
  material: THREE.Material;
}

/**
 * 테이퍼 + 후퇴각이 적용된 대칭 에어포일 수직 꼬리날개
 */
export function createSweptTailFinMesh(p: SweptTailParams): THREE.Mesh {
  const hSegs = 4;
  const ringPts = 16;
  const thick = p.thicknessRatio ?? 0.09;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= hSegs; s++) {
    const t = s / hSegs;
    const y = t * p.height;
    const chord = THREE.MathUtils.lerp(p.rootChord, p.tipChord, t);
    const zLE = t * p.sweepZ;

    for (let i = 0; i <= ringPts; i++) {
      const theta = (i / ringPts) * Math.PI * 2;
      const u = 0.5 * (1 - Math.cos(theta));
      const sign = theta <= Math.PI ? 1 : -1;
      const xt =
        5 *
        thick *
        chord *
        (0.2969 * Math.sqrt(Math.max(0, u)) -
          0.126 * u -
          0.3516 * u * u +
          0.2843 * u * u * u -
          0.1015 * u * u * u * u);

      positions.push(sign * xt, y, zLE + u * chord);
      uvs.push(u, t);
    }
  }

  const stride = ringPts + 1;
  for (let s = 0; s < hSegs; s++) {
    for (let i = 0; i < ringPts; i++) {
      const a = s * stride + i;
      const b = s * stride + i + 1;
      const c = (s + 1) * stride + i;
      const d = (s + 1) * stride + i + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // 상단 캡
  const topStart = hSegs * stride;
  const topCenter = positions.length / 3;
  positions.push(0, p.height, p.sweepZ + p.tipChord * 0.5);
  uvs.push(0.5, 1);
  for (let i = 0; i < ringPts; i++) {
    indices.push(topStart + i, topCenter, topStart + i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, p.material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * 둥근 타이어 숄더 + 금속 휠 허브 + 볼트가 달린 디테일 랜딩기어 바퀴
 */
export function createDetailedWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  hubMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // 메인 타이어 트레드 + 둥근 양쪽 숄더
  const tread = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * 0.72, 20),
    tireMat
  );
  tread.rotation.z = Math.PI / 2;
  tread.castShadow = true;
  g.add(tread);

  for (const side of [-1, 1]) {
    const bevel = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.86, radius, width * 0.16, 20),
      tireMat
    );
    bevel.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    bevel.position.x = side * width * 0.43;
    g.add(bevel);

    // 금속 휠 림 & 중앙 허브 캡
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, 0.04, 16),
      hubMat
    );
    rim.rotation.z = Math.PI / 2;
    rim.position.x = side * width * 0.48;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.22, radius * 0.26, 0.08, 12),
      hubMat
    );
    cap.rotation.z = Math.PI / 2;
    cap.position.x = side * width * 0.5;
    g.add(rim, cap);
  }

  return g;
}

/**
 * 조종석 좌석 (일반 조종석 시트 또는 사출좌석 + 황흑 사출 손잡이)
 */
export function createPilotSeatMesh(isEjectionSeat: boolean): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x20252b, roughness: 0.65, metalness: 0.35 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x3b4438, roughness: 0.85 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.6 });
  const ejectMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });

  // 좌판 + 측면 볼스터
  const pan = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.56), frameMat);
  pan.position.set(0, 0.28, 0);
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.5), cushionMat);
  seatCushion.position.set(0, 0.38, -0.02);

  // 등받이 + 헤드레스트
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.78, 0.14), frameMat);
  back.position.set(0, 0.72, 0.24);
  back.rotation.x = -0.14;
  const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.08), cushionMat);
  backPad.position.set(0, 0.72, 0.19);
  backPad.rotation.x = -0.14;

  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.2), frameMat);
  headBox.position.set(0, 1.18, 0.28);

  // 양쪽 측면 볼스터 / 팔걸이
  for (const sx of [-0.25, 0.25]) {
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.5), frameMat);
    bolster.position.set(sx, 0.44, 0.02);
    const harness = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.54, 0.04), strapMat);
    harness.position.set(sx * 0.46, 0.76, 0.14);
    harness.rotation.x = -0.14;
    g.add(bolster, harness);
  }

  g.add(pan, seatCushion, back, backPad, headBox);

  if (isEjectionSeat) {
    // 다리 사이 노란색 사출 핸들 루프
    const pullLoop = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 12), ejectMat);
    pullLoop.position.set(0, 0.34, -0.29);
    pullLoop.rotation.x = Math.PI * 0.3;
    const upperLoop = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12), ejectMat);
    upperLoop.position.set(0, 1.32, 0.24);
    g.add(pullLoop, upperLoop);
  }

  return g;
}

export interface JetExhaustPlume {
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  innerMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  shockDiamonds: THREE.Mesh[];
  hasAfterburner: boolean;
  stealthSubtle: boolean;
}

let cachedExhaustPlumeTexture: THREE.CanvasTexture | null | undefined;

function getExhaustPlumeTexture(): THREE.CanvasTexture | null {
  if (cachedExhaustPlumeTexture !== undefined) {
    return cachedExhaustPlumeTexture;
  }
  if (typeof document === 'undefined') {
    cachedExhaustPlumeTexture = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedExhaustPlumeTexture = null;
    return null;
  }
  // y=0 (UV v=1) => 플룸 꼬리 끝(투명) / y=128 (UV v=0) => 노즐 출구(부드러운 페이드)
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(255, 110, 20, 0.0)');
  grad.addColorStop(0.35, 'rgba(255, 165, 55, 0.28)');
  grad.addColorStop(0.72, 'rgba(255, 225, 145, 0.78)');
  grad.addColorStop(0.88, 'rgba(255, 248, 225, 0.92)');
  grad.addColorStop(0.97, 'rgba(255, 220, 140, 0.35)');
  grad.addColorStop(1.0, 'rgba(255, 180, 80, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedExhaustPlumeTexture = tex;
  return tex;
}

/**
 * 후면 원형 판·캡이 전혀 없는 개방형 테이퍼 가산 혼합 제트 배기 플룸 생성
 */
export function createJetExhaustPlume(opts: {
  radius: number;
  length: number;
  hasAfterburner: boolean;
  stealthSubtle?: boolean;
  shockDiamondCount?: number;
}): JetExhaustPlume {
  const { radius, length, hasAfterburner, stealthSubtle = false, shockDiamondCount = 0 } = opts;
  const group = new THREE.Group();
  group.visible = false;

  const plumeTex = getExhaustPlumeTexture();

  const outerGeo = new THREE.CylinderGeometry(radius * 0.08, radius * 0.9, length, 16, 1, true);
  outerGeo.translate(0, length * 0.5, 0);
  outerGeo.rotateX(Math.PI / 2);

  const outerMat = new THREE.MeshBasicMaterial({
    map: plumeTex,
    color: 0xff7a24,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.renderOrder = 2;

  const innerLen = length * 0.65;
  const innerGeo = new THREE.CylinderGeometry(radius * 0.03, radius * 0.5, innerLen, 14, 1, true);
  innerGeo.translate(0, innerLen * 0.5, 0);
  innerGeo.rotateX(Math.PI / 2);

  const innerMat = new THREE.MeshBasicMaterial({
    map: plumeTex,
    color: 0xffedd5,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.renderOrder = 3;

  group.add(outerMesh, innerMesh);

  const shockDiamonds: THREE.Mesh[] = [];
  for (let d = 0; d < shockDiamondCount; d++) {
    const diamondMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(Math.max(0.06, radius * (0.44 - d * 0.08)), 0),
      diamondMat
    );
    diamond.scale.set(1, 1, 2.2);
    diamond.position.set(0, 0, length * (0.16 + d * 0.22));
    diamond.visible = false;
    diamond.renderOrder = 4;
    group.add(diamond);
    shockDiamonds.push(diamond);
  }

  return {
    group,
    outerMesh,
    innerMesh,
    outerMat,
    innerMat,
    shockDiamonds,
    hasAfterburner,
    stealthSubtle,
  };
}

/**
 * 쓰로틀 및 애프터버너 상태에 따른 제트 배기 화염 갱신 (아이들 상태에서는 숨김)
 */
export function updateJetExhaustPlume(
  plume: JetExhaustPlume,
  throttle: number,
  afterburner: boolean,
  pulsePhase: number
): void {
  const minThr = plume.stealthSubtle ? 0.35 : 0.12;
  if (!afterburner && throttle < minThr) {
    plume.group.visible = false;
    return;
  }

  plume.group.visible = true;
  const pulse = 0.88 + 0.12 * Math.sin(pulsePhase);

  if (afterburner && plume.hasAfterburner) {
    const abT = THREE.MathUtils.clamp((throttle - 0.8) / 0.2, 0.4, 1);
    plume.group.scale.set(0.92 + abT * 0.16, 0.92 + abT * 0.16, (0.92 + abT * 0.62) * pulse);
    plume.outerMat.color.setHex(0xff8424);
    plume.outerMat.opacity = 0.72 * abT * pulse;
    plume.innerMat.color.setHex(0xbae6fd);
    plume.innerMat.opacity = 0.86 * abT * pulse;
    for (const d of plume.shockDiamonds) {
      d.visible = true;
      (d.material as THREE.MeshBasicMaterial).opacity = 0.65 * abT * pulse;
    }
    return;
  }

  const dryT = THREE.MathUtils.clamp((throttle - minThr) / (1 - minThr), 0, 1);
  const zScale = plume.stealthSubtle ? 0.16 + dryT * 0.22 : 0.2 + dryT * 0.48;
  plume.group.scale.set(0.72 + dryT * 0.2, 0.72 + dryT * 0.2, zScale * pulse);
  plume.outerMat.color.setHex(0xff7a24);
  plume.outerMat.opacity = (plume.stealthSubtle ? 0.16 : 0.4) * dryT * pulse;
  plume.innerMat.color.setHex(0xffedd5);
  plume.innerMat.opacity = (plume.stealthSubtle ? 0.12 : 0.34) * dryT * pulse;
  for (const d of plume.shockDiamonds) {
    d.visible = false;
  }
}

/**
 * 슬림 매립형 항공 항법등(좌 적색, 우 녹색, 선택적 미익 백색) 추가
 */
export function addNavLights(
  parent: THREE.Object3D,
  leftTip: [number, number, number],
  rightTip: [number, number, number],
  tailPos?: [number, number, number]
): void {
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x1e242b,
    roughness: 0.45,
    metalness: 0.6,
  });
  const lensGeo = new THREE.CapsuleGeometry(0.018, 0.06, 4, 8);
  const housingGeo = new THREE.CapsuleGeometry(0.023, 0.075, 4, 8);

  const attachLamp = (
    pos: [number, number, number],
    colorHex: number,
    emissiveHex: number,
    emissiveIntensity: number
  ) => {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.rotation.x = Math.PI / 2;
    const lens = new THREE.Mesh(
      lensGeo,
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: emissiveHex,
        emissiveIntensity,
        roughness: 0.2,
        metalness: 0.15,
      })
    );
    lens.rotation.x = Math.PI / 2;
    g.add(housing, lens);
    parent.add(g);
  };

  attachLamp(leftTip, 0x7f1d1d, 0xdc2626, 0.45);
  attachLamp(rightTip, 0x14532d, 0x16a34a, 0.45);
  if (tailPos) {
    attachLamp(tailPos, 0xcbd5e1, 0xf8fafc, 0.35);
  }
}

const GLB_NAV_SKIP_RE = /Gear|Glass|Prop|Tyre|Hub|Strut|Door/i;

/**
 * GLB 익형 실측 정점 기반으로 좌/우 날개 끝단 안쪽에 매립형 항법등을 자동 밀착 배치
 * (주의: glbScene이 단위 변환 상태일 때, 오프셋/틸트 부모에 붙이기 전에 호출)
 */
export function addGlbWingtipNavLights(glbScene: THREE.Object3D): void {
  glbScene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  let minX = Infinity;
  let maxX = -Infinity;

  const v = new THREE.Vector3();
  glbScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (GLB_NAV_SKIP_RE.test(obj.name)) return;
    const pos = obj.geometry?.getAttribute('position');
    if (!pos || pos.count === 0) return;
    meshes.push(obj);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
    }
  });

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX - minX < 1) {
    return;
  }

  let leftSumY = 0;
  let leftSumZ = 0;
  let leftCnt = 0;
  let rightSumY = 0;
  let rightSumZ = 0;
  let rightCnt = 0;

  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.x - minX <= 0.08) {
        leftSumY += v.y;
        leftSumZ += v.z;
        leftCnt++;
      }
      if (maxX - v.x <= 0.08) {
        rightSumY += v.y;
        rightSumZ += v.z;
        rightCnt++;
      }
    }
  }

  if (leftCnt === 0 || rightCnt === 0) return;
  const avgY = 0.5 * (leftSumY / leftCnt + rightSumY / rightCnt);
  const avgZ = 0.5 * (leftSumZ / leftCnt + rightSumZ / rightCnt);

  addNavLights(glbScene, [minX + 0.025, avgY, avgZ], [maxX - 0.025, avgY, avgZ]);
}
