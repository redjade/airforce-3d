import * as THREE from 'three';

export const LIGHTHOUSE = { x: -1250, z: -8490, label: '해오름 등대' };
export const BRIDGE = { x: 3200, z: -8110, label: '솔빛대교' };
export function coastZ(x: number): number {
  return -7800 + 390 * Math.sin(x * .0011) + 175 * Math.sin(x * .003) + 54 * Math.sin(x * .009);
}

// A periodic multi-scale field, baked once. No animated CPU texture updates.
export function cloudNoise(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size);
  const fade = (t: number) => t * t * (3 - 2 * t);
  const mix = THREE.MathUtils.lerp;
  for (let n = 8; n <= size; n *= 2) {
    const grid = Float32Array.from({ length: n*n }, (_, i) => {
      const v = Math.sin((i + n) * 35.789) * 18187;
      return v - Math.floor(v);
    });
    const weight = 114 * Math.pow(8 / n, .8);
    for (let y = 0; y < size; y++) {
      const v = y * n / size, k = Math.floor(v);
      const a = k*n, b = ((k+1)%n)*n;
      for (let x = 0; x < size; x++) {
        const u = x*n/size, i = Math.floor(u), j = (i+1)%n, t = fade(u-i);
        data[y*size+x] += Math.round(weight * mix(mix(grid[a+i],grid[a+j],t),
          mix(grid[b+i],grid[b+j],t), fade(v-k)));
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipMapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const ridges = [
  [-8650, 1500, 5200, 8500, 1450], [9550, 1100, 5700, 8100, 1750],
  [-250, 6750, 7200, 3750, 1050], [-1350, -19000, 810, 1440, 490],
  [2010, -18700, 750, 1590, 540], [-1120, -17150, 725, 650, 320],
];
function elevation(u: number, v: number) {
  const rim = Math.max(0, 1 - u*u - v*v);
  const crest = Math.abs(u + .17*Math.sin(6*v) + .067*Math.cos(14*v));
  const detail = Math.sin(19*u+6*v)*Math.cos(v*13) + .45*Math.sin(42*v-37*u) + .22*Math.sin(93*u+61*v);
  return rim * Math.max(0, .87 - crest * .83 + .19*Math.sin(v*11+u*7) + .095*detail);
}

export function mountainHeight(x: number, z: number) {
  let height = 0;
  for (const [cx, cz, rx, rz, h] of ridges) {
    if (Math.abs(x-cx) < rx && Math.abs(z-cz) < rz)
      height = Math.max(height, elevation((x-cx)/rx, (z-cz)/rz)*h);
  }
  return height;
}

// Lay down the opaque map before drawing 3D objects. Sub-centimetre gaps
// cannot reliably order pavement, markings and land with logarithmic depth.
// Keep writing depth so hills, buildings and aircraft still occlude normally.
const layers = { sea:-900, land:-890, apron:-880, taxiway:-870, runway:-860, marking:-850 };
export function groundLayer(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>, layer: keyof typeof layers) {
  mesh.renderOrder = layers[layer];
  mesh.material.depthFunc = THREE.AlwaysDepth;
}

// All three strips sample identical coastline vertices. Limit triangle length
// so clipping near the camera does not destabilise texture or depth interpolation.
const width = 60000;
const columns = 384;
const seaLevel = -.65;
const landLevel = -.06;
const beachWidth = 47;

export function seaSurface() {
  const sea = new THREE.PlaneGeometry(width, 38000, columns, 16).rotateX(-Math.PI/2);
  const p = sea.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i);
    const z = THREE.MathUtils.lerp(coastZ(x) - beachWidth, -43800, sea.attributes.uv.getY(i));
    p.setXYZ(i,x,seaLevel,z);
  }
  return sea;
}

export function addLandscape(group: THREE.Group, ground: THREE.MeshStandardMaterial, rock: THREE.MeshStandardMaterial) {
  const land = new THREE.PlaneGeometry(width, 17800, columns, 20).rotateX(-Math.PI/2);
  const pos = land.attributes.position;
  const uv = land.attributes.uv;
  for (let i=0; i<pos.count; i++) {
    const shore = coastZ(pos.getX(i));
    const z = THREE.MathUtils.lerp(10000, shore, uv.getY(i));
    pos.setXYZ(i,pos.getX(i),landLevel,z);
    uv.setXY(i,pos.getX(i)/50000+.5,(10000-z)/17800);
  }
  const mainland = new THREE.Mesh(land, ground);
  mainland.name = 'Mainland';
  groundLayer(mainland, 'land');
  mainland.receiveShadow = true;
  group.add(mainland);
  const beach = new THREE.PlaneGeometry(width, beachWidth, columns, 1).rotateX(-Math.PI/2);
  const p = beach.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), water = i <= columns;
    p.setXYZ(i,x,water ? seaLevel : landLevel,coastZ(x) - (water ? beachWidth : 0));
  }
  beach.computeVertexNormals();
  const shore = new THREE.Mesh(beach, new THREE.MeshStandardMaterial({color:0xc2b292}));
  shore.name = 'Beach';
  groundLayer(shore, 'land');
  group.add(shore);

  rock.vertexColors = true;
  for (const [cx,cz,rx,rz,h] of ridges) {
    const geo = new THREE.PlaneGeometry(2*rx, 2*rz, 76, 88);
    geo.rotateX(-Math.PI/2);
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count*3);
    for (let i=0;i<p.count;i++) {
      const u = p.getX(i)/rx, v = p.getZ(i)/rz;
      const t = elevation(u,v);
      p.setY(i, t*h - 2);
      const stone = THREE.MathUtils.smoothstep(t + .05*Math.sin(u*72),.38,.86);
      const c = new THREE.Color(0x31594b).lerp(new THREE.Color(0xb0b4b3),stone);
      c.multiplyScalar(.86 + .13*Math.sin(u*56+v*23)).toArray(colors, i*3);
    }
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const ridge = new THREE.Mesh(geo,rock);
    ridge.position.set(cx,0,cz);
    group.add(ridge);
  }
  addLandmarks(group);
}

