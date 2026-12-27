// Gestão de ecrãs, menus, avatar, configurações, lobby e HUD (tudo o que é DOM).
import * as THREE from 'three';
import { buildAvatar, SUIT_COLORS, OUTFITS, HATS, colorIdToHex } from './avatar.js';
import { WEAPON_SKINS } from './weapons.js';
import { buildMap, listMaps, getMapLabel } from './maps.js';

const LS_AVATAR = 'limpezes_avatar_v1';
const LS_SETTINGS = 'limpezes_settings_v1';

export function loadAvatar() {
  try {
    const raw = localStorage.getItem(LS_AVATAR);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { color: 'azul', outfit: 'nenhum', hat: 'nenhum', weaponSkin: 'padrao', name: 'Jogador' + Math.floor(Math.random() * 999) };
}
export function saveAvatar(a) { localStorage.setItem(LS_AVATAR, JSON.stringify(a)); }

export function loadSettings() {
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { sens: 50, vol: 70, fov: 75, quality: 'media' };
}
export function saveSettings(s) { localStorage.setItem(LS_SETTINGS, JSON.stringify(s)); }

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

// --------------------------- Fundo animado do menu ---------------------------
export function initMenuBackground() {
  const canvas = document.getElementById('bg-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
  renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 100);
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
    if (document.getElementById('screen-main').classList.contains('active')) {
      t += 0.0035;
      camera.position.set(Math.cos(t) * 14, 5 + Math.sin(t * 0.6) * 1.5, Math.sin(t) * 14);
      camera.lookAt(0, 1.5, 0);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(loop);
  }
  loop();
}

// --------------------------- Editor de Avatar ---------------------------
export function initAvatarEditor(onChange) {
  const canvas = document.getElementById('avatar-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03101a);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const dl = new THREE.DirectionalLight(0xffffff, 0.6); dl.position.set(2, 4, 3); scene.add(dl);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
  camera.position.set(0, 1.2, 3.4);
  camera.lookAt(0, 1.05, 0);

  let current = loadAvatar();
  let group = null;

  function render3D() {
    if (group) scene.remove(group);
    group = buildAvatar({ colorHex: colorIdToHex(current.color), outfit: current.outfit, hat: current.hat });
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

  let rot = 0;
  function loop() {
    rot += 0.01;
    if (group) group.rotation.y = rot;
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  loop();

  function buildSwatches() {
    const row = document.getElementById('color-swatches');
    row.innerHTML = '';
    SUIT_COLORS.forEach(c => {
      const el = document.createElement('div');
      el.className = 'swatch' + (c.id === current.color ? ' selected' : '');
      el.style.background = '#' + c.hex.toString(16).padStart(6, '0');
      el.onclick = () => { current.color = c.id; persist(); buildSwatches(); render3D(); };
      row.appendChild(el);
    });
  }

  function buildOptionRow(containerId, options, currentKeyGetter, labelFn, onPick) {
    const row = document.getElementById(containerId);
    row.innerHTML = '';
    options.forEach(opt => {
      const btn = document.createElement('button');
      btn.className = 'opt-btn' + (currentKeyGetter() === opt ? ' selected' : '');
      btn.textContent = labelFn(opt);
      btn.onclick = () => { onPick(opt); persist(); render3D();
        buildOutfits(); buildHats(); buildWeaponSkins(); };
      row.appendChild(btn);
    });
  }
  function buildOutfits() {
    buildOptionRow('outfit-options', OUTFITS, () => current.outfit,
      o => o === 'nenhum' ? 'Nenhum' : o === 'avental' ? 'Avental' : o === 'gala' ? 'Fato de Gala' : 'Colete Tático',
      o => current.outfit = o);
  }
  function buildHats() {
    buildOptionRow('hat-options', HATS, () => current.hat,
      h => ({ nenhum: 'Nenhum', mascara_gas: 'Máscara de Gás', luva_cabeca: 'Luva na Cabeça', coroa: 'Coroa', oculos: 'Óculos Escuros' })[h],
      h => current.hat = h);
  }
  function buildWeaponSkins() {
    buildOptionRow('weaponskin-options', Object.keys(WEAPON_SKINS), () => current.weaponSkin,
      k => WEAPON_SKINS[k].label,
      k => current.weaponSkin = k);
  }

  const nameInput = document.getElementById('input-name');
  nameInput.value = current.name;
  nameInput.oninput = () => { current.name = nameInput.value.trim() || 'Jogador'; persist(); };

  function persist() { saveAvatar(current); onChange && onChange(current); }

  buildSwatches(); buildOutfits(); buildHats(); buildWeaponSkins();
  onChange && onChange(current);
  return { getAvatar: () => current };
}

// --------------------------- Configurações ---------------------------
export function initSettingsScreen(onChange) {
  const s = loadSettings();
  const sens = document.getElementById('cfg-sens');
  const vol = document.getElementById('cfg-vol');
  const fov = document.getElementById('cfg-fov');
  sens.value = s.sens; vol.value = s.vol; fov.value = s.fov;
  document.getElementById('val-sens').textContent = s.sens;
  document.getElementById('val-vol').textContent = s.vol;
  document.getElementById('val-fov').textContent = s.fov;

  function pickQuality(q) {
    document.querySelectorAll('#quality-options .opt-btn').forEach(b => b.classList.toggle('selected', b.dataset.q === q));
  }
  pickQuality(s.quality);

  function emit() { saveSettings(s); onChange && onChange(s); }

  sens.oninput = () => { s.sens = Number(sens.value); document.getElementById('val-sens').textContent = s.sens; emit(); };
  vol.oninput = () => { s.vol = Number(vol.value); document.getElementById('val-vol').textContent = s.vol; emit(); };
  fov.oninput = () => { s.fov = Number(fov.value); document.getElementById('val-fov').textContent = s.fov; emit(); };
  document.querySelectorAll('#quality-options .opt-btn').forEach(b => {
    b.onclick = () => { s.quality = b.dataset.q; pickQuality(s.quality); emit(); };
  });

  onChange && onChange(s);
  return { getSettings: () => s };
}

// --------------------------- Lobby ---------------------------
export function renderLobby(data, myId) {
  document.getElementById('lobby-code').textContent = data.code;
  const wrap = document.getElementById('lobby-players');
  wrap.innerHTML = '';
  data.players.forEach(p => {
    const card = document.createElement('div');
    card.className = 'lobby-player-card';
    const sw = document.createElement('div');
    sw.className = 'swatchmini swatch';
    sw.style.background = '#' + colorIdToHex((p.avatar && p.avatar.color) || 'azul').toString(16).padStart(6, '0');
    card.appendChild(sw);
    const label = document.createElement('div');
    label.textContent = p.name + (p.id === myId ? ' (tu)' : '') + (p.id === data.hostId ? ' 👑' : '');
    card.appendChild(label);
    wrap.appendChild(card);
  });

  const voting = document.getElementById('voting-panel');
  const waitingMsg = document.getElementById('lobby-waiting-msg');
  if (data.state === 'voting') {
    voting.classList.remove('hidden');
    waitingMsg.classList.add('hidden');
    buildVoteOptions();
  } else {
    voting.classList.add('hidden');
    waitingMsg.classList.remove('hidden');
  }
}

function buildVoteOptions() {
  const mapsRow = document.getElementById('vote-maps');
  if (!mapsRow.childElementCount) {
    listMaps().forEach(m => {
      const b = document.createElement('button');
      b.className = 'opt-btn'; b.textContent = m.label; b.dataset.value = m.key;
      mapsRow.appendChild(b);
    });
  }
  const modesRow = document.getElementById('vote-modes');
  if (!modesRow.childElementCount) {
    const modeLabels = {
      ffa: 'Todos contra Todos', tdm: '2 Equipas (TDM)', ffa4: '4 Equipas',
      juggernaut: 'Todos vs Um (Juggernaut)', infeccao: 'Infeção'
    };
    Object.entries(modeLabels).forEach(([key, label]) => {
      const b = document.createElement('button');
      b.className = 'opt-btn'; b.textContent = label; b.dataset.value = key;
      modesRow.appendChild(b);
    });
  }
}

export function markVoteSelection(category, myVoteValue) {
  const rowId = category === 'map' ? 'vote-maps' : 'vote-modes';
  document.querySelectorAll(`#${rowId} .opt-btn`).forEach(b => b.classList.toggle('selected', b.dataset.value === myVoteValue));
}

export function startVoteCountdown(endsAt, onEnd) {
  const el = document.getElementById('vote-timer');
  const iv = setInterval(() => {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    el.textContent = left;
    if (left <= 0) { clearInterval(iv); onEnd && onEnd(); }
  }, 250);
  return iv;
}

export function renderRoomList(rooms, onJoin) {
  const wrap = document.getElementById('room-list');
  wrap.innerHTML = '';
  if (!rooms.length) {
    wrap.innerHTML = '<div class="room-empty">Nenhuma sala pública ativa. Cria tu a primeira, chefe.</div>';
    return;
  }
  rooms.forEach(r => {
    const row = document.createElement('div');
    row.className = 'room-row';
    row.innerHTML = `<span>${r.code} · ${getMapLabel(r.map)}</span><span>${r.count} 👤</span>`;
    row.onclick = () => onJoin(r.code);
    wrap.appendChild(row);
  });
}

// --------------------------- HUD ---------------------------
export function setHealthBar(health, isBoss) {
  const fill = document.getElementById('health-fill');
  const max = isBoss ? 500 : 100;
  fill.style.width = Math.max(0, Math.min(100, (health / max) * 100)) + '%';
  fill.style.background = health < 30 ? '#ff4d4d' : health < 60 ? '#ffd400' : '#35d07f';
}

export function setBossBar(visible, health) {
  const wrap = document.getElementById('boss-bar-wrap');
  wrap.classList.toggle('hidden', !visible);
  if (visible) document.getElementById('boss-fill').style.width = Math.max(0, Math.min(100, (health / 500) * 100)) + '%';
}

export function setWeaponHud(state) {
  document.getElementById('weapon-name').textContent = state.name;
  document.getElementById('ammo-count').textContent = `${state.reloading ? 'A RECARREGAR...' : state.ammo + '/' + state.reserve}`;
}

export function pushKillFeed(line) {
  const wrap = document.getElementById('kill-feed');
  const div = document.createElement('div');
  div.textContent = line;
  wrap.appendChild(div);
  if (wrap.children.length > 5) wrap.removeChild(wrap.children[0]);
  setTimeout(() => div.remove(), 6000);
}

export function setWhiteout(active) {
  document.getElementById('whiteout').classList.toggle('active', active);
}

export function showMatchBanner(text, ms = 2500) {
  const el = document.getElementById('match-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  if (ms > 0) setTimeout(() => el.classList.add('hidden'), ms);
}
export function hideMatchBanner() { document.getElementById('match-banner').classList.add('hidden'); }

export function showScoreboard(visible, rows) {
  const el = document.getElementById('scoreboard');
  el.classList.toggle('hidden', !visible);
  if (visible && rows) {
    let html = '<table><tr><th>Jogador</th><th>Eq.</th><th>Elim.</th><th>Mortes</th></tr>';
    rows.forEach(r => { html += `<tr><td>${r.name}</td><td>${r.team || '-'}</td><td>${r.kills}</td><td>${r.deaths}</td></tr>`; });
    html += '</table>';
    el.innerHTML = html;
  }
}
