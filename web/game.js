import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---------------------------------------------------------------- save
const SAVE_KEY = 'bb-save-v1';
const DEF = { coins: 0, souls: 0, diyas: 5, diyaTs: Date.now(), stars: {}, seenStory: false, unlocked: 1, sword: false, seenGuide: false, tips: {},
  settings: { sfx: 80, mus: 60, cam: 100, gfx: 'high', bat: false, vib: true } };
let save = structuredClone(DEF);
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) save = { ...DEF, ...s, settings: { ...DEF.settings, ...(s.settings || {}) } }; } catch (e) {}
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
const MAX_DIYA = 5, DIYA_MS = 20 * 60 * 1000;
function regenDiyas() {
  if (save.diyas >= MAX_DIYA) { save.diyaTs = Date.now(); return; }
  const gained = Math.floor((Date.now() - save.diyaTs) / DIYA_MS);
  if (gained > 0) { save.diyas = Math.min(MAX_DIYA, save.diyas + gained); save.diyaTs += gained * DIYA_MS; persist(); }
}

// ---------------------------------------------------------------- dom helpers
const $ = (id) => document.getElementById(id);
const screens = ['splash', 'story', 'home', 'map', 'hero', 'settings', 'guide'];
let current = 'splash';
function show(id) {
  screens.forEach((s) => $(s).classList.toggle('on', s === id));
  current = id; if (id !== 'game') stopHallMusic();
  $('hud').classList.toggle('on', id === 'game');
  canvas.style.display = (id === 'game' || id === 'hero') ? 'block' : 'none';
  if (id === 'home') renderHome();
  if (id === 'map') renderMap();
  if (id === 'hero') enterHero();
  if (id === 'settings') renderSettings();
  setVolumes();
}
const openModal = (id) => $(id).classList.add('on');
const closeModal = (id) => $(id).classList.remove('on');
let toastT;
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
const fmt = (s) => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
const vib = (p) => { if (save.settings.vib && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

// ---------------------------------------------------------------- audio: real recorded sounds (sfx/*.mp3), synth fallback
let ac = null, master, amb;
const SND = {}, RAW = {};
const SOUND_FILES = ['ambience', 'drip', 'whisper', 'door', 'chains', 'step', 'chalk', 'chest', 'heart', 'snuff', 'hum', 'voice_1', 'voice_2', 'voice_3', 'voice_4', 'voice_5', 'hall_1', 'hall_2', 'hall_3', 'hall_4', 'hall_5', 'neigh', 'trumpet', 'throw', 'arrows', 'arrowhit', 'click', 'gate'];
SOUND_FILES.forEach((n) => fetch(`sfx/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (b) { RAW[n] = b; if (ac) decode(n); } }).catch(() => {}));
function decode(n) { if (!RAW[n] || SND[n]) return; const b = RAW[n]; RAW[n] = null; ac.decodeAudioData(b).then((buf) => { SND[n] = buf; if (n === 'ambience' || n === 'drip') startLoops(); }).catch(() => {}); }
function audio() {
  if (ac) return ac;
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
  master = ac.createGain(); master.connect(ac.destination);
  amb = ac.createGain(); amb.gain.value = 0; amb.connect(ac.destination);
  Object.keys(RAW).forEach(decode);
  setVolumes();
  return ac;
}
let loops = {};
function startLoops() {
  if (!ac) return;
  [['ambience', 0.9], ['drip', 0.35]].forEach(([n, v]) => {
    if (!SND[n] || loops[n]) return;
    const src = ac.createBufferSource(); src.buffer = SND[n]; src.loop = true; const g = ac.createGain(); g.gain.value = v; src.connect(g); g.connect(amb); src.start(); loops[n] = { src, g };
  });
}
let hallLoop = null;
function playHallMusic(n) {
  stopHallMusic(); if (!audio() || !SND[n]) return;
  const src = ac.createBufferSource(); src.buffer = SND[n]; src.loop = true; const g = ac.createGain(); g.gain.value = 0; src.connect(g); g.connect(master); src.start();
  g.gain.setTargetAtTime(0.75, ac.currentTime, 1.2); hallLoop = { src, g };
}
function stopHallMusic() { if (!hallLoop) return; const h = hallLoop; hallLoop = null; try { h.g.gain.setTargetAtTime(0, ac.currentTime, 0.4); setTimeout(() => h.src.stop(), 1500); } catch (e) {} }
function setVolumes() { if (!ac) return; master.gain.value = save.settings.sfx / 100; amb.gain.setTargetAtTime((save.settings.mus / 100) * 0.9, ac.currentTime, 0.5); if (loops.drip) loops.drip.g.gain.value = current === 'game' ? 0.35 : 0.08; }
function play(n, vol = 1, pan = 0, rate = 1) {
  if (!audio() || !SND[n]) return false;
  const s = ac.createBufferSource(); s.buffer = SND[n]; s.playbackRate.value = rate; const g = ac.createGain(); g.gain.value = vol;
  let node = g; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
  s.connect(g); node.connect(master); s.start(); return true;
}
function noiseHit(dur, freq, q, vol, type = 'bandpass') {
  if (!audio()) return; const t = ac.currentTime;
  const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ac.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
function tone(freq, dur, vol, type = 'sine', when = 0) {
  if (!audio()) return; const t = ac.currentTime + when; const o = ac.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const rp = () => Math.random() * 1.6 - 0.8;
const sfx = {
  tap: () => tone(520, 0.08, 0.06, 'triangle'),
  step: () => play('step', 0.55, 0, 0.92 + Math.random() * 0.16) || noiseHit(0.09, 280, 1.2, 0.3, 'lowpass'),
  chalk: () => play('chalk', 0.9) || noiseHit(0.32, 3200, 2, 0.25),
  chest: () => play('chest', 1) || [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.9, 0.12, 'triangle', 0.35 + i * 0.12)),
  heart: () => play('heart', 0.9) || tone(58, 0.18, 0.5),
  snuff: () => play('snuff', 1) || noiseHit(0.8, 900, 0.7, 0.4),
  creepy: () => { const n = ['whisper', 'door', 'chains', 'whisper'][Math.floor(Math.random() * 4)]; play(n, n === 'whisper' ? 0.55 : 0.45, rp(), 0.9 + Math.random() * 0.2); },
  hum: () => play('hum', 0.35, rp()),
};
document.addEventListener('pointerdown', () => { audio(); if (ac && ac.state === 'suspended') ac.resume(); }, { passive: true });

// ---------------------------------------------------------------- renderer
const canvas = $('gl');
let renderer;
function makeRenderer() {
  const high = save.settings.gfx === 'high';
  if (renderer) renderer.dispose();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: high, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
}
makeRenderer();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 90); const camLook = new THREE.Vector3();
addEventListener('resize', () => { renderer.setSize(window.innerWidth, window.innerHeight, false); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); heroCam.aspect = camera.aspect; heroCam.updateProjectionMatrix(); });

// ---------------------------------------------------------------- loading
const manager = new THREE.LoadingManager();
const texL = new THREE.TextureLoader(manager);
const gltfL = new GLTFLoader(manager);
manager.onProgress = (url, done, total) => { $('loadbar').style.width = `${Math.round((done / total) * 100)}%`; };
const T = {};
function tex(name, file, srgb = true, rep = 1) {
  T[name] = texL.load(file, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 4; });
  if (srgb) T[name].colorSpace = THREE.SRGBColorSpace;
}
['wall', 'floor', 'ceil'].forEach((n) => { tex(n + 'B', `tex/${n}_base.jpg`); tex(n + 'N', `tex/${n}_normal.jpg`, false); tex(n + 'R', `tex/${n}_rough.jpg`, false); });
tex('relief', 'tex/relief_base.jpg');
tex('lanB', 'tex/lantern_base.jpg'); tex('lanN', 'tex/lantern_normal.jpg', false); tex('lanR', 'tex/lantern_rough.jpg', false); tex('lanM', 'tex/lantern_metal.jpg', false);
tex('chalk', 'tex/chalk.jpg'); tex('stMarble', 'tex/st_marble.jpg'); tex('stGrain', 'tex/st_grain.jpg');
['_moss', '_snow', '_sand', '_hell'].forEach((s) => ['wall', 'floor', 'ceil'].forEach((n) => tex(n + 'B' + s, `tex/${n}_base${s}.jpg`)));
tex('floorE_hell', 'tex/floor_emis_hell.jpg'); tex('wallE_hell', 'tex/wall_emis_hell.jpg');
const PROPS = {};
['statue', 'elephant', 'horse', 'goddess', 'odin', 'evil', 'statue_lod', 'elephant_lod', 'horse_lod', 'goddess_lod', 'odin_lod', 'evil_lod', 'gates', 'boulder', 'arrow', 'sword', 'pebbles'].forEach((k) => gltfL.load(`models/props/${k}.glb`, (g) => {
  const root = g.scene; root.traverse((o) => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { m.transparent = false; m.alphaTest = 0; m.opacity = 1; m.depthWrite = true; m.side = THREE.FrontSide; }); } });
  if (k === 'arrow') {   // point the arrow along +z so lookAt() aims it
    const bb = new THREE.Box3().setFromObject(root), sz = bb.getSize(new THREE.Vector3()); const w = new THREE.Group();
    if (sz.y >= sz.x && sz.y >= sz.z) root.rotation.x = Math.PI / 2; else if (sz.x >= sz.z) root.rotation.y = -Math.PI / 2;
    root.scale.setScalar(0.8); w.add(root); PROPS[k] = w; return;
  }
  PROPS[k] = root;
}, undefined, () => {}));
['story_01', 'story_02', 'story_03', 'story_04', 'story_05', 'bg_home', 'bg_map_ch1', 'demon_hadda'].forEach((n) => texL.load(`img/${n}.jpg`)); // warm the cache
let veer, veerAnims = [], lanternModel, chalkModel, LEVELS;
gltfL.load('models/veer.glb', (g) => { veer = g.scene; veerAnims = g.animations; });
gltfL.load('models/lantern.glb', (g) => { lanternModel = g.scene; });
gltfL.load('models/chalk.glb', (g) => { chalkModel = g.scene; });
manager.itemStart('levels');
fetch('levels.json').then((r) => r.json()).then((j) => { LEVELS = j; manager.itemEnd('levels'); }).catch(() => { manager.itemError('levels'); manager.itemEnd('levels'); });
manager.onLoad = () => {
  setupCharacter();
  $('loadtxt').textContent = 'Tap to begin';
  $('splash').addEventListener('pointerup', () => { audio(); if (!save.seenStory) startStory(); else show('home'); }, { once: true });
};
manager.onError = (u) => { $('loadtxt').textContent = 'Could not load ' + u; };

// ---------------------------------------------------------------- story
const STORY = [
  'Under the ruins of Kaalgarh lies the Bhool Bhulaiya, a labyrinth that feeds on memories.',
  'Once every hundred years it opens. Whoever enters forgets the way out, then forgets who they were.',
  'Last night it opened. Kabir followed a voice calling his name.',
  'He left chalk marks to find his way back. But the labyrinth learned to copy them.',
  'Take the lantern. Trust only your own marks. Bring Kabir home.',
];
let storyI = 0, storyFrom = 'first';
function startStory(from = 'first') { storyFrom = from; storyI = 0; show('story'); paintStory(); }
function paintStory() {
  const img = $('storyImg'); img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
  img.style.backgroundImage = `url(img/story_0${storyI + 1}.jpg)`;
  $('storyText').textContent = STORY[storyI];
  $('storyDots').innerHTML = STORY.map((_, i) => `<i class="${i === storyI ? 'on' : ''}"></i>`).join('');
}
function endStory() { save.seenStory = true; persist(); if (storyFrom === 'first') show('home'); else show('settings'); }
$('story').addEventListener('pointerup', (e) => { if (e.target.closest('#skip')) return; sfx.tap(); storyI++; if (storyI >= STORY.length) endStory(); else paintStory(); });
$('skip').addEventListener('pointerup', (e) => { e.stopPropagation(); endStory(); });

// ---------------------------------------------------------------- home / map / hero / settings
function wallet() {
  regenDiyas();
  const next = save.diyas < MAX_DIYA ? `<small>+1 in ${fmt((DIYA_MS - (Date.now() - save.diyaTs)) / 1000)}</small>` : '';
  const souls = save.souls > 0 ? `<button class="chip" data-k="soul"><svg class="icon"><use href="#i-soul"/></svg>${save.souls}</button>` : '';
  return `<button class="chip" data-k="coin"><svg class="icon"><use href="#i-coin"/></svg>${save.coins}</button>${souls}`;
}
let humIv; function renderHome() {
  clearInterval(humIv); humIv = setInterval(() => { if (current === 'home') sfx.hum(); }, 26000); setTimeout(() => current === 'home' && sfx.hum(), 2500);
  $('wallet').innerHTML = wallet();
  const lv = Math.min(5, save.unlocked || 1);
  $('contSub').textContent = `Chapter 1 · Level ${lv} · ${LEVEL_META[lv - 1].name}`;
  $('homeFoot').textContent = save.stars[5] ? 'Chapter 1 escaped · Chapter 2 is coming' : `Kabir has been gone ${lv} night${lv > 1 ? 's' : ''}`;
}
const STAR = (on, size) => `<svg viewBox="0 0 24 24" style="fill:${on ? '#ff9a3c' : '#4a3c33'}${size ? `;width:${size};height:${size}` : ''}"><use href="#i-star"/></svg>`;
const NODE_POS = [[12, 66], [28, 61], [44, 67], [60, 61], [76, 66]];
function renderMap() {
  let h = '', total = 0; const un = save.unlocked || 1;
  NODE_POS.forEach(([x, y], i) => {
    const lvl = i + 1, s = save.stars[lvl] || 0; total += s;
    if (lvl <= un) h += `<div class="node" style="left:${x}%;top:${y}%"><button class="stone ${s ? 'done' : 'open'}" data-l="${lvl}" aria-label="Level ${lvl}">${lvl}</button>${s ? `<div class="stars">${[0, 1, 2].map((k) => STAR(k < s)).join('')}</div>` : `<span style="color:var(--torch);font-weight:800;font-size:calc(var(--u)*2.9)">You are here</span>`}</div>`;
    else h += `<div class="node" style="left:${x}%;top:${y}%"><button class="stone lock" data-l="${lvl}" aria-label="Level ${lvl} locked"><svg class="icon"><use href="#i-lock"/></svg></button></div>`;
  });
  $('nodes').innerHTML = h;
  $('starTotal').textContent = `${total} / 15`;
  const lv = Math.min(5, un), Lv = LEVELS.levels[lv - 1];
  $('infoMarks').textContent = `${Lv.marks} marks`; $('infoOil').textContent = `${fmt(oilFor(lv))} lamp`;
}
$('nodes').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; sfx.tap();
  const l = +b.dataset.l;
  if (l <= (save.unlocked || 1)) openCard(l); else toast(`Escape level ${l - 1} first`);
});
$('enter').onclick = () => { sfx.tap(); openCard(Math.min(5, save.unlocked || 1)); };
$('continue').onclick = () => { sfx.tap(); openCard(Math.min(5, save.unlocked || 1)); };
$('toMap').onclick = () => { sfx.tap(); show('map'); };
$('toHero').onclick = () => { sfx.tap(); show('hero'); };
$('toGuide').onclick = () => { sfx.tap(); openGuide(() => show('home')); };
$('toSettings').onclick = () => { sfx.tap(); show('settings'); };
const CHIP_INFO = {
  coin: 'Coins: from escaping, golden idols and treasure chests. Spend them on hints and extra chalk.',
  diya: 'Diyas are your lives. Retrying after your lamp dies costs one. One relights every 20 minutes.',
  soul: 'Souls: rare. Offer them to the demon Gatekeepers to make powers stronger.',
};
$('wallet').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { sfx.tap(); toast(CHIP_INFO[b.dataset.k], 4200); } });
document.querySelectorAll('.back').forEach((b) => (b.onclick = () => { sfx.tap(); show('home'); }));
let cardLvl = 1;
function openCard(l = 1) {
  cardLvl = l; const Lv = LEVELS.levels[l - 1], mt = LEVEL_META[l - 1];
  $('cardKicker').textContent = `CHAPTER 1 · LEVEL ${l}`; $('cardTitle').textContent = mt.name;
  $('cardMarks').textContent = Lv.marks; $('cardOil').textContent = fmt(oilFor(l));
  $('cardNote').innerHTML = mt.note;
  openModal('mCard');
}
$('cardBack').onclick = () => { sfx.tap(); closeModal('mCard'); };
$('cardGo').onclick = () => {
  sfx.tap(); closeModal('mCard');
  if (!save.seenGuide) { save.seenGuide = true; persist(); openGuide(() => startLevel(cardLvl), 'Start level'); return; }
  startLevel(cardLvl);
};
// ---------------------------------------------------------------- how to play
const GUIDE = [
  ['The story', `<h3>The story</h3><p>Under the ruins of Kaalgarh lies the <b>Bhool Bhulaiya</b>, a labyrinth that feeds on memories. Your brother <b>Kabir</b> followed a voice into it and never came back.</p><p>You go in after him with a lantern and a stick of chalk. Every level is one part of the labyrinth. Escape each one through the <b>grand hall</b> at its end, where a statue guards the gate to the next.</p>`],
  ['Controls', `<h3>Controls</h3><ul><li><b>Walk:</b> drag on the left side of the screen.</li><li><b>Run:</b> drag past the dashed RUN ring.</li><li><b>Look:</b> swipe on the right side, left and right, up and down.</li><li><b>Jump:</b> the big button. Run and jump to clear pits.</li><li><b>Duck:</b> hold it to crouch. Hold it while moving to slide under arrows.</li><li><b>Throw / Cut:</b> throw a stone, or cut a rope when you stand near one.</li><li><b>Chalk:</b> draw an arrow on the nearest wall, or an X on a dead end.</li></ul>`],
  ['Lamp and lives', `<h3>Lamp and lives</h3><p>Your <b>lamp is your clock</b>. It burns down all the time and there is no oil to refill it. When it goes out, you die.</p><p>You have <b>3 lives</b> in every level. A trap or a dead lamp costs one life and sends you back to the start with a fresh lamp. Your chalk marks stay. Watch an ad to earn one more life.</p>`],
  ['The riddle', `<h3>The riddle</h3><p>Each level whispers <b>one riddle</b> when you enter. Its answer is a rule that shows the right way at every crossing, such as a sign in the fire, the stones or the dead.</p><p>Read it carefully: <b>once you take your first step it is gone</b>, and you cannot read it again.</p>`],
  ['Traps', `<h3>Traps</h3><ul><li><b>Rotten planks</b> hide pits. Jump over them.</li><li><b>Arrow walls</b> shoot across the hall again and again. Duck under them.</li><li><b>Pressure plates</b> fire arrows when something touches them. Throw a stone onto one first.</li><li><b>Rope barriers</b> release a rolling boulder. Cut them with the sword from Level 2.</li></ul><p>Early traps are easy to see. Deeper in, they are almost invisible. <b>Throw stones ahead</b> to test the floor.</p>`],
  ['Finds', `<h3>Things to find</h3><ul><li><b>Stones</b> in dead ends, 3 at a time.</li><li><b>Golden idols</b> in dead ends, +25 coins each.</li><li><b>Treasure chests</b> in some halls.</li><li><b>The Sword of Kaal</b> waits in the Level 2 hall.</li></ul>`],
  ['Hints and stars', `<h3>Hints and stars</h3><p>The eye button gives <b>footprints</b> for the next turns, a quick <b>map glimpse</b>, or extra chalk. Pay with coins, or watch an ad.</p><p>Stars depend on how much lamp is left and how many lives you lost. 3 stars also earns a <b>soul</b>.</p>`],
];
let guideDone = null, guideI = 0;
function openGuide(done, backLabel) { guideDone = done; guideI = 0; paintGuide(); show('guide'); }
function paintGuide() {
  $('gTabs').innerHTML = GUIDE.map((g, i) => `<button class="${i === guideI ? 'on' : ''}" data-i="${i}">${g[0]}</button>`).join('');
  $('gPage').innerHTML = GUIDE[guideI][1] + (guideI < GUIDE.length - 1 ? `<button class="btn stone" id="gNext" style="margin-top:8px">Next: ${GUIDE[guideI + 1][0]}</button>` : `<button class="btn primary" id="gNext" style="margin-top:8px">Got it</button>`);
  $('gNext').onclick = () => { sfx.tap(); if (guideI < GUIDE.length - 1) { guideI++; paintGuide(); } else $('guideBack').click(); };
}
$('gTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; sfx.tap(); guideI = +b.dataset.i; paintGuide(); });
$('guideBack').onclick = () => { sfx.tap(); const d = guideDone; guideDone = null; if (d) d(); else show('home'); };
function renderSettings() {
  const st = save.settings;
  $('sSfx').value = st.sfx; $('sMus').value = st.mus; $('sCam').value = st.cam;
  $('sBat').classList.toggle('on', st.bat); $('sVib').classList.toggle('on', st.vib);
  document.querySelectorAll('#sGfx button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.gfx));
}
$('sSfx').oninput = (e) => { save.settings.sfx = +e.target.value; setVolumes(); persist(); };
$('sMus').oninput = (e) => { save.settings.mus = +e.target.value; setVolumes(); persist(); };
$('sCam').oninput = (e) => { save.settings.cam = +e.target.value; persist(); };
$('sBat').onclick = () => { save.settings.bat = !save.settings.bat; persist(); renderSettings(); };
$('sVib').onclick = () => { save.settings.vib = !save.settings.vib; persist(); renderSettings(); vib(30); };
document.querySelectorAll('#sGfx button').forEach((b) => (b.onclick = () => { save.settings.gfx = b.dataset.v; persist(); renderSettings(); makeRenderer(); toast(b.dataset.v === 'low' ? 'Low: fewer lights, lower resolution' : 'High: more torches light up'); }));
$('sStory').onclick = () => startStory('settings');
$('sReset').onclick = () => { const s = save.settings; save = structuredClone(DEF); save.settings = s; save.seenStory = true; persist(); toast('Progress reset'); };


// ---------------------------------------------------------------- chapter 1: five levels
const LEVEL_META = [
  { name: 'The Bone Catacombs', theme: 'catacomb', statue: 'statue', statueName: 'The Weeping Angel', statueH: 14, voice: 'voice_1', sound: null, say: 'Little flame... you walked where so many fell. Rest your eyes upon me, and pass.', line: 'She weeps for everyone who never found the way out.', oilK: 1.5,
    note: 'New traps: <b>rotten plank pits</b> (press Jump to leap over) and <b>arrow walls</b> (hold Duck to pass under).' },
  { name: 'The Drowned Moss Halls', theme: 'moss', statue: 'elephant', statueName: 'Airavata, the Pale Elephant', statueH: 11, voice: 'voice_2', sound: 'trumpet', say: 'I carried the kings of Kaalgarh, and now I carry their bones. Take the blade from my hall. Below, you will need it.', line: 'The king\'s elephant still waits for a rider who drowned.', oilK: 1.7, reward: 'sword',
    note: 'New trap: <b>pressure plates</b> fire arrows. Pick up stones and <b>throw</b> them on a plate to set it off safely. A sword waits in this hall.' },
  { name: 'The Frozen Crypt', theme: 'snow', statue: 'horse', statueName: 'The Frost Steed', statueH: 14, voice: 'voice_3', sound: 'neigh', say: 'The cold took my rider... it will take you too, if you stay.', line: 'It reared up once, and the cold never let it come down.', oilK: 1.6,
    note: 'New trap: <b>rope barriers</b>. Touch one and a boulder comes rolling. <b>Cut</b> the ropes with your sword.' },
  { name: 'The Sand Tomb', theme: 'sand', statue: 'goddess', statueName: 'Mohini, Goddess of Desire', statueH: 16, voice: 'voice_4', sound: null, say: 'So many thieves came for my gold. All of them stayed. You... I will let go. This time.', line: 'Every thief who came for her gold stayed forever.', oilK: 1.55,
    note: 'The traps are harder to see now. <b>Throw stones</b> ahead to test the floor before you step.' },
  { name: 'The Mouth of Naraka', theme: 'hell', statue: 'evil', statueName: 'The Fallen Knight', statueH: 15, gate: 'gates', extra: { name: 'odin', h: 6, x: 10, z: 34 }, voice: 'voice_5', sound: null, say: 'Mortal. You stand at the mouth of Naraka. Go on... the gate is open. What waits beyond it... is not.', line: 'He swore to guard the gate of Naraka. He still does.', oilK: 1.8,
    note: 'The traps here are almost invisible. Trust nothing. Test everything.' },
];
const THEMES = {
  catacomb: { suf: '', fog: 0x0b0706, hemi: [0x9a8070, 0x1a120e, 0.8], torch: 0xffa868, tint: [0xb8a998, 0xa8998a, 0x9a8070], parts: 'dust', hallLight: 0x9fe0c8, fire: ['rgba(255,200,110,1)', 'rgba(255,90,20,0)'] },
  moss: { suf: '_moss', fog: 0x060905, hemi: [0x7f9070, 0x0e140a, 0.8], torch: 0xffb070, tint: [0xc8d0c0, 0xc0c8b8, 0xb0b8a8], parts: 'spores', hallLight: 0x8fffb0, fire: ['rgba(255,200,110,1)', 'rgba(255,90,20,0)'] },
  snow: { suf: '_snow', fog: 0x10161f, hemi: [0xa8bcd8, 0x1a2230, 0.9], torch: 0xffb880, tint: [0xd8e0ea, 0xe0e6ee, 0xc8d0dc], parts: 'snow', hallLight: 0xa8ccff, fire: ['rgba(170,215,255,1)', 'rgba(60,120,255,0)'] },
  sand: { suf: '_sand', fog: 0x120c07, hemi: [0xc8a070, 0x24160a, 0.85], torch: 0xffa868, tint: [0xd0c0a8, 0xd8c8b0, 0xc0b098], parts: 'dust', hallLight: 0xffd090, fire: ['rgba(255,200,110,1)', 'rgba(255,90,20,0)'] },
  hell: { suf: '_hell', fog: 0x120303, hemi: [0x8a3020, 0x0e0303, 0.7], torch: 0xff6a3a, tint: [0xffffff, 0xffffff, 0xffffff], parts: 'embers', hallLight: 0xff3a20, emis: true, fire: ['rgba(255,140,60,1)', 'rgba(255,30,10,0)'] },
};
const meta = () => LEVEL_META[G.lvl - 1];

// ---------------------------------------------------------------- riddles: each level hides one rule for finding the way (shown once, at the start)
const RIDDLES = {
  moonfire: { title: 'The Two Fires', text: 'The sun has led many down here.\nNone of them came back up.\nWhere the ways divide, ask the night.' },
  skullgaze: { title: 'The Watchers', text: 'They died searching, and never stopped.\nTheir eyes still hold the way.\nLook where the dead are looking.' },
  weeping: { title: 'The Frozen Tears', text: 'Even ice remembers how to cry.\nIt weeps only for the road that leads home.\nDry eyes lie.' },
  brokenarch: { title: 'The Broken Ones', text: 'Stone that cracked has seen a death.\nIt will gladly show you another.\nWalk only where the stone is whole.' },
  liar: { title: 'The Copied Hand', text: 'Someone marked these halls before you.\nEvery mark they left is a lie.\nGo where the hand never pointed.' },
};
function showRiddle(onClose) {
  const r = RIDDLES[L.rule];
  $('rdTitle').textContent = r.title; $('rdText').textContent = r.text;
  $('rdGo').onclick = () => { sfx.tap(); closeModal('mRiddle'); if (onClose) onClose(); };
  openModal('mRiddle');
}

// ---------------------------------------------------------------- materials (one set per theme)
const MCACHE = {}; let M;
function mats(theme) {
  if (MCACHE[theme]) return (M = MCACHE[theme]);
  const th = THEMES[theme], s = th.suf;
  const rep = (t, x, y) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
  const base = (p) => T[p + 'B' + s] || T[p + 'B'];
  const m = {
    wall: new THREE.MeshStandardMaterial({ map: rep(base('wall'), 3.75, 3.25), normalMap: rep(T.wallN, 3.75, 3.25), roughnessMap: rep(T.wallR, 3.75, 3.25), color: th.tint[0] }),
    arch: new THREE.MeshStandardMaterial({ map: rep(base('wall'), 0.35, 0.35), normalMap: rep(T.wallN, 0.35, 0.35), color: th.tint[0] }),
    pillar: new THREE.MeshStandardMaterial({ map: rep(T.relief, 1, 1.4), roughness: 0.85, color: theme === 'hell' ? 0x5a3a34 : theme === 'snow' ? 0xc8d4e4 : theme === 'moss' ? 0x8a9a80 : 0x9c8e82 }),
    floor: new THREE.MeshStandardMaterial({ map: base('floor').clone(), normalMap: T.floorN.clone(), roughnessMap: T.floorR.clone(), color: th.tint[1] }),
    ceil: new THREE.MeshStandardMaterial({ map: base('ceil').clone(), normalMap: T.ceilN.clone(), roughness: 0.95, color: th.tint[2] }),
    statue: new THREE.MeshStandardMaterial({ map: rep(T.ceilB, 1, 1), normalMap: rep(T.wallN, 2, 2), normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.75, color: theme === 'snow' ? 0xc8dcff : theme === 'hell' ? 0x5a4440 : theme === 'sand' ? 0xe0c8a0 : 0xb8b0a4 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x1a1512, metalness: 0.8, roughness: 0.45 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xc9bb9c, roughness: 0.7 }),
    socket: new THREE.MeshBasicMaterial({ color: 0x050303 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4a2d1a, roughness: 0.8 }),
    plank: new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 0.9 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc98a3a, metalness: 0.9, roughness: 0.35, emissive: 0x3a2008 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 1 }),
    hole: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    ice: new THREE.MeshStandardMaterial({ color: 0xbfe0ff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.8, emissive: 0x203850 }),
  };
  [m.floor.map, m.floor.normalMap, m.floor.roughnessMap, m.ceil.map, m.ceil.normalMap].forEach((t) => { t.needsUpdate = true; });
  if (th.emis) {
    m.floor.emissiveMap = T.floorE_hell.clone(); m.floor.emissiveMap.needsUpdate = true; m.floor.emissive = new THREE.Color(0xff5020); m.floor.emissiveIntensity = 1.4;
    m.wall.emissiveMap = rep(T.wallE_hell, 3.75, 3.25); m.wall.emissive = new THREE.Color(0xff4010); m.wall.emissiveIntensity = 0.9;
    m.statue.emissiveMap = rep(T.floorE_hell, 1, 1); m.statue.emissive = new THREE.Color(0xff3010); m.statue.emissiveIntensity = 1.2;
  }
  return (M = MCACHE[theme] = m);
}

function glowTexture(inner = 'rgba(255,190,90,1)', outer = 'rgba(255,120,30,0)') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.6)')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function chalkTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(245,240,228,0.95)'; g.lineCap = 'round'; g.lineJoin = 'round';
  const rough = (pts, w) => { for (let k = 0; k < 3; k++) { g.lineWidth = w - k * 4; g.globalAlpha = 0.55 + k * 0.15; g.beginPath(); pts.forEach(([x, y], i) => { const jx = x + (Math.random() - 0.5) * 6, jy = y + (Math.random() - 0.5) * 6; i ? g.lineTo(jx, jy) : g.moveTo(jx, jy); }); g.stroke(); } };
  if (kind === 'arrow') { rough([[30, 128], [220, 128]], 20); rough([[160, 70], [222, 128], [160, 186]], 20); }
  else { rough([[50, 50], [206, 206]], 22); rough([[206, 50], [50, 206]], 22); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- character
let hand = {}, bones = {}, lantern, chalkStick, lanternLight;
function setupCharacter() {
  veer.traverse((o) => {
    if (o.isMesh) { o.frustumCulled = false; if (o.material) { o.material.envMapIntensity = 0.4; } }
    if (o.isBone) bones[o.name] = o;
  });
  hand.L = bones.CC_Base_L_Hand; hand.R = bones.CC_Base_R_Hand;
  // lantern: real model + warm light, follows the left hand in world space
  lantern = new THREE.Group();
  const lm = lanternModel.clone(true);
  const box = new THREE.Box3().setFromObject(lm); const size = box.getSize(new THREE.Vector3());
  const s = 0.34 / size.y; lm.scale.setScalar(s); const c = box.getCenter(new THREE.Vector3()); lm.position.set(-c.x * s, -box.max.y * s, -c.z * s);
  lm.traverse((o) => { if (o.isMesh) { const glass = /glass/i.test(o.material.name);
    o.material = glass ? new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffa040, emissiveIntensity: 2.2, transparent: true, opacity: 0.85 })
      : new THREE.MeshStandardMaterial({ map: T.lanB, normalMap: T.lanN, roughnessMap: T.lanR, metalnessMap: T.lanM, metalness: 1 }); } });
  lantern.add(lm);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.setScalar(0.9); glow.position.y = -0.17; lantern.add(glow);
  lanternLight = new THREE.PointLight(0xffb070, 14, 20, 1.4); lanternLight.position.y = -0.15; lantern.add(lanternLight);
  chalkStick = chalkModel.clone(true);
  const cb = new THREE.Box3().setFromObject(chalkStick); const cs = 0.09 / Math.max(...cb.getSize(new THREE.Vector3()).toArray());
  chalkStick.scale.setScalar(cs); chalkStick.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ map: T.chalk, color: 0xf4efe4, roughness: 0.9 }); });
}
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const AX = { R: new THREE.Vector3(1, 0, 0), U: new THREE.Vector3(0, 1, 0), F: new THREE.Vector3(0, 0, 1) };
let mixer, actIdle, actWalk; const A = {};
function setupAnim() {
  mixer = new THREE.AnimationMixer(veer);
  ['Idle', 'Walk', 'Crouch', 'CrouchWalk', 'Jump', 'Throw'].forEach((n) => { const c = veerAnims.find((c) => c.name === n); if (c) { A[n] = mixer.clipAction(c); A[n].play(); A[n].setEffectiveWeight(0); } });
  actIdle = A.Idle; actWalk = A.Walk; A.Idle.setEffectiveWeight(1);
  if (A.Throw) A.Throw.paused = true;
}
// speed, duck 0..1, air 0..1, throwK 0..1 (or -1)
function pose(dt, speed, duck = 0, air = 0, throwK = -1) {
  if (!mixer) setupAnim();
  const mv = Math.min(1, speed / 2.2), st = 1 - duck;
  const w = { Idle: (1 - mv) * st, Walk: mv * st, Crouch: (1 - mv) * duck, CrouchWalk: mv * duck, Jump: 0, Throw: 0 };
  if (air > 0) { for (const k in w) w[k] *= 1 - air; w.Jump = air; }
  if (throwK >= 0 && A.Throw) { const tw = Math.min(1, Math.min(throwK, 1 - throwK) * 7); for (const k in w) w[k] *= 1 - tw; w.Throw = tw; A.Throw.time = throwK * A.Throw.getClip().duration; }
  for (const k in w) if (A[k]) A[k].setEffectiveWeight(w[k]);
  A.Walk.timeScale = Math.max(0.6, speed / 2.8); if (A.CrouchWalk) A.CrouchWalk.timeScale = Math.max(0.6, speed / 1.6);
  mixer.update(dt);
  veer.updateMatrixWorld(true);
  if (hand.L) { hand.L.getWorldPosition(_v2); lantern.position.copy(_v2).add(_v.set(0, -0.02, 0)); lantern.rotation.set(0, veer.rotation.y, 0); }
  if (hand.R) { hand.R.getWorldPosition(_v2); chalkStick.position.copy(_v2); chalkStick.rotation.set(0.4, veer.rotation.y, 0.9); }
}

// ---------------------------------------------------------------- statue stone: seamless texture painted in the shader + baked crevice shadows
const STATUE_LOOK = {
  marble: { tex: 'stMarble', scale: 1.6, tint: [1, 1, 1], cav: [0.22, 0.22, 0.26], cavK: 0.8, metal: 0, rough: 0.32, glow: [0, 0, 0] },
  frost: { tex: 'stGrain', scale: 3, tint: [0.78, 0.88, 1.05], cav: [0.16, 0.28, 0.5], cavK: 1.1, metal: 0.15, rough: 0.25, glow: [0.02, 0.06, 0.14] },
  gold: { tex: 'stGrain', scale: 3, tint: [1.15, 0.82, 0.38], cav: [0.18, 0.4, 0.32], cavK: 1.6, metal: 0.85, rough: 0.32, glow: [0, 0, 0] },
  bronze: { tex: 'stGrain', scale: 3, tint: [0.7, 0.47, 0.25], cav: [0.07, 0.19, 0.15], cavK: 1.3, metal: 0.8, rough: 0.4, glow: [0, 0, 0] },
  iron: { tex: 'stGrain', scale: 3, tint: [0.26, 0.24, 0.25], cav: [0.4, 0.05, 0.03], cavK: 1.1, metal: 0.7, rough: 0.42, glow: [0.45, 0.05, 0.01] },
};
const STATUE_KIND = { statue: 'marble', horse: 'frost', goddess: 'gold', odin: 'bronze', evil: 'iron' };
let statueEnv = null;
function statueEnvMap() {
  if (statueEnv) return statueEnv;
  const es = new THREE.Scene(); const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: 0x1a1210, side: THREE.BackSide })); es.add(sky);
  [[0xffb070, 4, 3, 2], [0xff8040, -4, 2, -3], [0xc8d8ff, 0, 6, 0]].forEach(([c, x, y, z]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ color: c })); b.position.set(x, y, z); es.add(b); });
  const pm = new THREE.PMREMGenerator(renderer); statueEnv = pm.fromScene(es, 0.04).texture; pm.dispose(); return statueEnv;
}
function statueMaterial(kind) {
  const L2 = STATUE_LOOK[kind];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: L2.metal, roughness: L2.rough, envMap: statueEnvMap(), envMapIntensity: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tTex = { value: T[L2.tex] }; sh.uniforms.tScale = { value: L2.scale }; sh.uniforms.tTint = { value: new THREE.Vector3(...L2.tint) };
    sh.uniforms.tCav = { value: new THREE.Vector3(...L2.cav) }; sh.uniforms.tCavK = { value: L2.cavK }; sh.uniforms.tGlow = { value: new THREE.Vector3(...L2.glow) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjPos; varying vec3 vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjPos; varying vec3 vObjN; uniform sampler2D tTex; uniform float tScale; uniform vec3 tTint; uniform vec3 tCav; uniform float tCavK; uniform vec3 tGlow;')
      .replace('#include <map_fragment>', `vec3 bw = pow(abs(normalize(vObjN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 tx = texture2D(tTex, vObjPos.yz * tScale).rgb * bw.x + texture2D(tTex, vObjPos.xz * tScale).rgb * bw.y + texture2D(tTex, vObjPos.xy * tScale).rgb * bw.z;
        diffuseColor.rgb *= tx * tTint;`)
      .replace('#include <color_fragment>', `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        float aoV = vColor.r; float cavV = clamp((1.0 - aoV) * tCavK, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, tCav, cavV) * mix(1.0, aoV, 0.8);
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        totalEmissiveRadiance += tGlow * clamp((1.0 - vColor.r) * 2.2 - 0.5, 0.0, 1.0);
        #endif`);
  };
  return m;
}
function dressStatue(root, name) {
  const kind = STATUE_KIND[name];
  if (kind) { const m = statueMaterial(kind); root.traverse((o) => { if (o.isMesh) o.material = m; }); }
  else root.traverse((o) => { if (o.isMesh && o.geometry.attributes.color) { o.material = o.material.clone(); o.material.vertexColors = true; } });
}

// ---------------------------------------------------------------- hero screen
const heroScene = new THREE.Scene(); heroScene.background = new THREE.Color(0x150f0c);
const heroCam = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 30);
function enterHero() {
  heroScene.add(veer, lantern, chalkStick);
  if (!heroScene.userData.lit) {
    heroScene.add(new THREE.HemisphereLight(0x5a3a28, 0x0a0606, 0.6));
    const rim = new THREE.DirectionalLight(0xff8a3c, 1.4); rim.position.set(-2, 3, -3); heroScene.add(rim);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.12, 40), new THREE.MeshStandardMaterial({ color: 0x241b16, roughness: 0.8 })); ped.position.y = -0.06; heroScene.add(ped);
    heroScene.userData.lit = true;
  }
  veer.position.set(0, 0, 0);
  heroCam.position.set(1.5, 1.2, 5.6); heroCam.lookAt(1.5, 1.0, 0);   // character sits in the left part of the screen
  veer.position.x = 0; heroCam.position.x = 1.25; heroCam.lookAt(1.25, 1.0, 0);
}


// ---------------------------------------------------------------- level build
const C = 7.5, WH = 6.5, WT = 0.6, PIL = 1.3, FREE = C - WT;
let braziers = [], scene, L, n, aabbs, cellBoxes, torches = [], torchLights = [], marks = [], chest, chestLid, chestGlow, footprints = [], exitPos;
let traps = [], pickups = [], flying = [], boulders = [], drips = [], chains = [], mists = [], particles = null, addBox;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; const BITS = [1, 2, 4, 8];
const cpos = (c) => new THREE.Vector3((c % n) * C, 0, Math.floor(c / n) * C);
const open = (c, d) => (L.cells[c] & BITS[d]) !== 0;
const dirVec = (d) => new THREE.Vector3(DIRS[d][0], 0, DIRS[d][1]);
function archGeometry() {
  const hw = C / 2; const s = new THREE.Shape(); s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, WH); s.lineTo(-hw, WH); s.lineTo(-hw, 0);
  const h = new THREE.Path(); const r = hw - PIL / 2 - 0.35, spring = WH * 0.5, ry = WH - 0.55 - spring, k = 9;
  h.moveTo(-r, 0); h.lineTo(-r, spring);
  for (let i = 1; i <= 64; i++) { const a = Math.PI - (Math.PI * i) / 64; const scal = 0.18 * Math.abs(Math.sin((a * k))); h.lineTo(Math.cos(a) * (r - scal), spring + Math.sin(a) * (ry - scal)); }
  h.lineTo(r, 0); h.lineTo(-r, 0); s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -0.25); return g;
}
function skullGeometry() {
  const g = new THREE.SphereGeometry(0.11, 14, 10); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { let y = p.getY(i); p.setZ(i, p.getZ(i) * 1.2); if (y < -0.03) { p.setX(i, p.getX(i) * 0.78); } }
  g.computeVertexNormals(); return g;
}

