// live-net.js - how two browsers play one live-sim match together (the user's "두 사람이 동시에 조작", 2026-12-20).
//
// The shared store (Firestore on GitHub Pages, the platform's db on claude.ai) is far too slow and too small to
// carry a football match many times a second, so it only carries the handshake: a few 우편함 items (inbox.js kind
// 'duel') with which the two browsers open a direct WebRTC data channel between themselves. The match then
// travels over that channel and touches no server.
//
//   A asks:      { y: 'inv', m, name, pw }            m = the id of this call, pw = A's 경기력
//   B answers:   { y: 'acc', m, sdp }                 B's WebRTC offer            (or { y: 'no', m, why })
//   A answers:   { y: 'ans', m, sdp }                 A's WebRTC answer; the channel opens
//   either:      { y: 'bye', m }                      "I took it back" before the channel opened
//
// A (who asked) is the HOST: its browser runs the simulation (TICK_HZ steps a second) and sends a picture of it (live-sim
// snapOf) at every PICTURE_EVERY-th step; B (the guest) sends what its player presses. Over the channel, as JSON lines:
//   { y: 'hi', v, name, team, t }     guest: who it is, t = its plan (again and again until the match starts)
//   { y: 'go', teams, names, len, w } host: the match starts (teams = [home, away], len = its length in ticks;
//                                     w: 1 = it kicks off only when both players have pressed 확인)
//   { y: 'ok' }                       guest: I pressed 확인        { y: 'w', ok: [host, guest] }  host: who has, while it waits
//   { y: 'k', ok }                    host: both have (or the wait is over): kick-off
//   { y: 'pz', on }                   guest: stop the match / go on        { y: 'pz', on, by, left: [host, guest], ms }
//                                     host: the match stands still (by = the side that stopped it, ms = how long at most)
//   { y: 's', s, o }                  host: a picture; o = [n of the last input it has, ...what the guest's screen needs to run
//                                     its own man by itself (live-move.js bodyOf)]
//   { y: 'in', n, i }                 guest: its input, whole every time; n = its number
//   { y: 'end', g, st }               host: full time, after the last picture (g = every goal, st = the statistics)
//   { y: 'bye' }                      either: "I am leaving"
//   { y: 'team' }                     host, before 'bye': the guest's team is none that can be played with (checkTeam)
//
// - WebRTC needs a STUN server to find a way between two networks (ICE_SERVERS: Google's public one). The two
//   browsers learn each other's network address, as in any direct connection. Where no direct way exists (some
//   school or company networks) the call fails and the caller is told; nothing is charged for a call that fails.
// - Everything that arrives is untrusted: sizes are capped, shapes are checked (liveTeam, readSnap), a broken
//   line is dropped.
// - Pictures and inputs are whole every time, so they take a lane of their own (QUICK) where a lost one is not waited for; all
//   other words, and the last picture, go the sure way.
// - The host decides the score, but not when the match is over: the guest believes an 'end' only when its own clock is
//   there too (END_EARLY_MS). A browser that stops answering for LOST_MS ends the match at the score so far.
// No DOM. RTCPeerConnection and the timers can be handed in (tests use a pair of fakes).

import { createMatch, step, frameOf, snapOf, readSnap, readInput, liveTeam, cleanLabel, statsOf, packStats, readStats, N, TICK_HZ, MATCH_SECONDS } from './live-sim.js';
import { Ticker } from './live-loop.js';
import { LEVELS } from './live-tactics.js';
import { bodyOf, readBody } from './live-move.js';
import { cleanCup, isCupId } from './cup4-net.js';

/** The two browsers must speak the same version (13: 60 steps a second, acts, the event ring, plans, statistics). */
export const LIVE_VERSION = 20;
/** The lane for what is out of date a moment later: no order, no second try. Both browsers open it by themselves under this number. */
const QUICK = Object.freeze({ negotiated: true, id: 7, ordered: false, maxRetransmits: 0 });
/** ... and nothing more goes into it while this much is still waiting there (bytes). */
const QUICK_FULL = 6000;
/** The guest says what it presses at once, again BEAT ms later as often as AGAIN says (a lost one is not missed), and every STILL_HERE ms anyway. */
const BEAT = 16, AGAIN = 2, STILL_HERE = 50;
// more than one public STUN server (2026-12-20, "연결 안되는 문제"): a network that cannot reach one may reach another
export const ICE_SERVERS = Object.freeze([
  Object.freeze({ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }),
  Object.freeze({ urls: 'stun:stun.cloudflare.com:3478' }),
]);
/** 12000 until 2026-12-21; the description now carries a sound line too (the voice of the two players). */
export const SDP_MAX = 16000;
/** A message of the line itself (a fresh description), told apart from the match's words by this start. */
const SIG = '\u0001rtc';
// 45 s since 2026-12-21 (25 s before): the invited player may be at another window and has to come back to answer
export const CALL_WAIT_MS = 45000;   // how long an invitation waits for its answer
export const LINK_WAIT_MS = 20000;   // how long the channel may take to open
export const LOST_MS = 8000;         // silence after which the other side counts as gone
// 일시정지 (the user's "경기 중에 일시정지 추가", 2026-12-21): either player stops the match for both, PAUSE_MAX times
// a match each; it goes on when the one who stopped it says so, or by itself after PAUSE_MS
export const PAUSE_MAX = 3;
export const PAUSE_MS = 30000;
/** So long at most a 연습 waits for a story of the picture (createPractice hold). */
export const HOLD_MOST_MS = 3000;
export const OK_WAIT_MS = 30000;     // wait: true - the longest a match waits for the 확인 presses before it kicks off anyway
// 2026-12-22: a changed host could say 'end' with 9:0 a second after the kick-off and take the stake. The clock of a match
// never runs ahead of real time, so an 'end' that comes more than this before the guest has counted a whole match is none.
export const END_EARLY_MS = 3000;
const MSG_MAX = 20000;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const noop = () => {};
const realTimers = () => ({
  setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (t) => clearTimeout(t),
  setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (t) => clearInterval(t),
  // the clock the screen draws by, where there is one
  now: () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()),
});

/* ------------------------------------------------------------------ the channel */

/** How many ways to a browser its description names, by kind: { host, srflx, relay, n }. */
export function candidatesOf(sdp) {
  const out = { host: 0, srflx: 0, relay: 0, n: 0 };
  const re = /^a=candidate:.* typ (host|srflx|prflx|relay)\b/gm;
  let m = null;
  while ((m = re.exec(typeof sdp === 'string' ? sdp : ''))) { out[m[1] === 'prflx' ? 'srflx' : m[1]] += 1; out.n += 1; }
  return out;
}

