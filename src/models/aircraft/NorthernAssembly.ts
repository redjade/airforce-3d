import * as THREE from 'three';
import { fleetSpec, isOriginal, modelId, NORTH_MODELS, standHeight } from '../../data/fleets';
import { ENEMY_COMBAT_CATALOG } from '../../sim/combat/combatCatalog';
import type { CombatModelCache } from '../../sim/combat/CombatModelCache';
import type { AircraftId } from '../../types';
import { BaseAircraftAssembly } from './AircraftAssembly';
import { createDetailedWheel } from './aeroGeometry';

import { cabin, northernDesign, stairs } from './northernDetails';

const tire = new THREE.MeshStandardMaterial({ color: 0x252831, roughness: .86 });
const alloy = new THREE.MeshStandardMaterial({ color: 0x899299, metalness: .52, roughness: .45 });

// Northern airframes use the existing airborne GLBs. Add a ground stance and
// wheels below the mesh, sharing the underlying GLB with other instances.
export class NorthernAssembly extends BaseAircraftAssembly {
  readonly props: THREE.Object3D[] = [];
  readonly modelId: string;

  private readonly body: THREE.Group;
  private readonly steps?: THREE.Group;
  private interior?: THREE.Group;

  constructor(slot: AircraftId, cache: CombatModelCache, walkable = true) {
    super(fleetSpec('B', slot));
    this.modelId = modelId('B',slot);
    this.root.name = this.spec.shortName;
    if (isOriginal(slot)) {
      this.body = northernDesign(slot);
      this.body.traverse(node => { if (node.name === 'Prop') this.props.push(node); });
    } else {
      const model = ENEMY_COMBAT_CATALOG[NORTH_MODELS[slot]];
      this.body = cache.instantiate(model.glbFile, model.wingspanM, model.lengthM,
        model.primaryColorHex, model.hasPropellers, props => this.props.push(...props));
    }
    if (walkable) {
      this.steps = stairs(this.spec);
      this.root.add(this.steps);
    }
    const body = this.body;
    const model = this.spec;
    const height = standHeight(slot);
    body.position.y = height;
    this.root.add(body);

    const radius = THREE.MathUtils.clamp(model.wingspanM * .024, .24, .62);
    const track = model.wingspanM * .145;
    const tailWheel = ['bf109','fw190','a6m2','he111','il2'].includes(this.modelId);
    const leg = (x: number, z: number, r: number, top: number) => {
      const wheel = createDetailedWheel(r, r * .65, tire, alloy);
      wheel.position.set(x, r, z);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(.19*r, .13*r, top-r, 8), alloy);
      strut.position.set(x, (top+r)/2, z);
      this.gearGroup.add(wheel, strut);
    };
    for (const side of [-1,1]) leg(side * track, model.lengthM * (tailWheel ? -.08 : .055), radius, height);
    leg(0, model.lengthM * (tailWheel ? .38 : -.31), radius * (tailWheel ? .55 : .84), height);
  }

  setThrottle(throttle: number, _afterburner: boolean, dt: number): void {
    for (const prop of this.props) prop.rotation.z += dt * (2 + 42 * throttle);
  }

  setExploring(active: boolean) {
    if (active && !this.interior) {
      this.interior = cabin(this.spec);
      this.root.add(this.interior);
    }
    if (this.interior) this.interior.visible = active;
    this.body.visible = !active;
  }

  setBayOpen(amount: number): void {
    this.bayAmount = amount;
    if (this.steps) this.steps.visible = amount > .65;
  }
  setControlSurfaces(): void {}
}
