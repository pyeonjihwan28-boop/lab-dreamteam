// The 베스트 VII picture: the data it shows and that the painter runs on a 2D context without a browser.
// Run: node tests/share-image.test.js
import assert from 'node:assert/strict';
import * as L from '../game/logic.js';
import { buildDB, FORMATIONS } from '../game/data.js';
import { bestXIPicture, drawBestXI, dataUrlBytes, saveBestXIImage, SHOT_W, SHOT_H } from '../game/share-image.js';

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); } catch (err) { failed++; console.log(`FAIL ${name}\n${err && err.stack ? err.stack : err}`); }
}
const db = buildDB();

/** A save that owns every card (two copies) with a 베스트 VII. */
function fullSave() {
  const s = L.newSave(1000);
  for (const c of db.cards) {
    s.owned[c.squad] = (s.owned[c.squad] | 0) | (1 << Number(c.id.slice(c.id.lastIndexOf('-') + 1)));
    s.copies[c.id] = 2;
  }
  // a first 베스트 VII (as after a first draft), then the automatic one
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 1000, auto: true };
  L.syncBestXI(s);
  return s;
}
/** A 2D context that records what was drawn and measures text by its length. */
function fakeCtx() {
  const calls = [];
  const texts = [];
  const grad = { addColorStop() {} };
  return new Proxy({ calls, texts }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 16 });
      if (k === 'createLinearGradient') return () => grad;
      if (k === 'fillText') return (s, x, y) => { texts.push(String(s)); calls.push(k); assert.ok(Number.isFinite(x) && Number.isFinite(y), `fillText at ${x}, ${y}`); };
      return (...a) => { calls.push(k); for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

await test('no 베스트 VII: no picture', () => {
  assert.equal(bestXIPicture(L.newSave(1), 0), null);
});

await test('the picture shows the lineup the 베스트 VII screen shows', () => {
  const s = fullSave();
  const v = L.bestXIView(s);
  const m = bestXIPicture(s, new Date(2026, 11, 20, 9, 30).getTime());
  assert.ok(m);
  assert.equal(m.rating, v.stats.rating);
  assert.equal(m.formation, FORMATIONS[v.formation].name);
  assert.equal(m.slots.length, 7);
  assert.equal(m.date, '2026.12.20');
  assert.equal(m.stamp, '20261220');
  const stars = L.slotStars(s, v.slots);
  m.slots.forEach((slot, i) => {
    const c = db.byId[v.slots[i]];
    assert.equal(slot.name, c.name);
    assert.equal(slot.pos, c.pos);
    assert.equal(slot.level, stars[i]);
    assert.equal(slot.ovr, stars[i] ? L.enhancedOvr(s, c.id) : c.ovr);
    assert.ok(slot.x >= 0 && slot.x <= 100 && slot.y >= 0 && slot.y <= 100);
  });
  assert.ok(!/undefined|NaN/.test(JSON.stringify(m)));
});

await test('a 강화 card carries its stars and its higher OVR on one slot', () => {
  const s = fullSave();
  const v = L.bestXIView(s);
  const id = v.slots[0];
  s.enh[id] = 2;
  L.syncBestXI(s);
  const m = bestXIPicture(s, 0);
  const mine = m.slots.filter((x) => x.name === db.byId[id].name && x.level > 0);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].level, 2);
  assert.equal(mine[0].ovr, L.enhancedOvr(s, id));
});

await test('the painter runs on a 2D context: every name, the rating and the formation are written', () => {
  const s = fullSave();
  const m = bestXIPicture(s, 0);
  const ctx = fakeCtx();
  drawBestXI(ctx, m);
  for (const slot of m.slots) assert.ok(ctx.texts.includes(slot.name), `name ${slot.name}`);
  assert.ok(ctx.texts.includes(String(m.rating)));
  assert.ok(ctx.texts.some((t) => t.startsWith(m.formation)));
  assert.ok(ctx.texts.includes('베스트 VII'));
  assert.ok(ctx.calls.length > 100);
  assert.equal(SHOT_W, 1080);
  assert.equal(SHOT_H, 1350);
});

await test('dataUrlBytes reads a base64 data URL', () => {
  const bytes = dataUrlBytes('data:image/png;base64,iVBORw0KGgo=');
  assert.deepEqual([...bytes], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

await test('saving: a browser page downloads a png; no 베스트 VII says so; a broken canvas says so', () => {
  const said = [];
  const mkApp = (save) => ({ save, now: () => 0, toast: (t) => said.push(t), dialog: (o) => said.push(`dialog:${o.title}`) });
  const links = [];
  const doc = (ok) => ({
    body: { appendChild() {} },
    createElement(tag) {
      if (tag === 'canvas') return { getContext: () => (ok ? fakeCtx() : null), toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=' };
      const a = { style: {}, click() { links.push(a); }, remove() {} };
      return a;
    },
  });
  assert.equal(saveBestXIImage(mkApp(L.newSave(1)), { win: {}, doc: doc(true) }), 'none');
  assert.equal(saveBestXIImage(mkApp(fullSave()), { win: {}, doc: doc(false) }), 'error');
  assert.equal(saveBestXIImage(mkApp(fullSave()), { win: {}, doc: doc(true) }), 'download');
  assert.equal(links.length, 1);
  assert.match(links[0].download, /^lab-dreamteam-best-xi-\d{8}\.png$/);
  assert.ok(links[0].href.startsWith('data:image/png'));
  assert.deepEqual(said, ['아직 베스트 VII가 없어요', '이미지를 만들지 못했어요', '이미지를 저장했어요']);
});

await test('saving on the platform: its downloads get the png bytes; a refusal other than "declined" shows the picture', async () => {
  const said = [];
  const app = { save: fullSave(), now: () => 0, toast: (t) => said.push(t), dialog: (o) => said.push(`dialog:${o.title}`) };
  const doc = { body: { appendChild() {} }, createElement: () => ({ getContext: () => fakeCtx(), toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=' }) };
  const saved = [];
  let mode = 'ok';
  const ns = { save: (r) => { saved.push(r); return mode === 'ok' ? Promise.resolve({ status: 'saved' }) : Promise.reject({ code: mode }); } };
  const win = { claude: { use: (n) => Promise.resolve(n === 'downloads' ? ns : null) } };
  assert.equal(saveBestXIImage(app, { win, doc }), 'asked');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(saved.length, 1);
  assert.match(saved[0].filename, /\.png$/);
  assert.equal(saved[0].data[0], 0x89);
  mode = 'declined';
  saveBestXIImage(app, { win, doc });
  await new Promise((r) => setTimeout(r, 20));
  mode = 'unavailable';
  saveBestXIImage(app, { win, doc });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(said, ['이미지를 저장했어요', '저장을 취소했어요', 'dialog:베스트 VII 이미지']);
});

await new Promise((r) => setTimeout(r, 60));
console.log(`\nshare-image.test.js: ${passed}/${passed + failed} tests passed`);
if (failed) process.exit(1);
