import * as THREE from 'three';
import type { EnvironmentSnapshot, WeatherType } from '../types';

/**
 * 실제 30분(1,800초) = 게임 내 24시간 (정확히 48배속)
 */
export const REAL_SECONDS_PER_GAME_DAY = 1800;
export const HOURS_PER_REAL_SECOND = 24 / REAL_SECONDS_PER_GAME_DAY;

export const WEATHER_ORDER: WeatherType[] = ['clear', 'cloudy', 'rain', 'snow'];

export const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: '맑음',
  cloudy: '흐림',
  rain: '비',
  snow: '눈',
};

export const AUTO_WEATHER_MIN_SEC = 75;
export const AUTO_WEATHER_MAX_SEC = 165;

export interface AutoWeatherChange {
  from: WeatherType;
  to: WeatherType;
}

const WEATHER_TRANSITIONS: Record<
  WeatherType,
  ReadonlyArray<{ to: WeatherType; weight: number }>
> = {
  clear: [
    { to: 'cloudy', weight: 0.62 },
    { to: 'rain', weight: 0.23 },
    { to: 'snow', weight: 0.15 },
  ],
  cloudy: [
    { to: 'clear', weight: 0.42 },
    { to: 'rain', weight: 0.38 },
    { to: 'snow', weight: 0.2 },
  ],
  rain: [
    { to: 'cloudy', weight: 0.5 },
    { to: 'clear', weight: 0.38 },
    { to: 'snow', weight: 0.12 },
  ],
  snow: [
    { to: 'cloudy', weight: 0.48 },
    { to: 'clear', weight: 0.4 },
    { to: 'rain', weight: 0.12 },
  ],
};

export const TIME_PRESETS: ReadonlyArray<{ hours: number; label: string }> = [
  { hours: 5.8, label: '새벽' },
  { hours: 12.0, label: '정오' },
  { hours: 18.25, label: '노을' },
  { hours: 23.0, label: '야간' },
];

interface WeatherProfile {
  cloudCover: number;
  rainIntensity: number;
  snowIntensity: number;
  groundWetness: number;
  sunAttenuation: number;
  fogDensity: number;
}

const WEATHER_PROFILES: Record<WeatherType, WeatherProfile> = {
  clear: {
    cloudCover: 0.14,
    rainIntensity: 0,
    snowIntensity: 0,
    groundWetness: 0,
    sunAttenuation: 1.0,
    fogDensity: 0.000042,
  },
  cloudy: {
    cloudCover: 0.85,
    rainIntensity: 0,
    snowIntensity: 0,
    groundWetness: 0.15,
    sunAttenuation: 0.42,
    fogDensity: 0.000105,
  },
  rain: {
    cloudCover: 0.96,
    rainIntensity: 1.0,
    snowIntensity: 0,
    groundWetness: 1.0,
    sunAttenuation: 0.22,
    fogDensity: 0.00021,
  },
  snow: {
    cloudCover: 0.90,
    rainIntensity: 0,
    snowIntensity: 1.0,
    groundWetness: 0.1,
    sunAttenuation: 0.34,
    fogDensity: 0.00022,
  },
};

export interface EnvironmentState {
  weather: WeatherType;
  timeOfDayHours: number;
  timePaused: boolean;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  dayFactor: number;
  nightFactor: number;
  twilightFactor: number;
  cloudCover: number;
  rainIntensity: number;
  snowIntensity: number;
  groundWetness: number;
  sunAttenuation: number;
  fogDensity: number;
  sunColor: THREE.Color;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  fogColor: THREE.Color;
  skyZenithColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  sunIntensity: number;
  hemiIntensity: number;
  fillIntensity: number;
  exposure: number;
  nightLightsIntensity: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// 재사용 색상 상수 (프레임당 할당 방지)
const C_SUN_DAY = new THREE.Color(0xfff5e4);
const C_SUN_TWILIGHT = new THREE.Color(0xff8a3d);
const C_MOON = new THREE.Color(0x8fb4e8);

const C_HEMI_SKY_DAY = new THREE.Color(0xd4ecff);
const C_HEMI_SKY_TWILIGHT = new THREE.Color(0xf0a672);
const C_HEMI_SKY_NIGHT = new THREE.Color(0x223859);
const C_HEMI_SKY_OVERCAST = new THREE.Color(0x8c9aa6);
const C_HEMI_SKY_NIGHT_OVERCAST = new THREE.Color(0x161f2c);

const C_HEMI_GND_DAY = new THREE.Color(0x4b5340);
const C_HEMI_GND_TWILIGHT = new THREE.Color(0x3b352c);
const C_HEMI_GND_NIGHT = new THREE.Color(0x161c24);
const C_HEMI_GND_SNOW = new THREE.Color(0x7a8999);

const C_FOG_DAY = new THREE.Color(0x8cb8dc);
const C_FOG_TWILIGHT = new THREE.Color(0xd48556);
const C_FOG_NIGHT = new THREE.Color(0x0e1828);
const C_FOG_OVERCAST_DAY = new THREE.Color(0x7c8a96);
const C_FOG_OVERCAST_NIGHT = new THREE.Color(0x141d29);
const C_FOG_SNOW_DAY = new THREE.Color(0xc5d2de);
const C_FOG_SNOW_NIGHT = new THREE.Color(0x222c3a);

const C_ZENITH_DAY = new THREE.Color(0x2870d1);
const C_ZENITH_TWILIGHT = new THREE.Color(0x29325c);
const C_ZENITH_NIGHT = new THREE.Color(0x050b16);

const C_HORIZON_DAY = new THREE.Color(0xabd1f0);
const C_HORIZON_TWILIGHT = new THREE.Color(0xe68449);
const C_HORIZON_NIGHT = new THREE.Color(0x122238);

export class EnvironmentCycle {
  private weather: WeatherType = 'clear';
  private timeOfDayHours = 9.5;
  private timePaused = false;
  private autoWeather = true;
  private nextWeatherChangeSec = 0;
  private weatherBlendRate = 2.2;
  private pendingAutoWeatherChange: AutoWeatherChange | null = null;
  private readonly rng: () => number;

