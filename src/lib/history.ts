/**
 * Browser history for a site that is one document. A new page (another view,
 * place or case) gets an entry of its own, so Back returns to the last one. An
 * open dialog gets one too: on a phone, Back is how people close it.
 */
let openDialogs = 0;
const dialogOnTop = () => openDialogs > 0 && (history.state as { dialog?: boolean } | null)?.dialog === true;

/** Put the current view into the address bar. */
export function writeUrl(hash: string, newPage: boolean): void {
  // leaving through a dialog ("Open in chart"): its entry becomes the new page
  if (newPage && !dialogOnTop()) history.pushState(null, '', hash);
  else history.replaceState(history.state, '', hash);
}

/**
 * Register an open dialog. `dismiss` is for the close button, Escape and a
 * click outside; `release` must run when the dialog is taken off the screen.
 */
export function pushDialog(close: () => void): { dismiss: () => void; release: () => void } {
  openDialogs++;
  let leaving = false; // going back takes a moment: a second Escape must not go back twice
  history.pushState({ dialog: true }, '');
  window.addEventListener('popstate', close);
  return {
    dismiss: () => {
      if (leaving) return;
      leaving = true;
      if (dialogOnTop()) history.back();
      else close();
    },
    release: () => {
      window.removeEventListener('popstate', close);
      if (dialogOnTop()) history.replaceState(null, '');
      openDialogs--;
    },
  };
}
