// Gestão de ecrãs, menus, avatar, configurações, Solo, lobby e HUD (tudo o que é DOM).
import * as THREE from 'three';
import { buildAvatar, setHeldWeapon, SUIT_COLORS, PATTERNS, OUTFITS, HATS, BACKS,
  PATTERN_LABELS, OUTFIT_LABELS, HAT_LABELS, BACK_LABELS, colorIdToHex } from './avatar.js';
import { WEAPON_SKINS } from './weapons.js';
import { buildMap, listMaps, getMapLabel } from './maps.js';
import { MODES, MODE_KEYS, MODE_HELP, SUBMODES, TEAM_INFO, GUN_LADDER, resolveSubs } from './rules.mjs';

const LS_AVATAR = 'limpezes_avatar_v1';
const LS_SETTINGS = 'limpezes_settings_v1';
const LS_SOLO = 'limpezes_solo_v1';
const BOT_COUNTS = [3, 5, 7, 9];
const $ = id => document.getElementById(id);

// Tudo o que vem de outros jogadores (nomes) entra sempre como texto, nunca como HTML.
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

function restore(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
}

export function loadAvatar() {
  const defaults = {
    color: 'azul', pattern: 'liso', outfit: 'nenhum', hat: 'nenhum', back: 'mochila',
    weaponSkin: 'padrao', name: 'Jogador' + Math.floor(Math.random() * 999)
  };
  // Avatares guardados antes não têm os campos novos: completa-os.
  return { ...defaults, ...(restore(LS_AVATAR) || {}) };
}
export function saveAvatar(a) { store(LS_AVATAR, a); }

export function loadSettings() {
  return { sens: 50, vol: 70, fov: 75, quality: 'media', ...(restore(LS_SETTINGS) || {}) };
}
export function saveSettings(s) { store(LS_SETTINGS, s); }

export function loadSolo() {
  const solo = { mode: 'ffa', subs: {}, map: 'random', bots: 5, boss: 'sorte', ...(restore(LS_SOLO) || {}) };
  if (!MODES[solo.mode]) solo.mode = 'ffa';
  if (!BOT_COUNTS.includes(solo.bots)) solo.bots = 5;
  if (solo.map !== 'random' && !listMaps().some(m => m.key === solo.map)) solo.map = 'random';
  solo.subs = solo.subs || {};
  return solo;
}

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = $(id);
  if (el) el.classList.add('active');
}

