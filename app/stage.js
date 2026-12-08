// Stage mode: the current preset in big letters and two big buttons, for playing from a distance.
// The screen is kept awake while it's open.

export function initStage(presets) {
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const nameEl = $('stage-name');
  const posEl = $('stage-pos');
  const noteEl = $('stage-note');
  let lock = null;
  let view = null;

  async function keepAwake() {
    try {
      lock = await navigator.wakeLock?.request('screen');
    } catch {
      lock = null; // not allowed (battery saver, old browser): the stage still works
    }
  }

  function paint() {
    if (!view) return;
    const i = view.lastIndex;
    const name = view.names[i];
    nameEl.textContent = name ?? (view.names.length ? 'Pick a preset' : 'No presets yet');
    posEl.textContent = name ? `${i + 1} / ${view.names.length}` : '';
    stage.classList.toggle('is-edited', Boolean(name) && view.current !== name);
    noteEl.textContent = !view.enabled ? 'Not connected to the amp'
      : name && view.current !== name ? 'Changed since loading' : '';
    $('stage-prev').disabled = !view.enabled || !view.names.length;
    $('stage-next').disabled = !view.enabled || !view.names.length;
  }

  function open() {
    stage.hidden = false;
    document.body.classList.add('is-staged');
    keepAwake();
    document.documentElement.requestFullscreen?.().catch(() => {});
    $('stage-next').focus();
  }

  function close() {
    stage.hidden = true;
    document.body.classList.remove('is-staged');
    lock?.release().catch(() => {});
    lock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    $('stage-open').focus();
  }

  presets.onChange((v) => {
    view = v;
    paint();
  });
  $('stage-open').addEventListener('click', open);
  $('stage-close').addEventListener('click', close);
  $('stage-prev').addEventListener('click', () => presets.step(-1));
  $('stage-next').addEventListener('click', () => presets.step(1));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !stage.hidden) close();
  });
  // The wake lock is dropped whenever the page is hidden; take it again on return.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !stage.hidden) keepAwake();
  });
}
