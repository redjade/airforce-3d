import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NEW_MODELS } from '../../data/fleets';
import type { AircraftSpec, NorthernOriginal } from '../../types';
import { makeRotor } from './finishes';

// Batch stationary pieces by paint so a long aisle costs the same number
// of draw calls as a single seat. Geometry is in local metres, nose toward -Z.
class Parts {
  pieces = new Map<number,T.BufferGeometry[]>();

  add(color: number, shape: T.BufferGeometry, x: number, y: number, z: number) {
    let group = this.pieces.get(color);
    if (!group) this.pieces.set(color, group = []);
    group.push(shape.translate(x,y,z));
  }
  box(c:number,x:number,y:number,z:number,w:number,h:number,d:number) {
    this.add(c,new T.BoxGeometry(w,h,d),x,y,z);
  }
  pod(c:number,x:number,y:number,z:number,w:number,h:number,d:number) {
    this.add(c,new T.SphereGeometry(1,24,16).scale(w,h,d),x,y,z);
  }
  build() {
    const root = new T.Group();
    for (const [color,pieces] of this.pieces) {
      const paint = new T.MeshStandardMaterial({color, roughness:.57, metalness:.28,
        emissive:color === light ? light : 0, emissiveIntensity:.75});
      root.add(new T.Mesh(mergeGeometries(pieces.map(g => g.index ? g.toNonIndexed() : g)),paint));
    }
    return root;
  }
}

const light = 0xffefbf, windowBlue = 0x234459, alloy = 0x94a2ac, charcoal = 0x283340, trim = 0xe6a23b;
const prototypes = new Map<NorthernOriginal,T.Group>();

export function northernDesign(id:NorthernOriginal) {
  const cached = prototypes.get(id);
  if (cached) return cached.clone();
  const {lengthM:l,wingspanM:w} = NEW_MODELS[id];
  const vintage = id === 'baekho44', modern = id === 'heukryong9';
  const skin = vintage ? 0x717c65 : modern ? 0x657888 : 0xc7d0d2;
  const stripe = vintage ? 0xffbb4c : modern ? 0x9ad6dc : 0xb43639;
  const parts = new Parts();
  const r = l * (modern ? .051 : .062);
  parts.pod(skin,0,0,0,r,r,l*.5);
  parts.pod(windowBlue,0,r*.57,-l*.326,r*.67,r*.43,l*.09);
  parts.pod(skin,0,r*.62,-l*.298,r*.7,r*.45,l*.058);
  const wing = (color:number, points:number[][], depth:number, vertical = false) => {
    const outline = new T.Shape(points.map(([x,z]) => new T.Vector2(x,z)));
    const g = new T.ExtrudeGeometry(outline,{depth, bevelEnabled:true, bevelSize:.05, bevelThickness:.05, bevelSegments:1});
    g.translate(0,0,-depth/2).rotateX(Math.PI/2);
    if (vertical) g.rotateZ(Math.PI/2);
    parts.add(color,g,0,0,0);
  };
  const sweep = modern ? .26 : vintage ? -.04 : .13;
  const rotors:T.Object3D[] = [];
  for (const s of [-1,1]) {
    wing(skin,[[0,-l*(modern ? .34:.18)],[s*w*.5,l*sweep],[s*w*.49,l*(sweep+.059)],
      [s*w*.13,l*(modern ? .245:.068)],[0,l*(modern ? .36:.09)]],r*.22);
    wing(stripe,[[s*w*.46,l*(sweep-.019)],[s*w*.48,l*(sweep-.007)],
      [s*w*.48,l*(sweep+.054)],[s*w*.46,l*(sweep+.049)]],r*.24);
    if (!modern) wing(skin,[[0,l*.29],[s*w*.19,l*.398],[s*w*.19,l*.448],[0,l*.46]],.17);
    const finX = modern ? w*.11 : vintage ? w*.14 : 0;
    if (s === 1 || finX) {
      const tail = l*(modern ? .22:.405);
      parts.add(skin,new T.BoxGeometry(.19,l*.161,l*.098).rotateX(.45).rotateZ(-s*(modern ? .47:0)),s*finX,l*.067,tail);
      parts.add(stripe,new T.BoxGeometry(.22,l*.021,l*.1).rotateX(.45).rotateZ(-s*(modern ? .47:0)),s*(finX+(modern?l*.033:0)),l*.134,tail+l*.036);
    }
    for (let i=0;i<7;i++) {
      const z = l*(-.235 + i*.05);
      parts.pod(windowBlue,s*r*Math.sqrt(1-(z*2/l)**2)*.97,.18*r,z,.09,.16,.22);
    }
    for (const frac of vintage ? [.147,.285] : [modern ? .109:.19]) {
      const x = w*s*frac, z = vintage ? -l*.1 : modern ? l*.061 : -l*.03;
      const radius = r*(vintage?.43:.61), y = vintage ? 0 : -.53*r;
      parts.pod(skin,x,y,z,radius,radius,l*.141);
      parts.add(charcoal,new T.CylinderGeometry(radius*.76,radius*.76,l*.22,24).rotateX(Math.PI/2),x,y,z);
      parts.add(alloy,new T.TorusGeometry(radius*.75,.068,8,24),x,y,z-l*.11);
      if (vintage) {
        const rotor = makeRotor(4,1.93);
        rotor.position.set(x,y,z-l*.141);
        rotors.push(rotor);
      }
    }
    parts.pod(s===1?0x36c6aa:0xff5443,s*w*.497,0,l*(sweep+.022),.11,.12,.24);
  }
  const body = parts.build();
  if (rotors.length) body.add(...rotors);
  prototypes.set(id,body);
  return body.clone();
}