// --------------------------- Fundo animado do menu ---------------------------
export function initMenuBackground() {
  const canvas = $('bg-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
  renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 160);
  buildMap(scene, 'casa_banho');

  let t = 0;
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function loop() {
    if ($('screen-main').classList.contains('active')) {
      t += 0.0028;
      camera.position.set(Math.cos(t) * 22, 6 + Math.sin(t * 0.6) * 1.5, Math.sin(t) * 22);
      camera.lookAt(0, 1.5, 0);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(loop);
  }
  loop();
}

// --------------------------- Editor de Avatar ---------------------------
export function initAvatarEditor(onChange) {
  const canvas = $('avatar-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03101a);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const dl = new THREE.DirectionalLight(0xffffff, 0.6); dl.position.set(2, 4, 3); scene.add(dl);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
  camera.position.set(0, 1.45, 4.1);
  camera.lookAt(0, 1.15, 0);

  let current = loadAvatar();
  let group = null;
  let rot = 0.5;

  function render3D() {
    if (group) scene.remove(group);
    group = buildAvatar({
      colorHex: colorIdToHex(current.color), pattern: current.pattern,
      outfit: current.outfit, hat: current.hat, back: current.back
    });
    setHeldWeapon(group, 'ak_perfume', current.weaponSkin); // para veres a skin da arma
    group.rotation.y = rot;
    scene.add(group);
  }
  render3D();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function loop() {
    if ($('screen-avatar').classList.contains('active')) {
      rot += 0.01;
      if (group) group.rotation.y = rot;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(loop);
  }
  loop();

  function buildSwatches() {
    const row = $('color-swatches');
    row.innerHTML = '';
    SUIT_COLORS.forEach(c => {
      const el = element('div', 'swatch' + (c.id === current.color ? ' selected' : ''));
      el.style.background = '#' + c.hex.toString(16).padStart(6, '0');
      el.onclick = () => { current.color = c.id; persist(); buildSwatches(); render3D(); };
      row.appendChild(el);
    });
  }

  // Uma fila de botões para cada categoria de personalização.
  const categories = [
    { id: 'pattern-options', field: 'pattern', options: PATTERNS, label: k => PATTERN_LABELS[k] },
    { id: 'outfit-options', field: 'outfit', options: OUTFITS, label: k => OUTFIT_LABELS[k] },
    { id: 'hat-options', field: 'hat', options: HATS, label: k => HAT_LABELS[k] },
    { id: 'back-options', field: 'back', options: BACKS, label: k => BACK_LABELS[k] },
    { id: 'weaponskin-options', field: 'weaponSkin', options: Object.keys(WEAPON_SKINS), label: k => WEAPON_SKINS[k].label }
  ];
  function buildOptionRows() {
    categories.forEach(cat => {
      const row = $(cat.id);
      row.innerHTML = '';
      cat.options.forEach(opt => {
        const btn = element('button', 'opt-btn' + (current[cat.field] === opt ? ' selected' : ''), cat.label(opt));
        btn.onclick = () => { current[cat.field] = opt; persist(); render3D(); buildOptionRows(); };
        row.appendChild(btn);
      });
    });
  }

  const nameInput = $('input-name');
  nameInput.value = current.name;
  nameInput.oninput = () => { current.name = nameInput.value.trim() || 'Jogador'; persist(); };

  function persist() { saveAvatar(current); onChange && onChange(current); }

  buildSwatches(); buildOptionRows();
  onChange && onChange(current);
  return { getAvatar: () => current };
}

// --------------------------- Configurações ---------------------------
export function initSettingsScreen(onChange) {
  const s = loadSettings();
  const sens = $('cfg-sens');
  const vol = $('cfg-vol');
  const fov = $('cfg-fov');
  sens.value = s.sens; vol.value = s.vol; fov.value = s.fov;
  $('val-sens').textContent = s.sens;
  $('val-vol').textContent = s.vol;
  $('val-fov').textContent = s.fov;

  function pickQuality(q) {
    document.querySelectorAll('#quality-options .opt-btn').forEach(b => b.classList.toggle('selected', b.dataset.q === q));
  }
  pickQuality(s.quality);

  function pickHitboxes(on) {
    document.querySelectorAll('#hitbox-options .opt-btn').forEach(b => b.classList.toggle('selected', (b.dataset.h === 'on') === !!on));
  }
  pickHitboxes(s.hitboxes);

  function emit() { saveSettings(s); onChange && onChange(s); }

  sens.oninput = () => { s.sens = Number(sens.value); $('val-sens').textContent = s.sens; emit(); };
  vol.oninput = () => { s.vol = Number(vol.value); $('val-vol').textContent = s.vol; emit(); };
  fov.oninput = () => { s.fov = Number(fov.value); $('val-fov').textContent = s.fov; emit(); };
  document.querySelectorAll('#quality-options .opt-btn').forEach(b => {
    b.onclick = () => { s.quality = b.dataset.q; pickQuality(s.quality); emit(); };
  });
  document.querySelectorAll('#hitbox-options .opt-btn').forEach(b => {
    b.onclick = () => { s.hitboxes = b.dataset.h === 'on'; pickHitboxes(s.hitboxes); emit(); };
  });

  onChange && onChange(s);
  return { getSettings: () => s };
}

// --------------------------- Preparar o Solo ---------------------------
export function initSoloScreen(solo) {
  const wrap = $('solo-options');

  function group(title, choices, current, pick) {
    wrap.appendChild(element('label', null, title));
    const row = element('div', 'option-row');
    for (const [value, label] of choices) {
      const btn = element('button', 'opt-btn' + (value === current ? ' selected' : ''), label);
      btn.dataset.value = value;
      btn.onclick = () => { pick(value); store(LS_SOLO, solo); render(); };
      row.appendChild(btn);
    }
    wrap.appendChild(row);
  }

  function render() {
    const scroll = wrap.scrollTop;
    wrap.innerHTML = '';
    const mode = MODES[solo.mode];
    group('Modo de jogo', MODE_KEYS.map(k => [k, MODES[k].label]), solo.mode, v => { solo.mode = v; });
    wrap.appendChild(element('div', 'mode-help', MODE_HELP[solo.mode]));
    const subs = resolveSubs(solo.mode, solo.subs[solo.mode]);
    for (const key of mode.subs) {
      group(SUBMODES[key].label, SUBMODES[key].options, subs[key], v => { solo.subs[solo.mode] = { ...subs, [key]: v }; });
    }
    if (subs.respawn === 'nao') wrap.appendChild(element('div', 'mode-help', 'Sem respawn: a maré de lixívia vai fechando o mapa.'));
    if (mode.map) group('Mapa', [[mode.map, getMapLabel(mode.map)]], mode.map, () => {});
    else group('Mapa', [['random', '🎲 À sorte'], ...listMaps().map(m => [m.key, m.label])], solo.map, v => { solo.map = v; });
    group('Número de bots', BOT_COUNTS.map(n => [n, String(n)]), solo.bots, v => { solo.bots = v; });
    if (solo.mode === 'boss') {
      group('Quem é o sozinho?', [['sorte', '🎲 À sorte'], ['tu', 'Sou eu'], ['bot', 'Um bot']], solo.boss, v => { solo.boss = v; });
    }
    wrap.scrollTop = scroll;
  }
  render();
}

// --------------------------- Lobby ---------------------------
export function renderLobby(data, myId, onVote) {
  $('lobby-code').textContent = data.code;
  const wrap = $('lobby-players');
  wrap.innerHTML = '';
  data.players.forEach(p => {
    const card = element('div', 'lobby-player-card');
    const sw = element('div', 'swatchmini swatch');
    sw.style.background = '#' + colorIdToHex((p.avatar && p.avatar.color) || 'azul').toString(16).padStart(6, '0');
    card.appendChild(sw);
    card.appendChild(element('div', null, p.name + (p.id === myId ? ' (tu)' : '') + (p.id === data.hostId ? ' 👑' : '')));
    wrap.appendChild(card);
  });

  const voting = data.state === 'voting' || data.state === 'subvoting';
  $('voting-panel').classList.toggle('hidden', !voting);
  const waiting = $('lobby-waiting-msg');
  waiting.classList.toggle('hidden', voting);
  waiting.textContent = data.state === 'ended'
    ? 'A partida acabou. A próxima votação vem já...'
    : 'À espera de mais jogadores para começar a votação (mínimo 2)...';
  if (voting) renderVoting(data, myId, onVote);
}

// Duas rondas: primeiro mapa e modo, depois os sub-modos do modo que ganhou.
export function renderVoting(data, myId, onVote) {
  const second = data.state === 'subvoting';
  $('vote-title').textContent = second
    ? `2/2 · Como jogar ${MODES[data.mode].label} (${getMapLabel(data.map)})`
    : '1/2 · Mapa e modo';
  const sections = second
    ? MODES[data.mode].subs.map(key => ({ category: key, label: SUBMODES[key].label, options: SUBMODES[key].options }))
    : [
      { category: 'mode', label: 'Modo de Jogo', options: MODE_KEYS.map(k => [k, MODES[k].label]) },
      { category: 'map', label: 'Mapa', options: listMaps().map(m => [m.key, m.label]), note: 'O JuiceWars joga-se sempre nas Ilhas de Sabão.' }
    ];
  const wrap = $('vote-sections');
  const scroll = wrap.scrollTop;
  wrap.innerHTML = '';
  for (const section of sections) {
    const votes = (data.votes && data.votes[section.category]) || {};
    const box = element('div', 'vote-section');
    box.appendChild(element('h4', null, section.label));
    const row = element('div', 'option-row');
    for (const [value, label] of section.options) {
      const count = Object.values(votes).filter(v => v === value).length;
      const btn = element('button', 'opt-btn' + (votes[myId] === value ? ' selected' : ''), label);
      btn.dataset.value = value;
      if (count) btn.appendChild(element('b', 'vote-count', String(count)));
      btn.onclick = () => onVote(section.category, value);
      row.appendChild(btn);
    }
    box.appendChild(row);
    if (section.note) box.appendChild(element('div', 'mode-help', section.note));
    wrap.appendChild(box);
  }
  wrap.scrollTop = scroll;
}

export function setVoteTimer(endsAt) {
  $('vote-timer').textContent = endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : '';
}

export function renderRoomList(rooms, onJoin) {
  const wrap = $('room-list');
  wrap.innerHTML = '';
  if (!rooms.length) {
    wrap.appendChild(element('div', 'room-empty', 'Nenhuma sala pública ativa. Cria tu a primeira, chefe.'));
    return;
  }
  rooms.forEach(r => {
    const row = element('div', 'room-row');
    row.appendChild(element('span', null, `${r.code} · ${r.modeLabel || ''} · ${getMapLabel(r.map)}`));
    row.appendChild(element('span', null, `${r.count} 👤`));
    row.onclick = () => onJoin(r.code);
    wrap.appendChild(row);
  });
}

// --------------------------- HUD ---------------------------
export function setHealthBar(health, max = 100) {
  const fill = $('health-fill');
  const part = Math.max(0, Math.min(1, health / max));
  fill.style.width = part * 100 + '%';
  $('health-num').textContent = Math.ceil(health);
  fill.style.background = part < 0.3 ? '#ff4d4d' : part < 0.6 ? '#ffd400' : '#35d07f';
}

export function setBossBar(boss) {
  $('boss-bar-wrap').classList.toggle('hidden', !boss);
  if (!boss) return;
  $('boss-label').textContent = `👑 ${boss.name} · CHEFE DA SUJIDADE`;
  $('boss-fill').style.width = Math.max(0, Math.min(100, (boss.health / boss.max) * 100)) + '%';
}

export function setWeaponHud(state) {
  $('weapon-name').textContent = state.name;
  $('ammo-count').textContent = state.blocks != null ? `🧱 ${state.blocks}`
    : state.reloading ? 'A RECARREGAR...' : `${state.ammo}/${state.reserve}`;
}

// Dinheiro do Solo, ou moedas e blocos no JuiceWars.
export function setMoney(money, icon, blocks) {
  const el = $('cash-counter');
  el.classList.toggle('hidden', money == null);
  if (money != null) el.textContent = `${icon} ${money}` + (blocks != null ? ` · 🧱 ${blocks}` : '');
}

export function setObjective(chips) {
  const wrap = $('objective-bar');
  wrap.innerHTML = '';
  for (const chip of chips) {
    const el = element('span', null, chip.text);
    el.style.color = chip.color;
    wrap.appendChild(el);
  }
}

export function setSpectator(on, touch) {
  const label = $('spectator-label');
  label.classList.toggle('hidden', !on);
  label.textContent = touch ? '👻 A ASSISTIR · joystick voa · ⤒ sobe · ⤓ desce' : '👻 A ASSISTIR · WASD voa · Espaço sobe · C desce';
  $('crosshair').classList.toggle('hidden', !!on);
  $('weapon-info').classList.toggle('hidden', !!on);
}

let flashTimer = null;
export function flashDamage(zone) {
  const el = $('damage-flash');
  el.className = zone ? 'on zone' : 'on';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.className = zone ? 'zone' : ''; }, 90);
}

let hitTimer = null;
// Indicador no centro do ecrã: quanto tiraste, se foi na cabeça e se eliminaste.
export function showHitMarker({ damage, head, kill }) {
  const el = $('hitmarker');
  el.className = 'show' + (head ? ' head' : '') + (kill ? ' kill' : '');
  const amount = damage ? `${head ? 'CABEÇA ' : ''}-${damage}` : (head ? 'CABEÇA' : '');
  $('hit-text').textContent = kill ? `${amount} 💀`.trim() : amount;
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => { el.className = ''; }, kill ? 900 : 500);
}