/**
 * Why a line did not open, from the two descriptions (for the words the player reads and for finding the cause):
 *   'nocand'   this browser found no way out at all (WebRTC is closed here: an app, a setting, a network)
 *   'peercand' the other browser found none
 *   'nostun'   one of the two never reached a STUN server: it only has addresses of its own network, so the two
 *              meet only on the same network
 *   'noroute'  both know their public address and still no way through (strict networks, mobile data: needs a relay)
 */
export function linkWhy(mine, theirs) {
  const a = candidatesOf(mine), b = candidatesOf(theirs);
  if (!a.n) return 'nocand';
  if (!b.n) return 'peercand';
  if (!a.srflx && !a.relay) return 'nostun';
  if (!b.srflx && !b.relay) return 'nostun';
  return 'noroute';
}

/**
 * One end of a WebRTC data channel, or null where the browser has none.
 *   offer()        -> Promise<sdp>     makes the channel and this end's offer (the guest)
 *   answer(sdp)    -> Promise<sdp>     takes the other end's offer, gives this end's answer (the host)
 *   finish(sdp)    -> Promise          the offering end takes the answer
 *   link           { send(text, quick?) -> bool, close(), open (bool), onopen, onmessage(text), onclose }; quick = what is lost need
 *                  not come again
 * Candidates are not trickled: each description is sent once, after the browser has had `iceWaitMs` to gather.
 */
