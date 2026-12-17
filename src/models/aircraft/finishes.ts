import * as THREE from 'three';

// All clients use the same cosmetic pass. Leave transparent materials, rubber,
// interiors and untextured gear intact. The original GLBs stay reproducible.
export function finishAirframe(scene: THREE.Group, file: string): void {
  scene.name = 'DisplayAirframe';
  alignPropellers(scene,file);
  const seen = new Set<THREE.Material>();
  const props: THREE.Object3D[] = [];
  scene.traverse(obj => {
    if (file === 'c130.glb' && /^Prop[1-4]$/.test(obj.name)) props.push(obj);
    if (!(obj instanceof THREE.Mesh)) return;
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (!(mat instanceof THREE.MeshStandardMaterial) || seen.has(mat) || !mat.map || mat.transparent) continue;
      seen.add(mat);
      if (/interior|glass|propeller|tyre/i.test(mat.name)) continue;
      const gray = file === 'b52.glb' && mat.name.startsWith('B52LiverySkin');
      const white = file === 'f80.glb' && mat.name.startsWith('F80_');
      const jet = file === 'f16.glb' || file === 'f15.glb';
      mat.roughness = gray ? 0.69 : white ? 0.48 : jet ? 0.55 : THREE.MathUtils.clamp(mat.roughness, 0.38, 0.78);
      mat.metalness = gray || white ? 0.13 : Math.min(mat.metalness, 0.44);
      if (!gray && !white && !jet) continue;
      const tone = gray ? 'vec3(.185,.204,.225)' : white ? 'vec3(.95,.945,.913)' :
        file === 'f16.glb' ? 'vec3(.225,.264,.307)' : 'vec3(.156,.210,.273)';
      mat.customProgramCacheKey = () => 'airframe-' + file;
      mat.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
          '#include <map_fragment>',
          'vec3 paint = diffuseColor.rgb;',
          'float luma = dot(paint, vec3(.2126,.7152,.0722));',
          'float chroma = max(max(paint.r,paint.g),paint.b)-min(min(paint.r,paint.g),paint.b);',
          'float surface = smoothstep(.003,.054,luma) * (1.0-smoothstep(.27,.64,chroma));',
          'vec3 enamel = ' + tone + ' * (.64 + .49*sqrt(luma));',
          'diffuseColor.rgb = mix(paint, enamel, surface);'
        ].join('\n'));
      };
    }
  });
  if (file === 'b52.glb') {
    // Rounded fairings on the existing four pod pairs for the J-inspired silhouette.
    const lip = new THREE.TorusGeometry(.49,.063,10,32);
    const alloy = new THREE.MeshStandardMaterial({color:0x919aa2,metalness:.46,roughness:.4});
    for (const side of [-1,1]) {
      for (const [x,y,z] of [[10.35,2.42,-8.98],[18.15,2.02,-2.88]]) {
        for (const delta of [-.5,.5]) {
          const ring = new THREE.Mesh(lip,alloy);
          ring.position.set(side*x+delta,y,z);
          scene.add(ring);
        }
      }
    }
  }
  if (props.length) {
    const prototype = makeRotor();
    for (const prop of props) {
      const replacement = prototype.clone();
      replacement.name = prop.name;
      replacement.position.copy(prop.position);
      prop.parent!.add(replacement);
      prop.removeFromParent();
    }
  }
}

// Coordinates in the exported scene, independent of the bounding box of a
// three-blade rotor. Reparenting preserves the authored blade orientations.
function alignPropellers(scene: THREE.Group, file: string) {
  const group = (name: string, x: number, y: number, z: number, nodes: THREE.Object3D[]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x,y,z);
    pivot.name = name;
    scene.add(pivot);
    for (const node of nodes) {
      node.name = 'RotorMesh';
      pivot.attach(node);
    }
  };
  if (file === 'he111.glb') {
    const parts = [1,2,3].map(i => scene.getObjectByName('Prop'+i)!);
    group('Prop1',-2.675,-.914,-7.73,[parts[0]]);
    group('Prop2',2.675,-.914,-7.73,parts.slice(1));
  } else if (file === 'a6m2.glb' || file === 'il2.glb') {
    const zero = file === 'a6m2.glb';
    group('Prop',0,zero ? -.42 : -.18,zero ? -4.15 : -5.39,[scene.getObjectByName('Prop')!]);
  } else if (file === 'bf109.glb') {
    const rotor = makeRotor(3,1.19);
    rotor.position.set(0,-.47,-4.12);
    scene.add(rotor);
  } else if (file === 'fw190.glb') {
    // The blades share an indexed primitive with the stationary fittings.
    const mesh = scene.getObjectByName('StaticAirframe_1') as THREE.Mesh;
    const geometry = mesh.geometry;
    const index = geometry.index!;
    const fixed: number[] = [], rotating: number[] = [];
    for (let i=0; i<index.count; i+=3) {
      const triangle = [index.getX(i),index.getX(i+1),index.getX(i+2)];
      const blades = triangle.every(v => geometry.attributes.position.getZ(v) < -3.85);
      (blades ? rotating : fixed).push(...triangle);
    }
    const blades = new THREE.Mesh(geometry.clone().setIndex(rotating),mesh.material);
    geometry.setIndex(fixed);
    mesh.parent!.add(blades);
    group('Prop',0,-.43,-3.96,[blades]);
  }
}

export function makeRotor(count = 6, radius = 2.01): THREE.Group {
  const prop = new THREE.Group();
  prop.name = 'Prop';
  prop.scale.setScalar(radius / 2.01);
  const graphite = new THREE.MeshStandardMaterial({ color: 0x252d32, roughness: 0.48 });
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 10), graphite);
  hub.scale.z = 1.65;
  prop.add(hub);
  const profile = new THREE.Shape();
  profile.moveTo(-0.075, 0.21);
  profile.bezierCurveTo(-0.28, 1.05, -0.18, 1.73, 0.16, 2.01);
  profile.lineTo(0.31, 1.97);
  profile.bezierCurveTo(0.07, 1.25, 0.28, 1, 0.075, 0.21);
  const blade = new THREE.ExtrudeGeometry(profile, { depth: 0.052, bevelEnabled: false, curveSegments: 8 });
  const tip = new THREE.BoxGeometry(0.16, 0.065, 0.055);
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xe7edf0 });
  for (let i = 0; i < count; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = i * 2 * Math.PI / count;
    const cap = new THREE.Mesh(tip, tipMat);
    cap.position.set(0.21, 1.98, 0.026);
    arm.add(new THREE.Mesh(blade, graphite), cap);
    prop.add(arm);
  }
  return prop;
}