function removeBox(b) { const i = aabbs.indexOf(b); if (i >= 0) aabbs.splice(i, 1); cellBoxes.forEach((l) => { const k = l.indexOf(b); if (k >= 0) l.splice(k, 1); }); }
let FLAME;
function buildLevel() {
  L = LEVELS.levels[G.lvl - 1]; n = L.size; const th = THEMES[L.theme]; mats(L.theme);
  FLAME = glowTexture(...th.fire);
  scene = new THREE.Scene(); scene.background = new THREE.Color(th.fog); scene.fog = new THREE.Fog(th.fog, 6, 30);
  aabbs = []; cellBoxes = Array.from({ length: n * n }, () => []); torches = []; marks = []; footprints = []; traps = []; pickups = []; flying = []; boulders = []; drips = []; chains = []; mists = [];
  addBox = (minx, maxx, minz, maxz) => { const b = [minx, maxx, minz, maxz]; aabbs.push(b); const cx0 = Math.max(0, Math.floor((minx + C / 2) / C) - 1), cx1 = Math.min(n - 1, Math.floor((maxx + C / 2) / C) + 1), cz0 = Math.max(0, Math.floor((minz + C / 2) / C) - 1), cz1 = Math.min(n - 1, Math.floor((maxz + C / 2) / C) + 1); for (let x = cx0; x <= cx1; x++) for (let z = cz0; z <= cz1; z++) cellBoxes[z * n + x].push(b); return b; };
  const walls = [];
  for (let c = 0; c < n * n; c++) {
    const x = c % n, y = Math.floor(c / n), p = cpos(c);
    if (!open(c, 0)) walls.push({ p: p.clone().add(_v.set(0, 0, -C / 2)), rot: 0, c, d: 0 });
    if (!open(c, 3)) walls.push({ p: p.clone().add(_v.set(-C / 2, 0, 0)), rot: Math.PI / 2, c, d: 3 });
    if (x === n - 1 && !open(c, 1)) walls.push({ p: p.clone().add(_v.set(C / 2, 0, 0)), rot: Math.PI / 2, c, d: 1 });
    if (y === n - 1 && !open(c, 2)) walls.push({ p: p.clone().add(_v.set(0, 0, C / 2)), rot: 0, c, d: 2 });
  }
  roomBoxes = []; chest = null; exitDir = edgeDirOf(L.exit);
  for (let i = walls.length - 1; i >= 0; i--) if (walls[i].c === L.exit && walls[i].d === exitDir) walls.splice(i, 1);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const wallIM = new THREE.InstancedMesh(new THREE.BoxGeometry(C, WH, WT), M.wall, walls.length);
  walls.forEach((w, i) => { q.setFromAxisAngle(AX.U, w.rot); mtx.compose(_v.set(w.p.x, WH / 2, w.p.z), q, one); wallIM.setMatrixAt(i, mtx);
    if (w.rot === 0) addBox(w.p.x - C / 2, w.p.x + C / 2, w.p.z - WT / 2, w.p.z + WT / 2); else addBox(w.p.x - WT / 2, w.p.x + WT / 2, w.p.z - C / 2, w.p.z + C / 2); });
  scene.add(wallIM);
  const pil = []; for (let gx = 0; gx <= n; gx++) for (let gy = 0; gy <= n; gy++) pil.push([(gx - 0.5) * C, (gy - 0.5) * C]);
  const pilIM = new THREE.InstancedMesh(new THREE.BoxGeometry(PIL, WH + 0.02, PIL), M.pillar, pil.length);
  pil.forEach(([px, pz], i) => { mtx.compose(_v.set(px, WH / 2, pz), q.identity(), one); pilIM.setMatrixAt(i, mtx); addBox(px - PIL / 2, px + PIL / 2, pz - PIL / 2, pz + PIL / 2); });
  scene.add(pilIM);
  const archs = []; for (let c = 0; c < n * n; c++) { const p = cpos(c); if (open(c, 1)) archs.push([p.x + C / 2, p.z, Math.PI / 2]); if (open(c, 2)) archs.push([p.x, p.z + C / 2, 0]); }
  const archIM = new THREE.InstancedMesh(archGeometry(), M.arch, archs.length);
  archs.forEach(([ax, az, r], i) => { q.setFromAxisAngle(AX.U, r); mtx.compose(_v.set(ax, 0, az), q, one); archIM.setMatrixAt(i, mtx); });
  scene.add(archIM);
  const span = n * C, mid = (n - 1) * C / 2;
  [M.floor.map, M.floor.normalMap, M.floor.roughnessMap, M.floor.emissiveMap].forEach((t) => t && t.repeat.set(span / 3, span / 3));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span, span), M.floor); floor.rotation.x = -Math.PI / 2; floor.position.set(mid, 0, mid); scene.add(floor);
  [M.ceil.map, M.ceil.normalMap].forEach((t) => t.repeat.set(span / 4, span / 4));
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(span, span), M.ceil); ceil.rotation.x = Math.PI / 2; ceil.position.set(mid, WH, mid); scene.add(ceil);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
  // torches on spread-out walls
  let seed = L.seed; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const shuffled = walls.slice().sort(() => rnd() - 0.5); const lit = [];
  for (const w of shuffled) {
    const cx = w.c % n, cy = Math.floor(w.c / n);
    if (lit.some(([a, b]) => Math.abs(a - cx) + Math.abs(b - cy) < 2) || rnd() < 0.3) continue;
    lit.push([cx, cy]);
    const inward = new THREE.Vector3(-DIRS[w.d][0], 0, -DIRS[w.d][1]);
    const base = w.p.clone().add(inward.clone().multiplyScalar(WT / 2 + 0.12)); base.y = 3.0;
    const g = new THREE.Group(); g.position.copy(base);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.5, 8), M.iron); stick.rotation.set(inward.z * 0.5, 0, -inward.x * 0.5); g.add(stick);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.14, 10, 1, true), M.iron); cup.position.set(inward.x * 0.12, 0.27, inward.z * 0.12); g.add(cup);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLAME, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: true }));
    fl.position.set(inward.x * 0.14, 0.48, inward.z * 0.14); fl.scale.set(0.55, 0.8, 1); g.add(fl);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLAME, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35, fog: true }));
    halo.position.copy(fl.position); halo.scale.setScalar(2.4); g.add(halo);
    scene.add(g); torches.push({ g, fl, halo, pos: g.position.clone().add(_v.set(inward.x * 0.4, 0.5, inward.z * 0.4)), ph: rnd() * 10 });
  }
  torchLights = []; const count = save.settings.gfx === 'high' ? 3 : 2;
  for (let i = 0; i < count; i++) { const l = new THREE.PointLight(th.torch, 26, 16, 1.6); scene.add(l); torchLights.push(l); }
  buildClues(rnd);
  // skull piles: identical in every spot, so they are no landmark
  const sg = skullGeometry(), eye = new THREE.SphereGeometry(0.032, 8, 6);
  const pile = []; let ps = 7; const prnd = () => ((ps = (ps * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9; i++) pile.push([(prnd() - 0.5) * 1.6, prnd() * 0.3, i < 5 ? 0.11 : i < 8 ? 0.31 : 0.5, (prnd() - 0.5) * 0.8]);
  const skullPile = (base, dv) => { const right = new THREE.Vector3(-dv.z, 0, dv.x); pile.forEach(([u, back, z, yaw]) => {
    const sk = new THREE.Group(); sk.add(new THREE.Mesh(sg, M.bone));
    const e1 = new THREE.Mesh(eye, M.socket); e1.position.set(-0.042, 0.012, 0.118); sk.add(e1); const e2 = e1.clone(); e2.position.x = 0.042; sk.add(e2);
    sk.position.copy(base).add(right.clone().multiplyScalar(u)).add(dv.clone().multiplyScalar(back)); sk.position.y = z;
    sk.rotation.y = Math.atan2(-dv.x, -dv.z) + yaw; scene.add(sk); }); };
  G.skullPile = skullPile;
  (L.decor || []).forEach((d) => { const side = [0, 1, 2, 3].find((k) => !open(d.cell, k)) ?? 0; const dv = dirVec(side); skullPile(cpos(d.cell).add(dv.clone().multiplyScalar(C / 2 - WT / 2 - 0.45)), dv); });
  L.traps.forEach(buildTrap);
  buildPickups();
  buildParticles(th.parts);
  hall = null; G.chestOpen = false;
  if (exitDir >= 0) buildHall();
  scene.add(veer, lantern, chalkStick, swordHand);
}

// ---------------------------------------------------------------- the riddle's rule, built into every crossing
function crossings() {
  const out = [];
  for (let c = 0; c < n * n; c++) {
    const outs = [0, 1, 2, 3].filter((d) => open(c, d));
    if (outs.length < 3 || c === L.exit) continue;
    const p = bfsPath(c, L.exit); if (p.length < 2) continue;
    out.push({ c, outs, good: DIRS.findIndex(([dx, dy]) => c + dx + dy * n === p[1]) });
  }
  return out;
}
function buildClues(rnd) {
  braziers = [];
  const xs = crossings(), rule = L.rule;
  const sg = skullGeometry();
  const red = glowTexture('rgba(255,60,40,1)', 'rgba(255,0,0,0)'), blue = glowTexture('rgba(110,185,255,1)', 'rgba(40,110,255,0)'), orange = glowTexture('rgba(255,200,110,1)', 'rgba(255,90,20,0)');
  xs.forEach(({ c, outs, good }) => {
    const center = cpos(c);
    if (rule === 'moonfire') {
      const chain = new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), bowl = new THREE.CylinderGeometry(0.32, 0.16, 0.26, 12, 1, true);
      outs.forEach((d) => {
        const p = center.clone().add(dirVec(d).multiplyScalar(C / 2 - 0.45)); p.y = WH - 2.3;
        const g = new THREE.Group(); g.position.copy(p);
        const ch = new THREE.Mesh(chain, M.iron); ch.position.y = 0.95; g.add(ch); g.add(new THREE.Mesh(bowl, M.iron));
        const ok = d === good;
        const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: ok ? blue : orange, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: true })); f.position.y = 0.45; f.scale.set(1.0, 1.5, 1); g.add(f);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: ok ? blue : orange, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4, fog: true })); halo.position.y = 0.45; halo.scale.setScalar(3.6); g.add(halo);
        scene.add(g); braziers.push({ f, ph: rnd() * 10, good: ok });
      });
    } else if (rule === 'skullgaze') {
      // a skull hangs over every crossing and stares toward the way out
      const g = new THREE.Group(); g.position.set(center.x, 3.6, center.z);
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, WH - 3.6, 6), M.iron); ch.position.y = (WH - 3.6) / 2 + 0.3; g.add(ch);
      const sk = new THREE.Mesh(sg, M.bone); sk.scale.setScalar(2.6); g.add(sk);
      [-1, 1].forEach((s) => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: red, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 })); e.scale.setScalar(0.16); e.position.set(s * 0.11, 0.04, 0.3); g.add(e); });
      const dv = dirVec(good); g.rotation.y = Math.atan2(dv.x, dv.z) + (rnd() - 0.5) * 0.15;
      scene.add(g);
    } else if (rule === 'weeping') {
      // icicles drip only over the way out
      const dv = dirVec(good), across = new THREE.Vector3(-dv.z, 0, dv.x);
      const base = center.clone().add(dv.clone().multiplyScalar(C / 2 - 0.2));
      for (let i = 0; i < 7; i++) {
        const len = 0.4 + rnd() * 0.9, ic = new THREE.Mesh(new THREE.ConeGeometry(0.07 + rnd() * 0.05, len, 6), M.ice);
        ic.rotation.x = Math.PI; ic.position.copy(base).add(across.clone().multiplyScalar((rnd() - 0.5) * 4.6)); ic.position.y = WH - 0.75 - len / 2 + rnd() * 0.3; scene.add(ic);
        if (i % 2 === 0) drips.push({ x: ic.position.x, z: ic.position.z, top: ic.position.y - len / 2, t: rnd() * 2, s: null });
      }
      const wet = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.8), new THREE.MeshStandardMaterial({ color: 0x9fc4e8, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false }));
      wet.rotation.x = -Math.PI / 2; wet.position.copy(base).add(dv.clone().multiplyScalar(-0.9)); wet.position.y = 0.015; scene.add(wet);
    } else if (rule === 'brokenarch') {
      // every wrong way is marked by fallen stone and a cracked floor
      outs.filter((d) => d !== good).forEach((d) => {
        const dv = dirVec(d), across = new THREE.Vector3(-dv.z, 0, dv.x), base = center.clone().add(dv.clone().multiplyScalar(C / 2 - 0.9));
        for (let i = 0; i < 7; i++) { const s = 0.25 + rnd() * 0.45, b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.7, s * 1.2), M.arch);
          b.position.copy(base).add(across.clone().multiplyScalar((rnd() - 0.5) * 4)).add(dv.clone().multiplyScalar((rnd() - 0.5) * 1.2)); b.position.y = s * 0.3; b.rotation.set(rnd(), rnd() * 3, rnd()); scene.add(b); }
        const crack = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.85 }));
        crack.rotation.x = -Math.PI / 2; crack.rotation.z = rnd() * 6; crack.position.copy(base); crack.position.y = 0.02; scene.add(crack);
      });
    } else if (rule === 'liar') {
      // the copied hand: chalk arrows on the floor point down every wrong way
      chalkTex.arrow ||= chalkTexture('arrow');
      outs.filter((d) => d !== good).forEach((d) => {
        const dv = dirVec(d), m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: chalkTex.arrow, transparent: true, depthWrite: false, color: 0xcfdcff, polygonOffset: true, polygonOffsetFactor: -2 }));
        const nrm = new THREE.Vector3(0, 1, 0), xAxis = dv.clone(), yAxis = new THREE.Vector3().crossVectors(nrm, xAxis);
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, nrm));
        m.position.copy(center).add(dv.clone().multiplyScalar(1.9)); m.position.y = 0.025; scene.add(m);
      });
    }
  });
}
function crackTexture() {
  if (crackTexture.t) return crackTexture.t;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineCap = 'round';
  const branch = (x, y, a, len, w) => { if (len < 8 || w < 0.6) return; const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); branch(x2, y2, a + (Math.random() - 0.5) * 0.9, len * 0.75, w * 0.75); if (Math.random() < 0.45) branch(x2, y2, a + (Math.random() - 0.5) * 2, len * 0.55, w * 0.6); };
  for (let i = 0; i < 6; i++) branch(128, 128, (i / 6) * Math.PI * 2 + Math.random(), 34, 5);
  return (crackTexture.t = new THREE.CanvasTexture(c));
}

