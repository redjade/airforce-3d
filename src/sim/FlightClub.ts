import { modelId, fleetEra, fleetOrder, NORTH_ORDER } from '../data/fleets';
import { BASES, onRunway } from '../data/airbases';
import type { AircraftId } from '../types';
import type { TeamId, MpPlaneState } from '../multiplayer/protocol';
import { LIGHTHOUSE, BRIDGE } from '../world/CoastalScenery';

export const COURSES = {
  tour: '노을 등대 한 바퀴',
  landing: '부드러운 착륙',
  formation: '함께 귀환',
};
export type Course = keyof typeof COURSES;
type Sample = {
  team: TeamId; id: AircraftId; x: number; z: number; altitude: number;
  heading: number; ground: boolean; sink: number; manual: boolean;
  peers: MpPlaneState[]; playerId: string | null;
};

const STORAGE = 'airforce3d.flightLog.v2';
const PREVIOUS_STORAGE = 'airforce3d.flightLog.v1';
const cabinKey = (slot: AircraftId) => 'cabin:' + modelId('B', slot);
const medals = ['tour', 'landing', 'formation'] as const;

export class FlightClub {
  public course: Course | null = null;
  public hint = '';
  public bearing = 0;
  public destination: {x: number; z: number} | null = null;
  public stamps = new Set<string>();
  public bestLanding: number | null = null;
  private airborne = false;
  private stage = 0;
  private buddy: string | null = null;
  private ownReturn = false;
  private buddyReturn = false;
  private manual = true;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      const storage = window.localStorage;
      // v1 used the retired names. Start fresh without touching other game settings.
      storage.removeItem(PREVIOUS_STORAGE);
      const saved = JSON.parse(storage.getItem(STORAGE) ?? '{}');
      if (Array.isArray(saved.stamps)) this.stamps = new Set(saved.stamps.filter((s: unknown) => typeof s === 'string'));
      if (Number.isFinite(saved.bestLanding)) this.bestLanding = saved.bestLanding;
    } catch { /* Private browsing or a damaged local record. */ }
  }

  private save() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE, JSON.stringify({ stamps: [...this.stamps], bestLanding: this.bestLanding }));
    } catch { /* Continue in memory. */ }
  }

  public start(course: Course | null) {
    this.course = course;
    this.destination = null;
    this.stage = 0;
    this.hint = '';
    this.bearing = 0;
    this.buddy = null;
    this.airborne = this.buddyReturn = this.ownReturn = false;
    this.manual = true;
  }

  public get hasDeparted() { return this.airborne; }

  public hasFlown(team: TeamId, slot: AircraftId) {
    return this.stamps.has(modelId(team,slot));
  }

  public hasExplored(slot: AircraftId) {
    return this.stamps.has(cabinKey(slot));
  }

  public explore(slot: AircraftId) {
    const key = cabinKey(slot);
    if (this.stamps.has(key)) return false;
    this.stamps.add(key);
    this.save();
    return true;
  }

  public get visitedCabins() {
    return NORTH_ORDER.filter(slot => this.hasExplored(slot)).length;
  }

  public get badges() {
    const result: string[] = medals.filter(m => this.stamps.has(m)).map(m => COURSES[m]);
    if (this.visitedCabins === NORTH_ORDER.length) result.push('북부 탐험가');
    for (const team of ['A','B'] as const) {
      const flown = fleetOrder(team).filter(id => this.hasFlown(team,id));
      if (new Set(flown.map(id => fleetEra(team,id))).size === 3) result.push(team + '연합 시간 여행자');
    }
    return result;
  }

  public step(p: Sample): string | null {
    const home = BASES[p.team];
    let notice: string | null = null;
    if (!p.ground && p.altitude > 25) {
      this.airborne = true;
      const aircraft = modelId(p.team, p.id);
      if (!this.stamps.has(aircraft)) {
        this.stamps.add(aircraft);
        this.save();
        notice = '첫 비행 도장을 받았습니다!';
      }
    }
    const landed = this.airborne && p.ground && onRunway(p.team, p.x, p.z);
    if (this.airborne && !p.manual) this.manual = false;
    if (!this.course) return notice;
    if (!this.airborne) {
      this.hint = '이륙 후 고도 25m까지 상승하세요';
      return notice;
    }
    if (this.course === 'formation') {
      const friend = p.peers.find(other => other.kind === 'human' && other.team === p.team &&
        other.ownerPlayerId !== p.playerId && other.downedSec === 0 &&
        (this.buddy ? this.buddy === other.id :
          !p.ground && !other.onGround && other.y > 25 && Math.hypot(other.x-p.x,other.z-p.z,other.y-p.altitude)<1000));
      if (friend) {
        this.buddy = friend.id;
        if (friend.onGround && onRunway(p.team,friend.x,friend.z)) this.buddyReturn = true;
      }
      if (this.buddy && landed) this.ownReturn = true;
      this.hint = !this.buddy ? '같은 연합 친구와 1km 안에서 비행하세요' :
        this.ownReturn ? '친구가 돌아오기를 기다려요' : '편대 비행 성공 · 함께 기지에 착륙하세요';
      if (!this.ownReturn || !this.buddyReturn) return notice;
    } else if (this.course === 'tour') {
      const route = p.team === 'A' ? [LIGHTHOUSE, BRIDGE] : [BRIDGE, LIGHTHOUSE];
      const wp = route[this.stage];
      if (wp && !p.ground && Math.hypot(p.x-wp.x,p.z-wp.z) <= 850) {
        this.stage++;
        notice = wp.label + ' 통과!';
      }
      const next = route[this.stage] ?? { ...home, label: '귀환 · 자동 착륙 가능' };
      this.destination = next;
      const dx = next.x-p.x, dz = next.z-p.z;
      this.bearing = Math.atan2(dx,-dz)*180/Math.PI - p.heading;
      this.hint = (this.stage+1) + '/3 · ' + next.label + ' · ' + (Math.hypot(dx,dz)/1000).toFixed(1) + ' km';
      if (this.stage < 2 || !landed) return notice;
    } else {
      this.hint = '수동 착륙 · 중심선 ±10m · 하강 4m/s 이하';
      if (!landed) return notice;
      const offset = Math.abs(p.x-home.x);
      const sink = Math.abs(p.sink);
      if (!this.manual || offset > 10 || sink > 4) {
        const message = !this.manual ? '자동 착륙은 기록에서 제외됩니다.' :
          '다시 도전! 중심선 오차 ' + offset.toFixed(1) + 'm · 하강 ' + sink.toFixed(1) + 'm/s';
        this.start(null);
        return message;
      }
      const score = Math.round(100 - offset * 2 - sink * 5);
      this.bestLanding = Math.max(this.bestLanding ?? 0,score);
      notice = score + '점';
    }
    const name = COURSES[this.course];
    this.stamps.add(this.course);
    this.save();
    this.start(null);
    return '🏅 ' + name + ' 성공' + (notice ? ' · ' + notice : '');
  }
}
