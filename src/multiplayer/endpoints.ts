/** Use a build-time origin only. Invitations never select a session destination. */
export function multiplayerEndpoints(pageOrigin: string, configured?: string) {
  const remote = configured?.trim();
  const url = new URL(remote || pageOrigin);
  if ((remote && url.protocol !== 'https:') || !['http:', 'https:'].includes(url.protocol)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('멀티 서버 주소에는 HTTPS 도메인만 입력하세요.');
  }
  const ws = new URL('/ws', url);
  ws.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return {
    internet: Boolean(remote),
    ws: ws.href,
    api: url.origin + '/api',
    sessionKey: 'rokaf_3d_mp_session:' + url.origin + ':',
  };
}

export function inviteUrl(gameUrl: string, roomCode?: string, inviteKey?: string): string {
  const url = new URL(gameUrl);
  url.search = '';
  url.hash = '';
  if (roomCode) url.searchParams.set('room', roomCode);
  if (roomCode && inviteKey) url.hash = 'invite=' + inviteKey;
  return url.href;
}
