// Ponto de entrada: liga menus, rede e motor 3D.
import * as Net from './network.js';
import * as UI from './ui.js';
import { Game } from './engine.js';
import { listMaps } from './maps.js';
import { getWeapon, partDamage } from './weapons.js';
import { MODES, resolveSubs } from './rules.mjs';

const $ = id => document.getElementById(id);
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
if (isTouch) document.body.classList.add('is-touch');

Net.connect();
UI.initMenuBackground();

let avatarState = UI.loadAvatar();
let settingsState = UI.loadSettings();
const solo = UI.loadSolo();

let myId = null;
let currentRoomCode = null;
let isSoloMatch = false;
let matchStarted = false; // há uma partida a decorrer no ecrã
let shopOpen = false;
let lobby = null;
let voteEndsAt = null;

// ---------------------------------------------------------------------------
// Motor do jogo (um só, reaproveitado em todas as partidas)
// ---------------------------------------------------------------------------
const canvas = $('game-canvas');
let game = null;
game = new Game(canvas, {
  onPointerLock: locked => {
    if (locked) {
      hideClickToPlay();
      $('pause-overlay').classList.remove('active');
      if (!shopOpen) game.paused = false;
    } else if (matchStarted && !shopOpen) {
      // Abrir a loja também liberta o cursor, por isso não conta como pausa.
      showPause();
    }
  },
  onHealthChange: (health, max) => UI.setHealthBar(health, max),
  onWeaponChange: state => {
    UI.setWeaponHud(state);
    $('touch-btn-zoom').classList.toggle('hidden', !state.zoomable);
  },
  onHit: hit => UI.showHitMarker(hit),
  onZoomChange: zoomed => UI.setScope(zoomed),
  onKillFeedLine: line => UI.pushKillFeed(line),
  onWhiteout: active => UI.setWhiteout(active),
  onBanner: (text, ms) => UI.showMatchBanner(text, ms),
  onScoreboardToggle: () => UI.showScoreboard(true, game.scoreboard(), game.mode, game.myId),
  onPauseRequest: () => requestPause(),
  onMoney: (money, icon, blocks) => UI.setMoney(money, icon, blocks),
  onNearShopChange: near => {
    $('shop-prompt').classList.toggle('hidden', !near);
    $('touch-btn-interact').classList.toggle('hidden', !near);
  },
  onShopOpenRequest: () => openShop(),
  onShopChanged: () => { if (shopOpen) renderShop(); },
  onObjective: chips => UI.setObjective(chips),
  onSpectator: on => {
    UI.setSpectator(on, isTouch);
    $('touch-btn-down').classList.toggle('hidden', !on);
  },
  onDamageFlash: zone => UI.flashDamage(zone),
  onBossBar: boss => UI.setBossBar(boss),
  onMatchEnd: result => showEnd(result)
});
window.__game = game; // útil para depuração a partir da consola
game.applySettings(settingsState);

// Estes dois chamam o callback logo de início, por isso só depois do jogo criado.
UI.initAvatarEditor(a => { avatarState = a; });
UI.initSettingsScreen(s => { settingsState = s; game.applySettings(s); });
UI.initSoloScreen(solo);

// ---------------------------------------------------------------------------
// Mobile: ecrã inteiro e horizontal
// ---------------------------------------------------------------------------
function updateForceLandscape() {
  if (!isTouch) return;
  const portrait = window.innerHeight > window.innerWidth;
  document.documentElement.classList.toggle('force-landscape', portrait);
  // Ao virar o telemóvel ao alto, o jogo pára em vez de te deixar levar tiros.
  if (portrait && matchStarted && !shopOpen) requestPause();
}
window.addEventListener('resize', updateForceLandscape);
window.addEventListener('orientationchange', updateForceLandscape);
updateForceLandscape();

async function tryGoFullscreenLandscape() {
  if (!isTouch) return;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape').catch(() => {});
    }
  } catch (e) { /* em muitos browsers mobile isto não é suportado fora de uma PWA */ }
}