function addLandmarks(group: THREE.Group) {
  const mesh = (geo: THREE.BufferGeometry, color: number, x:number, y:number, z:number, lit=false) => {
    const part = new THREE.Mesh(geo, lit ? new THREE.MeshBasicMaterial({color}) : new THREE.MeshStandardMaterial({color}));
    part.position.set(x,y,z);
    group.add(part);
    return part;
  };
  const {x,z} = LIGHTHOUSE;
  const island = (ix:number, iz:number, radius:number) => {
    const mound = mesh(new THREE.SphereGeometry(radius,28,12),0x667b56,ix,-2,iz);
    mound.scale.set(1, 17/radius, .72);
  };
  island(x,z,220);
  mesh(new THREE.CylinderGeometry(10,15,64,24),0xe5e1d3,x,46,z);
  mesh(new THREE.CylinderGeometry(12,13.5,17,24),0xb63731,x,49,z);
  mesh(new THREE.CylinderGeometry(14,14,3,24),0x303e46,x,79,z);
  mesh(new THREE.CylinderGeometry(8,8,13,16),0xffe5a0,x,87,z,true);
  mesh(new THREE.ConeGeometry(13,9,16),0xc54639,x,98,z);
  const bx = BRIDGE.x, bz = BRIDGE.z;
  island(bx,bz-560,320);
  mesh(new THREE.BoxGeometry(32,9,1300),0x6d7882,bx,47,bz+75);
  for (const sign of [-1,1]) {
    const px = bx + 15*sign;
    for (const end of [-1,1]) {
      mesh(new THREE.BoxGeometry(9,177,15),0xb84d32,px,86,bz+end*265);
    }
    const cables = new THREE.CatmullRomCurve3([-550,-265,0,265,550].map(d =>
      new THREE.Vector3(px, Math.abs(d)===265 ? 174 : 60,bz+d)));
    mesh(new THREE.TubeGeometry(cables,48,2.5,5,false),0xd57a57,0,0,0);
  }
  // Coastal settlements, tree belts and windows share geometry.
  const dummy = new THREE.Object3D();
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),180);
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,7),new THREE.MeshStandardMaterial(),650);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(4,2,1),new THREE.MeshBasicMaterial({color:0xffd093}),180);
  for (let i=0;i<180;i++) {
    const xx = Math.floor(i/60)*2800-2700 + (i%12)*56;
    const zz = coastZ(xx)+280+Math.floor(i%60/12)*58;
    const height = 9+(i*67)%38;
    dummy.position.set(xx,height/2,zz);
    dummy.scale.set(24,height,26);
    dummy.updateMatrix();
    houses.setMatrixAt(i,dummy.matrix);
    houses.setColorAt(i,new THREE.Color([0xd2cabe,0x8c9c9f,0x9d7962,0xd7cfb9][i%4]));
    lights.setMatrixAt(i,new THREE.Matrix4().makeTranslation(xx,height*.72,zz+13.1));
  }
  for (let i=0;i<650;i++) {
    const scale = 8 + (i*17)%19;
    dummy.position.set((i%2 ? 1 : -1)*(510+(i*839)%1500),scale/2,1800-(i*137)%8000);
    dummy.scale.set(scale*.32,scale,scale*.32);
    dummy.updateMatrix();
    trees.setMatrixAt(i,dummy.matrix);
    trees.setColorAt(i,new THREE.Color([0x274636,0x476140,0x38553d][i%3]));
  }
  group.add(houses, trees, lights);
  return lights;
}