// ---------------------------------------------------------------- traps
function buildTrap(t) {
  const center = cpos(t.cell), along = t.axis === 0 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), across = new THREE.Vector3(along.z, 0, along.x);
  const g = new THREE.Group(); g.position.copy(center); g.rotation.y = Math.atan2(along.x, along.z); scene.add(g);   // local z = along the corridor, local x = across
  Object.assign(t, { center, along, across, g, state: 'armed', timer: 0, parts: [] }); traps.push(t);
  const v = L.vis;
  const floorLike = () => { const m = M.floor.clone(); m.map = M.floor.map; return m; };
  t.glows = [];
  const tipGeo = new THREE.ConeGeometry(0.035, 0.22, 6), tipMat = new THREE.MeshStandardMaterial({ color: 0xb8b0a0, metalness: 0.9, roughness: 0.3 });
  const slits = (sides, h) => sides.forEach((s) => [-0.8, 0, 0.8].forEach((u) => {
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.32), M.hole); sl.position.set(s * (FREE / 2 - 0.02), h, u); g.add(sl);
    const tip = new THREE.Mesh(tipGeo, tipMat); tip.rotation.z = s * Math.PI / 2; tip.position.set(s * (FREE / 2 - 0.1), h, u); g.add(tip);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,70,40,1)', 'rgba(255,0,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); gl.scale.setScalar(0.9); gl.position.set(s * (FREE / 2 - 0.15), h, u); gl.visible = false; g.add(gl); t.glows.push(gl); }));
  if (t.type === 'pit') {
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(FREE, 1.8), M.hole); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.012; g.add(hole);
    const mat = v > 0.5 ? M.plank : floorLike(); const missing = new Set(); const nMiss = Math.round(v * 2.4);
    while (missing.size < nMiss) missing.add(1 + Math.floor(Math.random() * 4));
    for (let i = 0; i < 6; i++) { if (missing.has(i)) continue;
      const b = new THREE.Mesh(new THREE.BoxGeometry(FREE, 0.04, 0.28), mat); b.position.set(0, 0.03, -0.75 + i * 0.3); if (v > 0.5) b.rotation.z = (Math.random() - 0.5) * 0.04; g.add(b); t.parts.push(b); }
  } else if (t.type === 'plate') {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 1.3), floorLike()); p.position.y = 0.012; g.add(p); t.plate = p;   // looks exactly like the floor
    slits([-1, 1], 1.3);
  } else if (t.type === 'arrows') {
    t.side = Math.random() < 0.5 ? -1 : 1; t.period = 2.8; t.timer = Math.random() * 2.8;
    slits([t.side], 1.45);
    // old arrows stuck in the opposite wall, and the bones of someone who did not duck
    for (let i = 0; i < 7; i++) { const a = PROPS.arrow ? arrowMesh() : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 5), M.iron); a.scale.multiplyScalar(1.3);
      a.position.set(-t.side * (FREE / 2 - 0.35), 1.2 + Math.random() * 0.5, (Math.random() - 0.5) * 2.4); a.lookAt(g.localToWorld(new THREE.Vector3(-t.side * 10, a.position.y + (Math.random() - 0.5), a.position.z))); g.add(a); }
    const sk = new THREE.Mesh(skullGeometry(), M.bone); sk.position.set(-t.side * (FREE / 2 - 0.8), 0.12, 0.6); sk.rotation.set(0.3, 1, 0.2); g.add(sk);
    for (let i = 0; i < 5; i++) { const bn = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 5), M.bone); bn.rotation.set(Math.PI / 2, 0, Math.random() * 3); bn.position.set(-t.side * (FREE / 2 - 1.1) + Math.random() * 0.5, 0.04, 0.2 + Math.random() * 0.8); g.add(bn); }
  } else if (t.type === 'rope') {
    const rope = (x1, y1, x2, y2) => { const len = Math.hypot(x2 - x1, y2 - y1), m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), M.rope);
      m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0); m.rotation.z = Math.atan2(x2 - x1, y2 - y1) * -1 + 0; m.rotation.z = -Math.atan2(x2 - x1, y2 - y1); g.add(m); t.parts.push(m); };
    const w = FREE / 2;
    [0.45, 1.15, 1.85].forEach((y) => rope(-w, y, w, y)); rope(-w, 0.3, w, 2.2); rope(-w, 2.2, w, 0.3);
    const a = center.clone().add(across.clone().multiplyScalar(-w)).add(along.clone().multiplyScalar(-0.15)), b = center.clone().add(across.clone().multiplyScalar(w)).add(along.clone().multiplyScalar(0.15));
    t.box = addBox(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)); t.box.thin = true;
  }
}
const localUV = (t, x, z) => { const dx = x - t.center.x, dz = z - t.center.z; return [dx * t.along.x + dz * t.along.z, dx * t.across.x + dz * t.across.z]; };
function fireArrows(t, sides, h) {
  sides.forEach((s) => [-0.8, 0, 0.8].forEach((u) => {
    const a = PROPS.arrow ? arrowMesh() : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 5), M.iron);
    const start = t.center.clone().add(t.across.clone().multiplyScalar(s * FREE / 2)).add(t.along.clone().multiplyScalar(u)); start.y = h;
    a.scale.multiplyScalar(1.5); a.position.copy(start); const dir = t.across.clone().multiplyScalar(-s); a.lookAt(start.clone().add(dir));
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 2.2), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    streak.rotation.x = Math.PI / 2; streak.position.z = -0.9; a.add(streak); scene.add(a);
    flying.push({ kind: 'arrow', m: a, vel: dir.multiplyScalar(12), life: FREE / 12 + 0.02, t, u, streak });
  }));
  const dPl = Math.hypot(t.center.x - G.pos.x, t.center.z - G.pos.y); if (dPl < 22) play('arrows', Math.max(0.15, 1 - dPl / 22), 0, 1) || noiseHit(0.15, 2400, 3, 0.3);
}
function arrowMesh() { const m = PROPS.arrow.clone(true); return m; }
function snapRope(t, fromU) {
  t.state = 'snapped'; removeBox(t.box);
  t.parts.forEach((p) => { p.userData.fall = 1; });
  play('chains', 0.8) || noiseHit(0.4, 600, 1, 0.4);
  // the boulder comes from the far side of the rope and rolls toward the player
  const dirIdx = DIRS.findIndex(([dx, dy]) => dx === Math.sign(t.along.x) * (fromU > 0 ? -1 : 1) && dy === Math.sign(t.along.z) * (fromU > 0 ? -1 : 1));
  let c = t.cell, k = 0; while (k < 3 && open(c, dirIdx)) { c += DIRS[dirIdx][0] + DIRS[dirIdx][1] * n; k++; }
  const start = cpos(c).add(dirVec(dirIdx).multiplyScalar(C / 2 - 1.6)); start.y = 1.3;
  const m = PROPS.boulder ? PROPS.boulder.clone(true) : new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), M.arch);
  m.scale.setScalar(2.6); m.position.copy(start); scene.add(m);
  boulders.push({ m, dir: (dirIdx + 2) % 4, cell: c, speed: 0, delay: 0.5 });
  setTimeout(() => play('door', 0.9, 0, 0.6), 400);
}
function cutRope(t) {
  t.state = 'cut'; removeBox(t.box); t.parts.forEach((p) => { p.userData.fall = 1; });
  noiseHit(0.25, 1800, 1.5, 0.35); vib(30); swingT = 0.45;
}