export function createPeer({ RTC = globalThis.RTCPeerConnection, iceWaitMs = 2500, iceMoreMs = 2500, timers = realTimers(), media = null } = {}) {
  if (typeof RTC !== 'function') return null;
  let pc = null;
  // max-bundle: the sound line shares the data channel's route, so the description lists its addresses once
  try { pc = new RTC({ iceServers: ICE_SERVERS.map((s) => ({ ...s })), bundlePolicy: 'max-bundle' }); } catch { return null; }
  let ch = null, fast = null;
  let closed = false;
  let theirs = '';   // the other end's description, kept for why()
  const link = {
    open: false, onopen: noop, onmessage: noop, onclose: noop,
    send(text, quick = false) {
      if (!ch || !link.open) return false;
      try {
        if (quick && fast && fast.readyState === 'open') { if (fast.bufferedAmount > QUICK_FULL) return false; fast.send(text); } else ch.send(text);
        return true;
      } catch { return false; }
    },
    close() { shut(); },
  };
  // 마이크 (the user's "온라인 1대1 대전 마이크도 되게", 2026-12-21): the two players can talk over the same line.
  // The description always carries one sound line that sends nothing; a player's own press (voice.on) asks the
  // browser for the microphone and puts its sound on that line - no new handshake - and voice.off takes it away
  // and lets the microphone go. Nothing is sent before that press. The other side's sound comes as a stream
  // (voice.remote, voice.onremote). The sound travels between the two browsers only, encrypted by WebRTC.
  let audioTx = null;     // the sound line (an RTCRtpTransceiver), where the browser has one
  let micStream = null;   // my microphone while it is on
  const voice = {
    /** Whether this line can carry voices at all (the browser has the pieces and a microphone API). */
    get can() { return !!audioTx && !closed && !!mediaOf(); },
    get sending() { return !!micStream; },
    /** My microphone's stream while it is on (the screen shows its level). */
    get stream() { return micStream; },
    /** Whether the page this runs in is not allowed the microphone at all (a frame without that permission). */
    get blocked() { return !media && micBlocked(); },
    remote: null,
    onremote: noop,
    /** Turns my microphone on: { ok: true } | { ok: false, why: 'none' | 'denied' | 'nomic' | 'error' }. */
    async on() {
      if (micStream) return { ok: true };
      const md = mediaOf();
      if (!audioTx || closed || !md) return { ok: false, why: 'none' };
      if (voice.blocked) return { ok: false, why: 'blocked' };
      let stream = null;
      try {
        stream = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      } catch (err) {
        const n = err && err.name ? String(err.name) : '';
        // inside a frame a refusal that no policy API explains is nearly always the frame's, not the player's
        const no = n === 'NotAllowedError' || n === 'SecurityError';
        return { ok: false, why: no ? (!media && framed() && !policyOf() ? 'blocked' : 'denied') : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'nomic' : 'error' };
      }
      const track = stream && typeof stream.getAudioTracks === 'function' ? stream.getAudioTracks()[0] : null;
      if (!track || closed) { stopStream(stream); return { ok: false, why: closed ? 'none' : 'nomic' }; }
      try { await audioTx.sender.replaceTrack(track); } catch { stopStream(stream); return { ok: false, why: 'error' }; }
      micStream = stream;
      // and the line is described anew over the open channel, with this sound named in it (the user's "상대 마이크도
      // 켜졌는데 소리 전달 안되", 2026-12-21): the way every browser is sure to take, beside the silent swap above
      try { if (audioTx.direction !== 'sendrecv') audioTx.direction = 'sendrecv'; } catch { /* as it is */ }
      try { if (typeof audioTx.sender.setStreams === 'function') audioTx.sender.setStreams(stream); } catch { /* as it is */ }
      renegotiate();
      return { ok: true };
    },
    /** Turns my microphone off and lets it go. */
    async off() {
      const st = micStream;
      micStream = null;
      try { if (audioTx && audioTx.sender) await audioTx.sender.replaceTrack(null); } catch { /* gone */ }
      stopStream(st);
    },
  };
  /** Describes the line anew (the other side's sound does not arrive): at most a handshake over the open channel. */
  voice.renew = () => { renegotiate(); };
  /**
   * What the line itself counts: { sent, got (sound packets so far, -1 unknown), level (0..1 of what arrives, -1
   * unknown) }. A count that grows says sound is travelling, whatever the loudspeaker does.
   */
  voice.stats = async () => {
    const out = { sent: -1, got: -1, level: -1 };
    try {
      if (closed || typeof pc.getStats !== 'function') return out;
      const rep = await pc.getStats();
      rep.forEach((r) => {
        if (!r || (r.kind !== 'audio' && r.mediaType !== 'audio')) return;
        if (r.type === 'outbound-rtp') out.sent = Math.max(out.sent, Number(r.packetsSent) || 0);
        if (r.type === 'inbound-rtp') { out.got = Math.max(out.got, Number(r.packetsReceived) || 0); if (typeof r.audioLevel === 'number') out.level = Math.max(out.level, r.audioLevel); }
      });
    } catch { /* unknown */ }
    return out;
  };
  link.voice = voice;
  // A fresh description of the same line, sent over the data channel (no 우편함): the side that made the first
  // offer gives way when both describe at once.
  let making = false, again = false, polite = false;
  const sig = (o) => { try { if (ch && link.open) ch.send(SIG + JSON.stringify(o)); } catch { /* gone */ } };
  async function renegotiate() {
    if (closed || !ch || !link.open || typeof pc.signalingState !== 'string') return;
    if (making || pc.signalingState !== 'stable') { again = true; return; }
    making = true;
    try {
      await pc.setLocalDescription(await pc.createOffer());
      sig({ t: 'offer', sdp: pc.localDescription.sdp });
    } catch { /* the line stays as it was */ } finally { making = false; }
  }
  async function onSig(text) {
    let m = null;
    try { m = JSON.parse(text.slice(SIG.length)); } catch { return; }
    if (!isObj(m) || typeof m.sdp !== 'string' || !m.sdp || m.sdp.length > SDP_MAX || closed) return;
    try {
      if (m.t === 'offer') {
        const clash = making || pc.signalingState !== 'stable';
        if (clash && !polite) return;   // mine stands: the other side takes it
        if (clash) again = true;        // mine is taken back by the browser and said again afterwards
        await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        try { if (audioTx && audioTx.direction !== 'sendrecv') audioTx.direction = 'sendrecv'; } catch { /* as it is */ }
        await pc.setLocalDescription(await pc.createAnswer());
        sig({ t: 'answer', sdp: pc.localDescription.sdp });
      } else if (m.t === 'answer' && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      }
    } catch { /* the line stays as it was */ }
    if (again && pc.signalingState === 'stable') { again = false; timers.setTimeout(() => { renegotiate(); }, 0); }
  }
  function mediaOf() {
    if (media) return typeof media.getUserMedia === 'function' ? media : null;
    try { const m = globalThis.navigator && globalThis.navigator.mediaDevices; return m && typeof m.getUserMedia === 'function' ? m : null; } catch { return null; }
  }
  function policyOf() {
    try {
      const d = globalThis.document;
      const p = d && (d.permissionsPolicy || d.featurePolicy);
      return p && typeof p.allowsFeature === 'function' ? p : null;
    } catch { return null; }
  }
  function micBlocked() {
    try { const p = policyOf(); return p ? !p.allowsFeature('microphone') : false; } catch { return false; }
  }
  function framed() {
    try { return !!globalThis.self && globalThis.self !== globalThis.top; } catch { return true; }
  }
  function stopStream(st) {
    try { if (st && typeof st.getTracks === 'function') for (const t of st.getTracks()) t.stop(); } catch { /* gone */ }
  }
  // the offering side makes the sound line; the answering side finds it in the offer and opens it both ways
  function soundLine(make) {
    try {
      if (make && typeof pc.addTransceiver === 'function') audioTx = pc.addTransceiver('audio', { direction: 'sendrecv' });
      else if (!make && typeof pc.getTransceivers === 'function') {
        audioTx = pc.getTransceivers().find((t) => t && t.receiver && t.receiver.track && t.receiver.track.kind === 'audio') || null;
        if (audioTx) audioTx.direction = 'sendrecv';
      }
    } catch { audioTx = null; }
  }
  try {
    pc.ontrack = (e) => {
      if (closed || !e || !e.track || e.track.kind !== 'audio') return;
      let stream = e.streams && e.streams[0] ? e.streams[0] : null;
      try { if (!stream && typeof globalThis.MediaStream === 'function') stream = new globalThis.MediaStream([e.track]); } catch { stream = null; }
      if (!stream) return;
      voice.remote = stream;
      try { voice.onremote(stream); } catch (err) { console.error('[live-net] onremote', err); }
    };
  } catch { /* no sound line */ }
  function shut() {
    if (closed) return;
    closed = true;
    const was = link.open;
    link.open = false;
    stopStream(micStream);
    micStream = null;
    try { if (fast) fast.close(); } catch { /* gone */ }
    try { if (ch) ch.close(); } catch { /* gone */ }
    try { pc.close(); } catch { /* gone */ }
    try { link.onclose(was); } catch (err) { console.error('[live-net] onclose', err); }
  }
  function attach(c) {
    ch = c;
    c.onopen = () => { if (closed) return; link.open = true; quickLane(); try { link.onopen(); } catch (err) { console.error('[live-net] onopen', err); } };
    c.onmessage = (e) => {
      if (closed) return;
      const text = typeof e.data === 'string' ? e.data : '';
      if (text.startsWith(SIG)) { onSig(text).catch(() => {}); return; }   // the line's own words, not the match's
      try { link.onmessage(text); } catch (err) { console.error('[live-net] onmessage', err); }
    };
    c.onclose = () => shut();
    c.onerror = () => shut();
  }
  // where a browser has none, everything goes the sure way
  function quickLane() {
    if (fast || !pc.sctp) return;
    try {
      fast = pc.createDataChannel('quick', { ...QUICK });
      fast.onmessage = (e) => { if (!closed && typeof e.data === 'string') { try { link.onmessage(e.data); } catch (err) { console.error('[live-net] onmessage', err); } } };
    } catch { fast = null; }
  }
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') shut(); };
  const gathered = () => new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') { resolve(); return; }
    let done = false;
    let t2 = 0;
    const end = () => { if (done) return; done = true; timers.clearTimeout(t); timers.clearTimeout(t2); resolve(); };
    // after iceWaitMs the description goes out as it is, unless no public address has come yet: a slow STUN answer
    // gets iceMoreMs more, because without it the two only meet on the same network
    const t = timers.setTimeout(() => {
      const c = candidatesOf(pc.localDescription && pc.localDescription.sdp);
      if (c.srflx || c.relay || iceMoreMs <= 0) end(); else t2 = timers.setTimeout(end, iceMoreMs);
    }, iceWaitMs);
    pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') end(); };
    pc.onicecandidate = (e) => { if (!e || !e.candidate) end(); };
  });
  const sdpOf = () => {
    const s = pc.localDescription && pc.localDescription.sdp;
    if (typeof s !== 'string' || !s || s.length > SDP_MAX) throw new Error('sdp');
    return s;
  };
  return {
    link,
    async offer() {
      polite = true;
      attach(pc.createDataChannel('live', { ordered: true }));
      soundLine(true);
      await pc.setLocalDescription(await pc.createOffer());
      await gathered();
      return sdpOf();
    },
    async answer(sdp) {
      pc.ondatachannel = (e) => { if (e && e.channel) attach(e.channel); };
      theirs = String(sdp);
      await pc.setRemoteDescription({ type: 'offer', sdp: String(sdp) });
      soundLine(false);
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered();
      return sdpOf();
    },
    async finish(sdp) {
      theirs = String(sdp);
      await pc.setRemoteDescription({ type: 'answer', sdp: String(sdp) });
    },
    /** Why the line did not open (linkWhy), read from the two descriptions. */
    why() {
      let mine = '';
      try { mine = (pc.localDescription && pc.localDescription.sdp) || ''; } catch { mine = ''; }
      return linkWhy(mine, theirs);
    },
    close: shut,
  };
}

/* ------------------------------------------------------------------ the call (over the 우편함) */