  private readonly tmpA = new THREE.Color();
  private readonly tmpB = new THREE.Color();

  public readonly state: EnvironmentState;

  constructor(
    initialWeather: WeatherType = 'clear',
    initialHours = 9.5,
    rng: () => number = Math.random
  ) {
    this.weather = initialWeather;
    this.timeOfDayHours = ((initialHours % 24) + 24) % 24;
    this.rng = rng;
    this.nextWeatherChangeSec = this.sampleWeatherInterval();
    const prof = WEATHER_PROFILES[this.weather];

    this.state = {
      weather: this.weather,
      timeOfDayHours: this.timeOfDayHours,
      timePaused: false,
      sunDir: new THREE.Vector3(0.5, 0.7, 0.4).normalize(),
      moonDir: new THREE.Vector3(-0.5, -0.7, -0.4).normalize(),
      dayFactor: 1,
      nightFactor: 0,
      twilightFactor: 0,
      cloudCover: prof.cloudCover,
      rainIntensity: prof.rainIntensity,
      snowIntensity: prof.snowIntensity,
      groundWetness: prof.groundWetness,
      sunAttenuation: prof.sunAttenuation,
      fogDensity: prof.fogDensity,
      sunColor: new THREE.Color(0xfff5e4),
      hemiSkyColor: new THREE.Color(0xd4ecff),
      hemiGroundColor: new THREE.Color(0x4b5340),
      fogColor: new THREE.Color(0x8cb8dc),
      skyZenithColor: new THREE.Color(0x2870d1),
      skyHorizonColor: new THREE.Color(0xabd1f0),
      sunIntensity: 2.35,
      hemiIntensity: 1.0,
      fillIntensity: 0.45,
      exposure: 1.08,
      nightLightsIntensity: 0,
    };

    this.recomputeLightingAndColors(0, true);
  }

  private sampleWeatherInterval(): number {
    const r = THREE.MathUtils.clamp(this.rng(), 0, 0.999999);
    return AUTO_WEATHER_MIN_SEC + r * (AUTO_WEATHER_MAX_SEC - AUTO_WEATHER_MIN_SEC);
  }

  private pickNextWeather(current: WeatherType): WeatherType {
    const options = WEATHER_TRANSITIONS[current];
    const totalWeight = options.reduce((sum, opt) => sum + opt.weight, 0);
    const target = THREE.MathUtils.clamp(this.rng(), 0, 0.999999) * totalWeight;
    let acc = 0;
    for (const opt of options) {
      acc += opt.weight;
      if (target < acc) return opt.to;
    }
    return options[options.length - 1].to;
  }

  public getWeather(): WeatherType {
    return this.weather;
  }

  public setWeather(w: WeatherType, instant = false): void {
    this.autoWeather = false;
    this.pendingAutoWeatherChange = null;
    this.weatherBlendRate = 2.2;
    this.weather = w;
    this.state.weather = w;
    if (instant) {
      this.recomputeLightingAndColors(0, true);
    }
  }

  public isAutoWeatherEnabled(): boolean {
    return this.autoWeather;
  }

  public setAutoWeather(enabled: boolean): void {
    this.autoWeather = enabled;
    if (enabled) {
      this.nextWeatherChangeSec = this.sampleWeatherInterval();
    } else {
      this.pendingAutoWeatherChange = null;
    }
  }