// ---------------------------------------------------------------- pickups: stones and golden idols in the dead ends
function buildPickups() {
  const glow = glowTexture('rgba(255,215,130,1)', 'rgba(255,170,60,0)');
  (L.stones || []).forEach((c) => {
    const g = new THREE.Group(); const p = cpos(c); g.position.set(p.x, 0, p.z);
    if (PROPS.pebbles) { const m = PROPS.pebbles.clone(true); m.scale.setScalar(4.5); g.add(m); }
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09 + i * 0.02, 0), M.arch); s.position.set((i - 1) * 0.22, 0.09, (i % 2) * 0.15); g.add(s); }
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 })); gl.scale.setScalar(1.6); gl.position.y = 0.3; g.add(gl);
    scene.add(g); pickups.push({ kind: 'stones', g, x: p.x, z: p.z });
  });
  (L.idols || []).forEach((c) => {
    const g = new THREE.Group(); const p = cpos(c); g.position.set(p.x, 0, p.z);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.7, 10), M.arch); ped.position.y = 0.35; g.add(ped);
    const idol = new THREE.Group(); idol.position.y = 0.72;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.34, 10), M.gold); body.position.y = 0.17; idol.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), M.gold); head.position.y = 0.42; idol.add(head);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 8), M.gold); crown.position.y = 0.55; idol.add(crown);
    g.add(idol);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 })); gl.scale.setScalar(1.3); gl.position.y = 1.0; g.add(gl);
    scene.add(g); pickups.push({ kind: 'idol', g, idol, x: p.x, z: p.z });
  });
}