// ---------------------------------------------------------------------------
// Pausa e "clica para jogar"
// ---------------------------------------------------------------------------
function showPause() {
  $('pause-overlay').classList.add('active');
  $('pause-note').textContent = isSoloMatch ? 'O jogo está parado.' : 'Atenção: online a partida continua!';
  game.paused = true;
  game.mouseHeld = false;
}

// Esc no PC, botão ⏸ no telemóvel.
function requestPause() {
  if (!matchStarted) return;
  if (shopOpen) { closeShop(); return; }
  showPause();
  game.unlockPointer();
}

function showClickToPlay() {
  if (isTouch) return;
  $('click-to-play').classList.remove('hidden-flex');
  $('click-to-play').classList.add('active');
  if (isSoloMatch) game.paused = true; // os bots esperam por ti
}

function hideClickToPlay() {
  $('click-to-play').classList.remove('active');
  $('click-to-play').classList.add('hidden-flex');
}

$('btn-resume').onclick = () => {
  $('pause-overlay').classList.remove('active');
  if (!matchStarted) return;
  game.paused = false;
  game.lockPointer();
};
$('btn-quit-match').onclick = () => quitToMenu();
$('click-to-play').onclick = () => {
  hideClickToPlay();
  game.paused = false;
  game.lockPointer();
};
// Se o cursor se soltar sem abrir nenhum menu, um clique volta a prendê-lo.
canvas.addEventListener('click', () => {
  if (!isTouch && matchStarted && !shopOpen && !game.paused && !document.pointerLockElement) game.lockPointer();
});

window.addEventListener('keyup', e => { if (e.code === 'Tab') UI.showScoreboard(false); });
window.addEventListener('blur', () => { game.keys = {}; game.mouseHeld = false; });
// E ou Esc fecham a loja (antes de o motor ver a tecla, senão voltava a abri-la).
window.addEventListener('keydown', e => {
  if (!shopOpen || (e.code !== 'KeyE' && e.code !== 'Escape')) return;
  e.stopPropagation();
  if (!e.repeat) closeShop();
}, true);

// ---------------------------------------------------------------------------
// Loja: balcão do Solo ou vendedor do JuiceWars
// ---------------------------------------------------------------------------
// Resumo de quantos acertos são precisos para eliminar (100 de vida).
function weaponStats(key) {
  const def = getWeapon(key);
  if (def.type === 'rocket') return 'Explode em área · 1 tiro em cheio';
  if (def.type === 'grenade') return 'Nuvem tóxica em área';
  if (def.type === 'spread') return `${def.pellets} chumbos · letal de perto`;
  const body = Math.ceil(100 / def.damage);
  if (def.type === 'melee') return `Corpo a corpo · ${body} golpes`;
  return `Tiros: cabeça ${Math.ceil(100 / partDamage(def, 'head'))} · corpo ${body}`;
}

function textDiv(className, text) {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return el;
}

function renderShop() {
  const shop = game.getShop();
  if (!shop) { closeShop(); return; }
  $('shop-title').textContent = shop.title;
  $('shop-money').textContent = `${shop.coin} Tens ${shop.money}`;
  const container = $('shop-items');
  const scroll = container.scrollTop;
  container.innerHTML = '';
  for (const item of shop.items) {
    const row = textDiv('shop-item', '');
    const info = textDiv('', '');
    info.append(
      textDiv('shop-item-name', item.name),
      textDiv('shop-item-price', item.price + (item.owned ? ' · já tens' : '')),
      textDiv('shop-item-stats', item.desc || (item.weapon ? weaponStats(item.weapon) : ''))
    );
    const actions = textDiv('shop-item-actions', '');
    for (const action of item.buttons) {
      const btn = document.createElement('button');
      btn.textContent = action.label;
      btn.className = action.cls || '';
      btn.disabled = !!action.disabled;
      btn.onclick = () => { action.run(); if (shopOpen) renderShop(); };
      actions.appendChild(btn);
    }
    row.append(info, actions);
    container.appendChild(row);
  }
  container.scrollTop = scroll;
}