  public toggleAutoWeather(): boolean {
    this.setAutoWeather(!this.autoWeather);
    return this.autoWeather;
  }

  public consumeAutoWeatherChange(): AutoWeatherChange | null {
    const change = this.pendingAutoWeatherChange;
    this.pendingAutoWeatherChange = null;
    return change;
  }

  public getTimeOfDay(): number {
    return this.timeOfDayHours;
  }

  public setTimeOfDay(hours: number): void {
    this.timeOfDayHours = ((hours % 24) + 24) % 24;
    this.recomputeLightingAndColors(0, false);
  }

  public cycleNextTimePreset(): { hours: number; label: string } {
    const next =
      TIME_PRESETS.find((p) => p.hours > this.timeOfDayHours + 0.15) ?? TIME_PRESETS[0];
    this.setTimeOfDay(next.hours);
    return next;
  }

  public isTimePaused(): boolean {
    return this.timePaused;
  }

  public togglePaused(): boolean {
    this.timePaused = !this.timePaused;
    this.state.timePaused = this.timePaused;
    return this.timePaused;
  }

  public reset(): void {
    this.weather = 'clear';
    this.timeOfDayHours = 9.5;
    this.timePaused = false;
    this.autoWeather = true;
    this.weatherBlendRate = 2.2;
    this.pendingAutoWeatherChange = null;
    this.nextWeatherChangeSec = this.sampleWeatherInterval();
    this.state.weather = 'clear';
    this.state.timePaused = false;
    this.recomputeLightingAndColors(0, true);
  }

  public update(dtSec: number): EnvironmentState {
    if (!this.timePaused && dtSec > 0) {
      this.timeOfDayHours =
        ((this.timeOfDayHours + dtSec * HOURS_PER_REAL_SECOND) % 24 + 24) % 24;

      if (this.autoWeather) {
        this.nextWeatherChangeSec -= dtSec;
        if (this.nextWeatherChangeSec <= 0) {
          const prev = this.weather;
          const next = this.pickNextWeather(prev);
          this.weather = next;
          this.state.weather = next;
          this.weatherBlendRate = 0.55;
          this.pendingAutoWeatherChange = { from: prev, to: next };
          this.nextWeatherChangeSec = this.sampleWeatherInterval();
        }
      }
    }
    this.recomputeLightingAndColors(dtSec, false);
    return this.state;
  }