// ---------------------------------------------------------------- floating particles: dust, spores, snow, embers
function buildParticles(kind) {
  const N = save.settings.gfx === 'high' ? 320 : 160, pos = new Float32Array(N * 3), sp = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 22; pos[i * 3 + 1] = Math.random() * WH; pos[i * 3 + 2] = (Math.random() - 0.5) * 22; sp[i] = 0.5 + Math.random(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const col = { dust: 0xcdb898, spores: 0x9cff80, snow: 0xf4f8ff, embers: 0xff7a30 }[kind];
  const add = kind === 'embers' || kind === 'spores';
  const mat = new THREE.PointsMaterial({ size: kind === 'snow' ? 0.11 : kind === 'embers' ? 0.08 : 0.05, map: glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: col, transparent: true, depthWrite: false, opacity: kind === 'dust' ? 0.5 : 0.9, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
  particles = new THREE.Points(geo, mat); particles.frustumCulled = false; particles.userData = { kind, sp, N }; scene.add(particles);
}
function stepParticles(dt) {
  if (!particles) return;
  const { kind, sp, N } = particles.userData, a = particles.geometry.attributes.position, p = a.array, t = G.time;
  for (let i = 0; i < N; i++) {
    const k = i * 3;
    if (kind === 'snow') { p[k + 1] -= dt * 0.7 * sp[i]; p[k] += Math.sin(t * 0.8 + i) * dt * 0.25; }
    else if (kind === 'embers') { p[k + 1] += dt * 0.6 * sp[i]; p[k] += Math.sin(t * 1.3 + i) * dt * 0.3; }
    else { p[k + 1] += Math.sin(t * 0.4 + i) * dt * 0.05; p[k] += Math.cos(t * 0.3 + i * 1.7) * dt * 0.06; }
    if (p[k + 1] < 0) p[k + 1] += WH; if (p[k + 1] > WH) p[k + 1] -= WH;
    const dx = p[k] - G.pos.x, dz = p[k + 2] - G.pos.y;
    if (dx > 11) p[k] -= 22; else if (dx < -11) p[k] += 22;
    if (dz > 11) p[k + 2] -= 22; else if (dz < -11) p[k + 2] += 22;
  }
  a.needsUpdate = true;
}

// ---------------------------------------------------------------- grand exit hall: an eerie statue, a gate to the next level
const hasChest = (lvl) => lvl !== 3;
let hall = null, roomBoxes = [], exitDir = -1;
function edgeDirOf(c) { const x = c % n, y = Math.floor(c / n); return [0, 1, 2, 3].find((k) => !open(c, k) && ((k === 0 && y === 0) || (k === 1 && x === n - 1) || (k === 2 && y === n - 1) || (k === 3 && x === 0))) ?? -1; }
function makeChest(pos, rotY) {
chest = new THREE.Group(); chest.position.copy(pos); chest.rotation.y = rotY;
const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55, 0.62), M.wood); body.position.y = 0.28; chest.add(body);
[-0.32, 0.32].forEach((x) => { const band = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.57, 0.64), M.gold); band.position.set(x, 0.28, 0); chest.add(band); });
const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.05), M.gold); lock.position.set(0, 0.42, 0.33); chest.add(lock);
chestLid = new THREE.Group(); chestLid.position.set(0, 0.55, -0.31); const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 1.0, 16, 1, false, 0, Math.PI), M.wood);
lid.rotation.z = Math.PI / 2; lid.rotation.y = 0; lid.position.set(0, 0, 0.31); chestLid.add(lid); chest.add(chestLid);
chestGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,220,120,1)', 'rgba(255,170,40,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }));
chestGlow.position.y = 0.7; chestGlow.scale.setScalar(2.2); chest.add(chestGlow);
const cl = new THREE.PointLight(0xffc860, 6, 5, 1.8); cl.position.set(0, 1.2, 0.5); chest.add(cl);
scene.add(chest);}

function buildHall() {
  const mt = meta(), th = THEMES[L.theme], HW = 17, D = 50, RH = 28;
  const f = DIRS[exitDir], O = cpos(L.exit).add(new THREE.Vector3(f[0] * C / 2, 0, f[1] * C / 2));
  const toW = (lx, lz) => new THREE.Vector3(O.x + f[1] * lx + f[0] * lz, 0, O.z - f[0] * lx + f[1] * lz);
  const grp = new THREE.Group(); grp.position.copy(O); grp.rotation.y = Math.atan2(f[0], f[1]); scene.add(grp);
  const box = (x0, x1, z0, z1) => { const a = toW(x0, z0), b = toW(x1, z1); const bb = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)]; roomBoxes.push(bb); addBox(...bb); };
  const wm = (w, h) => { const m = M.wall.clone(); ['map', 'normalMap', 'roughnessMap', 'emissiveMap'].forEach((k) => { if (!m[k]) return; m[k] = m[k].clone(); m[k].repeat.set(w / 2, h / 2); m[k].needsUpdate = true; }); return m; };
  const slab = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || wm(Math.max(w, d), h)); m.position.set(x, y, z); grp.add(m); return m; };
  const OW = C / 2 - PIL / 2;
  const fm = M.floor.clone(); ['map', 'normalMap', 'roughnessMap', 'emissiveMap'].forEach((k) => { if (!fm[k]) return; fm[k] = fm[k].clone(); fm[k].repeat.set(HW * 2 / 3, D / 3); fm[k].needsUpdate = true; });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, D), fm); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.002, D / 2); grp.add(fl);
  const cm = M.ceil.clone(); cm.map = cm.map.clone(); cm.map.repeat.set(HW / 2, D / 4); cm.map.needsUpdate = true;
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, D), cm); ce.rotation.x = Math.PI / 2; ce.position.set(0, RH, D / 2); grp.add(ce);
  // walls
  [-1, 1].forEach((sd) => {
    slab(HW - OW, RH, 0.8, sd * (OW + (HW - OW) / 2), RH / 2, 0.4); box(sd > 0 ? OW : -HW, sd > 0 ? HW : -OW, 0, 0.8);
    slab(0.8, RH, D, sd * (HW + 0.4), RH / 2, D / 2); box(sd > 0 ? HW : -HW - 0.8, sd > 0 ? HW + 0.8 : -HW, 0, D);
  });
  slab(OW * 2, RH - WH, 0.8, 0, WH + (RH - WH) / 2, 0.4);
  // giant columns with fire on top, and skull piles at their feet
  const colGeo = new THREE.CylinderGeometry(1.2, 1.45, RH - 2.4, 16), baseGeo = new THREE.BoxGeometry(3.4, 1.2, 3.4), capGeo = new THREE.BoxGeometry(3.2, 1.2, 3.2);
  const fires = [];
  [-1, 1].forEach((sd) => [5, 13, 21, 29, 37, 45].forEach((z, i) => {
    const x = sd * (HW - 2.2);
    const col = new THREE.Mesh(colGeo, M.pillar); col.position.set(x, 1.2 + (RH - 2.4) / 2, z); grp.add(col);
    const base = new THREE.Mesh(baseGeo, M.arch); base.position.set(x, 0.6, z); grp.add(base);
    const cap = new THREE.Mesh(capGeo, M.arch); cap.position.set(x, RH - 0.6, z); grp.add(cap);
    box(x - 1.7, x + 1.7, z - 1.7, z + 1.7);
    if (i % 2 === 0) { const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.35, 0.5, 12), M.iron); bowl.position.set(x - sd * 1.9, 4.2, z); grp.add(bowl);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 0.15), M.iron); arm.position.set(x - sd * 1.1, 4.0, z); grp.add(arm);
      const fs = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLAME, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); fs.position.set(x - sd * 1.9, 5.0, z); fs.scale.set(1.4, 2.2, 1); grp.add(fs); fires.push({ fs, ph: i + sd }); }
    if (i === 1 || i === 4) { const p = toW(x - sd * 2.2, z + 3); G.skullPile(p, new THREE.Vector3(f[1] * sd, 0, -f[0] * sd)); }
  }));
  // tattered banners between the columns
  const banMat = new THREE.MeshStandardMaterial({ color: L.theme === 'snow' ? 0x2a3a5a : L.theme === 'moss' ? 0x2a3a20 : 0x4a0e0e, roughness: 1, side: THREE.DoubleSide });
  [-1, 1].forEach((sd) => [9, 25, 41].forEach((z) => { const bn = new THREE.Mesh(new THREE.PlaneGeometry(3, 11, 1, 6), banMat); const pos = bn.geometry.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < -4) pos.setX(i, pos.getX(i) * (0.6 + Math.random() * 0.4)); } bn.position.set(sd * (HW - 0.35), RH - 9, z); bn.rotation.y = sd * Math.PI / 2; grp.add(bn); }));
  // the gate
  const GH = 14, GW = 9, GZ = D - 0.5;
  [-1, 1].forEach((sd) => { const w = HW - GW / 2; slab(w, RH, 1, sd * (GW / 2 + w / 2), RH / 2, D + 0.5); box(sd > 0 ? GW / 2 : -HW, sd > 0 ? HW : -GW / 2, D, D + 1); });
  slab(GW, RH - GH, 1, 0, GH + (RH - GH) / 2, D + 0.5);
  const light = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: mt.gate ? 0 : 1 })); light.position.set(0, GH / 2, mt.gate ? GZ - 1.2 : D + 2.6); light.rotation.y = Math.PI; grp.add(light);
  [-1, 1].forEach((sd) => { slab(1, GH, 3, sd * (GW / 2 + 0.5), GH / 2, D + 1.5); });
  box(-GW / 2, GW / 2, D - 0.2, D + 3);
  const doors = [];
  if (mt.gate && PROPS[mt.gate]) {
    const gm = PROPS[mt.gate].clone(true); gm.scale.setScalar(17); gm.rotation.y = Math.PI; gm.position.set(0, 0, GZ - 0.3); grp.add(gm);
  } else {
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x241a15, metalness: 0.55, roughness: 0.5 });
    [1, -1].forEach((sd) => {
      const hinge = new THREE.Group(); hinge.position.set(sd * GW / 2, 0, GZ); grp.add(hinge);
      const lw = GW / 2, leaf = new THREE.Group(); leaf.position.x = -sd * lw / 2; hinge.add(leaf);
      const slabM = new THREE.Mesh(new THREE.BoxGeometry(lw, GH, 0.4), doorMat); slabM.position.y = GH / 2; leaf.add(slabM);
      [0.15, 0.4, 0.65, 0.88].forEach((k) => { const band = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.3, 0.5), M.iron); band.position.y = GH * k; leaf.add(band); });
      for (let r = 0; r < 8; r++) for (let c2 = 0; c2 < 3; c2++) { const st = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), M.iron); st.position.set((c2 - 1) * lw * 0.28, 1.2 + r * 1.65, -0.25); leaf.add(st); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 8, 20), M.gold); ring.position.set(-sd * (lw / 2 - 0.7), GH * 0.42, -0.35); leaf.add(ring);
      doors.push({ hinge, sd });
    });
    const fr = 0.6; slab(GW + fr * 2, fr, 0.8, 0, GH + fr / 2, GZ - 0.2, M.iron); [-1, 1].forEach((sd) => slab(fr, GH + fr, 0.8, sd * (GW / 2 + fr / 2), (GH + fr) / 2, GZ - 0.2, M.iron));
  }
  // the statue: twice life of the hall, on a stepped plinth
  const SZ = 24, H = mt.statueH; let sw = 3, sdp = 3;
  if (PROPS[mt.statue]) {
    const sm = PROPS[mt.statue].clone(true); dressStatue(sm, mt.statue); sm.scale.setScalar(H); sm.rotation.y = Math.PI;
    const bb = new THREE.Box3().setFromObject(sm); const sz = bb.getSize(new THREE.Vector3()); sw = sz.x; sdp = sz.z;
    sm.position.set(0, 2.4, SZ); grp.add(sm);
  }
  const PW = Math.max(5, sw + 2), PD = Math.max(5, sdp + 2);
  slab(PW, 1.2, PD, 0, 1.8, SZ, M.arch); slab(PW + 1.4, 0.6, PD + 1.4, 0, 0.9, SZ, M.arch); slab(PW + 2.8, 0.6, PD + 2.8, 0, 0.3, SZ, M.arch);
  const goldTrim = slab(PW + 0.1, 0.18, PD + 0.1, 0, 2.42, SZ, M.gold);
  box(-PW / 2 - 1.4, PW / 2 + 1.4, SZ - PD / 2 - 1.4, SZ + PD / 2 + 1.4);
  // guardians: small copies of the statue lining the aisle
  const lod = PROPS[mt.statue + '_lod'];
  if (lod) [-1, 1].forEach((sd) => [9, 17, 33, 41].forEach((z) => {
    const g2 = lod.clone(true); dressStatue(g2, mt.statue); const gh = H * 0.32; g2.scale.setScalar(gh);
    g2.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2; g2.position.set(sd * (HW - 6.2), 1.4, z); grp.add(g2);
    slab(2.6, 1.4, 2.6, sd * (HW - 6.2), 0.7, z, M.arch); box(sd * (HW - 6.2) - 1.3, sd * (HW - 6.2) + 1.3, z - 1.3, z + 1.3);
  }));
  if (mt.extra && PROPS[mt.extra.name]) {
    const e = mt.extra, em = PROPS[e.name].clone(true); dressStatue(em, e.name); em.scale.setScalar(e.h); em.rotation.y = Math.PI * 0.85; em.position.set(e.x, 1.2, e.z); grp.add(em);
    slab(6, 1.2, 7, e.x, 0.6, e.z, M.arch); box(e.x - 3, e.x + 3, e.z - 3.5, e.z + 3.5);
  }
  // candles around the plinth
  const candleTex = glowTexture('rgba(255,210,140,1)', 'rgba(255,120,40,0)');
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = Math.cos(a) * (PW / 2 + 1.0), z = SZ + Math.sin(a) * (PD / 2 + 1.0);
    const cd = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.35 + (i % 3) * 0.15, 8), M.bone); cd.position.set(x, 1.4, z); grp.add(cd);
    const fl2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: candleTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); fl2.scale.set(0.22, 0.36, 1); fl2.position.set(x, 1.8 + (i % 3) * 0.08, z); grp.add(fl2);
  }
  // light: a cold shaft from above, uplight from the plinth, warm fire by the gate
  const up = new THREE.PointLight(th.hallLight, 60, 22, 1.2); up.position.set(0, 3.2, SZ - PD / 2 - 2.2); grp.add(up);
  const spot = new THREE.SpotLight(th.hallLight, 1400, 70, 0.32, 0.6, 1.1); spot.position.set(0, RH - 0.5, SZ - 10); spot.target.position.set(0, H * 0.6, SZ); grp.add(spot, spot.target);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 6.5, RH, 24, 1, true), new THREE.MeshBasicMaterial({ color: th.hallLight, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  shaft.position.set(0, RH / 2, SZ); grp.add(shaft);
  const warm = new THREE.PointLight(0xffa060, 40, 26, 1.3); warm.position.set(0, 5, D - 5); grp.add(warm);
  // hanging chains, some with skulls
  const sg = skullGeometry();
  for (let i = 0; i < 14; i++) {
    const x = (Math.random() - 0.5) * (HW * 2 - 10), z = 4 + Math.random() * (D - 10); if (Math.abs(x) < PW / 2 + 2 && Math.abs(z - SZ) < PD / 2 + 2) continue;
    const len = 6 + Math.random() * 10, cg = new THREE.Group(); cg.position.copy(toW(x, z)); cg.position.y = RH;
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 5), M.iron); ch.position.y = -len / 2; cg.add(ch);
    if (i % 2 === 0) { const sk = new THREE.Mesh(sg, M.bone); sk.scale.setScalar(2); sk.position.y = -len - 0.2; cg.add(sk); }
    scene.add(cg); chains.push({ g: cg, ph: Math.random() * 6 });
  }
  const mistTex = glowTexture('rgba(200,200,210,0.9)', 'rgba(200,200,210,0)');
  for (let i = 0; i < 16; i++) { const s2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: 0.08, color: th.hallLight })); s2.scale.set(10, 2.6, 1);
    const p = toW((Math.random() - 0.5) * 26, 3 + Math.random() * (D - 6)); s2.position.set(p.x, 0.8, p.z); scene.add(s2); mists.push({ s: s2, ph: Math.random() * 6, bx: p.x, bz: p.z }); }
  if (hasChest(G.lvl)) makeChest(toW(-GW / 2 - 4, D - 8), grp.rotation.y + Math.PI * 0.8);
  exitPos = toW(0, GZ - 2.6);
  hall = { O, f, D, doors, fires, light, open: 0, warm, gate: !!mt.gate, statueAt: toW(0, SZ), H, intro: 0 };
}
const inHall = () => hall && ((G.pos.x - hall.O.x) * hall.f[0] + (G.pos.y - hall.O.z) * hall.f[1]) > 0.6;

