// snd/volumes.js - the four volumes: their names, what a number of the slider means for the ear, and one piece of markup with
// its behaviour for whoever shows them (the settings, the pause screen). No look of its own beyond a plain row.
//
//   volumesHTML(get, { id })     four rows. id: a prefix, so that two of them may lie in one page ('set' -> #set-vol-music ...)
//   bindVolumes(root, o)         makes the rows under root work. o = { get(key), set(key, value, done), lock(key) }:
//                                set is called while the slider moves (done false) and once when it is let go (done true, the
//                                moment to save); lock(key) true: that sound is switched off, its slider rests. Returns refresh().
//
// Every slider runs from 0 to 100 in steps of 5 and stands at 50: 50 is the game as it is meant (the music at the level the
// owner chose), 0 is silence, 100 is twice the level (+6 dB). Below the middle the ear decides: half the way is about half as loud.

export const VOLUMES = Object.freeze([
  Object.freeze({ key: 'music', label: '음악' }),
  Object.freeze({ key: 'crowd', label: '관중' }),
  Object.freeze({ key: 'match', label: '효과음' }),
  Object.freeze({ key: 'ui', label: '화면 소리' }),
]);
export const VOLUME_MID = 50;

/** A slider's number as a whole one from 0 to 100; anything else is the middle. */
export const cleanVolume = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : VOLUME_MID);
/** ... and as a factor of the level the sounds were made for. */
export function gainOf(v) {
  const n = cleanVolume(v);
  return n <= VOLUME_MID ? (n / VOLUME_MID) ** 1.66 : 1 + (n - VOLUME_MID) / VOLUME_MID;
}

export function volumesHTML(get, { id = 'set' } = {}) {
  const row = ({ key, label }) => {
    const v = cleanVolume(get(key)), at = `${id}-vol-${key}`;
    return `<label class="snd-vol" for="${at}" style="display:grid;grid-template-columns:1fr auto;align-items:center;min-width:0"><span class="snd-vol-name" style="text-align:left">${label}</span><output class="snd-vol-num" for="${at}" style="font-variant-numeric:tabular-nums">${v}</output><input type="range" class="snd-vol-range" id="${at}" data-vol="${key}" min="0" max="100" step="5" value="${v}" style="grid-column:1/-1;width:100%;height:28px;margin:0;accent-color:var(--green,#1ed760)"></label>`;
  };
  return `<div class="snd-vols" data-snd-vols role="group" aria-label="음량" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px;width:100%">${VOLUMES.map(row).join('')}</div>`;
}

export function bindVolumes(root, { get, set, lock = () => false } = {}) {
  const all = root ? [...root.querySelectorAll('input[data-vol]')] : [];
  const show = (el) => { const n = el.parentElement && el.parentElement.querySelector('.snd-vol-num'); if (n && n.textContent !== el.value) n.textContent = el.value; };
  const refresh = () => {
    for (const el of all) {
      const v = String(cleanVolume(get(el.dataset.vol))), off = !!lock(el.dataset.vol);
      if (el.value !== v) el.value = v;
      el.disabled = off;
      if (el.parentElement) el.parentElement.style.opacity = off ? '0.45' : '';
      show(el);
    }
  };
  for (const el of all) {
    el.addEventListener('input', () => { show(el); set(el.dataset.vol, cleanVolume(Number(el.value)), false); });
    el.addEventListener('change', () => { show(el); set(el.dataset.vol, cleanVolume(Number(el.value)), true); });
  }
  refresh();
  return refresh;
}