const CALL_ID_RE = /^[a-z0-9]{8,24}$/;
const YS = ['inv', 'acc', 'ans', 'no', 'bye', 'cup'];

// 코인 내기 (the user's "동일한 코인 내기도 할수 있게", "돈은 선택해서 걸게 요청한 사람이", "안거는거 0원도 지원하게",
// 2026-12-21): the one who asks chooses an amount, both stake it, the winner takes both. Game coins only.
export const BET_CHOICES = Object.freeze([0, 1000, 5000, 10000, 50000, 100000]);
export const BET_MAX = 1000000;
/** A stake as a whole number of coins, 0 (none) .. BET_MAX. */
export function cleanBet(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(BET_MAX, n) : 0;
}

/** A call item's body as it is stored, or null: { y, m, name?, pw?, f?, b?, sdp?, why? }. */
export function cleanCall(raw) {
  if (!isObj(raw) || !YS.includes(raw.y) || typeof raw.m !== 'string' || !CALL_ID_RE.test(raw.m)) return null;
  const out = { y: raw.y, m: raw.m };
  if (raw.y === 'inv') {
    out.name = cleanLabel(raw.name, 16);
    const pw = Math.round(Number(raw.pw));
    out.pw = Number.isFinite(pw) ? Math.max(0, Math.min(999, pw)) : 0;
    out.f = raw.f === 1 || raw.f === true ? 1 : 0;   // a 친선 경기: nothing is at stake
    out.b = cleanBet(raw.b);                         // a 코인 내기: this many coins from each
    if (isCupId(raw.t)) out.t = raw.t;               // a match of an 온라인 4강 토너먼트 (cup4-net.js): its id
  }
  // a line of an 온라인 4강 토너먼트 (cup4-net.js): m = the tournament's id, c = the line
  if (raw.y === 'cup') {
    const c = cleanCup(raw.c);
    if (!c) return null;
    out.c = c;
  }
  if (raw.y === 'acc' || raw.y === 'ans') {
    if (typeof raw.sdp !== 'string' || !raw.sdp || raw.sdp.length > SDP_MAX) return null;
    out.sdp = raw.sdp;
  }
  if (raw.y === 'no') out.why = raw.why === 'busy' || raw.why === 'nolink' || raw.why === 'poor' ? raw.why : '';
  return out;
}

function newCallId(rng) {
  let s = '';
  while (s.length < 14) s += Math.floor(rng() * 36 ** 6).toString(36).padStart(6, '0');
  return s.slice(0, 14);
}

/**
 * The calls of this browser. o = { send(to, body) -> Promise<bool>, makePeer?, timers?, rng? }.
 *   invite(to, { name, pw }) -> { done: Promise<result>, cancel() }
 *        result = { ok: true, link, m } | { ok: false, reason: 'send' | 'declined' | 'busy' | 'timeout' | 'nolink' | 'cancel' }
 *   receive(from, body)       hand every 'duel' item of the 우편함 here (body = cleanCall's shape)
 *   onInvite = fn({ from, name, pw, m, accept() -> Promise<result>, decline(why), onGone(fn) })
 *        called for an invitation while no other call runs (else the caller is told 'busy').
 *        onGone: the caller took the invitation back before it was answered.
 *   busy()                    a call is being made or answered
 * One call at a time. Nothing here throws.
 */