function openShop() {
  if (shopOpen || !matchStarted || !game.getShop()) return;
  shopOpen = true;
  game.paused = true;
  game.mouseHeld = false;
  $('shop-overlay').classList.add('active');
  renderShop();
  game.unlockPointer();
}

function closeShop() {
  $('shop-overlay').classList.remove('active');
  if (!shopOpen) return;
  shopOpen = false;
  game.paused = false;
  if (matchStarted && game.me && game.me.alive) game.lockPointer();
}

$('btn-shop-close').onclick = () => closeShop();
$('touch-btn-interact').onclick = () => openShop();

// ---------------------------------------------------------------------------
// Entrar e sair de partidas
// ---------------------------------------------------------------------------
function enterMatchUI() {
  if (isTouch) {
    $('touch-controls').classList.remove('hidden');
    tryGoFullscreenLandscape();
  }
  $('touch-btn-blocks').classList.toggle('hidden', game.mode !== 'juicewars');
}

// Fecha tudo o que só existe durante uma partida (chamar com matchStarted=false).
function closeMatchOverlays() {
  closeShop();
  hideClickToPlay();
  $('pause-overlay').classList.remove('active');
  $('touch-controls').classList.add('hidden');
  $('shop-prompt').classList.add('hidden');
  $('touch-btn-interact').classList.add('hidden');
}

function soloMap() {
  if (MODES[solo.mode].map) return MODES[solo.mode].map;
  if (solo.map !== 'random') return solo.map;
  const maps = listMaps();
  return maps[Math.floor(Math.random() * maps.length)].key;
}

function startSoloMatch() {
  isSoloMatch = true;
  matchStarted = true;
  UI.showScreen('screen-game');
  UI.resetHud();
  game.startMatch({
    mapKey: soloMap(), mode: solo.mode, subs: resolveSubs(solo.mode, solo.subs[solo.mode]),
    isSolo: true, myId: 'local', myAvatarOptions: avatarState, botCount: solo.bots, bossChoice: solo.boss
  });
  showClickToPlay();
  enterMatchUI();
}

function showEnd({ reason, won, scoreboard }) {
  matchStarted = false;
  closeMatchOverlays();
  game.unlockPointer();
  UI.showScoreboard(false);
  UI.hideMatchBanner();
  UI.setScope(false);
  UI.showEndPanel({ won, reason, rows: scoreboard, mode: game.mode, myId: game.myId, online: !isSoloMatch });
}

function quitToMenu() {
  const online = !isSoloMatch && currentRoomCode;
  matchStarted = false;
  closeMatchOverlays();
  game.stopMatch();
  game.unlockPointer();
  UI.resetHud();
  if (online) Net.send('room:leave');
  isSoloMatch = false;
  currentRoomCode = null;
  lobby = null;
  voteEndsAt = null;
  UI.showScreen('screen-main');
}

$('btn-end-again').onclick = () => startSoloMatch();
$('btn-end-menu').onclick = () => quitToMenu();

// ---------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------
document.querySelectorAll('[data-back]').forEach(btn => {
  btn.addEventListener('click', () => UI.showScreen(btn.dataset.back));
});

$('btn-jogar').onclick = () => UI.showScreen('screen-play');
$('btn-avatar').onclick = () => UI.showScreen('screen-avatar');
$('btn-config').onclick = () => UI.showScreen('screen-config');
$('btn-solo').onclick = () => UI.showScreen('screen-solo');
$('btn-solo-start').onclick = () => startSoloMatch();
$('btn-mp').onclick = () => UI.showScreen('screen-mp');

function joinRoom(code) {
  tryGoFullscreenLandscape();
  Net.send('room:join', { code, name: avatarState.name, avatar: avatarState });
}

