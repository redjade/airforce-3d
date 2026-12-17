export function standalone() {
  return Boolean((navigator as Navigator & {standalone?: boolean}).standalone ||
    window.matchMedia?.('(display-mode: standalone)').matches);
}

export function installHelp() {
  document.querySelector<HTMLDialogElement>('#install-dialog')?.showModal();
}