export function stairs(spec: AircraftSpec) {
  const ramp = spec.walkableSurfaces[0], h = ramp.yAtMinZ;
  const parts = new Parts();
  const n = Math.ceil(h/.19), step = (ramp.maxZ-ramp.minZ)/n;
  for (let i=0;i<n;i++) {
    const y = (i+.5)*h/n, z = ramp.maxZ-(i+.5)*step;
    parts.box(charcoal,0,y-.07,z,2*ramp.maxX,.12,step);
    parts.box(trim,0,y,z+step*.4,2*ramp.maxX,.028,step*.15);
    for (const s of [-1,1]) parts.box(alloy,s*ramp.maxX,y-.04,z,.06,.19,step);
  }
  return parts.build();
}

export function cabin(spec: AircraftSpec) {
  const floor = spec.walkableSurfaces[1];
  const {maxX:w,minZ:front,maxZ:door,yAtMinZ:y,ceilingY:top} = floor;
  const d = door-front, mid = (door+front)/2;
  const parts = new Parts();
  const lining = spec.physics.hasPropellers ? 0x788478 : 0x91a3b1;
  parts.box(charcoal,0,y-.05,mid,2*w,.1,d);
  parts.box(lining,0,top+.04,mid,2*w,.08,d);
  parts.box(light,0,top-.025,mid,.115,.04,d*.94);
  for (const s of [-1,1]) {
    const x = s*w;
    parts.box(trim,x*.63,y+.008,mid,.04,.012,d);
    parts.box(lining,x,y+.52,mid,.09,1.04,d);
    parts.box(lining,x,(top+y+1.72)/2,mid,.09,top-y-1.72,d);
    for (let z=door-.08;z>front;z-=1.26) {
      parts.box(charcoal,x,(top+y)/2,z,.13,top-y,.09);
      if (w>1 && z>front+2) {
        parts.box(charcoal,x*.78,y+.51,z-.38,.49,.15,.64);
        parts.box(windowBlue,x*.78,y+.95,z-.06,.51,.91,.14);
      }
    }
  }
  parts.box(windowBlue,0,y+.57,front,2*w,1.14,.35);
  for (let i=-2;i<=2;i++) {
    parts.box(charcoal,i*w*.35,y+1.01,front+.18,w*.3,.21,.04);
    parts.box(light,i*w*.35,y+1.02,front+.21,w*.16,.035,.02);
  }
  return parts.build();
}