$('btn-create-room').onclick = () => {
  tryGoFullscreenLandscape();
  Net.send('room:create', { isPublic: true, name: avatarState.name, avatar: avatarState });
};
$('btn-find-room').onclick = () => {
  UI.showScreen('screen-find');
  Net.send('room:list');
};
$('btn-refresh-rooms').onclick = () => Net.send('room:list');
$('btn-join-code').onclick = () => {
  const code = $('input-room-code').value.trim().toUpperCase();
  if (code.length !== 5) {
    $('mp-error').textContent = 'O código tem de ter 5 caracteres, génio.';
    return;
  }
  joinRoom(code);
};
$('btn-leave-lobby').onclick = () => {
  Net.send('room:leave');
  currentRoomCode = null;
  lobby = null;
  voteEndsAt = null;
  UI.showScreen('screen-main');
};
$('btn-copy-code').onclick = () => {
  if (navigator.clipboard) navigator.clipboard.writeText(currentRoomCode || '').catch(() => {});
};

// ---------------------------------------------------------------------------
// Sala e partida online
// ---------------------------------------------------------------------------
const castVote = (category, value) => Net.send('vote:cast', { category, value });
setInterval(() => { if (voteEndsAt) UI.setVoteTimer(voteEndsAt); }, 250);

Net.on('connected', id => { myId = id; });

Net.on('room:joined', data => {
  myId = data.you;
  currentRoomCode = data.code;
  isSoloMatch = false;
  $('mp-error').textContent = '';
  UI.showScreen('screen-lobby');
});

Net.on('room:error', data => {
  $('mp-error').textContent = data.message;
  UI.showScreen('screen-mp');
});

Net.on('room:list', rooms => UI.renderRoomList(rooms, joinRoom));

Net.on('lobby:update', data => {
  if (data.code !== currentRoomCode) return;
  lobby = data;
  voteEndsAt = data.voteEndsIn != null ? Date.now() + data.voteEndsIn : null;
  UI.renderLobby(data, myId, castVote);
  UI.setVoteTimer(voteEndsAt);
  // A partida acabou e o servidor repôs a sala: sai do ecrã de jogo.
  if ((data.state === 'lobby' || data.state === 'voting') && $('screen-game').classList.contains('active') && !isSoloMatch) {
    matchStarted = false;
    closeMatchOverlays();
    game.stopMatch();
    game.unlockPointer();
    UI.resetHud();
    UI.showScreen('screen-lobby');
  }
});

Net.on('vote:update', data => {
  if (!lobby) return;
  lobby.votes = data.votes;
  if (lobby.state === 'voting' || lobby.state === 'subvoting') UI.renderVoting(lobby, myId, castVote);
});

Net.on('match:start', data => {
  if (!currentRoomCode) return;
  isSoloMatch = false;
  matchStarted = true;
  voteEndsAt = null;
  UI.showScreen('screen-game');
  UI.resetHud();
  game.startMatch({
    mapKey: data.map, mode: data.mode, subs: data.subs, isSolo: false, myId,
    myAvatarOptions: avatarState, roomPlayers: data.players, state: data.state
  });
  showClickToPlay();
  enterMatchUI();
});

const onlineOnly = handler => data => { if (!isSoloMatch) handler(data); };
Net.on('match:event', onlineOnly(ev => game.onMatchEvent(ev)));
Net.on('match:end', onlineOnly(data => { if (matchStarted) game.finish(data); }));
Net.on('player:left', onlineOnly(data => game.removePlayer(data.id)));
Net.on('player:state', onlineOnly(data => game.updateRemoteState(data.id, data)));
Net.on('shot:fired', onlineOnly(data => { if (data.id !== myId) game.remoteShotEffect(data.id, data.weapon, data.dir); }));
Net.on('grenade:thrown', onlineOnly(data => { if (data.id !== myId) game.spawnRemoteProjectile(data); }));

Net.on('disconnected', () => {
  if (!currentRoomCode) return;
  currentRoomCode = null;
  quitToMenu();
  UI.showScreen('screen-mp');
  $('mp-error').textContent = 'Perdeu-se a ligação ao servidor. Volta a entrar.';
});

UI.showScreen('screen-main');