export function createCalls(o = {}) {
  const timers = o.timers || realTimers();
  const rng = typeof o.rng === 'function' ? o.rng : Math.random;
  const makePeer = typeof o.makePeer === 'function' ? o.makePeer : () => createPeer({ timers });
  const send = async (to, body) => { try { return (await o.send(to, body)) === true; } catch { return false; } };
  let cur = null;    // { m, peer (its id), q (messages not asked for yet), wake() }
  const api = { onInvite: null, onCup: null, invite, receive, busy: () => !!cur, sendCup: (to, t, c) => send(to, { y: 'cup', m: t, c }) };

  /**
   * Resolves with the first message `pick` accepts, or null after ms. Messages wait in the call's queue until
   * somebody asks for them: an answer that comes before the next question is not lost.
   */
  function waitFor(call, pick, ms) {
    return new Promise((resolve) => {
      let t = 0;
      const done = (v) => { timers.clearTimeout(t); call.wake = noop; call.stop = noop; resolve(v); };
      const check = () => {
        while (call.q.length) {
          const v = pick(call.q.shift());
          if (v !== undefined) { done(v); return; }
        }
      };
      t = timers.setTimeout(() => done(null), ms);
      call.wake = check;
      call.stop = () => done(null);
      check();
    });
  }
  const whyOf = (peer) => { try { return typeof peer.why === 'function' ? String(peer.why() || 'noroute') : 'noroute'; } catch { return 'noroute'; } };
  function waitOpen(peer, ms) {
    return new Promise((resolve) => {
      if (peer.link.open) { resolve(true); return; }
      const t = timers.setTimeout(() => { peer.link.onopen = noop; resolve(false); }, ms);
      peer.link.onopen = () => { timers.clearTimeout(t); resolve(true); };
      peer.link.onclose = () => { timers.clearTimeout(t); resolve(false); };
    });
  }

  function invite(to, { name = '', pw = 0, f = 0, b = 0, t = '' } = {}) {
    if (cur) return { done: Promise.resolve({ ok: false, reason: 'busy' }), cancel: noop };
    const call = { m: newCallId(rng), peer: to, q: [], wake: noop, stop: noop, cancelled: false, peerObj: null };
    cur = call;
    const end = (r) => { if (cur === call) cur = null; if (!r.ok && call.peerObj) { try { call.peerObj.close(); } catch { /* gone */ } } return r; };
    const done = (async () => {
      const first0 = { y: 'inv', m: call.m, name, pw, f: f ? 1 : 0, b: cleanBet(b) };
      if (isCupId(t)) first0.t = t;
      if (!(await send(to, first0))) return end({ ok: false, reason: 'send' });
      if (call.cancelled) return end({ ok: false, reason: 'cancel' });
      const first = await waitFor(call, (b) => (b.y === 'acc' || b.y === 'no' ? b : undefined), CALL_WAIT_MS);
      if (call.cancelled) return end({ ok: false, reason: 'cancel' });
      if (!first) { send(to, { y: 'bye', m: call.m }); return end({ ok: false, reason: 'timeout' }); }
      if (first.y === 'no') return end(first.why === 'nolink' ? { ok: false, reason: 'nolink', why: 'peer' } : { ok: false, reason: first.why === 'busy' ? 'busy' : first.why === 'poor' ? 'poor' : 'declined' });
      const peer = makePeer();
      if (!peer) { send(to, { y: 'no', m: call.m, why: 'nolink' }); return end({ ok: false, reason: 'nolink', why: 'nortc' }); }
      call.peerObj = peer;
      let sdp = '';
      try { sdp = await peer.answer(first.sdp); } catch { sdp = ''; }
      if (call.cancelled) return end({ ok: false, reason: 'cancel' });
      if (!sdp) { send(to, { y: 'no', m: call.m, why: 'nolink' }); return end({ ok: false, reason: 'nolink', why: 'rtc' }); }
      if (!(await send(to, { y: 'ans', m: call.m, sdp }))) { send(to, { y: 'no', m: call.m, why: 'nolink' }); return end({ ok: false, reason: 'nolink', why: 'store' }); }
      const open = await waitOpen(peer, LINK_WAIT_MS);
      if (call.cancelled) return end({ ok: false, reason: 'cancel' });
      if (!open) return end({ ok: false, reason: 'nolink', why: whyOf(peer) });
      return end({ ok: true, link: peer.link, m: call.m });
    })().catch(() => end({ ok: false, reason: 'nolink', why: 'rtc' }));
    return {
      done,
      cancel() {
        if (call.cancelled || cur !== call) return;
        call.cancelled = true;
        send(to, { y: 'bye', m: call.m });
        call.stop();
      },
    };
  }

  function receive(from, raw) {
    const body = cleanCall(raw);
    if (!body || typeof from !== 'string') return;
    if (body.y === 'cup') {
      // not a call: the tournament's own lines (cup4.js listens)
      if (typeof api.onCup === 'function') { try { api.onCup(from, body.m, body.c); } catch (err) { console.error('[live-net] onCup', err); } }
      return;
    }
    if (body.y === 'inv') {
      if (cur || typeof api.onInvite !== 'function') { send(from, { y: 'no', m: body.m, why: 'busy' }); return; }
      const call = { m: body.m, peer: from, q: [], wake: noop, stop: noop, gone: noop, answered: false, peerObj: null };
      cur = call;
      const end = (r) => { if (cur === call) cur = null; if (!r.ok && call.peerObj) { try { call.peerObj.close(); } catch { /* gone */ } } return r; };
      // until it is answered, the only thing that can come is the caller taking it back
      call.wake = () => {
        const bye = call.q.some((b) => b.y === 'bye');
        call.q.length = 0;
        if (bye && !call.answered) { call.answered = true; end({ ok: false }); try { call.gone(); } catch { /* ignore */ } }
      };
      const inv = {
        from, name: body.name, pw: body.pw, f: body.f, b: cleanBet(body.b), m: body.m, t: body.t || '',
        onGone(fn) { call.gone = typeof fn === 'function' ? fn : noop; },
        decline(why = '') {
          if (call.answered) return;
          call.answered = true;
          send(from, { y: 'no', m: body.m, why });
          end({ ok: false });
        },
        async accept() {
          if (call.answered) return { ok: false, reason: 'cancel' };
          call.answered = true;
          try {
            const peer = makePeer();
            if (!peer) { send(from, { y: 'no', m: body.m, why: 'nolink' }); return end({ ok: false, reason: 'nolink', why: 'nortc' }); }
            call.peerObj = peer;
            let sdp = '';
            try { sdp = await peer.offer(); } catch { sdp = ''; }
            if (!sdp) { send(from, { y: 'no', m: body.m, why: 'nolink' }); return end({ ok: false, reason: 'nolink', why: 'rtc' }); }
            if (!(await send(from, { y: 'acc', m: body.m, sdp }))) { send(from, { y: 'no', m: body.m, why: 'nolink' }); return end({ ok: false, reason: 'nolink', why: 'store' }); }
            const ans = await waitFor(call, (b) => (b.y === 'ans' || b.y === 'no' || b.y === 'bye' ? b : undefined), LINK_WAIT_MS);
            // no answer at all: the caller's browser left or could not go on; a 'no': it could not make its end
            if (!ans || ans.y !== 'ans') return end(ans && ans.y === 'bye' ? { ok: false, reason: 'cancel' } : { ok: false, reason: 'nolink', why: ans ? 'peer' : 'silent' });
            try { await peer.finish(ans.sdp); } catch { return end({ ok: false, reason: 'nolink', why: 'rtc' }); }
            if (!(await waitOpen(peer, LINK_WAIT_MS))) return end({ ok: false, reason: 'nolink', why: whyOf(peer) });
            return end({ ok: true, link: peer.link, m: body.m });
          } catch {
            return end({ ok: false, reason: 'nolink', why: 'rtc' });
          }
        },
      };
      try { api.onInvite(inv); } catch (err) { console.error('[live-net] onInvite', err); inv.decline('busy'); }
      return;
    }
    if (cur && cur.m === body.m && cur.peer === from) {
      cur.q.push(body);
      try { cur.wake(); } catch (err) { console.error('[live-net] call', err); }
    }
  }

  return api;
}

/* ------------------------------------------------------------------ the match over the channel */

/**
 * Which side kicks off at the start (the user's "시작 킥오프를 진짜 랜덤으로 정하게", 2026-12-20: the caller's side
 * always did): the given one (0 | 1, tests), else a coin toss by the browser's own random source where it has one.
 */
export function kickSide(given) {
  if (given === 0 || given === 1) return given;
  try {
    const c = globalThis.crypto;
    if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(new Uint8Array(1))[0] & 1;
  } catch { /* fall through */ }
  return Math.random() < 0.5 ? 0 : 1;
}

/** The goals of an 'end': [[side, slot, minute], ...] -> [{ side, slot, minute }], or null. */
function readGoals(raw) {
  if (!Array.isArray(raw) || raw.length > 198) return null;
  const ok = raw.every((g) => Array.isArray(g) && (g[0] === 0 || g[0] === 1) && Number.isInteger(g[1]) && g[1] >= -N && g[1] < N && Number.isInteger(g[2]) && g[2] >= 1 && g[2] <= 90);
  return ok ? raw.map((g) => ({ side: g[0], slot: g[1], minute: g[2] })) : null;
}

/**
 * One side of a match over an open link. o = { role: 'host' | 'guest', link, team (liveTeam shape), name, seed?,
 *   seconds? (a shorter match, for tests; the same on both sides), plan? (my plan, a code of live-tactics.js), timers?,
 *   onStart({ teams, names, me, seconds }), onFrame(frame, at) (the newest moment, live-sim frameOf; at = the time on `timers`'
 *   clock it stands for or arrived at: live-loop.js Film; the guest's has `own`: what its screen needs to run its man),
 *   onSent(n, input, at) (guest: input number n has gone over the line), onEnd(result),
 *   onMic(on) (the other side's microphone went on or off), checkTeam(team) (host: the guest's team as it may play, or
 *   null = no match with it) }.
 *   setInput(input)              what this side's player presses now (live-sim.js readInput)
 *   pump()                       the screen is about to draw: the steps that are due are made now
 *   leave()                      "I am leaving": the other side is told, onEnd({ reason: 'quit' })
 *   destroy()                    ends without a result (the page goes away)
 * onEnd is called once: { started, reason: 'full' | 'left' (the other left) | 'lost' (the line broke) | 'quit' (I left)
 *   | 'nostart' (the match never began) | 'version' (the two games are not the same version) | 'team' (checkTeam said no),
 *   me (0 | 1), teams, names, score [home, away], goals [{ side, slot, minute }], win, pk, stats (live-stats.js statsOf, or
 *   null when the match broke off on the guest's side), void: true = the other side broke the match off where it could
 *   not be over: its score counts for nothing }.
 */
