import * as THREE from 'three';
import { addLandscape, cloudNoise, groundLayer, seaSurface } from './CoastalScenery';
import type { TeamId } from '../multiplayer/protocol';
import { apronPoint } from '../data/airbases';
import type { RepairStatusItem, TargetInfo } from '../types';
import type { EnvironmentState } from './EnvironmentCycle';
import {
  createApronTexture,
  createBullseyeTexture,
  createRunwayTexture,
  createScaleBoardTexture,
  createTerrainTexture,
} from '../models/textures';

export const ENEMY_BASE_REPAIR_DURATION_SEC = 75;

interface TargetVisual {
  info: TargetInfo;
  initialX: number;
  initialZ: number;
  group: THREE.Group;
  wreckGroup: THREE.Group;
  intactGroup: THREE.Group;
  repairGroup: THREE.Group;
  repairSpark: THREE.Mesh | null;
}

const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKY_FRAG = `
uniform vec2 uObserver;
uniform sampler2D uNoise;
uniform float uAltitudeM;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uDayFactor;
uniform float uTwilightFactor;
uniform float uCloudCover;
uniform float uSnowFactor;
uniform float uTimeSec;

varying vec3 vWorldDir;

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float clouds(vec2 p) {
  return texture2D(uNoise,p).r * .72 + texture2D(uNoise,p*3.73).r * .21 + texture2D(uNoise,p*11.5).r * .07;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float h = clamp(dir.y, -0.2, 1.0);
  float altNorm = clamp(uAltitudeM / 24000.0, 0.0, 1.0);

  // 낮 · 노을 · 야간 천정/지평선 기본 색
  vec3 dayLowZenith = vec3(0.16, 0.44, 0.82);
  vec3 dayLowHorizon = vec3(0.67, 0.82, 0.94);

  vec3 duskZenith = vec3(0.14, 0.18, 0.36);
  vec3 duskHorizon = vec3(0.92, 0.46, 0.24);

  vec3 nightZenith = vec3(0.015, 0.03, 0.08);
  vec3 nightHorizon = vec3(0.06, 0.11, 0.21);

  vec3 lowZenith = mix(nightZenith, dayLowZenith, uDayFactor);
  lowZenith = mix(lowZenith, duskZenith, uTwilightFactor * 0.72);

  vec3 lowHorizon = mix(nightHorizon, dayLowHorizon, uDayFactor);
  lowHorizon = mix(lowHorizon, duskHorizon, uTwilightFactor * 0.85);

  // 흐림 · 비 · 눈 구름량에 따른 하늘 톤 혼합
  float overcast = smoothstep(0.2, 0.95, uCloudCover);
  vec3 overcastDayZ = mix(vec3(0.38, 0.44, 0.50), vec3(0.58, 0.64, 0.70), uSnowFactor);
  vec3 overcastDayH = mix(vec3(0.56, 0.61, 0.66), vec3(0.76, 0.81, 0.86), uSnowFactor);
  vec3 overcastNightZ = mix(vec3(0.03, 0.045, 0.07), vec3(0.08, 0.10, 0.14), uSnowFactor);
  vec3 overcastNightH = mix(vec3(0.08, 0.11, 0.15), vec3(0.16, 0.20, 0.26), uSnowFactor);

  lowZenith = mix(lowZenith, mix(overcastNightZ, overcastDayZ, uDayFactor), overcast * 0.88);
  lowHorizon = mix(lowHorizon, mix(overcastNightH, overcastDayH, uDayFactor), overcast * 0.88);

  // 고고도 성층권 그라데이션 유지
  vec3 midZenith = mix(vec3(0.01, 0.02, 0.06), vec3(0.05, 0.14, 0.38), uDayFactor);
  vec3 midHorizon = mix(vec3(0.04, 0.08, 0.16), vec3(0.32, 0.54, 0.80), uDayFactor);
  vec3 stratoZenith = vec3(0.01, 0.02, 0.07);
  vec3 stratoHorizon = mix(vec3(0.02, 0.05, 0.12), vec3(0.09, 0.22, 0.46), uDayFactor);

  vec3 zenith = mix(lowZenith, midZenith, smoothstep(0.0, 0.5, altNorm));
  zenith = mix(zenith, stratoZenith, smoothstep(0.45, 1.0, altNorm));

  vec3 horizon = mix(lowHorizon, midHorizon, smoothstep(0.0, 0.5, altNorm));
  horizon = mix(horizon, stratoHorizon, smoothstep(0.45, 1.0, altNorm));

  float grad = pow(clamp(h, 0.0, 1.0), 0.55);
  vec3 col = mix(horizon, zenith, grad);

  // 태양 원반 및 글로우
  vec3 sunDir = normalize(uSunDir);
  float sunCos = max(dot(dir, sunDir), 0.0);
  float sunClear = 1.0 - overcast * 0.85;
  float sunVis = smoothstep(-0.18, 0.12, sunDir.y) * sunClear;
  vec3 sunTint = mix(vec3(1.0, 0.48, 0.18), vec3(1.0, 0.96, 0.86), smoothstep(0.0, 0.28, sunDir.y));
  col += sunTint * (pow(sunCos, 16.0) * 0.26 + pow(sunCos, 560.0) * 1.45) * sunVis;

  // 달 원반 및 야간 후광
  vec3 moonDir = normalize(uMoonDir);
  float moonCos = max(dot(dir, moonDir), 0.0);
  float moonVis = (1.0 - uDayFactor * 0.92) * smoothstep(-0.12, 0.15, moonDir.y) * (1.0 - overcast * 0.72);
  col += vec3(0.76, 0.86, 1.0) * (pow(moonCos, 28.0) * 0.10 + smoothstep(0.99935, 0.99972, moonCos) * 0.85) * moonVis;

  // 야간(맑은 밤) 또는 성층권 고도(11km+) 별빛
  float stratoStar = smoothstep(0.42, 0.95, altNorm);
  float nightStar = (1.0 - uDayFactor) * (1.0 - uCloudCover * 0.9);
  float starMask = max(stratoStar, nightStar) * smoothstep(0.06, 0.48, h);
  if (starMask > 0.01) {
    vec3 cell = floor(dir * 260.0);
    float s = hash3(cell);
    if (s > 0.994) {
      col += vec3(0.85, 0.9, 1.0) * starMask * ((s - 0.994) / 0.006);
    }
  }

  // Two layers in logical world space. A sunward sample shades the rising edges.
  vec2 wind = vec2(-9.,3.5) * uTimeSec;
  if (dir.y > .01 && uAltitudeM < 7900.) {
    vec2 cirrus = (uObserver + dir.xz * ((8000.-uAltitudeM)/dir.y) + wind*2.) / vec2(74000.,16200.);
    float wisps = smoothstep(.48,.72, clouds(cirrus)) * smoothstep(.015,.22,dir.y);
    col = mix(col, mix(vec3(.15,.16,.29),vec3(.93,.94,1.),uDayFactor), wisps*.44);
  }
  if (dir.y > .001 && uAltitudeM < 2550.) {
    float height = max(75.,2250. - uAltitudeM);
    vec2 p = (uObserver + wind + dir.xz * height / max(.03,dir.y)) / 22100.;
    float density = clouds(p);
    float cut = mix(.58,.27,uCloudCover);
    float coverage = smoothstep(cut-.033,cut+.068,density);
    float shade = clouds(p+sunDir.xz*.012);
    float light = clamp(.6 + (density-shade)*4.5 - (density-cut)*1.25,0.,1.);
    vec3 underside = mix(vec3(.48,.605,.745),vec3(.24,.30,.385),overcast);
    vec3 billow = mix(underside,vec3(1.,.994,.971),light*(1.-overcast*.47));
    billow += sunTint*pow(sunCos,7.)*(1.-coverage)*.65;
    billow = mix(billow,mix(vec3(.38,.29,.41),vec3(1.,.705,.47),light),uTwilightFactor*.85);
    vec3 cloudColor = mix(vec3(.065,.10,.18),billow,max(uDayFactor,uTwilightFactor*.84));
    col = mix(col,cloudColor,coverage*smoothstep(.008,.145,dir.y)*(1.-smoothstep(2050.,2550.,uAltitudeM)));
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

// 재사용 색상 (업데이트 중 GC 할당 방지)
const TMP_COLOR_A = new THREE.Color();
const TMP_COLOR_B = new THREE.Color();
const GROUND_BASE_TINT = new THREE.Color(0xffffff);
const GROUND_SNOW_TINT = new THREE.Color(0xdce6f0);
const RIDGE_BASE_COLOR = new THREE.Color(0xffffff);
const RIDGE_SNOW_COLOR = new THREE.Color(0xe1efff);
const SURFACE_DRY_TINT = new THREE.Color(0xffffff);
const SURFACE_WET_TINT = new THREE.Color(0x8894a0);
const SURFACE_SNOW_TINT = new THREE.Color(0xc8d4e0);
const TOWER_GLASS_DAY = new THREE.Color(0x86d0eb);
const TOWER_GLASS_NIGHT = new THREE.Color(0x1e3a4c);
const TOWER_GLOW_DAY = new THREE.Color(0x000000);
const TOWER_GLOW_NIGHT = new THREE.Color(0xfbbf24);

export class AirbaseWorld {
  public readonly worldGroup = new THREE.Group();
  public readonly skyDome: THREE.Mesh;
  public readonly targets: TargetInfo[] = [];

  private readonly skyUniforms = {
    uObserver: { value: new THREE.Vector2() },
    uNoise: { value: cloudNoise() },
    uAltitudeM: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.5, -0.7, -0.4).normalize() },
    uDayFactor: { value: 1 },
    uTwilightFactor: { value: 0 },
    uCloudCover: { value: 0.14 },
    uSnowFactor: { value: 0 },
    uTimeSec: { value: 0 },
  };
  private readonly southStructures = new Map<string, THREE.Group>();
  private readonly northStructures = new Map<string, THREE.Group>();
  private readonly targetVisuals: TargetVisual[] = [];

  private readonly groundMat: THREE.MeshStandardMaterial;
  private readonly ridgeMat: THREE.MeshStandardMaterial;
  private readonly seaMat: THREE.MeshStandardMaterial;
  private readonly apronMat: THREE.MeshStandardMaterial;
  private readonly taxiMat: THREE.MeshStandardMaterial;
  private readonly runwayMat: THREE.MeshStandardMaterial;

  private towerGlassMat!: THREE.MeshPhysicalMaterial;
  private beaconRedMat!: THREE.MeshBasicMaterial;
  private rwyLightMat!: THREE.MeshBasicMaterial;
  private thresholdGreenMat!: THREE.MeshBasicMaterial;
  private thresholdRedMat!: THREE.MeshBasicMaterial;
  private taxiBlueMat!: THREE.MeshBasicMaterial;
  private readonly cloudDeck: THREE.Mesh;
  private readonly apronFloodLights: THREE.PointLight[] = [];

  constructor() {
    // 1. 성층권 · 밤낮 · 구름 대기 셰이더 스카이돔 (LogDepth 충돌 방지를 위해 depthTest/depthWrite 비활성)
    const skyGeo = new THREE.SphereGeometry(95000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -1000;
    this.skyDome.frustumCulled = false;

    // The skydome is behind the ground, so use a thin layer for a view from above.
    const deckMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, transparent: true, depthWrite: false,
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 deckPoint;
        void main() {
          deckPoint = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec2 uObserver;
        uniform sampler2D uNoise;
        uniform vec3 uSunDir;
        uniform float uTimeSec, uCloudCover, uDayFactor, uTwilightFactor, uAltitudeM;
        varying vec2 deckPoint;
        float densityAt(vec2 p) {
          return texture2D(uNoise,p).r*.72 + texture2D(uNoise,p*3.73).r*.21 + texture2D(uNoise,p*11.5).r*.07;
        }
        void main() {
          #include <logdepthbuf_fragment>
          vec2 p = (uObserver + deckPoint + vec2(-9.,3.5)*uTimeSec) / 22100.;
          float density = densityAt(p);
          float cut = mix(.58,.27,uCloudCover);
          float mask = smoothstep(cut-.033,cut+.068,density) * smoothstep(2250.,2600.,uAltitudeM);
          mask *= 1. - smoothstep(23000.,41000.,length(deckPoint));
          float light = clamp(.78 + (density-densityAt(p+uSunDir.xz*.012))*3.,.35,1.);
          vec3 tint = mix(vec3(.125,.18,.26),vec3(.97,.985,1.),uDayFactor);
          tint = mix(tint,vec3(.99,.69,.52),uTwilightFactor*.62);
          gl_FragColor = vec4(tint*light,mask*.93);
        }
      `,
    });
    this.cloudDeck = new THREE.Mesh(new THREE.PlaneGeometry(84000,84000).rotateX(-Math.PI/2),deckMat);
    this.cloudDeck.visible = false;
    this.worldGroup.add(this.cloudDeck);

    // 2. 해안선을 따라 연결된 평지와 바다
    this.groundMat = new THREE.MeshStandardMaterial({
      map: createTerrainTexture(),
      roughness: 0.94,
    });
    this.ridgeMat = new THREE.MeshStandardMaterial({ roughness: .95 });
    addLandscape(this.worldGroup, this.groundMat, this.ridgeMat);

    this.seaMat = new THREE.MeshStandardMaterial({color: 0x15416b, roughness:.34, metalness:.18});
    this.seaMat.onBeforeCompile = shader => {
      shader.uniforms.uTimeSec = this.skyUniforms.uTimeSec;
      shader.uniforms.uNoise = this.skyUniforms.uNoise;
      shader.vertexShader = 'varying vec2 seaXZ;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nseaXZ=position.xz;');
      shader.fragmentShader = 'varying vec2 seaXZ; uniform float uTimeSec; uniform sampler2D uNoise;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          float x = seaXZ.x;
          float coast = -7800.+390.*sin(x*.0011)+175.*sin(x*.003)+54.*sin(x*.009);
          float shoreDist = min(coast - seaXZ.y, length((seaXZ-vec2(300.,-18500.))/vec2(1.18,1.))-2230.);
          vec2 waves = seaXZ/vec2(590.,260.);
          float w = texture2D(uNoise,waves + vec2(.013,.03)*uTimeSec).r;
          float w2 = texture2D(uNoise,waves.yx*.6 - vec2(.006,.015)*uTimeSec).r;
          float shallow = 1.-smoothstep(30.,840.,shoreDist+80.*w);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.026,.345,.365),shallow)*(.84+.16*(w+w2));
          diffuseColor.rgb += vec3(.38,.54,.51)*(1.-smoothstep(18.,68.,shoreDist+14.*sin(uTimeSec+w*6.)));
        `).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          normal=normalize(normal + mat3(viewMatrix)*vec3(w-.5,0.,w2-.5)*.58);
        `);
    };
    const sea = new THREE.Mesh(seaSurface(), this.seaMat);
    sea.name = 'Sea';
    groundLayer(sea, 'sea');
    this.worldGroup.add(sea);

    // 3. 주기장, 유도로, 활주로
    const apronTex = createApronTexture();
    this.apronMat = new THREE.MeshStandardMaterial({
      map: apronTex,
      roughness: 0.85,
    });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(245, 340), this.apronMat);
    groundLayer(apron, 'apron');
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(-100, 0.01, 90);
    apron.receiveShadow = true;
    this.worldGroup.add(apron);

    this.taxiMat = new THREE.MeshStandardMaterial({
      map: apronTex,
      roughness: 0.85,
    });
    for (const tz of [220, -240]) {
      const taxi = new THREE.Mesh(new THREE.PlaneGeometry(90, 26), this.taxiMat);
      groundLayer(taxi, 'taxiway');
      taxi.rotation.x = -Math.PI / 2;
      taxi.position.set(10, 0.025, tz);
      taxi.receiveShadow = true;
      this.worldGroup.add(taxi);
    }

    this.runwayMat = new THREE.MeshStandardMaterial({
      map: createRunwayTexture(),
      roughness: 0.78,
    });
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(60, 3200, 1, 32), this.runwayMat);
    runway.name = 'SouthRunway';
    groundLayer(runway, 'runway');
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(60, 0.04, -1150);
    runway.receiveShadow = true;
    const southRunway = new THREE.Group();
    const southHangars = new THREE.Group();
    const southTower = new THREE.Group();
    this.southStructures.set('enemy_base_runway', southRunway);
    this.southStructures.set('enemy_base_hangars', southHangars);
    this.southStructures.set('enemy_base_command', southTower);
    southRunway.add(runway);
    this.worldGroup.add(southRunway, southHangars, southTower);

    // 4. 격납고, 관제탑, 야간 기지 등화 & 1.3m/1.8m 스케일 비교판 & 사격장 & 북쪽 적 항공기지 섬
    this.buildBaseStructures();
    this.buildBombingRange();
    this.buildEnemyAirbase();
  }

  private buildBaseStructures(): void {
    const hangarMat = new THREE.MeshStandardMaterial({ color: 0x626b75, roughness: 0.65, metalness: 0.22 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x373e46, roughness: 0.55, metalness: 0.35 });
    const darkBayMat = new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.9 });
    this.towerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x86d0eb,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.1,
      metalness: 0.45,
      clearcoat: 0.9,
    });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    // 격납고 2동
    for (const hz of [30, -90]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(58, 17, 46), hangarMat);
      h.position.set(-185, 8.5, hz);
      h.castShadow = true;
      h.receiveShadow = true;
      const archRoof = new THREE.Mesh(
        new THREE.CylinderGeometry(23, 23, 58.6, 16, 1, false, 0, Math.PI),
        roofMat
      );
      archRoof.rotation.z = Math.PI / 2;
      archRoof.scale.set(0.24, 1, 1);
      archRoof.position.set(-185, 17.0, hz);

      const bayOpening = new THREE.Mesh(new THREE.BoxGeometry(0.6, 13.5, 36), darkBayMat);
      bayOpening.position.set(-155.9, 6.75, hz);
      const headerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 38), yellowMat);
      headerStripe.position.set(-155.8, 13.8, hz);
      this.southStructures.get('enemy_base_hangars')!.add(h, archRoof, bayOpening, headerStripe);
    }

    // 공군 관제탑 + 상단 레이더 돔 & 항공장애등
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(7.5, 28, 7.5), hangarMat);
    shaft.position.set(-45, 14, 232);
    shaft.castShadow = true;
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 4.8, 4.8, 8), this.towerGlassMat);
    cab.position.set(-45, 29.5, 232);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.9, 8), roofMat);
    cap.position.set(-45, 32.3, 232);
    const radarDome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
    radarDome.position.set(-45, 34.0, 232);
    this.beaconRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const beaconRed = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), this.beaconRedMat);
    beaconRed.position.set(-45, 36.2, 232);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.2, 8), roofMat);
    mast.position.set(-45, 35.1, 232);
    this.southStructures.get('enemy_base_command')!.add(shaft, cab, cap, radarDome, mast, beaconRed);

    // 활주로 양측 등화(Edge Lights), 말단등(녹색/적색), 유도로 유도등(청색) + 주기장 조명탑
    this.rwyLightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let lz = 400; lz >= -2700; lz -= 140) {
      for (const lx of [29.2, 90.8]) {
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), this.rwyLightMat);
        light.position.set(lx, 0.35, lz);
        this.worldGroup.add(light);
      }
    }

    this.thresholdGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    this.thresholdRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (let lx = 34; lx <= 86; lx += 8) {
      const greenLamp = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 6), this.thresholdGreenMat);
      greenLamp.position.set(lx, 0.32, 449);
      const redLamp = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 6), this.thresholdRedMat);
      redLamp.position.set(lx, 0.32, -2749);
      this.worldGroup.add(greenLamp, redLamp);
    }

    this.taxiBlueMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const tz of [220, -240]) {
      for (let lx = -26; lx <= 24; lx += 16) {
        for (const zOff of [-13.3, 13.3]) {
          const tLamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), this.taxiBlueMat);
          tLamp.position.set(lx, 0.25, tz + zOff);
          this.worldGroup.add(tLamp);
        }
      }
    }

    for (const [fx, fz] of [
      [-135, 225],
      [-50, 225],
      [-135, 35],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 18, 8), roofMat);
      pole.position.set(fx, 9, fz);
      const lampBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.6), this.rwyLightMat);
      lampBar.position.set(fx, 18, fz);
      const flood = new THREE.PointLight(0xfff1d0, 0, 190, 1.4);
      flood.castShadow = false;
      flood.position.set(fx, 17.4, fz);
      this.apronFloodLights.push(flood);
      this.worldGroup.add(pole, lampBar, flood);
    }

    // 실물 1:1 스케일 비교판 (높이 정확히 6.0m, 스폰 지점 정면)
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 6.0),
      new THREE.MeshBasicMaterial({ map: createScaleBoardTexture(), side: THREE.DoubleSide })
    );
    board.position.set(-64, 3.0, 178);
    board.rotation.y = 0.12;
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.2, 0.18), roofMat);
    postL.position.set(-65.6, 3.1, 178.2);
    const postR = postL.clone();
    postR.position.set(-62.4, 3.1, 177.8);
    this.worldGroup.add(board, postL, postR);

    // 주기장 스탠드 마킹
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      depthWrite: false,
    });
    for (const [sx, sz] of [
      [-155, 128],
      [-114.5, 152],
      [-82, 128],
      [-46, 146],
      [-22, 128],
      [-106, 62],
      [-54, 66],
      [-142, 68],
      [-26, 68],
      [-2, 68],
      [-108, 198],
      [-18, 196],
      [-145, 196],
      [-72, -14],
    ]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 42), lineMat);
      groundLayer(strip, 'marking');
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(sx, 0.055, sz);
      this.worldGroup.add(strip);
      const north = strip.clone();
      const stand = apronPoint('B', sx, sz);
      north.position.set(stand.x, 0.065, stand.z);
      this.worldGroup.add(north);
    }
  }

  private buildBombingRange(): void {
    // Target 1: 초대형 과녁 원형 사격장 (z = -4,200m)
    this.addTarget(
      {
        id: 'target_bullseye',
        name: '제1 사격장 대형 불스아이 과녁',
        kind: 'bullseye',
        x: 60,
        y: 0,
        z: -4200,
        radiusM: 150,
        destroyed: false,
      },
      (intact, wreck) => {
        const bull = new THREE.Mesh(
          new THREE.CircleGeometry(140, 32),
          new THREE.MeshBasicMaterial({
            map: createBullseyeTexture(),
          })
        );
        groundLayer(bull, 'marking');
        bull.rotation.x = -Math.PI / 2;
        bull.position.y = 0.05;
        const centerTower = new THREE.Mesh(
          new THREE.BoxGeometry(12, 16, 12),
          new THREE.MeshStandardMaterial({ color: 0xef4444 })
        );
        centerTower.position.y = 8;
        intact.add(bull, centerTower);

        const scorched = new THREE.Mesh(
          new THREE.CircleGeometry(142, 32),
          new THREE.MeshStandardMaterial({
            color: 0x1e1b18,
            roughness: 0.95,
          })
        );
        groundLayer(scorched, 'marking');
        scorched.rotation.x = -Math.PI / 2;
        scorched.position.y = 0.07;
        wreck.add(scorched);
      }
    );

    // Target 2: 모의 적 비행장 & 격납고 단지 (z = -5,800m)
    this.addTarget(
      {
        id: 'target_airfield',
        name: '모의 적 활주로 · 격납고 단지',
        kind: 'runway',
        x: 110,
        y: 0,
        z: -5800,
        radiusM: 170,
        destroyed: false,
      },
      (intact, wreck) => {
        const strip = new THREE.Mesh(
          new THREE.PlaneGeometry(45, 700),
          new THREE.MeshStandardMaterial({
            color: 0x3a3e42,
          })
        );
        groundLayer(strip, 'runway');
        strip.rotation.x = -Math.PI / 2;
        strip.position.y = 0.05;
        intact.add(strip);

        const hMat = new THREE.MeshStandardMaterial({ color: 0x8c785c, roughness: 0.8 });
        for (const ox of [-52, 52]) {
          for (const oz of [-90, 0, 90]) {
            const box = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 42), hMat);
            box.position.set(ox, 7, oz);
            intact.add(box);

            const ruin = new THREE.Mesh(
              new THREE.BoxGeometry(34, 3.5, 42),
              new THREE.MeshStandardMaterial({ color: 0x262320 })
            );
            ruin.position.set(ox, 1.75, oz);
            wreck.add(ruin);
          }
        }
      }
    );

    // Target 3: 강화 벙커 & 레이더 포대 (z = -7,200m)
    this.addTarget(
      {
        id: 'target_bunker',
        name: '강화 지휘 벙커 · 레이더 기지',
        kind: 'bunker',
        x: -40,
        y: 0,
        z: -7200,
        radiusM: 130,
        destroyed: false,
      },
      (intact, wreck) => {
        const bunkerMat = new THREE.MeshStandardMaterial({ color: 0x6b6f6a, roughness: 0.9 });
        const bunker = new THREE.Mesh(new THREE.CylinderGeometry(28, 34, 12, 8), bunkerMat);
        bunker.position.y = 6;
        const dish = new THREE.Mesh(
          new THREE.SphereGeometry(9, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xd1d5db })
        );
        dish.position.set(42, 9, 0);
        intact.add(bunker, dish);

        const crater = new THREE.Mesh(
          new THREE.CylinderGeometry(35, 18, 3, 10),
          new THREE.MeshStandardMaterial({ color: 0x1b1917 })
        );
        crater.position.y = 1.2;
        wreck.add(crater);
      }
    );

    // Target 4: 해상 표적함대 (z = -9,000m)
    this.addTarget(
      {
        id: 'target_fleet',
        name: '해상 표적 구축함 편대',
        kind: 'ship',
        x: 60,
        y: 0,
        z: -9000,
        radiusM: 190,
        destroyed: false,
      },
      (intact, wreck) => {
        const hullMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65 });
        const sunkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
        for (const [ox, oz] of [
          [0, 0],
          [-110, -140],
          [110, 120],
        ]) {
          const hull = new THREE.Mesh(new THREE.BoxGeometry(18, 9, 130), hullMat);
          hull.position.set(ox, 4.5, oz);
          const bridge = new THREE.Mesh(new THREE.BoxGeometry(12, 16, 28), hullMat);
          bridge.position.set(ox, 12, oz - 15);
          intact.add(hull, bridge);

          const broken = new THREE.Mesh(new THREE.BoxGeometry(18, 4, 110), sunkMat);
          broken.position.set(ox, 1.2, oz);
          broken.rotation.z = 0.28;
          wreck.add(broken);
        }
      }
    );
  }

  private buildEnemyAirbase(): void {
    // 북쪽 원거리 적 항공기지 섬 (중심 x=300, z=-18,500m · 아군 기지로부터 약 18.6km 이격)
    const islandGeo = new THREE.CircleGeometry(1, 96);
    islandGeo.rotateX(-Math.PI/2);
    const rim = islandGeo.attributes.position;
    for (let i=1;i<rim.count;i++) {
      const f = 1 + .042*Math.sin(i*Math.PI/8) + .034*Math.sin(i*Math.PI/4);
      rim.setXYZ(i, rim.getX(i)*2600*f, 0, rim.getZ(i)*2200*f);
    }
    const islandMat = new THREE.MeshStandardMaterial({
      color: 0x3b483d,
      roughness: 0.94,
    });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.set(300, 0.02, -18500);
    island.name = 'NorthIsland';
    groundLayer(island, 'land');
    island.receiveShadow = true;
    this.worldGroup.add(island);

    // 적 기지 콘크리트 에이프런 & 산등성이 실루엣
    const eApron = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 420),
      new THREE.MeshStandardMaterial({
        map: this.apronMat.map, color: 0xb6bdc5,
        roughness: 0.88,
      })
    );
    groundLayer(eApron, 'apron');
    eApron.rotation.x = -Math.PI / 2;
    eApron.position.set(520, 0.03, -18500);
    eApron.receiveShadow = true;
    this.worldGroup.add(eApron);
    const taxi = new THREE.Mesh(new THREE.PlaneGeometry(95, 30), this.taxiMat);
    groundLayer(taxi, 'taxiway');
    taxi.rotation.x = -Math.PI / 2;
    taxi.position.set(355, 0.038, -18450);
    this.worldGroup.add(taxi);

    // 적 활주로 적색 경계등
    const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });
    for (let lz = -19800; lz <= -17200; lz += 220) {
      for (const lx of [268, 332]) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 6), redBeaconMat);
        lamp.position.set(lx, 0.4, lz);
        this.worldGroup.add(lamp);
      }
    }

    // 적 기지 표적 1: 주 활주로 (z=-18,500)
    this.addTarget(
      {
        id: 'enemy_base_runway',
        name: '북부 적 공군기지 주 활주로',
        kind: 'runway',
        faction: 'enemy_base',
        hp: 450,
        maxHp: 450,
        x: 300,
        y: 0,
        z: -18500,
        radiusM: 220,
        destroyed: false,
      },
      (intact, wreck) => {
        const strip = new THREE.Mesh(
          new THREE.PlaneGeometry(56, 2800, 1, 28),
          new THREE.MeshStandardMaterial({
            map: this.runwayMat.map,
            color: 0xe6e9ef,
            roughness: 0.85,
          })
        );
        strip.name = 'NorthRunway';
        groundLayer(strip, 'runway');
        strip.rotation.x = -Math.PI / 2;
        strip.position.y = 0.05;
        intact.add(strip);

        const ruin = new THREE.Mesh(
          new THREE.PlaneGeometry(58, 2800, 1, 28),
          new THREE.MeshStandardMaterial({
            color: 0x181614,
            roughness: 0.96,
          })
        );
        groundLayer(ruin, 'runway');
        ruin.rotation.x = -Math.PI / 2;
        ruin.position.y = 0.06;
        wreck.add(ruin);
      }
    );

    // 적 기지 표적 2: 적 격납고 · 정비 창고 단지
    this.addTarget(
      {
        id: 'enemy_base_hangars',
        name: '적 공군기지 격납고 · 연료고',
        kind: 'runway',
        faction: 'enemy_base',
        hp: 400,
        maxHp: 400,
        x: 540,
        y: 0,
        z: -18320,
        radiusM: 175,
        destroyed: false,
      },
      (intact, wreck) => {
        const hMat = new THREE.MeshStandardMaterial({ color: 0x646056, roughness: 0.78 });
        const tankMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.45 });
        for (const oz of [-90, 0, 90]) {
          const h = new THREE.Mesh(new THREE.BoxGeometry(52, 16, 44), hMat);
          h.position.set(0, 8, oz);
          intact.add(h);

          const ruin = new THREE.Mesh(
            new THREE.BoxGeometry(50, 3.2, 42),
            new THREE.MeshStandardMaterial({ color: 0x1f1d1a })
          );
          ruin.position.set(0, 1.6, oz);
          wreck.add(ruin);
        }
        for (const tx of [-55, -75]) {
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 12, 12), tankMat);
          tank.position.set(tx, 6, -60);
          intact.add(tank);
        }
      }
    );

    // 적 기지 표적 3: 적 지휘통제 레이더 사령부
    this.addTarget(
      {
        id: 'enemy_base_command',
        name: '적 기지 방공 사령부 · 통제탑',
        kind: 'bunker',
        faction: 'enemy_base',
        hp: 400,
        maxHp: 400,
        x: 520,
        y: 0,
        z: -18720,
        radiusM: 155,
        destroyed: false,
      },
      (intact, wreck) => {
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x565a5e, roughness: 0.85 });
        const cmd = new THREE.Mesh(new THREE.CylinderGeometry(34, 40, 15, 8), wallMat);
        cmd.position.y = 7.5;
        const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 32, 10), wallMat);
        tower.position.set(-48, 16, 0);
        const radome = new THREE.Mesh(
          new THREE.SphereGeometry(7, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1 })
        );
        radome.position.set(-48, 35, 0);
        intact.add(cmd, tower, radome);

        const crater = new THREE.Mesh(
          new THREE.CylinderGeometry(42, 20, 3.5, 10),
          new THREE.MeshStandardMaterial({ color: 0x1a1715 })
        );
        crater.position.y = 1.5;
        wreck.add(crater);
      }
    );
  }

  private addTarget(
    info: TargetInfo,
    builder: (intactGroup: THREE.Group, wreckGroup: THREE.Group) => void
  ): void {
    const group = new THREE.Group();
    group.position.set(info.x, info.y, info.z);

    // 멀리서도 한눈에 보이는 시인성 마커 비콘(기둥 빛)
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 16, 180, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beacon.position.y = 90;

    const intactGroup = new THREE.Group();
    const wreckGroup = new THREE.Group();
    const repairGroup = new THREE.Group();
    wreckGroup.visible = false;
    repairGroup.visible = false;
    builder(intactGroup, wreckGroup);

    let repairSpark: THREE.Mesh | null = null;
    if (info.faction === 'enemy_base') {
      const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55 });
      const tower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 18, 2.4), craneMat);
      tower.position.set(16, 9, 8);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 1.4), craneMat);
      jib.position.set(9, 17.5, 8);
      const vehicle = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 2.4, 8.2),
        new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.78 })
      );
      vehicle.position.set(-14, 1.2, -10);
      repairSpark = new THREE.Mesh(
        new THREE.SphereGeometry(2.2, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      repairSpark.position.set(0, 5.5, 0);
      repairGroup.add(tower, jib, vehicle, repairSpark);
    }

    group.add(beacon, intactGroup, wreckGroup, repairGroup);
    this.worldGroup.add(group);
    this.targets.push(info);
    if (info.faction === 'enemy_base') this.northStructures.set(info.id, intactGroup);
    this.targetVisuals.push({
      info,
      initialX: info.x,
      initialZ: info.z,
      group,
      wreckGroup,
      intactGroup,
      repairGroup,
      repairSpark,
    });
  }

  // Both airfields stay in place. Only the away field carries the scenario markers.
  public setHomeTeam(team: TeamId): void {
    const southern: Record<string, [number, number, string]> = {
      enemy_base_runway: [60, -1150, '남부 기지 활주로'],
      enemy_base_hangars: [-185, -30, '남부 기지 격납고'],
      enemy_base_command: [-45, 232, '남부 기지 관제탑'],
    };
    for (const tv of this.targetVisuals) {
      const id = tv.info.id;
      const north = this.northStructures.get(id);
      const south = this.southStructures.get(id);
      if (!north || !south) continue;
      const side = southern[id];
      const original = tv.group.userData.original ??= [tv.initialX, tv.initialZ, tv.info.name];
      const [x, z, name] = team === 'A' ? original : side;
      tv.initialX = x;
      tv.initialZ = z;
      tv.info.x = x + this.worldGroup.position.x;
      tv.info.z = z + this.worldGroup.position.z;
      tv.info.name = name;
      tv.group.position.set(x, 0, z);
      this.worldGroup.add(north);
      north.position.set(original[0], 0, original[1]);
      north.visible = south.visible = true;
      tv.intactGroup = team === 'A' ? north : south;
    }
    this.resetTargets();
  }

  public updateSky(cameraPos: THREE.Vector3, altitudeM: number): void {
    this.skyDome.position.copy(cameraPos);
    this.skyUniforms.uAltitudeM.value = Math.max(0, altitudeM);
  }

  public updateEnvironment(
    env: EnvironmentState,
    cameraPos: THREE.Vector3,
    altitudeM: number,
    timeSec: number
  ): void {
    // 1. 스카이돔 유니폼 갱신
    this.skyDome.position.copy(cameraPos);
    this.skyUniforms.uAltitudeM.value = Math.max(0, altitudeM);
    this.skyUniforms.uSunDir.value.copy(env.sunDir);
    this.skyUniforms.uMoonDir.value.copy(env.moonDir);
    this.skyUniforms.uDayFactor.value = env.dayFactor;
    this.skyUniforms.uTwilightFactor.value = env.twilightFactor;
    this.skyUniforms.uCloudCover.value = env.cloudCover;
    this.skyUniforms.uSnowFactor.value = env.snowIntensity;
    this.skyUniforms.uTimeSec.value = timeSec;
    const eye = this.skyUniforms.uObserver.value;
    eye.set(cameraPos.x-this.worldGroup.position.x, cameraPos.z-this.worldGroup.position.z);
    this.cloudDeck.visible = altitudeM > 2250;
    this.cloudDeck.position.set(eye.x,2250,eye.y);


    // 2. 관제탑 장애등 점멸 & 활주로/유도로/주기장 야간 등화
    const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(timeSec * 3.8));
    this.beaconRedMat.color.setRGB(pulse, 0.16 * pulse, 0.16 * pulse);

    const lampGlow = 0.52 + 0.48 * env.nightLightsIntensity;
    this.rwyLightMat.color.setRGB(lampGlow, 0.94 * lampGlow, 0.54 * lampGlow);
    this.thresholdGreenMat.color.setRGB(0.14 * lampGlow, 0.92 * lampGlow, 0.42 * lampGlow);
    this.thresholdRedMat.color.setRGB(lampGlow, 0.2 * lampGlow, 0.2 * lampGlow);
    this.taxiBlueMat.color.setRGB(0.24 * lampGlow, 0.78 * lampGlow, lampGlow);

    this.towerGlassMat.color.copy(TOWER_GLASS_NIGHT).lerp(TOWER_GLASS_DAY, env.dayFactor);
    this.towerGlassMat.emissive.copy(TOWER_GLOW_DAY).lerp(TOWER_GLOW_NIGHT, env.nightLightsIntensity * 0.55);
    this.towerGlassMat.emissiveIntensity = env.nightLightsIntensity * 0.8;

    const floodIntensity = env.nightLightsIntensity * 260;
    for (const flood of this.apronFloodLights) {
      flood.intensity = floodIntensity;
    }

    // 3. 비(젖음 광택) & 눈(설경 틴트) 지표면 반영
    const wet = env.groundWetness;
    const snow = env.snowIntensity;
    this.ridgeMat.emissive.setRGB(.34*snow, .38*snow, .42*snow);

    this.groundMat.color.copy(GROUND_BASE_TINT).lerp(GROUND_SNOW_TINT, snow * 0.78);
    this.ridgeMat.color.copy(RIDGE_BASE_COLOR).lerp(RIDGE_SNOW_COLOR, snow * 0.85);
    this.seaMat.roughness = THREE.MathUtils.lerp(0.35, 0.58, env.cloudCover * 0.6);

    this.runwayMat.roughness = THREE.MathUtils.lerp(0.78, 0.28, wet);
    this.apronMat.roughness = THREE.MathUtils.lerp(0.85, 0.34, wet);
    this.taxiMat.roughness = THREE.MathUtils.lerp(0.85, 0.34, wet);

    TMP_COLOR_A.copy(SURFACE_DRY_TINT).lerp(SURFACE_WET_TINT, wet * 0.48);
    TMP_COLOR_B.copy(TMP_COLOR_A).lerp(SURFACE_SNOW_TINT, snow * 0.35);
    this.runwayMat.color.copy(TMP_COLOR_B);
    this.apronMat.color.copy(TMP_COLOR_B);
    this.taxiMat.color.copy(TMP_COLOR_B);
  }

  public syncTargetVisuals(): void {
    for (const tv of this.targetVisuals) {
      tv.intactGroup.visible = !tv.info.destroyed;
      tv.wreckGroup.visible = tv.info.destroyed;
    }
  }

  public resetTargets(): void {
    for (const tv of this.targetVisuals) {
      tv.info.destroyed = false;
      tv.info.repairRemainingSec = 0;
      tv.info.repairTotalSec = 0;
      tv.repairGroup.visible = false;
      if (tv.info.maxHp !== undefined) {
        tv.info.hp = tv.info.maxHp;
      }
    }
    this.syncTargetVisuals();
  }

  public resetWorldOriginAndTargets(): void {
    this.worldGroup.position.set(0, 0, 0);
    for (const tv of this.targetVisuals) {
      tv.info.x = tv.initialX;
      tv.info.z = tv.initialZ;
      tv.info.destroyed = false;
      tv.info.repairRemainingSec = 0;
      tv.info.repairTotalSec = 0;
      tv.repairGroup.visible = false;
      if (tv.info.maxHp !== undefined) {
        tv.info.hp = tv.info.maxHp;
      }
    }
    this.syncTargetVisuals();
  }

  public damageEnemyBaseTarget(targetId: string, damage: number): boolean {
    const t = this.targets.find((item) => item.id === targetId && item.faction === 'enemy_base');
    if (!t || t.destroyed) return false;
    if (t.hp !== undefined) {
      t.hp = Math.max(0, t.hp - damage);
      if (t.hp <= 0) {
        t.destroyed = true;
        t.repairTotalSec = ENEMY_BASE_REPAIR_DURATION_SEC;
        t.repairRemainingSec = ENEMY_BASE_REPAIR_DURATION_SEC;
        this.syncTargetVisuals();
        return true;
      }
      return false;
    }
    t.destroyed = true;
    t.repairTotalSec = ENEMY_BASE_REPAIR_DURATION_SEC;
    t.repairRemainingSec = ENEMY_BASE_REPAIR_DURATION_SEC;
    this.syncTargetVisuals();
    return true;
  }

  public stepBaseRepairs(
    dt: number,
    elapsedTime: number
  ): { started: TargetInfo[]; completed: TargetInfo[] } {
    const started: TargetInfo[] = [];
    const completed: TargetInfo[] = [];
    for (const tv of this.targetVisuals) {
      if (tv.info.faction !== 'enemy_base') continue;
      if (!tv.info.destroyed) {
        tv.repairGroup.visible = false;
        continue;
      }
      if (!tv.info.repairRemainingSec || tv.info.repairRemainingSec <= 0) {
        tv.info.repairTotalSec = ENEMY_BASE_REPAIR_DURATION_SEC;
        tv.info.repairRemainingSec = ENEMY_BASE_REPAIR_DURATION_SEC;
        started.push(tv.info);
      }
      tv.repairGroup.visible = true;
      if (tv.repairSpark) {
        tv.repairSpark.visible = Math.sin(elapsedTime * 22) > 0.1;
      }
      tv.info.repairRemainingSec = Math.max(0, tv.info.repairRemainingSec - dt);
      if (tv.info.repairRemainingSec === 0) {
        tv.info.destroyed = false;
        tv.info.hp = tv.info.maxHp ?? 400;
        tv.info.repairTotalSec = 0;
        tv.intactGroup.visible = true;
        tv.wreckGroup.visible = false;
        tv.repairGroup.visible = false;
        completed.push(tv.info);
      }
    }
    return { started, completed };
  }

  public isEnemyRunwayDestroyed(): boolean {
    const rwy = this.targets.find((t) => t.id === 'enemy_base_runway');
    return Boolean(rwy?.destroyed);
  }

  public getEnemyBaseRepairStatuses(): RepairStatusItem[] {
    const out: RepairStatusItem[] = [];
    for (const t of this.targets) {
      if (t.faction === 'enemy_base' && t.destroyed && (t.repairRemainingSec ?? 0) > 0) {
        out.push({
          id: t.id,
          name: t.name,
          faction: 'enemy',
          kind: 'base',
          remainingSec: Math.ceil(t.repairRemainingSec ?? 0),
          totalSec: t.repairTotalSec ?? ENEMY_BASE_REPAIR_DURATION_SEC,
        });
      }
    }
    return out;
  }

  public getEnemyBaseHpPct(): number {
    const enemyTargets = this.targets.filter((t) => t.faction === 'enemy_base');
    if (enemyTargets.length === 0) return 100;
    let total = 0;
    let cur = 0;
    for (const t of enemyTargets) {
      const m = t.maxHp ?? 100;
      total += m;
      cur += t.destroyed ? 0 : (t.hp ?? m);
    }
    return total > 0 ? Math.round((cur / total) * 100) : 0;
  }

  public rebaseTargets(shiftX: number, shiftZ: number): void {
    for (const t of this.targets) {
      t.x += shiftX;
      t.z += shiftZ;
    }
  }
}