// ---------------------------------------------------------------------------
// Controlos táteis (mobile): joystick virtual, olhar por arrasto e botões.
// Tudo fica escondido e sem listeners ativos em PC (isTouch===false).
// ---------------------------------------------------------------------------
if (isTouch) {
  const joystickZone = $('touch-joystick-zone');
  const joystickBase = $('touch-joystick-base');
  const joystickKnob = $('touch-joystick-knob');
  const lookZone = $('touch-look-zone');
  const JOY_RADIUS = 46;

  let joyTouchId = null;
  let joyCenter = { x: 0, y: 0 };

  function updateJoystick(clientX, clientY) {
    let dx = clientX - joyCenter.x;
    let dy = clientY - joyCenter.y;
    const dist = Math.hypot(dx, dy);
    if (dist > JOY_RADIUS) { dx = (dx / dist) * JOY_RADIUS; dy = (dy / dist) * JOY_RADIUS; }
    joystickKnob.style.left = (33 + dx) + 'px';
    joystickKnob.style.top = (33 + dy) + 'px';
    game.setTouchMove(dx / JOY_RADIUS, -dy / JOY_RADIUS);
  }

  joystickZone.addEventListener('touchstart', e => {
    e.preventDefault();
    const t = e.changedTouches[0];
    joyTouchId = t.identifier;
    const rect = joystickBase.getBoundingClientRect();
    joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoystick(t.clientX, t.clientY);
  }, { passive: false });

  joystickZone.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) { e.preventDefault(); updateJoystick(t.clientX, t.clientY); }
    }
  }, { passive: false });

  const endJoystick = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) {
        joyTouchId = null;
        joystickKnob.style.left = '33px';
        joystickKnob.style.top = '33px';
        game.setTouchMove(0, 0);
      }
    }
  };
  joystickZone.addEventListener('touchend', endJoystick);
  joystickZone.addEventListener('touchcancel', endJoystick);

  // Zona de "olhar": arrastar o dedo roda a câmara (substitui o rato).
  let lookTouchId = null;
  let lastLook = { x: 0, y: 0 };

  lookZone.addEventListener('touchstart', e => {
    e.preventDefault();
    const t = e.changedTouches[0];
    lookTouchId = t.identifier;
    lastLook = { x: t.clientX, y: t.clientY };
  }, { passive: false });

  lookZone.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === lookTouchId) {
        e.preventDefault();
        const dx = t.clientX - lastLook.x;
        const dy = t.clientY - lastLook.y;
        lastLook = { x: t.clientX, y: t.clientY };
        game.addLookDelta(dx, dy);
      }
    }
  }, { passive: false });

  const endLook = e => {
    for (const t of e.changedTouches) if (t.identifier === lookTouchId) lookTouchId = null;
  };
  lookZone.addEventListener('touchend', endLook);
  lookZone.addEventListener('touchcancel', endLook);

  // Botões de ação
  function bindHoldButton(id, onDown, onUp) {
    const el = $(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); onDown(); }, { passive: false });
    if (onUp) {
      el.addEventListener('touchend', e => { e.preventDefault(); onUp(); }, { passive: false });
      el.addEventListener('touchcancel', e => { e.preventDefault(); onUp(); }, { passive: false });
    }
  }

  let fireInterval = null;
  bindHoldButton('touch-btn-fire', () => {
    game.fire();
    clearInterval(fireInterval);
    fireInterval = setInterval(() => game.fire(), 60);
  }, () => clearInterval(fireInterval));

  bindHoldButton('touch-btn-jump', () => { game.keys.Space = true; }, () => { game.keys.Space = false; });
  bindHoldButton('touch-btn-down', () => { game.keys.KeyC = true; }, () => { game.keys.KeyC = false; });
  bindHoldButton('touch-btn-reload', () => game.reload());
  bindHoldButton('touch-btn-grenade', () => {
    game.setWeapon('granada_lixivia');
    setTimeout(() => game.fire(), 30);
  });
  bindHoldButton('touch-btn-blocks', () => game.setWeapon('blocos'));
  bindHoldButton('touch-btn-weapon-prev', () => game.cycleWeapon(-1));
  bindHoldButton('touch-btn-weapon-next', () => game.cycleWeapon(1));
  bindHoldButton('touch-btn-zoom', () => game.toggleZoom());
  bindHoldButton('touch-btn-pause', () => requestPause());
}