export function setScope(on) {
  $('scope').classList.toggle('hidden', !on);
  $('crosshair').classList.toggle('hidden', on);
}

export function pushKillFeed(line) {
  const wrap = $('kill-feed');
  const div = element('div', null, line);
  wrap.appendChild(div);
  if (wrap.children.length > 5) wrap.removeChild(wrap.children[0]);
  setTimeout(() => div.remove(), 6000);
}

export function setWhiteout(active) {
  $('whiteout').classList.toggle('active', active);
}

let bannerTimer = null;
export function showMatchBanner(text, ms = 2500) {
  const el = $('match-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(bannerTimer); // um aviso antigo não apaga o novo antes do tempo
  if (ms > 0) bannerTimer = setTimeout(() => el.classList.add('hidden'), ms);
}
export function hideMatchBanner() { $('match-banner').classList.add('hidden'); }

function scoreTable(rows, mode, myId) {
  const columns = [{ title: 'Jogador', value: r => r.name }];
  if (rows.some(r => r.team && r.team !== 'ffa')) {
    columns.push({
      title: 'Equipa', value: r => (TEAM_INFO[r.team] || TEAM_INFO.ffa).label,
      color: r => (TEAM_INFO[r.team] || TEAM_INFO.ffa).css
    });
  }
  if (mode === 'gungame') columns.push({ title: 'Arma', value: r => `${(r.level || 0) + 1}/${GUN_LADDER.length}` });
  if (mode === 'koth') columns.push({ title: 'Pontos', value: r => r.points || 0 });
  columns.push({ title: 'Elim.', value: r => r.kills }, { title: 'Mortes', value: r => r.deaths });

  const rank = r => (mode === 'gungame' ? (r.level || 0) * 1000 : mode === 'koth' ? (r.points || 0) * 1000 : 0) + r.kills;
  const table = element('table');
  const head = element('tr');
  columns.forEach(c => head.appendChild(element('th', null, c.title)));
  table.appendChild(head);
  rows.slice().sort((a, b) => rank(b) - rank(a) || a.deaths - b.deaths).forEach(r => {
    const tr = element('tr', r.id === myId ? 'me' : '');
    columns.forEach(c => {
      const td = element('td', null, String(c.value(r)));
      if (c.color) td.style.color = c.color(r);
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  return table;
}

export function showScoreboard(visible, rows, mode, myId) {
  const el = $('scoreboard');
  el.classList.toggle('hidden', !visible);
  if (visible && rows) {
    el.innerHTML = '';
    el.appendChild(scoreTable(rows, mode, myId));
  }
}

export function showEndPanel({ won, reason, rows, mode, myId, online }) {
  const title = $('end-title');
  title.textContent = won ? 'GANHASTE! ✨' : 'PERDESTE 🧽';
  title.className = won ? 'won' : 'lost';
  $('end-reason').textContent = reason;
  const box = $('end-table');
  box.innerHTML = '';
  box.appendChild(scoreTable(rows, mode, myId));
  $('end-note').textContent = online ? 'A voltar à sala daqui a uns segundos…' : '';
  $('btn-end-again').classList.toggle('hidden', !!online);
  $('btn-end-menu').textContent = online ? '🚪 SAIR DA SALA' : '🏠 MENU';
  $('end-overlay').classList.add('active');
}
export function hideEndPanel() { $('end-overlay').classList.remove('active'); }

// Limpa o que sobrou da partida anterior.
export function resetHud() {
  setObjective([]);
  setBossBar(null);
  setMoney(null);
  setSpectator(false);
  setScope(false);
  setWhiteout(false);
  hideMatchBanner();
  showScoreboard(false);
  hideEndPanel();
  $('kill-feed').innerHTML = '';
  $('hitmarker').className = '';
  $('damage-flash').className = '';
}