export function createSession(o = {}) {
  const timers = o.timers || realTimers();
  const role = o.role === 'host' ? 'host' : 'guest';
  const me = role === 'host' ? 0 : 1;
  const link = o.link;
  const myTeam = liveTeam(o.team);
  const myName = cleanLabel(o.name, 16) || '플레이어';
  const call = (fn, ...args) => { if (typeof fn === 'function') { try { fn(...args); } catch (err) { console.error('[live-net] session', err); } } };
  let teams = null, names = ['', ''], len = 0;
  const bet = cleanBet(o.bet);   // 코인 내기: both sides must name the same stake, and the match must have a winner
  let st = null;                 // host: the match
  let last = null;               // the newest frame (both)
  let goals = [];                // guest: every goal so far (a picture only names the last ones)
  let input = readInput(null), remote = readInput(null);
  const clock = new Ticker();    // host: when the steps are due
  let started = false, over = false;
  let loop = 0, dog = 0, startT = 0, hiT = 0;
  let heard = timers.now();
  let count = 0, sentIn = 0, again = 0, dirty = false;   // guest: how many inputs went out, when the last, how often it is still to be repeated, a change that waits
  let had = 0;                                           // host: the number of the input the match has
  // wait: true (the host's word, sent in 'go') - the match is on both screens but stands still until both players
  // have pressed 확인 on the 조작법 card (the user's "두다 확인 누르면 시작", 2026-12-21), OK_WAIT_MS at the longest
  let hold = false, okMine = false, okTheirs = false, holdAt = 0, beatAt = 0;
  let pz = null;                              // host: { by, until } while the match stands still
  const pzLeft = [PAUSE_MAX, PAUSE_MAX];      // host: how often each side may still stop it
  let pzGuest = false;                        // guest: what the host said last
  let playFrom = 0, playMs = 0;               // guest: since when the match runs, and how long it ran before (the wait and the stops not counted)
  const guestClock = (runs) => { const now = timers.now(); if (playFrom) playMs += now - playFrom; playFrom = runs ? now : 0; };

  const tx = (obj, quick = false) => { try { return link.send(JSON.stringify(obj), quick); } catch { return false; } };
  const say = () => { count += 1; sentIn = timers.now(); dirty = false; tx({ y: 'in', n: count, i: input }, true); call(o.onSent, count, input, sentIn); };
  const tellReady = (go) => call(o.onReady, { mine: okMine, theirs: okTheirs, go: !!go });
  function kickOff() {
    if (!hold) return;
    hold = false;
    if (role === 'host') { tx({ y: 'k', ok: [okMine ? 1 : 0, okTheirs ? 1 : 0] }); clock.reset(timers.now()); }
    else guestClock(!pzGuest);
    tellReady(true);
  }

  function finish(reason, isVoid = false, stats = null) {
    if (over) return;
    over = true;
    if (loop) timers.clearInterval(loop);
    if (dog) timers.clearInterval(dog);
    if (startT) timers.clearTimeout(startT);
    if (hiT) timers.clearInterval(hiT);
    // win: the winner's side where the match itself named one (-1: by the score); pk: the 승부차기's score or null
    call(o.onEnd, {
      started, reason: started ? reason : (['quit', 'version', 'bet', 'team'].includes(reason) ? reason : 'nostart'), me, teams, names, score: last ? last.score.slice() : [0, 0], goals: role === 'host' ? (last ? last.goals : []) : goals,
      win: last ? last.win : -1, pk: last && last.pk ? last.pk.sc.slice() : null, stats: st ? statsOf(st) : stats, void: isVoid,
    });
    // the last words get a moment to leave before the channel closes
    timers.setTimeout(() => { try { link.close(); } catch { /* gone */ } }, 300);
  }

  const pzMsg = () => ({ y: 'pz', on: pz ? 1 : 0, by: pz ? pz.by : -1, left: pzLeft.slice(), ms: pz ? Math.max(0, pz.until - timers.now()) : 0 });
  const tellPause = (m) => call(o.onPause, { on: m.on === 1, by: m.by, mine: m.by === me, left: Math.max(0, Math.floor(Number(Array.isArray(m.left) ? m.left[me] : 0)) || 0), ms: Math.max(0, Math.min(PAUSE_MS, Number(m.ms) || 0)) });
  function setPause(side, on) {
    if (!started || over || hold || !st || st.phase === 'over') return;
    if (on) {
      if (pz || pzLeft[side] <= 0) return;
      pzLeft[side] -= 1;
      pz = { by: side, until: timers.now() + PAUSE_MS };
    } else {
      if (!pz || pz.by !== side) return;
      pz = null; clock.reset(timers.now());
    }
    const m = pzMsg();
    tx(m); tellPause(m);
  }
  function hostTick() {
    const now = timers.now();
    if (pz) {
      if (now >= pz.until) { pz = null; clock.reset(now); const m = pzMsg(); tx(m); tellPause(m); }
      else {
        // said again and again: the guest hears that the line is alive, and both see the time run down
        if (now - beatAt >= 500) { beatAt = now; const m = pzMsg(); tx(m); tellPause(m); }
        return;
      }
    }
    if (hold) {
      if ((okMine && okTheirs) || now - holdAt >= OK_WAIT_MS) kickOff();
      else {
        // said again and again: the guest sees who has pressed, and hears that the line is alive
        if (now - beatAt >= 500) { beatAt = now; tx({ y: 'w', ok: [okMine ? 1 : 0, okTheirs ? 1 : 0] }); }
        return;
      }
    }
    let n = clock.due(now);
    if (!n) return;
    for (; n > 0 && st.phase !== 'over'; n--) {
      step(st, [input, remote]);
      tx({ y: 's', s: snapOf(st), o: [had, ...bodyOf(st, 1)] }, st.phase !== 'over');
    }
    last = frameOf(st);
    call(o.onFrame, last, clock.at);
    if (st.phase !== 'over') return;
    tx({ y: 'end', g: st.goals.map((g) => [g.side, g.slot, g.minute]), st: packStats(statsOf(st)) });
    finish('full');
  }

  function begin() {
    started = true;
    if (hiT) { timers.clearInterval(hiT); hiT = 0; }
    heard = timers.now();
    if (role === 'guest' && !hold) guestClock(true);
    call(o.onStart, { teams, names, me, seconds: len / TICK_HZ });
    if (over) return;   // the screen left at once (a stake that is not there any more): no loop is started
    if (hold) {
      holdAt = timers.now();
      if (role === 'guest' && okMine) tx({ y: 'ok' });
      tellReady(false);
    }
    if (role === 'host') {
      clock.reset(timers.now());
      // asked twice as often as it steps: a tick then happens close to its time, whatever the timer's jitter (a screen that
      // draws asks once more before every picture: pump)
      loop = timers.setInterval(hostTick, Math.round(500 / TICK_HZ));
    } else {
      loop = timers.setInterval(() => { if (dirty || again > 0 || timers.now() - sentIn >= STILL_HERE) { again -= 1; say(); } }, BEAT);
    }
  }

  link.onmessage = (text) => {
    if (over || typeof text !== 'string' || text.length > MSG_MAX) return;
    let m = null;
    try { m = JSON.parse(text); } catch { return; }
    if (!isObj(m)) return;
    heard = timers.now();
    if (m.y === 'hi' && role === 'host' && !started) {
      // an older or newer game on the other side would draw nonsense: say so instead of starting
      if (m.v !== LIVE_VERSION) { tx({ y: 'ver', v: LIVE_VERSION }); finish('version'); return; }
      if (cleanBet(m.b) !== bet) { tx({ y: 'nobet' }); finish('bet'); return; }   // the two do not agree on the stake: no match
      // what the other browser says of its team is looked at before anything starts (the word for an older game: 'bye')
      const theirs = typeof o.checkTeam === 'function' ? o.checkTeam(m.team) : m.team;
      if (!theirs) { tx({ y: 'team' }); tx({ y: 'bye' }); finish('team'); return; }
      teams = [myTeam, liveTeam(theirs)];
      names = [myName, cleanLabel(m.name, 16) || '플레이어'];
      const seed = Number.isFinite(Number(o.seed)) ? Number(o.seed) : Math.floor(Math.random() * 2 ** 31);
      st = createMatch({ home: teams[0], away: teams[1], seed, kick: kickSide(o.kick), seconds: o.seconds, decide: bet > 0 || o.decide === true, extra: o.extra, plans: [o.plan, m.t] });
      len = st.len;
      hold = o.wait === true;
      tx({ y: 'go', v: LIVE_VERSION, teams, names, len, w: hold ? 1 : 0, b: bet });
      begin();
    } else if (m.y === 'ver' && !started) {
      finish('version');
    } else if (m.y === 'nobet' && !started) {
      finish('bet');
    } else if (m.y === 'team' && role === 'guest' && !started) {
      finish('team');
    } else if (m.y === 'go' && role === 'guest' && !started) {
      if (m.v !== LIVE_VERSION) { finish('version'); return; }
      if (cleanBet(m.b) !== bet) { finish('bet'); return; }
      const t = Array.isArray(m.teams) ? m.teams : [];
      teams = [liveTeam(t[0]), liveTeam(t[1])];
      const nm = Array.isArray(m.names) ? m.names : [];
      names = [cleanLabel(nm[0], 16) || '플레이어', myName];
      len = Math.max(TICK_HZ * 2, Math.min(TICK_HZ * 600, Math.floor(Number(m.len)) || 0)) || 0;
      hold = m.w === 1;
      begin();
    } else if (m.y === 'ok' && role === 'host' && started && hold) {
      if (!okTheirs) { okTheirs = true; tellReady(false); }
    } else if (m.y === 'w' && role === 'guest' && started && hold) {
      const ok = Array.isArray(m.ok) ? m.ok : [];
      const theirs = ok[0] === 1;
      if (okMine && ok[1] !== 1) tx({ y: 'ok' });   // my press did not arrive: again
      if (theirs !== okTheirs) { okTheirs = theirs; tellReady(false); }
    } else if (m.y === 'pz' && role === 'host' && started) {
      setPause(1, m.on === 1);
    } else if (m.y === 'pz' && role === 'guest' && started) {
      if (pzGuest !== (m.on === 1)) { pzGuest = m.on === 1; if (!hold) guestClock(!pzGuest); }
      tellPause({ on: m.on === 1 ? 1 : 0, by: m.by === 0 || m.by === 1 ? m.by : -1, left: m.left, ms: m.ms });
    } else if (m.y === 'k' && role === 'guest' && started) {
      if (Array.isArray(m.ok)) okTheirs = m.ok[0] === 1;
      kickOff();
    } else if (m.y === 's' && role === 'guest' && started) {
      if (hold) kickOff();   // the kick-off word was lost: the first picture says the same
      const s = readSnap(m.s);
      const own = Array.isArray(m.o) && Number.isInteger(m.o[0]) && m.o[0] >= 0 ? readBody(m.o.slice(1)) : null;
      if (s && (!last || s.tick >= last.tick)) {
        s.own = own ? { n: m.o[0], ...own } : null;
        const more = s.score[0] + s.score[1] - goals.length;
        if (more > 0) goals = goals.concat(s.goals.slice(-more));
        last = s;
        call(o.onFrame, s, timers.now());
      }
    } else if (m.y === 'in' && role === 'host' && started) {
      // (they may overtake each other: an older one says nothing new)
      const n = Number.isInteger(m.n) && m.n > 0 ? m.n : had + 1;
      if (n > had) { had = n; remote = readInput(m.i); }
    } else if (m.y === 'end' && role === 'guest' && started) {
      // full time comes after its last picture ('over') and never before the clock has run out. Anything else is a
      // match that was broken off
      guestClock(false);
      const whole = Math.max((len * 1000) / TICK_HZ, (Number(o.seconds) || MATCH_SECONDS) * 1000);   // the host only says `len`
      if (!last || last.phase !== 'over' || playMs + END_EARLY_MS < whole) { finish('lost', true); return; }
      // the last picture has said the score and the winner already; the end adds the whole list of goals and who did what
      goals = readGoals(m.g) || goals;
      finish('full', false, readStats(m.st, last.score));
    } else if (m.y === 'mic') {
      // the other side says whether its microphone is on (shown on my screen; the sound itself comes on the line)
      call(o.onMic, m.on === 1 || m.on === true);
    } else if (m.y === 'bye') {
      finish('left');
    }
  };
  link.onclose = () => finish('lost');

  dog = timers.setInterval(() => { if (!over && timers.now() - heard > LOST_MS) finish('lost'); }, 1000);
  startT = timers.setTimeout(() => { if (!started) finish('nostart'); }, 12000);
  // the guest says who it is until the host starts the match (the host's page may still be opening its screen)
  if (role === 'guest') {
    const hi = () => tx({ y: 'hi', v: LIVE_VERSION, name: myName, team: myTeam, b: bet, t: Number.isInteger(o.plan) ? o.plan : -1 });
    hi();
    hiT = timers.setInterval(() => { if (!started && !over) hi(); }, 500);
  }

  return {
    role, me,
    setInput(i) {
      const next = readInput(i);
      const press = Object.keys(next).some((k) => k !== 'mx' && k !== 'my' && next[k] !== input[k]);
      const turned = Math.abs(next.mx - input.mx) + Math.abs(next.my - input.my) > 0.05;
      input = next;
      if (role !== 'guest' || !started || over) return;
      // a press goes at once; so does a new direction, but not more often than BEAT (a stick moves all the time): then with the next beat
      if (press) { again = AGAIN; say(); } else if (turned) { if (timers.now() - sentIn >= BEAT) say(); else dirty = true; }
    },
    pump() { if (role === 'host' && started && !over) hostTick(); },
    /** I pressed 확인 (wait: true): the match kicks off once the other side has too. Before the start it is kept. */
    ready() {
      if (over || okMine) return;
      okMine = true;
      if (!started || !hold) return;
      if (role === 'guest') tx({ y: 'ok' });
      tellReady(false);
    },
    get waiting() { return hold; },
    /** Stops the match for both (on) or lets it go on (off: only the side that stopped it). The answer comes as onPause. */
    pause(on) {
      if (over || !started) return;
      if (role === 'host') setPause(0, !!on); else tx({ y: 'pz', on: on ? 1 : 0 });
    },
    get paused() { return role === 'host' ? !!pz : pzGuest; },
    /** Tells the other side that my microphone is on or off. */
    mic(on) { if (!over) tx({ y: 'mic', on: on ? 1 : 0 }); },
    leave() { if (over) return; tx({ y: 'bye' }); finish('quit'); },
    destroy() { if (over) return; tx({ y: 'bye' }); o.onEnd = null; finish('quit'); },
    get over() { return over; },
  };
}

