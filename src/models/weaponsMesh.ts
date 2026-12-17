import * as THREE from 'three';
import { createOrdnanceTexture } from './textures';

/**
 * 회전 대칭 탄체(Ogive) 생성: points 는 [zOffset(뒤쪽 음수 ~ 앞쪽 양수), radius] 쌍.
 * rotation.x = -Math.PI/2 적용으로 +y 가 기체 전방(-Z)을 향합니다.
 */
function createOgiveLathe(
  points: Array<[number, number]>,
  material: THREE.Material,
  radialSegs = 20
): THREE.Mesh {
  const vecs = points.map(([y, r]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(vecs, radialSegs);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = true;
  return mesh;
}

/**
 * 후퇴각이 있는 사다리꼴 미익 4엽(십자/X형) 추가
 */
function addSweptFins(
  group: THREE.Group,
  zPos: number,
  span: number,
  rootChord: number,
  tipChord: number,
  material: THREE.Material,
  rotate45 = false
): void {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(span * 0.5, rootChord * 0.35);
  shape.lineTo(span * 0.5, rootChord * 0.35 + tipChord);
  shape.lineTo(0, rootChord);
  shape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.025,
    bevelEnabled: false,
  });
  finGeo.translate(0, -rootChord * 0.5, -0.0125);

  const finCluster = new THREE.Group();
  finCluster.position.z = zPos;
  if (rotate45) finCluster.rotation.z = Math.PI / 4;

  for (let i = 0; i < 4; i++) {
    const finHolder = new THREE.Group();
    finHolder.rotation.z = (i * Math.PI) / 2;
    const fin = new THREE.Mesh(finGeo, material);
    // Extrude X -> radial span, Y -> Z chord
    fin.rotation.x = Math.PI / 2;
    finHolder.add(fin);
    finCluster.add(finHolder);
  }
  group.add(finCluster);
}

function addSuspensionLugs(group: THREE.Group, radius: number, zA: number, zB: number): void {
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xb0b8c2,
    metalness: 0.85,
    roughness: 0.25,
  });
  for (const z of [zA, zB]) {
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 6, 10, Math.PI), steelMat);
    lug.position.set(0, radius, z);
    lug.rotation.y = Math.PI / 2;
    group.add(lug);
  }
}

function addCargoPallet(
  group: THREE.Group,
  width: number,
  length: number,
  yBottom: number,
  bodyRadius: number
): void {
  const palletMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2aa,
    roughness: 0.52,
    metalness: 0.65,
  });
  const cradleMat = new THREE.MeshStandardMaterial({
    color: 0x4b535b,
    roughness: 0.65,
    metalness: 0.45,
  });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.75 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, length), palletMat);
  base.position.y = yBottom;
  base.castShadow = true;
  group.add(base);

  // 크래들 립 & 오렌지색 결박 스트랩
  const cradleOffsets = [-length * 0.3, 0, length * 0.3];
  for (const cz of cradleOffsets) {
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(width * 0.78, 0.28, 0.22), cradleMat);
    cradle.position.set(0, yBottom + 0.18, cz);
    group.add(cradle);

    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(bodyRadius + 0.03, 0.025, 6, 18, Math.PI * 1.15),
      strapMat
    );
    strap.position.set(0, 0.05, cz);
    strap.rotation.z = -Math.PI * 0.075;
    group.add(strap);
  }
}

/**
 * 무장 3D 모델 생성 (1 unit = 1 meter, 기수 방향 = -Z)
 */
