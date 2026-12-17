import './styles.css';
import { installHelp, standalone } from './install';

const install = document.querySelector<HTMLButtonElement>('#install-help')!;
install.hidden = standalone();
install.onclick = installHelp;

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' })
    .catch(() => { /* The online game also works without a service worker. */ });
}
window.addEventListener('vite:preloadError', event => {
  event.preventDefault();
  document.getElementById('app')!.innerHTML =
    '<div id="landing"><div><h2>게임을 불러오지 못했습니다.</h2><nav><a href="">새 버전 다시 불러오기</a></nav></div></div>';
});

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