  private recomputeLightingAndColors(dtSec: number, instantWeatherSnap: boolean): void {
    const s = this.state;
    s.weather = this.weather;
    s.timeOfDayHours = this.timeOfDayHours;
    s.timePaused = this.timePaused;

    // 1. 날씨 파라미터 보간
    const target = WEATHER_PROFILES[this.weather];
    const blend = instantWeatherSnap
      ? 1
      : 1 - Math.exp(-Math.max(0, dtSec) * this.weatherBlendRate);
    s.cloudCover = THREE.MathUtils.lerp(s.cloudCover, target.cloudCover, blend);
    s.rainIntensity = THREE.MathUtils.lerp(s.rainIntensity, target.rainIntensity, blend);
    s.snowIntensity = THREE.MathUtils.lerp(s.snowIntensity, target.snowIntensity, blend);
    s.groundWetness = THREE.MathUtils.lerp(s.groundWetness, target.groundWetness, blend);
    s.sunAttenuation = THREE.MathUtils.lerp(s.sunAttenuation, target.sunAttenuation, blend);
    s.fogDensity = THREE.MathUtils.lerp(s.fogDensity, target.fogDensity, blend);

    // 2. 태양 · 달 천구 궤적 (06:00 일출, 12:00 남중, 18:00 일몰)
    const dayAngle = ((this.timeOfDayHours - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(dayAngle) * 1.12;
    const cosElev = Math.cos(sunElev);
    s.sunDir
      .set(
        Math.cos(dayAngle) * cosElev,
        Math.sin(sunElev),
        Math.sin(dayAngle) * 0.42 * cosElev + 0.18
      )
      .normalize();
    s.moonDir.copy(s.sunDir).multiplyScalar(-1);

    const sunY = s.sunDir.y;
    s.dayFactor = smoothstep(-0.12, 0.22, sunY);
    s.nightFactor = 1 - s.dayFactor;
    s.twilightFactor = Math.exp(-Math.pow((sunY - 0.02) / 0.14, 2));

    // 3. 직사광(태양 -> 야간 달빛 부드러운 전환)
    const twilightTone = THREE.MathUtils.clamp(s.twilightFactor * 0.95, 0, 1);
    this.tmpA.copy(C_SUN_DAY).lerp(C_SUN_TWILIGHT, twilightTone);
    if (sunY > -0.04) {
      s.sunColor.copy(this.tmpA);
      s.sunIntensity = 2.45 * s.dayFactor * s.sunAttenuation;
    } else {
      const moonMask = smoothstep(-0.04, -0.22, sunY);
      s.sunColor.copy(this.tmpA).lerp(C_MOON, moonMask);
      s.sunIntensity = 0.50 * s.nightFactor * (1 - 0.55 * s.cloudCover);
    }

    // 4. 반구광(HemisphereLight) & 보조광
    const overcastMix = smoothstep(0.25, 0.95, s.cloudCover);
    s.hemiSkyColor
      .copy(C_HEMI_SKY_NIGHT)
      .lerp(C_HEMI_SKY_DAY, s.dayFactor)
      .lerp(C_HEMI_SKY_TWILIGHT, twilightTone * 0.55 * (1 - overcastMix * 0.7));
    this.tmpA.copy(C_HEMI_SKY_NIGHT_OVERCAST).lerp(C_HEMI_SKY_OVERCAST, s.dayFactor);
    s.hemiSkyColor.lerp(this.tmpA, overcastMix * 0.75);

    s.hemiGroundColor
      .copy(C_HEMI_GND_NIGHT)
      .lerp(C_HEMI_GND_DAY, s.dayFactor)
      .lerp(C_HEMI_GND_TWILIGHT, twilightTone * 0.45);
    if (s.snowIntensity > 0.01) {
      this.tmpB.copy(C_HEMI_GND_SNOW).multiplyScalar(0.35 + 0.65 * s.dayFactor);
      s.hemiGroundColor.lerp(this.tmpB, s.snowIntensity * 0.65);
    }

    s.hemiIntensity = THREE.MathUtils.lerp(0.38, 1.05, s.dayFactor) * (1 - 0.15 * overcastMix);
    s.fillIntensity = THREE.MathUtils.lerp(0.20, 0.46, s.dayFactor);
    s.exposure = THREE.MathUtils.lerp(1.22, 1.06, s.dayFactor);

    // 5. 야간/악천후 기지 등화 점등 강도
    s.nightLightsIntensity = THREE.MathUtils.clamp(
      (1 - s.dayFactor) * 1.15 + s.cloudCover * 0.35 * (1 - s.dayFactor * 0.6),
      0,
      1
    );

    // 6. 안개 및 하늘 참조 색상
    s.fogColor
      .copy(C_FOG_NIGHT)
      .lerp(C_FOG_DAY, s.dayFactor)
      .lerp(C_FOG_TWILIGHT, twilightTone * 0.62 * (1 - overcastMix * 0.8));

    this.tmpA.copy(C_FOG_OVERCAST_NIGHT).lerp(C_FOG_OVERCAST_DAY, s.dayFactor);
    s.fogColor.lerp(this.tmpA, overcastMix * 0.82);

    if (s.snowIntensity > 0.01) {
      this.tmpB.copy(C_FOG_SNOW_NIGHT).lerp(C_FOG_SNOW_DAY, s.dayFactor);
      s.fogColor.lerp(this.tmpB, s.snowIntensity * 0.85);
    }

    s.skyZenithColor
      .copy(C_ZENITH_NIGHT)
      .lerp(C_ZENITH_DAY, s.dayFactor)
      .lerp(C_ZENITH_TWILIGHT, twilightTone * 0.7);

    s.skyHorizonColor
      .copy(C_HORIZON_NIGHT)
      .lerp(C_HORIZON_DAY, s.dayFactor)
      .lerp(C_HORIZON_TWILIGHT, twilightTone * 0.78 * (1 - overcastMix * 0.65));
  }

  public getSnapshot(): EnvironmentSnapshot {
    const totalMinutes = Math.floor(((this.timeOfDayHours % 24) + 24) % 24 * 60 + 1e-4) % 1440;
    const hh = Math.floor(totalMinutes / 60);
    const mm = totalMinutes % 60;
    const formattedTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

    const h = this.timeOfDayHours;
    let phaseLabel = '야간';
    if (h >= 5.0 && h < 7.5) phaseLabel = '새벽';
    else if (h >= 7.5 && h < 12.0) phaseLabel = '오전';
    else if (h >= 12.0 && h < 17.0) phaseLabel = '오후';
    else if (h >= 17.0 && h < 19.5) phaseLabel = '노을';

    return {
      weather: this.weather,
      weatherLabel: WEATHER_LABELS[this.weather],
      autoWeather: this.autoWeather,
      timeOfDayHours: this.timeOfDayHours,
      formattedTime: formattedTime,
      phaseLabel,
      timePaused: this.timePaused,
    };
  }
}