// ---------------------------------------------------------------- gameplay state
const G = { lvl: 1, playing: false, paused: false, pos: new THREE.Vector2(), yaw: 0, camYaw: 0, pitch: 0, oil: 0, oilMax: 0, marks: 0, time: 0, path: [], pathT: 0, stepT: 0, heartT: 0, lookIdle: 9, won: false, chestAnim: 0, speed: 0, mapT: 0,
  y: 0, vy: 0, duck: false, duckAmt: 0, run: false, lives: 3, livesLost: 0, dead: false, stones: 0, idols: 0, moved: false };
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0, run: false };
const look = { id: null, lx: 0, ly: 0 };
let swordHand = new THREE.Group(), swingT = 0;
const oilFor = (lv) => Math.round((LEVELS.levels[lv - 1].path.length * C / 1.8) * LEVEL_META[lv - 1].oilK + 20);
function startLevel(lv = G.lvl) {
  stopHallMusic(); G.lvl = lv; buildLevel();
  G.oilMax = oilFor(lv); G.lives = 3; G.livesLost = 0; G.idols = 0; G.chestBonus = 0; G.marks = L.marks; G.time = 0; G.won = false; G.chestAnim = 0; G.mapT = 0;
  G.stones = lv >= 2 ? 3 : 0;
  if (!swordHand.children.length && PROPS.sword) { const s = PROPS.sword.clone(true); s.scale.setScalar(0.95); s.rotation.x = Math.PI / 2; swordHand.add(s); }
  swordHand.visible = false;
  $('lvlname').textContent = `Chapter 1 · Level ${lv}`;
  spawn();
  show('game'); G.playing = true; G.paused = true;
  showRiddle(() => { G.paused = false; tipOnce('controls', 'Left: drag to walk, drag past the ring to run. Right: swipe to look around.', 4500); });
}
function spawn() {
  const s = cpos(L.start), nx = cpos(L.path[1]);
  G.pos.set(s.x, s.z); const dir = nx.clone().sub(s);
  G.yaw = Math.atan2(dir.x, dir.z); G.camYaw = G.yaw; G.pitch = 0;
  G.oil = G.oilMax; G.y = 0; G.vy = 0; G.duck = false; G.dead = false; G.throwT = 0; G.throwPending = false; G.introT = 0; G.path = [[s.x, s.z]]; G.lookIdle = 9; G.moved = false; G.fall = 0;
  stick.id = look.id = null; stick.x = stick.y = 0; $('knob').style.transform = 'translate(-50%,-50%)';
  $('chalkBadge').textContent = G.marks; hearts(); refreshCtx();
  $('fade').classList.remove('on');
  camera.position.set(s.x - Math.sin(G.camYaw) * 5, 2.8, s.z - Math.cos(G.camYaw) * 5); camLook.set(s.x + Math.sin(G.camYaw) * 4, 1.2, s.z + Math.cos(G.camYaw) * 4);
}
function hearts() { $('hearts').innerHTML = [0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < G.lives ? '' : 'off'}"><use href="#i-heart"/></svg>`).join('') + (G.lives > 3 ? `<b style="align-self:center">+${G.lives - 3}</b>` : ''); }
const tipsSeen = () => (save.tips ||= {});
function tipOnce(key, msg, ms = 3500) { if (tipsSeen()[key]) return; tipsSeen()[key] = 1; persist(); tip(msg, ms); }
let tipT; function tip(msg, ms = 3000) { const t = $('tip'); t.textContent = msg; t.classList.add('on'); clearTimeout(tipT); tipT = setTimeout(() => t.classList.remove('on'), ms); }
// circle vs boxes
function collide(p) {
  const cx = Math.round(p.x / C), cz = Math.round(p.y / C);
  const list = (cx < 0 || cz < 0 || cx >= n || cz >= n) ? roomBoxes : cellBoxes[cz * n + cx], r = 0.3;
  for (let it = 0; it < 2; it++) for (const b of list) {
    const qx = Math.max(b[0], Math.min(p.x, b[1])), qz = Math.max(b[2], Math.min(p.y, b[3]));
    const dx = p.x - qx, dz = p.y - qz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 0.0001; p.x = qx + (dx / d) * r; p.y = qz + (dz / d) * r; }
  }
}
function rayHit(ax, az, bx, bz) {
  let best = 1; const dx = bx - ax, dz = bz - az;
  for (const b of aabbs) {
    if (b.thin) continue;
    let t0 = 0, t1 = 1;
    for (const [o, d, mn, mx] of [[ax, dx, b[0] - 0.12, b[1] + 0.12], [az, dz, b[2] - 0.12, b[3] + 0.12]]) {
      if (Math.abs(d) < 1e-6) { if (o < mn || o > mx) { t0 = 2; break; } continue; }
      let a = (mn - o) / d, c = (mx - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < best && t0 >= 0) best = t0;
  }
  return best;
}
const cellOf = (x, z) => Math.max(0, Math.min(n - 1, Math.round(z / C))) * n + Math.max(0, Math.min(n - 1, Math.round(x / C)));
function bfsPath(from, to) {
  const prev = new Array(n * n).fill(-1); prev[from] = from; const q = [from];
  for (let h = 0; h < q.length; h++) { const c = q[h]; if (c === to) break; for (let d = 0; d < 4; d++) if (open(c, d)) { const k = c + DIRS[d][0] + DIRS[d][1] * n; if (prev[k] < 0) { prev[k] = c; q.push(k); } } }
  const path = []; for (let c = to; c !== from; c = prev[c]) { if (c < 0) return [from]; path.unshift(c); } path.unshift(from); return path;
}

// ---------------------------------------------------------------- input
function bindStick() {
  const el = $('stick'), ring = $('ring'), knob = $('knob'), runRing = $('runRing');
  el.addEventListener('pointerdown', (e) => { if (stick.id !== null) return; stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stick.id) return; const R = ring.offsetWidth * 0.42; let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const m = Math.hypot(dx, dy);
    stick.run = m > R * 1.55; runRing.classList.toggle('on', stick.run);
    if (m > R) { dx *= R / m; dy *= R / m; } stick.x = dx / R; stick.y = dy / R; knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`; });
  const up = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.y = 0; stick.run = false; runRing.classList.remove('on'); knob.style.transform = 'translate(-50%,-50%)'; ring.style.left = '16%'; ring.style.top = '72%'; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  const lk = $('look');
  lk.addEventListener('pointerdown', (e) => { if (look.id !== null) return; look.id = e.pointerId; look.lx = e.clientX; look.ly = e.clientY; lk.setPointerCapture(e.pointerId); });
  lk.addEventListener('pointermove', (e) => { if (e.pointerId !== look.id) return; const k = save.settings.cam / 100;
    G.camYaw -= ((e.clientX - look.lx) / window.innerWidth) * 2.4 * k; G.pitch = Math.max(-0.5, Math.min(0.75, G.pitch - ((e.clientY - look.ly) / window.innerHeight) * 1.6 * k));
    look.lx = e.clientX; look.ly = e.clientY; G.lookIdle = 0; });
  const lu = (e) => { if (e.pointerId === look.id) look.id = null; };
  lk.addEventListener('pointerup', lu); lk.addEventListener('pointercancel', lu);
  const keys = {}; addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); keys[k] = true; if (k === 'c') placeMark(); if (k === ' ') jump(); if (k === 'f') useCtx(); if (k === 'shift') G.duck = true; }); addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'shift') G.duck = false; });
  G.keys = keys;
  const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); on(); }); ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, off)); };
  hold('jumpBtn', jump, () => {});
  hold('slideBtn', () => { G.duck = true; }, () => { G.duck = false; });
  $('ctxBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); useCtx(); });
  $('chalkBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); placeMark(); });
}
bindStick();
function jump() { if (!G.playing || G.paused || G.dead || G.won) return; if (G.y <= 0.001 && !G.duck) { G.vy = 4.6; noiseHit(0.08, 500, 1, 0.15, 'lowpass'); } }
// context button: cut a rope when close to one, otherwise throw a stone
function nearRope() { return traps.find((t) => t.type === 'rope' && t.state === 'armed' && Math.hypot(G.pos.x - t.center.x, G.pos.y - t.center.z) < 2.6); }
function refreshCtx() {
  const r = nearRope(), w = $('ctxWrap');
  if (r && save.sword) { w.classList.add('on'); $('ctxIcon').setAttribute('href', '#i-sword'); $('ctxLabel').textContent = 'Cut'; $('ctxBadge').style.display = 'none'; }
  else if (G.stones > 0) { w.classList.add('on'); $('ctxIcon').setAttribute('href', '#i-stone'); $('ctxLabel').textContent = 'Throw'; $('ctxBadge').style.display = ''; $('ctxBadge').textContent = G.stones; }
  else w.classList.remove('on');
}
const throwDist = () => Math.max(1.5, Math.min(9, 3.5 + G.pitch * 8));
let aimRing = null;
function useCtx() {
  if (!G.playing || G.paused || G.dead || G.won) return;
  const r = nearRope();
  if (r && save.sword) { cutRope(r); refreshCtx(); return; }
  if (G.stones <= 0) return;
  if (G.throwT > 0) return;
  G.stones--; refreshCtx(); vib(15); G.throwT = 0.6; G.throwPending = true; G.yaw = G.camYaw;
}
function releaseStone() {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), M.arch);
  const fx = Math.sin(G.camYaw), fz = Math.cos(G.camYaw), d = throwDist(), T2 = 0.6;
  if (hand.R) hand.R.getWorldPosition(m.position); else m.position.set(G.pos.x + fx * 0.4, 1.5 + G.y, G.pos.y + fz * 0.4);
  scene.add(m);
  const vy = (0.06 - m.position.y + 0.5 * GRAV * T2 * T2) / T2, sp = (d - 0.4) / T2;
  const trail = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false, opacity: 0.5 })); trail.scale.setScalar(0.5); m.add(trail);
  flying.push({ kind: 'stone', m, vel: new THREE.Vector3(fx * sp, vy, fz * sp), life: 4 });
  play('throw', 0.9) || noiseHit(0.12, 900, 1, 0.12);

}
$('pauseBtn').addEventListener('click', () => { sfx.tap(); pauseGame(); });
function pauseGame() { if (!G.playing || G.won || G.dead) return; if ($('mRiddle').classList.contains('on')) return; G.paused = true; openModal('mPause'); }
$('pResume').onclick = () => { sfx.tap(); closeModal('mPause'); G.paused = false; };
$('pRestart').onclick = () => { sfx.tap(); closeModal('mPause'); startLevel(G.lvl); };
$('pLeave').onclick = () => { sfx.tap(); closeModal('mPause'); G.playing = false; show('map'); };
$('pGuide').onclick = () => { sfx.tap(); closeModal('mPause'); openGuide(() => { show('game'); openModal('mPause'); }); };
$('hintBtn').addEventListener('click', () => { if (!G.playing || G.won || G.dead || G.paused) return; sfx.tap(); G.paused = true; refreshHintPrices(); openModal('mHint'); });
$('hClose').onclick = () => { closeModal('mHint'); G.paused = false; };
const payOrAd = (cost, done) => { if (save.coins >= cost) { save.coins -= cost; persist(); toast(`-${cost} coins`); done(); } else showAd(done); };
function refreshHintPrices() {
  const tag = (cost) => (save.coins >= cost ? `${cost} coins` : 'Ad');
  $('hFeetTag').textContent = tag(60); $('hMapTag').textContent = tag(80);
  $('hChalkTag').textContent = save.coins >= 40 ? '40 coins' : 'Need 40 coins';
}
$('hFeet').onclick = () => { closeModal('mHint'); payOrAd(60, () => { showFootprints(); G.paused = false; }); };
$('hMap').onclick = () => { closeModal('mHint'); payOrAd(80, () => { G.mapT = 3; drawMinimap(); G.paused = false; }); };
$('hChalk').onclick = () => { if (save.coins < 40) { toast('Not enough coins yet. Idols and chests give coins.'); return; } save.coins -= 40; persist(); G.marks += 3; $('chalkBadge').textContent = G.marks; closeModal('mHint'); G.paused = false; toast('+3 chalk'); };
// rewarded ads: real AdMob ads through the Android app when available, a placeholder in the browser
let adCb = null;
window.bbAdResult = (ok) => { closeModal('adfake'); const cb = adCb; adCb = null; if (ok && cb) cb(); else if (!ok) toast('The ad did not finish, so there is no reward.'); };
function showAd(done) {
  if (window.BBAds && window.BBAds.isReady && window.BBAds.isReady()) { adCb = done; window.BBAds.show(); return; }
  if (window.BBAds && window.BBAds.load) window.BBAds.load();
  openModal('adfake'); const bar = $('adbar'); let t = 0;
  const iv = setInterval(() => { t += 0.1; bar.style.width = `${Math.min(100, (t / 2.5) * 100)}%`; if (t >= 2.5) { clearInterval(iv); closeModal('adfake'); bar.style.width = '0'; done(); } }, 100);
}

// ---------------------------------------------------------------- chalk marks
const chalkTex = {};
function placeMark() {
  if (!G.playing || G.paused || G.won || G.dead) return;
  if (G.marks <= 0) { toast('No chalk left. Buy more in the Hint menu.'); return; }
  chalkTex.arrow ||= chalkTexture('arrow'); chalkTex.cross ||= chalkTexture('cross');
  const c = cellOf(G.pos.x, G.pos.y), center = cpos(c);
  const d = ((Math.round(Math.atan2(Math.sin(G.yaw), -Math.cos(G.yaw)) / (Math.PI / 2)) % 4) + 4) % 4;
  const fwd = dirVec(d);
  let pos, nrm, xAxis, kind;
  if (!open(c, d)) { kind = 'cross'; nrm = fwd.clone().negate(); pos = center.clone().add(fwd.clone().multiplyScalar(C / 2 - WT / 2 - 0.02)); pos.y = 1.55; xAxis = new THREE.Vector3(-nrm.z, 0, nrm.x); }
  else {
    const side = [(d + 1) % 4, (d + 3) % 4].find((k) => !open(c, k));
    if (side !== undefined) { const sv = dirVec(side); kind = 'arrow'; nrm = sv.clone().negate(); pos = center.clone().add(sv.multiplyScalar(C / 2 - WT / 2 - 0.02)); pos.y = 1.45; xAxis = fwd.clone(); }
    else { kind = 'arrow'; nrm = new THREE.Vector3(0, 1, 0); pos = new THREE.Vector3(G.pos.x, 0.02, G.pos.y).add(fwd.clone().multiplyScalar(1.0)); xAxis = fwd.clone(); }
  }
  const yAxis = new THREE.Vector3().crossVectors(nrm, xAxis);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: chalkTex[kind], transparent: true, depthWrite: false, color: 0xd8d2c6, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, nrm)); m.position.copy(pos);
  const old = marks.findIndex((k) => k.position.distanceTo(pos) < 0.8); if (old >= 0) { scene.remove(marks[old]); marks.splice(old, 1); G.marks++; }
  scene.add(m); marks.push(m); G.marks--; $('chalkBadge').textContent = G.marks;
  sfx.chalk(); vib(25);
}

// ---------------------------------------------------------------- hints
function showFootprints() {
  footprints.forEach((f) => scene.remove(f)); footprints = [];
  const path = bfsPath(cellOf(G.pos.x, G.pos.y), L.exit); let turns = 0, lastD = null;
  const mat = new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,170,80,1)', 'rgba(255,120,30,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 1; i < path.length; i++) {
    const a = cpos(path[i - 1]), b = cpos(path[i]); const d = `${Math.sign(b.x - a.x)},${Math.sign(b.z - a.z)}`;
    if (lastD && d !== lastD) { turns++; if (turns > 2) break; } lastD = d;
    for (const t of [0.3, 0.75]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), mat); f.rotation.x = -Math.PI / 2; f.position.set(a.x + (b.x - a.x) * t, 0.03, a.z + (b.z - a.z) * t); scene.add(f); footprints.push(f); }
  }
  G.feetT = 14; toast('Follow the glowing steps. They do not warn you about traps.');
}
function drawMinimap() {
  const cv = $('minimap'), g = cv.getContext('2d'), S = cv.width / n;
  g.fillStyle = '#0b0807'; g.fillRect(0, 0, cv.width, cv.height); g.strokeStyle = '#c9a97a'; g.lineWidth = 3; g.lineCap = 'square'; g.beginPath();
  for (let c = 0; c < n * n; c++) { const x = (c % n) * S, y = Math.floor(c / n) * S; if (!open(c, 0)) { g.moveTo(x, y); g.lineTo(x + S, y); } if (!open(c, 3)) { g.moveTo(x, y); g.lineTo(x, y + S); } if (c % n === n - 1 && !open(c, 1)) { g.moveTo(x + S, y); g.lineTo(x + S, y + S); } if (Math.floor(c / n) === n - 1 && !open(c, 2)) { g.moveTo(x, y + S); g.lineTo(x + S, y + S); } }
  g.stroke();
  marks.forEach((m) => { g.fillStyle = '#eee6d6'; g.fillRect((m.position.x / C + 0.5) * S - 3, (m.position.z / C + 0.5) * S - 3, 6, 6); });
  g.fillStyle = '#ff9a3c'; g.beginPath(); g.arc((G.pos.x / C + 0.5) * S, (G.pos.y / C + 0.5) * S, S * 0.22, 0, 7); g.fill();
  cv.style.width = cv.style.height = Math.min(window.innerHeight * 0.7, 300) + 'px';
}

// ---------------------------------------------------------------- death and lives
const DEATH = { pit: ['You fell', 'The planks were rotten. Jump over pits next time.'], arrows: ['Arrows found you', 'Duck under arrow walls. Throw stones on plates first.'], boulder: ['Crushed', 'Cut ropes with your sword instead of walking into them.'], lamp: ['Your lamp went out', 'The lamp is your time. When it dies, so do you.'] };
function die(why) {
  if (G.dead || G.won) return;
  G.dead = true; G.deadWhy = why; G.lives--; G.livesLost++;
  vib([60, 40, 200]); if (why === 'lamp') sfx.snuff(); else { play('door', 0.6, 0, 0.5) || noiseHit(0.5, 200, 0.8, 0.5, 'lowpass'); }
  setTimeout(() => { $('fadeTxt').textContent = DEATH[why][0]; $('fade').classList.add('on'); }, why === 'pit' ? 700 : 350);
  setTimeout(() => {
    hearts(); G.paused = true;
    const out = G.lives <= 0;
    $('dTitle').textContent = out ? 'The labyrinth has taken you' : DEATH[why][0];
    $('dWhy').textContent = out ? 'No lives left in this level.' : DEATH[why][1];
    $('dHearts').innerHTML = $('hearts').innerHTML;
    $('dGo').innerHTML = out ? '<svg class="icon"><use href="#i-replay"/></svg>Restart level' : '<svg class="icon"><use href="#i-play"/></svg>Try again';
    $('fadeTxt').textContent = ''; openModal('mDied');
  }, 2000);
}
$('dGo').onclick = () => { sfx.tap(); closeModal('mDied'); if (G.lives <= 0) startLevel(G.lvl); else { spawn(); G.paused = false; } };
$('dAd').onclick = () => { closeModal('mDied'); showAd(() => { G.lives++; spawn(); G.paused = false; toast('+1 life'); }); };
$('dLeave').onclick = () => { closeModal('mDied'); G.playing = false; show('map'); };

// ---------------------------------------------------------------- win
function win() {
  G.won = true; play('gate', 1) || play('door', 1) || sfx.chest(); vib([40, 60, 40]);
  const frac = G.oil / G.oilMax, stars = Math.max(1, (frac > 0.45 ? 3 : frac > 0.2 ? 2 : 1) - (G.livesLost >= 2 ? 1 : 0));
  const coins = 80 + 20 * stars + 5 * G.marks + 25 * G.idols;
  save.coins += coins; if (stars === 3) save.souls += 1; save.stars[G.lvl] = Math.max(save.stars[G.lvl] || 0, stars);
  save.unlocked = Math.max(save.unlocked || 1, Math.min(5, G.lvl + 1));
  if (meta().reward === 'sword') save.sword = true;
  persist();
  setTimeout(() => {
    $('winStars').innerHTML = [0, 1, 2].map((k) => STAR(k < stars, 'calc(var(--u)*8)')).join('');
    $('winKicker').textContent = `CHAPTER 1 · LEVEL ${G.lvl}`;
    $('wTime').textContent = fmt(G.time); $('wOil').textContent = `${Math.round(frac * 100)}%`; $('wMarks').textContent = `${G.marks} · +${5 * G.marks}`; $('wCoins').textContent = `+${coins}`;
    $('chestName').textContent = meta().statueName.toUpperCase();
    const bits = [];
    if (G.idols) bits.push(`${G.idols} idol${G.idols > 1 ? 's' : ''} · +${25 * G.idols}`);
    if (G.chestBonus) bits.push(`chest · +${G.chestBonus}`);
    if (meta().reward === 'sword') bits.push('you carry the Sword of Kaal now');
    if (stars === 3) bits.push('+1 soul');
    $('chestNote').textContent = bits.join(' · ') || meta().line;
    const walked = G.path.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - G.path[i - 1][0], p[1] - G.path[i - 1][1]) : 0), 0) / C;
    $('wPathTxt').textContent = `You walked ${Math.round(walked)} tiles. The shortest route was ${L.path.length - 1}.`;
    drawStatueCard(); animatePath(); G.lastCoins = coins; $('wDouble').disabled = false; $('wDouble').style.opacity = 1;
    $('wNext').style.display = G.lvl < 5 ? '' : 'none';
    openModal('mWin');
  }, 2600);
}
// the popup shows a render of the hall's statue
function drawStatueCard() {
  const cv = $('chestCanvas'), g = cv.getContext('2d');
  const prev = { pos: camera.position.clone(), q: camera.quaternion.clone(), aspect: camera.aspect };
  try {
    const sp = exitPos.clone(); const back = new THREE.Vector3(hall.f[0], 0, hall.f[1]);
    const statueAt = hall.statueAt, h = hall.H;
    camera.aspect = cv.width / cv.height; camera.updateProjectionMatrix();
    camera.position.copy(statueAt).add(back.clone().multiplyScalar(-h * 1.15)); camera.position.y = h * 0.5 + 2.4; camera.lookAt(statueAt.x, h * 0.55 + 2.4, statueAt.z);
    veer.visible = false; renderer.render(scene, camera); veer.visible = true;
    g.clearRect(0, 0, cv.width, cv.height); g.drawImage(renderer.domElement, 0, 0, renderer.domElement.width, renderer.domElement.height, 0, 0, cv.width, cv.height);
    g.strokeStyle = '#c98a3a'; g.lineWidth = 6; g.strokeRect(3, 3, cv.width - 6, cv.height - 6);
  } catch (e) {}
  camera.position.copy(prev.pos); camera.quaternion.copy(prev.q); camera.aspect = prev.aspect; camera.updateProjectionMatrix();
}
function animatePath() {
  const cv = $('pathCanvas'), g = cv.getContext('2d'), S = cv.width / n; let t0 = performance.now();
  const frame = () => {
    const k = Math.min(1, (performance.now() - t0) / 2200);
    g.fillStyle = '#120d0b'; g.fillRect(0, 0, cv.width, cv.height); g.strokeStyle = '#4a3a2e'; g.lineWidth = 2; g.beginPath();
    for (let c = 0; c < n * n; c++) { const x = (c % n) * S, y = Math.floor(c / n) * S; if (!open(c, 0)) { g.moveTo(x, y); g.lineTo(x + S, y); } if (!open(c, 3)) { g.moveTo(x, y); g.lineTo(x, y + S); } if (c % n === n - 1 && !open(c, 1)) { g.moveTo(x + S, y); g.lineTo(x + S, y + S); } if (Math.floor(c / n) === n - 1 && !open(c, 2)) { g.moveTo(x, y + S); g.lineTo(x + S, y + S); } }
    g.stroke(); g.strokeStyle = '#ff9a3c'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
    const upto = Math.max(1, Math.floor(G.path.length * k)); for (let i = 0; i < upto; i++) { const [x, z] = G.path[i]; const px = (x / C + 0.5) * S, pz = (z / C + 0.5) * S; i ? g.lineTo(px, pz) : g.moveTo(px, pz); } g.stroke();
    const s = cpos(L.start), e = cpos(L.exit); g.fillStyle = '#4ade80'; g.beginPath(); g.arc((s.x / C + 0.5) * S, (s.z / C + 0.5) * S, 5, 0, 7); g.fill(); g.fillStyle = '#e0483c'; g.fillRect((e.x / C + 0.5) * S - 5, (e.z / C + 0.5) * S - 5, 10, 10);
    if (k < 1 && $('mWin').classList.contains('on')) requestAnimationFrame(frame);
  };
  frame();
}
$('wNext').onclick = () => { sfx.tap(); closeModal('mWin'); G.playing = false; show('map'); openCard(G.lvl + 1); };
$('wReplay').onclick = () => { sfx.tap(); closeModal('mWin'); startLevel(G.lvl); };
$('wMap').onclick = () => { sfx.tap(); closeModal('mWin'); G.playing = false; show('map'); if (G.lvl === 5) toast('Chapter 1 complete. Chapter 2 is coming soon.', 4000); };
$('wDouble').onclick = () => { if ($('wDouble').disabled) return; showAd(() => { save.coins += G.lastCoins; persist(); $('wCoins').textContent = `+${G.lastCoins * 2}`; $('wDouble').disabled = true; $('wDouble').style.opacity = 0.5; }); };

// Android back button (called from the app wrapper)
window.bbBack = () => {
  const openM = [...document.querySelectorAll('.modal.on')].filter((m) => m.id !== 'adfake');
  if (openM.length) { const m = openM[openM.length - 1]; if (m.id === 'mPause') { closeModal('mPause'); G.paused = false; } else if (m.id === 'mHint') { closeModal('mHint'); G.paused = false; } else if (m.id === 'mCard') closeModal('mCard'); else if (m.id === 'mRiddle') $('rdGo').click(); return true; }
  if (current === 'game') { pauseGame(); return true; }
  if (current === 'guide') { $('guideBack').click(); return true; }
  if (['map', 'hero', 'settings'].includes(current)) { show('home'); return true; }
  return false;
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (current === 'game') pauseGame(); if (ac) ac.suspend(); } else if (ac) ac.resume(); });

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock(); let acc = 0;
const GRAV = 11;
function update(dt) {
  if (!G.playing || G.paused) { if (veer && current === 'game') pose(dt, 0); return; }
  const t = G.time;
  if (G.dead) {   // falling into a pit, or frozen after a hit
    if (G.deadWhy === 'pit') { G.fall += dt; G.y -= dt * (2 + G.fall * 9); veer.position.y = G.y; }
    camera.lookAt(veer.position.x, veer.position.y + 1, veer.position.z); stepFlying(dt); stepBoulders(dt); return;
  }
  G.time += dt;
  // movement
  let sx = stick.x, sy = stick.y;
  if (G.keys) { if (G.keys.w || G.keys.arrowup) sy = -1; if (G.keys.s || G.keys.arrowdown) sy = 1; if (G.keys.a || G.keys.arrowleft) sx = -1; if (G.keys.d || G.keys.arrowright) sx = 1; if (G.keys.q) G.camYaw += dt * 2; if (G.keys.e) G.camYaw -= dt * 2; }
  const mag = Math.min(1, Math.hypot(sx, sy));
  const fx = Math.sin(G.camYaw), fz = Math.cos(G.camYaw);
  let mx = fx * -sy + -fz * sx, mz = fz * -sy + fx * sx;
  G.run = (stick.run || (G.keys && G.keys.r)) && !G.duck;
  const base = G.duck ? 1.5 : G.run ? 3.6 : 1.9;
  let speed = G.won ? 0 : mag < 0.12 ? 0 : base * (G.run ? 1 : mag);
  if (G.y > 0.001) speed = Math.max(speed, G.airSpeed || 0);   // keep momentum in the air
  if (speed > 0) {
    if (!G.moved) { G.moved = true; }
    const ml = Math.hypot(mx, mz) || 1; if (mag > 0.12) { mx /= ml; mz /= ml; G.mv = [mx, mz]; } else if (G.mv) [mx, mz] = G.mv;
    G.pos.x += mx * speed * dt; G.pos.y += mz * speed * dt; collide(G.pos);
    const target = Math.atan2(mx, mz); let dy = target - G.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); G.yaw += dy * Math.min(1, dt * 7);
    if (G.y <= 0.001) { G.stepT -= dt * speed; if (G.stepT <= 0) { sfx.step(); G.stepT = G.run ? 1.5 : 2.0; } }
  }
  // jump arc
  if (G.vy !== 0 || G.y > 0) { if (G.y <= 0.001 && G.vy > 0) G.airSpeed = speed; G.y += G.vy * dt; G.vy -= GRAV * dt; if (G.y <= 0) { G.y = 0; G.vy = 0; G.airSpeed = 0; noiseHit(0.08, 300, 1, 0.2, 'lowpass'); } }
  G.duckAmt += ((G.duck ? 1 : 0) - G.duckAmt) * Math.min(1, dt * 12);
  G.speed += (speed - G.speed) * Math.min(1, dt * 8);
  G.lookIdle += dt;
  if (G.lookIdle > 1.8 && speed > 0) { let d = G.yaw - G.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); G.camYaw += d * Math.min(1, dt * 0.8); G.pitch *= 1 - Math.min(1, dt * 0.6); }
  G.pathT += dt; if (G.pathT > 0.25) { G.pathT = 0; G.path.push([G.pos.x, G.pos.y]); }
  // the lamp is the clock
  G.oil -= dt; const frac = Math.max(0, G.oil / G.oilMax);
  $('oilbar').style.width = `${frac * 100}%`; $('oiltime').textContent = fmt(G.oil);
  $('oil').classList.toggle('low', frac < 0.2);
  lanternLight.intensity = 6 + 9 * Math.min(1, Math.max(frac, 0.15)) + Math.sin(t * 20) * 0.25;
  if (frac < 0.2) { G.heartT -= dt; if (G.heartT <= 0) { sfx.heart(); G.heartT = 1.6 + frac * 4; } }
  if (G.oil <= 0) { die('lamp'); return; }
  stepTraps(dt); if (G.dead) return;
  stepFlying(dt); stepBoulders(dt); if (G.dead) return;
  // pickups
  pickups.forEach((p) => {
    if (p.taken) return; if (p.idol) p.idol.rotation.y += dt;
    if (Math.hypot(G.pos.x - p.x, G.pos.y - p.z) < 1.3) { p.taken = true; scene.remove(p.g); vib(20);
      if (p.kind === 'stones') { G.stones += 3; refreshCtx(); tone(660, 0.12, 0.08, 'triangle'); toast('+3 stones. Throw them to set off traps safely.'); }
      else { G.idols++; [784, 988, 1175].forEach((f, i) => tone(f, 0.4, 0.08, 'triangle', i * 0.08)); toast(`Golden idol · +25 coins (${G.idols}/${L.idols.length})`); } }
  });
  if (G.ctxT === undefined || (G.ctxT -= dt) <= 0) { G.ctxT = 0.25; refreshCtx(); const r = nearRope(); if (r) tipOnce(save.sword ? 'rope' : 'ropeNoSword', save.sword ? 'Rope trap! Press Cut to slice it with your sword.' : 'Rope trap! Touching it releases a boulder. Find another way.'); }
  // chest
  if (chest && !G.chestOpen && Math.hypot(G.pos.x - chest.position.x, G.pos.y - chest.position.z) < 1.9) {
    G.chestOpen = true; sfx.chest(); vib(30);
    if (meta().reward === 'sword') { save.sword = true; persist(); tip('You found the Sword of Kaal. Use it to cut rope traps.', 4000); }
    else { save.coins += 50; G.chestBonus = 50; persist(); toast('Treasure chest · +50 coins', 2200); }
  }
  if (!G.won && hall && Math.hypot(G.pos.x - exitPos.x, G.pos.y - exitPos.z) < 2.6) win();
  if (hall) {
    if (G.won && hall.open < 1) { hall.open = Math.min(1, hall.open + dt * 0.45); const e = 1 - Math.pow(1 - hall.open, 3); hall.doors.forEach((d) => { d.hinge.rotation.y = d.sd * 1.45 * e; }); if (hall.gate) hall.light.material.opacity = e; }
    hall.fires.forEach((fi) => { const k = 1 + Math.sin(t * 7 + fi.ph) * 0.08 + Math.sin(t * 13 + fi.ph) * 0.04; fi.fs.scale.set(1.6 * k, 2.4 * k, 1); });
    hall.warm.intensity = 22 * (1 + Math.sin(t * 9) * 0.08);
    const ih = inHall(); scene.fog.far += ((ih ? 70 : 30) - scene.fog.far) * Math.min(1, dt * 2); scene.fog.near += ((ih ? 8 : 6) - scene.fog.near) * Math.min(1, dt * 2);
    if (ih && !hall.introDone) { hall.introDone = true; G.introT = 5; const mt = meta();
      playHallMusic('hall_' + G.lvl); if (mt.sound) play(mt.sound, 0.9);
      setTimeout(() => { if (G.playing && current === 'game') play(mt.voice, 1); }, mt.sound ? 1800 : 900);
      tip(`${mt.statueName}: "${mt.say}"`, 7500); }
    if (G.introT > 0) { G.introT -= dt; const sx2 = hall.statueAt.x - G.pos.x, sz2 = hall.statueAt.z - G.pos.y, dd = Math.hypot(sx2, sz2);
      let dyaw = Math.atan2(sx2, sz2) - G.camYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); G.camYaw += dyaw * Math.min(1, dt * 1.5);
      G.pitch += (Math.min(0.7, Math.atan2(hall.H * 0.55, dd)) - G.pitch) * Math.min(1, dt * 1.5); G.lookIdle = 0; }
    chains.forEach((c) => { c.g.rotation.z = Math.sin(t * 0.7 + c.ph) * 0.03; c.g.rotation.x = Math.cos(t * 0.5 + c.ph) * 0.03; });
    mists.forEach((m) => { m.s.position.x = m.bx + Math.sin(t * 0.15 + m.ph) * 1.5; m.s.position.z = m.bz + Math.cos(t * 0.12 + m.ph) * 1.5; });
  }
  if (chest && G.chestOpen && G.chestAnim < 1) { G.chestAnim = Math.min(1, G.chestAnim + dt * 1.2); chestLid.rotation.x = -1.9 * G.chestAnim; chestGlow.material.opacity = 0.6 + G.chestAnim; chestGlow.scale.setScalar(2.2 + G.chestAnim * 1.5); }
  if (G.feetT > 0) { G.feetT -= dt; if (G.feetT <= 0) { footprints.forEach((f) => scene.remove(f)); footprints = []; } }
  if (G.mapT > 0) { G.mapT -= dt; $('minimap').classList.toggle('on', G.mapT > 0); if (G.mapT > 0) drawMinimap(); }
  G.creepT = (G.creepT ?? 10) - dt; if (G.creepT <= 0) { sfx.creepy(); G.creepT = 12 + Math.random() * 16; }
  drips.forEach((d) => { d.t += dt; if (!d.s) { d.s = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), M.ice); scene.add(d.s); } const k = (d.t % 1.6) / 1.6; d.s.position.set(d.x, d.top - k * k * d.top, d.z); });
  stepParticles(dt);
  if (!aimRing || aimRing.parent !== scene) { aimRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.4, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false })); aimRing.rotation.x = -Math.PI / 2; scene.add(aimRing); }
  aimRing.visible = G.stones > 0 && !nearRope();
  if (aimRing.visible) { const d = throwDist(); aimRing.position.set(G.pos.x + Math.sin(G.camYaw) * d, 0.03, G.pos.y + Math.cos(G.camYaw) * d); aimRing.material.opacity = 0.25 + 0.12 * Math.sin(t * 4); }
  // hero + camera
  veer.position.set(G.pos.x, G.y, G.pos.y); veer.rotation.y = G.yaw;
  if (G.throwT > 0) { G.throwT -= dt; if (G.throwPending && G.throwT <= 0.3) { G.throwPending = false; releaseStone(); } }
  veer.position.y = G.y - G.duckAmt * 0.4;
  pose(dt, G.speed, G.duckAmt, G.y > 0.05 ? 1 : 0, G.throwT > 0 ? 1 - G.throwT / 0.6 : -1);
  if (swingT > 0) { swingT -= dt; swordHand.visible = true; if (hand.R) { hand.R.getWorldPosition(_v2); swordHand.position.copy(_v2); swordHand.rotation.set(0, G.yaw + (0.45 - swingT) * 6 - 1.2, 0.2); } } else swordHand.visible = false;
  const DIST = 5.0, head = new THREE.Vector3(G.pos.x, 1.7 + G.y, G.pos.y);
  let cx = G.pos.x - Math.sin(G.camYaw) * DIST, cz = G.pos.y - Math.cos(G.camYaw) * DIST;
  const hit = rayHit(G.pos.x, G.pos.y, cx, cz); const k = Math.max(0.3, hit - 0.06);
  cx = G.pos.x + (cx - G.pos.x) * k; cz = G.pos.y + (cz - G.pos.y) * k;
  const ch = Math.max(0.9, 2.8 + (1 - k) * 1.4 - G.pitch * 1.4 + G.y * 0.6 - G.duckAmt * 0.6);
  camera.position.lerp(_v.set(cx, ch, cz), Math.min(1, dt * 4.5));
  camLook.lerp(_v2.set(head.x + Math.sin(G.camYaw) * 4.5, 1.2 + G.y * 0.5 + Math.tan(G.pitch) * 6, head.z + Math.cos(G.camYaw) * 4.5), Math.min(1, dt * 6)); camera.lookAt(camLook);
  // torches: flicker, and the real lights go to the nearest ones
  torches.forEach((tc) => { const f = 1 + Math.sin(t * 9 + tc.ph) * 0.08 + Math.sin(t * 23 + tc.ph) * 0.05; tc.fl.scale.set(0.55 * f, 0.8 * f, 1); tc.halo.material.opacity = 0.3 + 0.06 * Math.sin(t * 7 + tc.ph); tc.d = tc.pos.distanceToSquared(_v.set(G.pos.x, 2, G.pos.y)); });
  braziers.forEach((b) => { const f = 1 + Math.sin(t * (b.good ? 5 : 9) + b.ph) * 0.07; b.f.scale.set(1.0 * f, 1.5 * f, 1); });
  const near = torches.slice().sort((a, b) => a.d - b.d);
  torchLights.forEach((l, i) => { const tc = near[i]; if (tc) { l.position.copy(tc.pos); l.intensity = 26 * (1 + Math.sin(t * 11 + tc.ph) * 0.1); } else l.intensity = 0; });
}
function stepTraps(dt) {
  const grounded = G.y < 0.15;
  for (const t of traps) {
    const [u, v] = localUV(t, G.pos.x, G.pos.y), inCorr = Math.abs(v) < FREE / 2 + 0.2;
    const near = Math.abs(u) < 3.5 && inCorr;
    if (t.type === 'pit') {
      if (near) tipOnce('pit' + (L.vis > 0.5 ? '' : 'h'), L.vis > 0.5 ? 'Rotten planks over a pit! Run and press Jump to leap across.' : 'Something about this floor looks wrong...');
      if (Math.abs(u) < 0.9 && inCorr && grounded) { t.state = 'broken'; t.parts.forEach((p) => { p.userData.fall = 1; }); G.fall = 0; die('pit'); return; }
    } else if (t.type === 'plate') {
      if (t.state === 'armed' && Math.abs(u) < 0.65 && Math.abs(v) < 0.65 && grounded) { t.state = 'fired'; t.timer = 0.35; t.plate.position.y = 0.0; t.glows.forEach((g2) => { g2.visible = true; }); play('click', 1) || noiseHit(0.1, 700, 2, 0.4); }
      if (t.state === 'fired' && t.timer > 0) { t.timer -= dt; if (t.timer <= 0) { fireArrows(t, [-1, 1], 1.3); t.state = 'spent'; t.glows.forEach((g2) => { g2.visible = false; }); } }
      if (Math.abs(u) < 7 && inCorr && t.state === 'armed' && L.vis > 0.4) tipOnce('plate', 'Arrow holes in both walls... part of this floor must be a trap. Throw a stone ahead.');
    } else if (t.type === 'arrows') {
      t.timer += dt;
      if (Math.abs(u) < 10 && inCorr) tipOnce('arrows', 'Arrow wall ahead! Watch the holes glow red, then hold Duck to pass under.');
      if (t.timer > t.period - 0.6 && !t.clicked) { t.clicked = true; t.glows.forEach((g2) => { g2.visible = true; }); if (Math.abs(u) < 12) play('click', 0.7) || noiseHit(0.06, 3000, 4, 0.2); }
      if (t.timer >= t.period) { t.timer = 0; t.clicked = false; t.glows.forEach((g2) => { g2.visible = false; }); if (Math.abs(u) < 14) fireArrows(t, [t.side], 1.45); }
    } else if (t.type === 'rope') {
      if (t.state === 'armed' && Math.abs(u) < 0.55 && inCorr) snapRope(t, u);
    }
    t.parts.forEach((p) => { if (p.userData.fall) { p.userData.fall += dt; p.position.y -= dt * p.userData.fall * 6; p.rotation.x += dt * 2; if (p.position.y < -4) p.visible = false; } });
  }
}
function stepFlying(dt) {
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i]; f.life -= dt;
    if (f.kind === 'arrow') {
      f.m.position.addScaledVector(f.vel, dt);
      if (!G.dead && !G.won) { const d = Math.hypot(f.m.position.x - G.pos.x, f.m.position.z - G.pos.y); const headH = 1.75 * (1 - G.duckAmt * 0.45) + G.y;
        if (d < 0.45 && f.m.position.y < headH && f.m.position.y > G.y + 0.3) { die('arrows'); } }
      if (f.life <= 0 && !f.stuck) { f.stuck = true; f.vel.set(0, 0, 0); if (f.streak) f.streak.visible = false; if (f.u === 0 && Math.hypot(f.m.position.x - G.pos.x, f.m.position.z - G.pos.y) < 16) play('arrowhit', 0.5, 0, 0.9 + Math.random() * 0.2); }
      if (f.life < -2.4) { scene.remove(f.m); flying.splice(i, 1); }
    } else if (f.kind === 'stone') {
      f.vel.y -= GRAV * dt; f.m.position.addScaledVector(f.vel, dt); f.m.rotation.x += dt * 8;
      const p2 = new THREE.Vector2(f.m.position.x, f.m.position.z); const before = p2.clone(); collide(p2);
      if (p2.distanceTo(before) > 0.001) { f.vel.x *= -0.3; f.vel.z *= -0.3; f.m.position.x = p2.x; f.m.position.z = p2.y; noiseHit(0.05, 1500, 2, 0.15); }
      if (f.m.position.y <= 0.06) {
        f.m.position.y = 0.06; noiseHit(0.07, 1100, 2, 0.25);
        for (const t of traps) { const [u, v] = localUV(t, f.m.position.x, f.m.position.z);
          if (t.type === 'plate' && t.state === 'armed' && Math.abs(u) < 0.8 && Math.abs(v) < 0.8) { t.state = 'fired'; t.timer = 0.35; t.plate.position.y = 0; t.glows.forEach((g2) => { g2.visible = true; }); play('click', 1); tip('Click! A hidden plate. Arrows!', 2000); }
          if (t.type === 'pit' && t.state === 'armed' && Math.abs(u) < 1.0 && Math.abs(v) < FREE / 2) { t.state = 'broken'; t.parts.forEach((p) => { p.userData.fall = 1; }); tip('The planks gave way. A pit! Jump over it.', 2500); play('door', 0.4, 0, 1.6); }
          if (t.type === 'rope' && t.state === 'armed' && Math.abs(u) < 0.5 && Math.abs(v) < FREE / 2) snapRope(t, -Math.sign(localUV(t, G.pos.x, G.pos.y)[0]) || 1);
        }
        f.kind = 'rest'; f.life = 6;
      }
    } else if (f.life <= 0) { scene.remove(f.m); flying.splice(i, 1); }
  }
}
function stepBoulders(dt) {
  for (const b of boulders) {
    if (b.done) continue; if (b.delay > 0) { b.delay -= dt; continue; }
    b.speed = Math.min(8, b.speed + dt * 6);
    const dv = dirVec(b.dir), step = b.speed * dt;
    const c = cellOf(b.m.position.x, b.m.position.z), center = cpos(c);
    const ahead = (b.m.position.x - center.x) * dv.x + (b.m.position.z - center.z) * dv.z;
    if (!open(c, b.dir) && ahead > C / 2 - WT / 2 - 1.4) { b.done = true; play('door', 0.8, 0, 0.5) || noiseHit(0.4, 150, 0.8, 0.5, 'lowpass'); vib(80); continue; }
    b.m.position.addScaledVector(dv, step); b.m.rotation.x += dv.z * step / 1.3; b.m.rotation.z -= dv.x * step / 1.3;
    if (!G.dead && Math.hypot(b.m.position.x - G.pos.x, b.m.position.z - G.pos.y) < 1.6) die('boulder');
  }
}
function loop() {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, clock.getDelta());
  if (save.settings.bat) { acc += dt; if (acc < 1 / 30) return; dt = acc; acc = 0; }
  if (current === 'game' && scene) { update(dt); renderer.render(scene, camera); }
  else if (current === 'hero' && veer) { veer.rotation.y += dt * 0.4; pose(dt, 0); renderer.render(heroScene, heroCam); }
}
loop();
window.__bb = { get veerAnims() { return veerAnims; }, G, save, startLevel, show, get veer() { return veer; }, bones, THREE, get scene() { return scene; }, get L() { return L; }, get hall() { return hall; }, get exitPos() { return exitPos; }, get traps() { return traps; }, PROPS, die, jump, useCtx, spawn }; // for testing