/* ------------------------------------------------------------------ a match against the computer */

/**
 * 연습: the same match in one browser, the away side played by the computer (live-sim's own player). Nothing
 * travels anywhere. o = { team, name, rival (the computer's team), rivalName, plan?, level? (live-tactics.js LEVELS), seed?,
 * seconds?, timers?, onStart, onFrame, onEnd }: the same calls as createSession's host (onEnd reason 'full' | 'quit').
 * patient: true - it waits for the 확인 as long as it takes: nobody else waits here (한 판). A stadium match played by hand adds decide, extra, edge, bench and from (live-sim createMatch).
 */
export function createPractice(o = {}) {
  const timers = o.timers || realTimers();
  const teams = [liveTeam(o.team), liveTeam(o.rival)];
  const names = [cleanLabel(o.name, 16) || '플레이어', cleanLabel(o.rivalName, 16) || '컴퓨터'];
  const call = (fn, ...args) => { if (typeof fn === 'function') { try { fn(...args); } catch (err) { console.error('[live-net] practice', err); } } };
  const seed = Number.isFinite(Number(o.seed)) ? Number(o.seed) : Math.floor(Math.random() * 2 ** 31);
  const st = createMatch({ home: teams[0], away: teams[1], seed, ai: [false, true], kick: kickSide(o.kick), seconds: o.seconds, plans: [o.plan], level: o.level, decide: o.decide === true, extra: o.extra, edge: o.edge, bench: o.bench, from: o.from });
  const clock = new Ticker();
  let input = readInput(null);
  let over = false, loop = 0, startT = 0, last = null;
  // wait: true - the match stands still until the player has pressed 확인 (OK_WAIT_MS at the longest, but for patient), as in a session
  let hold = o.wait === true, okMine = false, holdAt = 0;
  let pz = false;   // 일시정지: as long as the player wants
  let rest = 0, restAt = 0;   // ms it still waits for a story of the picture (view/show.js), at the longest

  function finish(reason) {
    if (over) return;
    over = true;
    if (loop) timers.clearInterval(loop);
    if (startT) timers.clearTimeout(startT);
    call(o.onEnd, { started: true, reason, me: 0, teams, names, score: st.score.slice(), goals: last ? last.goals : [], win: st.win, pk: last && last.pk ? last.pk.sc.slice() : null, stats: statsOf(st), void: false });
  }
  function tick() {
    const now = timers.now();
    if (pz) { clock.reset(now); restAt = now; return; }
    if (rest > 0) { rest -= Math.max(0, now - restAt); restAt = now; clock.reset(now); return; }
    if (hold) {
      if (!okMine && (o.patient === true || now - holdAt < OK_WAIT_MS)) return;
      hold = false; clock.reset(now);
      call(o.onReady, { mine: okMine, theirs: true, go: true });
    }
    let n = clock.due(now);
    if (!n) return;
    for (; n > 0 && st.phase !== 'over'; n--) step(st, [input, null]);
    last = frameOf(st);
    call(o.onFrame, last, clock.at);
    if (st.phase === 'over') finish('full');
  }
  // the caller gets its handle first, then the match begins
  startT = timers.setTimeout(() => {
    startT = 0;
    if (over) return;
    call(o.onStart, { teams, names, me: 0, seconds: st.len / TICK_HZ });
    holdAt = timers.now();
    clock.reset(holdAt);
    if (hold) call(o.onReady, { mine: okMine, theirs: true, go: false });
    loop = timers.setInterval(tick, Math.round(500 / TICK_HZ));
  }, 0);

  return {
    role: 'host', me: 0,
    setInput(i) { input = readInput(i); },
    pump() { if (loop && !over) tick(); },
    ready() { okMine = true; },
    get waiting() { return hold; },
    /** Another 난이도 (live-tactics.js LEVELS), as long as the match waits for the 확인. Returns whether it was taken. */
    level(id) { const k = LEVELS.findIndex((l) => l.id === id); if (!hold || okMine || k < 0) return false; st.lv = k; return true; },
    pause(on) {
      if (over || hold || st.phase === 'over' || pz === !!on) return;
      pz = !!on;
      call(o.onPause, { on: pz, by: 0, mine: true, left: Infinity, ms: 0 });
    },
    get paused() { return pz; },
    /** The match waits for a story of the picture, `ms` at the longest whatever becomes of it; 0: it goes on. No step is made meanwhile: it stays the same match. */
    hold(ms) { if (over || hold || st.phase !== 'play') { rest = 0; return false; } rest = Math.max(0, Math.min(HOLD_MOST_MS, Number(ms) || 0)); restAt = timers.now(); if (!rest) clock.reset(restAt); return true; },
    get held() { return rest > 0; },
    leave() { finish('quit'); },
    destroy() { o.onEnd = null; finish('quit'); },
    get over() { return over; },
  };
}
