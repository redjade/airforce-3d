import './styles.css';

const params = new URLSearchParams(location.search);
const offline = location.hostname.endsWith('.github.io') && !import.meta.env.VITE_MP_SERVER_URL?.trim();
if (offline) {
  const link = document.querySelector<HTMLAnchorElement>('#online')!;
  link.removeAttribute('href');
  link.textContent = '멀티 서버 연결 예정';
}
if (params.has('team') || params.has('room') || params.has('multi') || params.has('play')) {
  document.getElementById('app')!.textContent = '비행 준비 중…';
  void import('./game').then(() => {
    const button = document.querySelector<HTMLButtonElement>('#btn-multiplayer')!;
    if (offline) {
      button.disabled = true;
      button.title = '인터넷 룸 서버 연결 예정';
    } else if (params.has('multi')) button.click();
  });
}
