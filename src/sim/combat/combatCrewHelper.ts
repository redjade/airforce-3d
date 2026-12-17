import * as THREE from 'three';
import { CHARACTER_PRESETS } from '../../data/characters';
import { CharacterRig } from '../../models/characterMesh';

export const CharacterPresetsFallback = CHARACTER_PRESETS;

export function buildCrewCluster(presets: typeof CHARACTER_PRESETS): {
  root: THREE.Group;
  workers: Array<{ mesh: THREE.Object3D; phase: number; baseOffset: THREE.Vector3 }>;
  spark: THREE.Mesh;
} {
  const root = new THREE.Group();

  // 긴급 정비 지원 트럭 (비행기 우측 정차)
  const truckBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 1.5, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x3b4d3b, roughness: 0.72 })
  );
  truckBody.position.set(6.4, 1.05, 1.2);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beacon.position.set(6.4, 2.0, -0.3);
  root.add(truckBody, beacon);

  // 한국 공군 긴급 수리 정비병 3명
  const workerOffsets: Array<[number, number, keyof typeof CHARACTER_PRESETS]> = [
    [-3.6, -1.5, 'male_180'],
    [3.8, -0.8, 'female_180'],
    [3.2, 2.8, 'male_130'],
  ];
  const workers: Array<{ mesh: THREE.Object3D; phase: number; baseOffset: THREE.Vector3 }> = [];
  for (let i = 0; i < workerOffsets.length; i++) {
    const [wx, wz, pid] = workerOffsets[i];
    const rig = new CharacterRig(presets[pid]);
    rig.setHelmet(true, presets[pid]);
    rig.root.position.set(wx, 0, wz);
    rig.root.lookAt(0, 0, 0);
    root.add(rig.root);
    workers.push({
      mesh: rig.root,
      phase: i * 2.1,
      baseOffset: new THREE.Vector3(wx, 0, wz),
    });
  }

  // 용접/수리 불꽃 플레어
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  spark.position.set(-2.5, 1.25, -0.8);
  root.add(spark);

  return { root, workers, spark };
}
