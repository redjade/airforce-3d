import type { MpRoomStateSnapshot, RoomDelta } from './protocol.ts';

export function applyRoomDelta(prev: MpRoomStateSnapshot, delta: RoomDelta): MpRoomStateSnapshot {
  const state = { ...prev, ...delta.changes };
  if (delta.planes) {
    state.planes = prev.planes.slice();
    for (const [index, patch] of delta.planes) state.planes[index] = { ...prev.planes[index], ...patch };
  }
  return state;
}
