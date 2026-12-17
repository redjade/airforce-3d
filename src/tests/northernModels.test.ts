import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fleetSlot, standHeight } from '../data/fleets';
import { finishAirframe } from '../models/aircraft/finishes';

const axes = {
  bf109:[[0,-.47]], fw190:[[0,-.43]], il2:[[0,-.18]], a6m2:[[0,-.42]],
  he111:[[-2.675,-.914],[2.675,-.914]],
  tu95:[[-12.32,-3.27],[-6.41,-3.36],[6.41,-3.36],[12.32,-3.27]],
};

it('북부 GLB 6종의 회전축이 고정되고 날개 끝이 주기장에 닿지 않는다', async () => {
  vi.stubGlobal('self',globalThis);
  try {
    const loader = new GLTFLoader();
    loader.register(() => ({name:'skipTextures',loadTexture:async () => new T.Texture()}));
    for (const id of Object.keys(axes) as (keyof typeof axes)[]) {
      const bytes = readFileSync('public/models/'+id+'.glb');
      const {scene} = await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
      finishAirframe(scene,id+'.glb');
      const props:T.Object3D[] = [];
      scene.traverse(node => {if (node.name.startsWith('Prop')) props.push(node);});
      expect(props,id).toHaveLength(axes[id].length);
      const ground = -standHeight(fleetSlot(id));
      for (const [i,prop] of props.entries()) {
        const [x,y] = axes[id][i];
        let radius = 0;
        prop.updateWorldMatrix(true,true);
        prop.traverse(node => {
          if (!(node instanceof T.Mesh)) return;
          const g = node.geometry;
          const v = new T.Vector3();
          for (let j=0;j<(g.index?.count ?? g.attributes.position.count);j++) {
            v.fromBufferAttribute(g.attributes.position,g.index?.getX(j) ?? j).applyMatrix4(node.matrixWorld);
            radius = Math.max(radius,Math.hypot(v.x-x,v.y-y));
          }
        });
        expect(radius,id).toBeGreaterThan(1);
        expect(y-radius,id).toBeGreaterThan(ground);
        for (const angle of [0,Math.PI/2,Math.PI,Math.PI*2]) {
          prop.rotation.z = angle;
          const center = prop.getWorldPosition(new T.Vector3());
          expect(center.x,id).toBeCloseTo(x,1);
          expect(center.y,id).toBeCloseTo(y,1);
        }
      }
    }
  } finally { vi.unstubAllGlobals(); }
});