export function createWeaponMesh(weaponId: string): THREE.Group {
  const g = new THREE.Group();

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x22272e,
    roughness: 0.45,
    metalness: 0.55,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xa2acb6,
    roughness: 0.32,
    metalness: 0.78,
  });
  const lightBodyMat = new THREE.MeshStandardMaterial({
    color: 0xdce2e8,
    roughness: 0.38,
    metalness: 0.3,
  });

  if (weaponId === 'gbu43_moab' || weaponId === 'moab_b2' || weaponId === 'gbu57_mop_b2') {
    // 실물 9.1m x 1.03m 초대형 MOAB + 463L 화물 팔레트 + 격자형 그리드 핀
    const moabMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture('#5d6f53', '#f4c430', 'GBU-43/B MOAB'),
      roughness: 0.55,
      metalness: 0.25,
    });
    addCargoPallet(g, 2.4, 9.2, -0.68, 0.52);

    const body = createOgiveLathe(
      [
        [-4.55, 0.02],
        [-4.3, 0.36],
        [-3.5, 0.515],
        [2.8, 0.515],
        [3.7, 0.42],
        [4.35, 0.21],
        [4.55, 0.02],
      ],
      moabMat,
      24
    );
    const noseFuse = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.22, 12), steelMat);
    noseFuse.rotation.x = Math.PI / 2;
    noseFuse.position.z = -4.6;
    g.add(body, noseFuse);

    // MOAB 특유의 격자형 그리드 핀 4개
    for (let i = 0; i < 4; i++) {
      const holder = new THREE.Group();
      holder.position.z = 3.9;
      holder.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.92), darkMetalMat);
      frame.position.y = 0.75;
      holder.add(frame);
      for (let bar = -0.3; bar <= 0.32; bar += 0.2) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.88), steelMat);
        cross.position.y = 0.75 + bar;
        holder.add(cross);
      }
      g.add(holder);
    }
    return g;
  }

  if (weaponId === 'blu82') {
    const bluMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture('#8a96a0', '#f4c430', 'BLU-82B'),
      roughness: 0.5,
      metalness: 0.3,
    });
    addCargoPallet(g, 2.2, 5.4, -0.82, 0.68);
    const body = createOgiveLathe(
      [
        [-2.5, 0.02],
        [-2.35, 0.64],
        [-1.8, 0.68],
        [1.7, 0.68],
        [2.25, 0.45],
        [2.55, 0.05],
      ],
      bluMat,
      24
    );
    const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.05, 10), steelMat);
    probe.rotation.x = Math.PI / 2;
    probe.position.z = -3.05;
    g.add(body, probe);
    return g;
  }

  if (weaponId === 'rapid_dragon') {
    addCargoPallet(g, 2.5, 4.9, -0.72, 0.65);
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x3b4854,
      roughness: 0.55,
      metalness: 0.5,
    });
    // 오픈 트러스 4연장 미사일 랙
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-2.0, 0, 2.0]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 0.1), frameMat);
        post.position.set(sx, -0.08, sz);
        g.add(post);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 4.3), frameMat);
      rail.position.set(sx, 0.55, 0);
      g.add(rail);
    }
    const topCross = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 4.2), frameMat);
    topCross.position.y = 0.58;
    g.add(topCross);

    for (const [ox, oy] of [
      [-0.52, -0.22],
      [0.52, -0.22],
      [-0.52, 0.28],
      [0.52, 0.28],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 4.45), darkMetalMat);
      m.position.set(ox, oy, 0);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65, 6), darkMetalMat);
      nose.rotation.x = -Math.PI / 2;
      nose.position.set(ox, oy, -2.55);
      g.add(m, nose);
    }
    return g;
  }

  if (weaponId === 'd21_drone') {
    const droneMat = new THREE.MeshStandardMaterial({
      color: 0x181b20,
      roughness: 0.42,
      metalness: 0.45,
    });
    const body = createOgiveLathe(
      [
        [-5.2, 0.36],
        [-3.5, 0.44],
        [2.4, 0.44],
        [4.8, 0.3],
        [6.1, 0.02],
      ],
      droneMat,
      20
    );
    // 마하 3.3 램제트 흡입구 스파이크 콘 (앞쪽)
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.4, 16), steelMat);
    spike.rotation.x = -Math.PI / 2;
    spike.position.z = -5.7;

    const wingGeo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0, -3.9,
      -3.1, 0, 4.2,
      3.1, 0, 4.2,
    ]);
    wingGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    wingGeo.computeVertexNormals();
    const wing = new THREE.Mesh(
      wingGeo,
      new THREE.MeshStandardMaterial({ color: 0x16191e, side: THREE.DoubleSide, roughness: 0.48, metalness: 0.4 })
    );
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 2.2), droneMat);
    tailFin.position.set(0, 0.78, 3.3);
    g.add(body, spike, wing, tailFin);
    return g;
  }

  if (weaponId === 'recon_pod') {
    const pod = createOgiveLathe(
      [
        [-1.6, 0.05],
        [-1.3, 0.28],
        [1.1, 0.28],
        [1.6, 0.05],
      ],
      darkMetalMat,
      18
    );
    const goldFoil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.286, 0.286, 0.65, 14),
      new THREE.MeshStandardMaterial({ color: 0xd99b26, metalness: 0.85, roughness: 0.25 })
    );
    goldFoil.rotation.x = Math.PI / 2;
    goldFoil.position.z = 0.25;
    const lens = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 14, 14),
      new THREE.MeshPhysicalMaterial({
        color: 0x1d8cf8,
        roughness: 0.05,
        metalness: 0.1,
        clearcoat: 1.0,
      })
    );
    lens.position.set(0, -0.18, -0.65);
    g.add(pod, goldFoil, lens);
    addSuspensionLugs(g, 0.29, -0.45, 0.45);
    return g;
  }

  if (
    weaponId === 'agm158_jassm' ||
    weaponId === 'jassm_f16' ||
    weaponId === 'agm158_f15' ||
    weaponId === 'agm158_f22' ||
    weaponId === 'agm158_b2'
  ) {
    const stealthMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.42,
      metalness: 0.45,
    });
    // 스텔스 각진 동체 + 치즐 노즈 + 접힌 주익
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.36, 3.4), stealthMat);
    hull.castShadow = true;
    const chiselNose = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.95, 4), stealthMat);
    chiselNose.rotation.x = -Math.PI / 2;
    chiselNose.rotation.z = Math.PI / 4;
    chiselNose.position.z = -2.15;
    const wings = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.045, 0.56), stealthMat);
    wings.position.set(0, -0.04, 0.1);
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.68), stealthMat);
    vTail.position.set(0, 0.36, 1.45);
    vTail.rotation.x = -0.3;
    g.add(hull, chiselNose, wings, vTail);
    addSuspensionLugs(g, 0.20, -0.5, 0.5);
    return g;
  }

  if (weaponId === 'aim47_falcon' || weaponId === 'agm114_hellfire' || weaponId === 'ke_penetrator') {
    const len = weaponId === 'aim47_falcon' ? 3.8 : weaponId === 'ke_penetrator' ? 3.2 : 1.65;
    const rad = weaponId === 'aim47_falcon' ? 0.17 : weaponId === 'ke_penetrator' ? 0.14 : 0.092;
    const mat =
      weaponId === 'aim47_falcon'
        ? lightBodyMat
        : weaponId === 'ke_penetrator'
        ? new THREE.MeshStandardMaterial({ color: 0x2e353d, metalness: 0.8, roughness: 0.28 })
        : new THREE.MeshStandardMaterial({
            map: createOrdnanceTexture('#1f242a', '#f4c430', 'AGM-114', '#92400e'),
            roughness: 0.48,
            metalness: 0.35,
          });

    const half = len * 0.5;
    const body = createOgiveLathe(
      [
        [-half, rad * 0.72],
        [half * 0.58, rad],
        [half * 0.85, rad * 0.65],
        [half, 0.015],
      ],
      mat,
      18
    );
    g.add(body);

    if (weaponId === 'agm114_hellfire') {
      const seeker = new THREE.Mesh(
        new THREE.SphereGeometry(rad * 0.88, 12, 10),
        new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          roughness: 0.08,
          metalness: 0.3,
          clearcoat: 1,
        })
      );
      seeker.position.z = -half + 0.06;
      g.add(seeker);
    }

    addSweptFins(g, half * 0.65, rad * 4.6, len * 0.22, len * 0.12, darkMetalMat, true);
    if (weaponId === 'aim47_falcon') {
      addSweptFins(g, -half * 0.1, rad * 3.4, len * 0.25, len * 0.15, mat, true);
    }
    return g;
  }

  // 5인치 HVAR 로켓 / AIM-9B 사이드와인더 / 매버릭 / 네이팜 · M47 소이탄
  if (
    weaponId === 'hvar_5in_f80' ||
    weaponId === 'hvar_5in_b25' ||
    weaponId === 'hvar_5in_p51d' ||
    weaponId === 'hvar_5in_f86' ||
    weaponId === 'hydra_a10' ||
    weaponId === 'aim9b_f80' ||
    weaponId === 'aim9b_f86' ||
    weaponId === 'agm65_f16' ||
    weaponId === 'agm65_a10' ||
    weaponId === 'aim120_f22'
  ) {
    const isAim =
      weaponId === 'aim9b_f80' ||
      weaponId === 'aim9b_f86' ||
      weaponId === 'agm65_f16' ||
      weaponId === 'agm65_a10' ||
      weaponId === 'aim120_f22';
    const len = isAim ? 2.83 : 1.78;
    const rad = isAim ? 0.068 : 0.064;
    const half = len * 0.5;
    const mat = isAim
      ? new THREE.MeshStandardMaterial({
          map: createOrdnanceTexture('#f1f5f9', '#facc15', 'AIM-9B', '#92400e'),
          roughness: 0.35,
          metalness: 0.25,
        })
      : new THREE.MeshStandardMaterial({
          map: createOrdnanceTexture('#6b7280', '#facc15', 'HVAR 5"'),
          roughness: 0.42,
          metalness: 0.45,
        });

    const body = createOgiveLathe(
      [
        [-half, rad * 0.65],
        [-half * 0.72, rad],
        [half * 0.88, rad],
        [half, rad * 0.75],
      ],
      mat,
      16
    );
    g.add(body);

    if (isAim) {
      const seeker = new THREE.Mesh(
        new THREE.SphereGeometry(rad * 0.92, 12, 10),
        new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.08, clearcoat: 1 })
      );
      seeker.position.z = -half + 0.02;
      g.add(seeker);
      addSweptFins(g, -half * 0.55, rad * 3.8, 0.22, 0.14, darkMetalMat, true);
      addSweptFins(g, half * 0.76, rad * 5.2, 0.32, 0.2, darkMetalMat, true);
    } else {
      const warhead = new THREE.Mesh(new THREE.ConeGeometry(rad, 0.28, 14), steelMat);
      warhead.rotation.x = -Math.PI / 2;
      warhead.position.z = -half - 0.08;
      g.add(warhead);
      addSweptFins(g, half * 0.74, rad * 3.8, 0.28, 0.16, darkMetalMat, false);
    }
    return g;
  }

  if (
    weaponId === 'napalm_f80' ||
    weaponId === 'napalm_p51d' ||
    weaponId === 'napalm_f86' ||
    weaponId === 'm47_incendiary_b25' ||
    weaponId === 'm47_incendiary_b17'
  ) {
    const isM47 = weaponId === 'm47_incendiary_b25' || weaponId === 'm47_incendiary_b17';
    const tankMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture(isM47 ? '#6c7a62' : '#b8c2cc', '#dc2626', isM47 ? 'M47 INC' : 'NAPALM-75'),
      metalness: isM47 ? 0.35 : 0.68,
      roughness: isM47 ? 0.55 : 0.28,
    });
    const body = createOgiveLathe(
      [
        [-1.35, 0.02],
        [-0.95, 0.21],
        [0.85, 0.21],
        [1.35, 0.02],
      ],
      tankMat,
      18
    );
    g.add(body);
    addSuspensionLugs(g, 0.21, -0.35, 0.35);
    return g;
  }

  // 제2차 세계대전 독일 SC 계열 폭탄 (SC 50, SC 250, SC 500, SC 1000) & LT F5b 어뢰 & Fritz X
  if (
    weaponId === 'sc50_salvo_ju88' ||
    weaponId === 'sc250_ju88' ||
    weaponId === 'sc500_ju88' ||
    weaponId === 'sc1000_hermann'
  ) {
    const is1000 = weaponId === 'sc1000_hermann';
    const is500 = weaponId === 'sc500_ju88';
    const is50 = weaponId === 'sc50_salvo_ju88';
    const len = is1000 ? 2.75 : is500 ? 2.0 : is50 ? 1.1 : 1.65;
    const rad = is1000 ? 0.32 : is500 ? 0.23 : is50 ? 0.10 : 0.18;
    const half = len * 0.5;
    const label = is1000 ? 'SC-1000' : is500 ? 'SC-500' : is50 ? 'SC-50' : 'SC-250';

    const scMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture('#4e5961', '#facc15', label),
      roughness: 0.56,
      metalness: 0.3,
    });

    const body = createOgiveLathe(
      [
        [-half, rad * 0.45],
        [-half * 0.45, rad * 0.92],
        [half * 0.45, rad],
        [half * 0.84, rad * 0.6],
        [half, 0.02],
      ],
      scMat,
      18
    );
    g.add(body);
    addSuspensionLugs(g, rad, -0.22, 0.22);
    addSweptFins(g, half * 0.72, rad * 2.9, len * 0.24, len * 0.2, scMat, false);

    // 독일 SC 폭탄 특유의 테일 박스 링(원통형 슈라우드)
    const shroud = new THREE.Mesh(
      new THREE.CylinderGeometry(rad * 1.42, rad * 1.42, len * 0.18, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x3b444b, side: THREE.DoubleSide, roughness: 0.6 })
    );
    shroud.rotation.x = Math.PI / 2;
    shroud.position.z = half * 0.74;
    g.add(shroud);
    return g;
  }

  if (weaponId === 'lt_f5b_torpedo' || weaponId === 'mk13_torpedo_b25') {
    const isMk13 = weaponId === 'mk13_torpedo_b25';
    const torpMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture(isMk13 ? '#465445' : '#8a96a2', isMk13 ? '#facc15' : '#b45309', isMk13 ? 'MK-13 TORP' : 'LT F5b'),
      metalness: isMk13 ? 0.45 : 0.65,
      roughness: isMk13 ? 0.42 : 0.32,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      metalness: 0.85,
      roughness: 0.25,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x855e3c, roughness: 0.82 });

    const body = createOgiveLathe(
      [
        [-2.4, 0.11],
        [-1.7, 0.22],
        [1.7, 0.22],
        [2.25, 0.18],
        [2.45, 0.02],
      ],
      torpMat,
      20
    );
    const warheadNose = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 10), brassMat);
    warheadNose.scale.set(1, 1, 1.35);
    warheadNose.position.z = -2.22;

    // 공중 투하용 목재 꼬리 안정 박스 & 황동 프로펠러
    const woodBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.55), woodMat);
    woodBox.position.z = 2.25;
    const screw = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 12), brassMat);
    screw.position.z = 2.55;
    g.add(body, warheadNose, woodBox, screw);
    return g;
  }

  if (weaponId === 'fritz_x_ju88') {
    const fxMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture('#384047', '#f4c430', 'FRITZ-X'),
      roughness: 0.5,
      metalness: 0.42,
    });
    const body = createOgiveLathe(
      [
        [-1.6, 0.14],
        [-0.8, 0.28],
        [0.85, 0.28],
        [1.45, 0.18],
        [1.65, 0.02],
      ],
      fxMat,
      20
    );
    // 시그니처 중앙 X형 날개 + 후방 원통 테일 컨트롤 링
    addSweptFins(g, -0.1, 1.45, 0.52, 0.25, fxMat, true);
    addSweptFins(g, 1.25, 0.82, 0.45, 0.35, fxMat, false);
    const tailRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.38, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x262c32, side: THREE.DoubleSide })
    );
    tailRing.rotation.x = Math.PI / 2;
    tailRing.position.z = 1.28;
    g.add(body, tailRing);
    addSuspensionLugs(g, 0.28, -0.3, 0.3);
    return g;
  }

  if (weaponId === 'azon_vb1_b17') {
    const azMat = new THREE.MeshStandardMaterial({
      map: createOrdnanceTexture('#4c5c40', '#f4c430', 'VB-1 AZON'),
      roughness: 0.54,
      metalness: 0.28,
    });
    const body = createOgiveLathe(
      [
        [-1.35, 0.14],
        [-0.75, 0.23],
        [0.65, 0.23],
        [1.15, 0.16],
        [1.35, 0.02],
      ],
      azMat,
      20
    );
    // VB-1 AZON 특유의 팔각형 무선 조종 꼬리 슈라우드 & 붉은 추적 플레어
    const shroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.42, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x3b444b, side: THREE.DoubleSide, roughness: 0.58 })
    );
    shroud.rotation.x = Math.PI / 2;
    shroud.position.z = 1.15;
    const flare = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f })
    );
    flare.position.z = 1.4;
    g.add(body, shroud, flare);
    addSweptFins(g, 1.08, 0.68, 0.42, 0.34, azMat, false);
    addSuspensionLugs(g, 0.23, -0.32, 0.32);
    return g;
  }

  // Mk 80 / AN-M60 / GBU-12 시리즈 유선형(Ogive) 폭탄
  const isHeavy =
    weaponId === 'mk84' ||
    weaponId === 'mk84_f15' ||
    weaponId === 'gbu31_jdam' ||
    weaponId === 'jdam_b17' ||
    weaponId === 'gbu31_f16' ||
    weaponId === 'jdam_f15' ||
    weaponId === 'jdam_f22' ||
    weaponId === 'jdam_b2' ||
    weaponId === 'gbu28_a10' ||
    weaponId === 'b83_b2' ||
    weaponId === 'cbu_a10' ||
    weaponId === 'b61_12' ||
    weaponId === 'b61_12_f15' ||
    weaponId === 'b61_12_f22' ||
    weaponId === 'anm65_1000lb_f80' ||
    weaponId === 'anm65_1000lb_b25' ||
    weaponId === 'anm65_1000lb_b17' ||
    weaponId === 'anm65_1000lb_p51d' ||
    weaponId === 'anm65_1000lb_f86' ||
    weaponId === 'anm66_2000lb_b17';
  const isSmall =
    weaponId === 'gbu39_sdb_c130' ||
    weaponId === 'gbu39_sr71' ||
    weaponId === 'gbu39_sdb_b25' ||
    weaponId === 'gbu39_sdb_p51d' ||
    weaponId === 'gbu39_sdb_f15' ||
    weaponId === 'gbu39_sdb_f22';
  const isGbu12 = weaponId === 'gbu12_f80' || weaponId === 'gbu12_f86' || weaponId === 'gbu12_f16';
  const len =
    weaponId === 'anm66_2000lb_b17' ||
    weaponId === 'jdam_b17' ||
    weaponId === 'mk84_f15' ||
    weaponId === 'jdam_f15' ||
    weaponId === 'jdam_f22' ||
    weaponId === 'jdam_b2' ||
    weaponId === 'gbu28_a10' ||
    weaponId === 'b83_b2' ||
    weaponId === 'gbu31_f16'
      ? 3.45
      : isHeavy
      ? 2.85
      : isGbu12
      ? 3.25
      : isSmall
      ? 1.8
      : 2.15;
  const rad =
    weaponId === 'anm66_2000lb_b17' ||
    weaponId === 'jdam_b17' ||
    weaponId === 'mk84_f15' ||
    weaponId === 'jdam_f15' ||
    weaponId === 'jdam_f22' ||
    weaponId === 'jdam_b2' ||
    weaponId === 'gbu28_a10' ||
    weaponId === 'b83_b2' ||
    weaponId === 'gbu31_f16'
      ? 0.25
      : isHeavy
      ? 0.22
      : isSmall
      ? 0.105
      : 0.145;
  const half = len * 0.5;

  const casingMat =
    weaponId === 'b61_12' || weaponId === 'b61_12_f15' || weaponId === 'b61_12_f22' || weaponId === 'b83_b2'
      ? new THREE.MeshStandardMaterial({
          map: createOrdnanceTexture('#cfd6dd', '#f59e0b', weaponId === 'b83_b2' ? 'B83' : 'B61-12'),
          metalness: 0.72,
          roughness: 0.26,
        })
      : isSmall
      ? new THREE.MeshStandardMaterial({
          map: createOrdnanceTexture('#e2e8f0', '#f4c430', 'GBU-39 SDB'),
          roughness: 0.38,
          metalness: 0.28,
        })
      : new THREE.MeshStandardMaterial({
          map: createOrdnanceTexture(
            '#48583a',
            '#f4c430',
            isGbu12
              ? 'GBU-12'
              : weaponId === 'gbu31_jdam' ||
                weaponId === 'jdam_b17' ||
                weaponId === 'gbu31_f16' ||
                weaponId === 'jdam_f15' ||
                weaponId === 'jdam_f22' ||
                weaponId === 'jdam_b2'
              ? 'JDAM'
              : weaponId === 'gbu28_a10'
              ? 'GBU-28'
              : weaponId === 'cbu_a10'
              ? 'CBU-105'
              : weaponId === 'anm66_2000lb_b17'
              ? 'AN-M66'
              : weaponId.startsWith('anm65')
              ? 'AN-M65'
              : weaponId.startsWith('anm64')
              ? 'AN-M64'
              : isHeavy
              ? 'MK-84'
              : 'MK-82'
          ),
          roughness: 0.55,
          metalness: 0.24,
        });

  const bombBody = createOgiveLathe(
    [
      [-half, rad * 0.58],
      [-half * 0.55, rad * 0.85],
      [half * 0.25, rad],
      [half * 0.72, rad * 0.72],
      [half, 0.015],
    ],
    casingMat,
    20
  );
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.18, rad * 0.28, 0.14, 10), steelMat);
  fuse.rotation.x = Math.PI / 2;
  fuse.position.z = -half - 0.04;

  g.add(bombBody, fuse);
  addSuspensionLugs(g, rad, -0.35, 0.35);

  if (
    weaponId === 'gbu31_jdam' ||
    weaponId === 'jdam_b17' ||
    weaponId === 'gbu31_f16' ||
    weaponId === 'jdam_f15' ||
    weaponId === 'jdam_f22' ||
    weaponId === 'jdam_b2'
  ) {
    // JDAM 등쪽 GPS 유도 스파인 + 메탈 테일 키트
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, len * 0.55), steelMat);
    spine.position.set(0, rad + 0.03, 0.15);
    const tailKit = new THREE.Mesh(
      new THREE.CylinderGeometry(rad * 0.78, rad * 0.92, len * 0.24, 16),
      steelMat
    );
    tailKit.rotation.x = Math.PI / 2;
    tailKit.position.z = half * 0.74;
    g.add(spine, tailKit);
  }

  if (isSmall) {
    // GBU-39 접이식 다이아몬드백 상단 날개
    const wingPack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 1.15), darkMetalMat);
    wingPack.position.set(0, rad + 0.02, 0);
    g.add(wingPack);
  }

  addSweptFins(
    g,
    half * 0.78,
    rad * 3.8,
    len * 0.22,
    len * 0.12,
    weaponId === 'b61_12' ||
    weaponId === 'b61_12_f15' ||
    weaponId === 'b61_12_f22' ||
    weaponId === 'b83_b2' ||
    weaponId === 'gbu31_jdam' ||
    weaponId === 'jdam_b17' ||
    weaponId === 'gbu31_f16' ||
    weaponId === 'jdam_f15' ||
    weaponId === 'jdam_f22' ||
    weaponId === 'jdam_b2'
      ? steelMat
      : casingMat,
    true
  );

  return g;
}

/**
 * 다중 고어 리브 & 12줄 산줄이 달린 화물 인출 낙하산
 */
export function createParachuteMesh(): THREE.Group {
  const g = new THREE.Group();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xf4f2ea,
    side: THREE.DoubleSide,
    roughness: 0.85,
  });
  const goreRibMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    canopyMat
  );
  canopy.position.y = 4.4;
  g.add(canopy);

  // 오렌지색 보강 리브 & 12개 산줄
  const lineMat = new THREE.LineBasicMaterial({ color: 0xe5e7eb });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pts = [
      new THREE.Vector3(0, 0.45, 0),
      new THREE.Vector3(Math.cos(a) * 2.65, 4.4, Math.sin(a) * 2.65),
    ];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    g.add(new THREE.Line(lineGeo, lineMat));

    if (i % 3 === 0) {
      const strip = new THREE.Mesh(
        new THREE.SphereGeometry(2.82, 4, 8, a - 0.08, 0.16, 0.1, Math.PI * 0.42),
        goreRibMat
      );
      strip.position.y = 4.4;
      g.add(strip);
    }
  }
  return g;
}
