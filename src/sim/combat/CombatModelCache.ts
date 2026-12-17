import * as THREE from 'three';
import { finishAirframe } from '../../models/aircraft/finishes';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createGlbCanopyGlassMaterial } from '../../models/aircraft/AircraftAssembly';

interface CachedGlbTemplate {
  scene: THREE.Group | null;
  loading: boolean;
  callbacks: Array<(clone: THREE.Group) => void>;
}

/**
 * AI 호위기(4기) 및 적군기(최대 7기)를 위한 지연 로드(Lazy-Load) & 씬 복제 캐시.
 * - 브라우저에서는 출격 시점에만 비동기로 .glb를 한 번 내려받아 BufferGeometry/Texture를 재사용합니다.
 * - Node 단위 테스트/오프라인 환경이나 로딩 중에는 즉시 경량 프로시저럴 실루엣을 반환합니다.
 */
export class CombatModelCache {
  private readonly cache = new Map<string, CachedGlbTemplate>();
  private readonly loader = typeof window !== 'undefined' && typeof fetch !== 'undefined' ? new GLTFLoader() : null;

  public instantiate(
    glbFile: string,
    wingspanM: number,
    lengthM: number,
    colorHex: number,
    hasProp: boolean,
    onPropsReady?: (props: THREE.Object3D[]) => void
  ): THREE.Group {
    const wrapper = new THREE.Group();
    const fallback = this.createFallbackSilhouette(wingspanM, lengthM, colorHex, hasProp);
    wrapper.add(fallback);

    if (!this.loader) {
      return wrapper;
    }

    let entry = this.cache.get(glbFile);
    const attachClone = (tpl: THREE.Group) => {
      const clone = tpl.clone(true);
      const props: THREE.Object3D[] = [];
      clone.traverse((obj) => {
        if (obj.name === 'Prop' || obj.name.startsWith('Prop')) {
          props.push(obj);
        }
      });
      if (props.length > 0 && onPropsReady) {
        onPropsReady(props);
      }
      fallback.visible = false;
      wrapper.add(clone);
    };

    if (entry?.scene) {
      attachClone(entry.scene);
      return wrapper;
    }

    if (!entry) {
      entry = { scene: null, loading: true, callbacks: [attachClone] };
      this.cache.set(glbFile, entry);

      const base = import.meta.env.BASE_URL ?? '/';
      const url = `${base.endsWith('/') ? base : `${base}/`}models/${glbFile}`;
      this.loader.load(
        url,
        (gltf) => {
          finishAirframe(gltf.scene, glbFile);
          const glassMat = createGlbCanopyGlassMaterial();
          gltf.scene.traverse((obj) => {
            if (obj.name === 'GearGroup' || obj.name === 'GearDoors') {
              obj.visible = false;
            }
            if (obj instanceof THREE.Mesh) {
              const isGlass = obj.name === 'Glass';
              obj.castShadow = false;
              obj.receiveShadow = false;
              if (isGlass) {
                obj.material = glassMat;
              }
            }
          });
          entry!.scene = gltf.scene;
          entry!.loading = false;
          for (const cb of entry!.callbacks) {
            cb(gltf.scene);
          }
          entry!.callbacks = [];
        },
        undefined,
        () => {
          entry!.loading = false;
          entry!.callbacks = [];
        }
      );
    } else {
      entry.callbacks.push(attachClone);
    }

    return wrapper;
  }

  private createFallbackSilhouette(
    wingspanM: number,
    lengthM: number,
    colorHex: number,
    hasProp: boolean
  ): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.45,
      metalness: 0.42,
    });
    const fuse = new THREE.Mesh(
      new THREE.CylinderGeometry(wingspanM * 0.045, wingspanM * 0.032, lengthM, 10),
      mat
    );
    fuse.rotation.x = Math.PI / 2;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(wingspanM, 0.16, lengthM * 0.22), mat);
    const vTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, lengthM * 0.18, lengthM * 0.16),
      mat
    );
    vTail.position.set(0, lengthM * 0.09, lengthM * 0.42);
    g.add(fuse, wing, vTail);

    if (hasProp) {
      const prop = new THREE.Mesh(
        new THREE.BoxGeometry(wingspanM * 0.22, 0.14, 0.06),
        new THREE.MeshBasicMaterial({ color: 0x22262a })
      );
      prop.position.z = -lengthM * 0.51;
      g.add(prop);
    }
    return g;
  }
}
