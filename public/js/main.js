// Ponto de entrada: liga menus, rede e motor 3D.
import * as Net from './network.js';
import * as UI from './ui.js';
import { Game } from './engine.js';
import { getMapLabel } from './maps.js';
import { getWeapon, partDamage } from './weapons.js';

Net.connect();
UI.initMenuBackground();

// ---------------------------------------------------------------------------
// Suporte Mobile: deteta ecrã tátil, força o layout a horizontal (landscape)
// e liga o joystick/botões virtuais. Em PC isto não aparece e não faz nada.
// ---------------------------------------------------------------------------
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
if (isTouch) document.body.classList.add('is-touch');

function updateForceLandscape() {
  if (!isTouch) return;
  const portrait = window.innerHeight > window.innerWidth;
  document.documentElement.classList.toggle('force-landscape', portrait);
}
updateForceLandscape();
window.addEventListener('resize', updateForceLandscape);
window.addEventListener('orientationchange', updateForceLandscape);

async function tryGoFullscreenLandscape() {
  if (!isTouch) return;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape').catch(() => {});
    }
  } catch (e) { /* best-effort: em muitos browsers mobile isto não é suportado fora de uma PWA */ }
}

let avatarState = UI.loadAvatar();
let settingsState = UI.loadSettings();

const canvas = document.getElementById('game-canvas');
let game = null;
let myId = null;
let currentRoomCode = null;
let isSoloMatch = false;
let matchStarted = false;
let scoreboardState = {};
let voteEndInterval = null;

function createGame() {
  game = new Game(canvas, {
    onPointerLock: locked => {
      if (locked) {
        document.getElementById('click-to-play').classList.add('hidden-flex');
        document.getElementById('click-to-play').classList.remove('active');
        document.getElementById('pause-overlay').classList.remove('active');
      } else if (matchStarted && !shopOpen) {
        // Nota: ao abrir a loja também se liberta o cursor (unlockPointer),
        // o que disparava este callback com locked=false e mostrava o
        // menu de pausa por cima da loja ao mesmo tempo - daí o "continua"
        // a aparecer dentro da loja e o rato a desaparecer sem fechar nada.
        document.getElementById('pause-overlay').classList.add('active');
      }
    },
    onHealthChange: (health, isBoss) => UI.setHealthBar(health, isBoss),
    onWeaponChange: state => {
      UI.setWeaponHud(state);
      document.getElementById('touch-btn-zoom').classList.toggle('hidden', !state.zoomable);
    },
    onHit: hit => UI.showHitMarker(hit),
    onZoomChange: zoomed => UI.setScope(zoomed),
    onKillFeedLine: line => UI.pushKillFeed(line),
    onWhiteout: active => UI.setWhiteout(active),
    onLocalDied: () => {
      UI.showMatchBanner('FOSTE DESINFETADO 🧽 — a reaparecer...', 2500);
      setTimeout(() => game.localRespawn(), 2600);
    },
    onLocalKill: () => { scoreboardState[myId] && (scoreboardState[myId].kills = (scoreboardState[myId].kills || 0) + 1); },
    onScoreboardToggle: () => { UI.showScoreboard(true, Object.values(scoreboardState)); },
    onPauseRequest: () => requestPause(),
    onCashChange: cash => {
      const el = document.getElementById('cash-counter');
      if (el) {
        // O dinheiro só existe no Solo (no multijogador não há loja).
        el.classList.toggle('hidden', !isSoloMatch);
        document.getElementById('cash-amount').textContent = cash;
      }
      const shopAmount = document.getElementById('shop-cash-amount');
      if (shopAmount) shopAmount.textContent = cash;
      if (shopOpen) renderShopItems();
    },
    onNearShopChange: isNear => {
      document.getElementById('shop-prompt').classList.toggle('hidden', !isNear);
      document.getElementById('touch-btn-interact').classList.toggle('hidden', !isNear);
    },
    onShopOpenRequest: () => openShop()
  });
  game.applySettings(settingsState);
  window.__game = game; // útil para depuração a partir da consola
}
createGame();

// Esc no PC, botão ⏸ no telemóvel.
function requestPause() {
  if (!matchStarted) return;
  if (shopOpen) { closeShop(); return; }
  document.getElementById('pause-overlay').classList.add('active');
  game.unlockPointer();
  game.paused = true;
}

// Estes dois inicializam DOM que invoca o callback de imediato (estado inicial),
// por isso só correm depois de `game` já ter sido criado acima.
UI.initAvatarEditor(a => { avatarState = a; });
UI.initSettingsScreen(s => { settingsState = s; if (game) game.applySettings(s); });

window.addEventListener('keyup', e => {
  if (e.code === 'Tab') UI.showScoreboard(false);
});

// ---------------------------------------------------------------------------
// Navegação genérica
// ---------------------------------------------------------------------------
document.querySelectorAll('[data-back]').forEach(btn => {
  btn.addEventListener('click', () => UI.showScreen(btn.dataset.back));
});

document.getElementById('btn-jogar').onclick = () => UI.showScreen('screen-play');
document.getElementById('btn-avatar').onclick = () => UI.showScreen('screen-avatar');
document.getElementById('btn-config').onclick = () => UI.showScreen('screen-config');

document.getElementById('btn-solo').onclick = () => startSoloMatch();
document.getElementById('btn-mp').onclick = () => UI.showScreen('screen-mp');

document.getElementById('btn-create-room').onclick = () => {
  Net.send('room:create', { isPublic: true, name: avatarState.name, avatar: avatarState });
};
document.getElementById('btn-find-room').onclick = () => {
  UI.showScreen('screen-find');
  Net.send('room:list');
};
document.getElementById('btn-refresh-rooms').onclick = () => Net.send('room:list');
document.getElementById('btn-join-code').onclick = () => {
  const code = document.getElementById('input-room-code').value.trim().toUpperCase();
  if (code.length !== 5) {
    document.getElementById('mp-error').textContent = 'O código tem de ter 5 caracteres, génio.';
    return;
  }
  Net.send('room:join', { code, name: avatarState.name, avatar: avatarState });
};

document.getElementById('btn-leave-lobby').onclick = () => {
  Net.send('room:leave');
  currentRoomCode = null;
  UI.showScreen('screen-main');
};

document.getElementById('btn-resume').onclick = () => {
  document.getElementById('pause-overlay').classList.remove('active');
  if (shopOpen) { closeShop(); return; } // rede de segurança, caso a loja ainda esteja aberta por baixo
  game.paused = false;
  game.lockPointer();
};
document.getElementById('btn-quit-match').onclick = () => {
  quitToMenu();
};

document.getElementById('click-to-play').onclick = () => {
  if (game.alive === false) return;
  game.lockPointer();
};

document.getElementById('btn-copy-code').onclick = () => {
  navigator.clipboard && navigator.clipboard.writeText(currentRoomCode || '').catch(() => {});
};

// Votação
document.getElementById('vote-maps').addEventListener('click', e => {
  if (e.target.dataset.value) { Net.send('vote:cast', { category: 'map', value: e.target.dataset.value }); UI.markVoteSelection('map', e.target.dataset.value); }
});
document.getElementById('vote-modes').addEventListener('click', e => {
  if (e.target.dataset.value) { Net.send('vote:cast', { category: 'mode', value: e.target.dataset.value }); UI.markVoteSelection('mode', e.target.dataset.value); }
});

// ---------------------------------------------------------------------------
// Solo
// ---------------------------------------------------------------------------
function enterMatchUI() {
  if (isTouch) {
    document.getElementById('touch-controls').classList.remove('hidden');
    tryGoFullscreenLandscape();
  }
}
function exitMatchUI() {
  document.getElementById('touch-controls').classList.add('hidden');
  document.getElementById('cash-counter').classList.add('hidden');
  document.getElementById('shop-prompt').classList.add('hidden');
  UI.setScope(false);
  closeShop();
}

// ---------------------------------------------------------------------------
// Loja (Solo): zona segura junto ao balcão onde se compram armas novas e
// munição com o dinheiro ganho a matar bots.
// ---------------------------------------------------------------------------
let shopOpen = false;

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

function shopButton(label, className, disabled, onClick) {
  const btn = document.createElement('button');
  btn.textContent = label;
  btn.className = className;
  btn.disabled = disabled;
  btn.onclick = onClick;
  return btn;
}

function renderShopItems() {
  if (!game) return;
  const container = document.getElementById('shop-items');
  const scroll = container.scrollTop;
  container.innerHTML = '';
  game.getShopOfferings().forEach(item => {
    const row = document.createElement('div');
    row.className = 'shop-item';
    const info = document.createElement('div');
    info.innerHTML = `<div class="shop-item-name">${item.name}</div>` +
      `<div class="shop-item-price">${item.price ? '$' + item.price : 'Grátis'}${item.owned ? ' · já tens' : ''}</div>` +
      `<div class="shop-item-stats">${weaponStats(item.key)}</div>`;
    row.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'shop-item-actions';
    if (item.owned) {
      actions.appendChild(shopButton('EQUIPAR', 'owned', false, () => game.setWeapon(item.key)));
      const def = getWeapon(item.key);
      if (def.reserve !== Infinity) {
        const w = game.weapons[item.key];
        const full = w.ammo >= def.ammo && w.reserve >= def.reserve;
        actions.appendChild(shopButton(full ? 'MUNIÇÃO CHEIA' : `MUNIÇÃO $${game.ammoRefillPrice}`, '',
          full || game.cash < game.ammoRefillPrice,
          () => { game.buyAmmo(item.key); renderShopItems(); }));
      }
    } else {
      actions.appendChild(shopButton('COMPRAR', '', !item.canAfford,
        () => { game.buyWeapon(item.key); renderShopItems(); }));
    }
    row.appendChild(actions);
    container.appendChild(row);
  });
  container.scrollTop = scroll;
}

function openShop() {
  if (!game || shopOpen) return;
  shopOpen = true;
  document.getElementById('shop-overlay').classList.add('active');
  document.getElementById('shop-cash-amount').textContent = game.cash;
  renderShopItems();
  game.unlockPointer();
  game.paused = true;
}

function closeShop() {
  if (!shopOpen) { document.getElementById('shop-overlay').classList.remove('active'); return; }
  shopOpen = false;
  document.getElementById('shop-overlay').classList.remove('active');
  if (game) { game.paused = false; if (matchStarted && game.alive) game.lockPointer(); }
}

document.getElementById('btn-shop-close').onclick = () => closeShop();
document.getElementById('touch-btn-interact').onclick = () => { if (game) openShop(); };

function startSoloMatch() {
  isSoloMatch = true;
  matchStarted = true;
  UI.showScreen('screen-game');
  document.getElementById('boss-bar-wrap').classList.add('hidden');
  const maps = ['casa_banho', 'supermercado', 'cozinha'];
  const mapKey = maps[Math.floor(Math.random() * maps.length)];
  game.startMatch({ mapKey, mode: 'ffa', isSolo: true, myId: 'local', myAvatarOptions: avatarState, botCount: 5 });
  UI.showMatchBanner(`SOLO · ${getMapLabel(mapKey)} · Elimina os bots!`, 3000);
  document.getElementById('click-to-play').classList.remove('hidden-flex');
  document.getElementById('click-to-play').classList.add('active');
  enterMatchUI();
}

function quitToMenu() {
  matchStarted = false;
  if (game) { game.stopMatch(); game.dispose(); } // o jogo antigo deixa de ouvir teclado e rato
  document.getElementById('pause-overlay').classList.remove('active');
  if (!isSoloMatch) Net.send('room:leave');
  isSoloMatch = false;
  currentRoomCode = null;
  UI.showScreen('screen-main');
  exitMatchUI();
  createGame();
}

// ---------------------------------------------------------------------------
// Eventos de rede
// ---------------------------------------------------------------------------
Net.on('connected', id => { myId = id; });

Net.on('room:joined', data => {
  myId = data.you;
  currentRoomCode = data.code;
  document.getElementById('mp-error').textContent = '';
  UI.showScreen('screen-lobby');
});

Net.on('room:error', data => {
  document.getElementById('mp-error').textContent = data.message;
});

Net.on('room:list', rooms => {
  UI.renderRoomList(rooms, code => Net.send('room:join', { code, name: avatarState.name, avatar: avatarState }));
});

Net.on('lobby:update', data => {
  if (document.getElementById('screen-lobby').classList.contains('active') || data.state !== 'playing') {
    UI.renderLobby(data, myId);
  }
  if (data.state === 'voting' && data.voteEndsAt) {
    clearInterval(voteEndInterval);
    voteEndInterval = UI.startVoteCountdown(data.voteEndsAt, () => {});
  }
  // A partida acabou e o servidor repôs a sala: sai do ecrã de jogo.
  if ((data.state === 'lobby' || data.state === 'voting') && !isSoloMatch &&
      document.getElementById('screen-game').classList.contains('active')) {
    backToLobby();
  }
});

function backToLobby() {
  matchStarted = false;
  game.stopMatch();
  UI.showScoreboard(false);
  UI.hideMatchBanner();
  exitMatchUI();
  document.querySelectorAll('#voting-panel .opt-btn.selected').forEach(b => b.classList.remove('selected'));
  UI.showScreen('screen-lobby');
}

Net.on('match:start', data => {
  isSoloMatch = false;
  matchStarted = true;
  clearInterval(voteEndInterval);
  UI.showScreen('screen-game');
  UI.setBossBar(data.mode === 'juggernaut', 500);
  game.startMatch({
    mapKey: data.map, mode: data.mode, isSolo: false, myId,
    myAvatarOptions: avatarState, roomPlayers: data.players
  });

  scoreboardState = {};
  data.players.forEach(p => { scoreboardState[p.id] = { name: p.name, kills: 0, deaths: 0, team: p.team }; });

  const modeLabels = {
    ffa: 'Todos contra Todos', tdm: 'Equipas: Azul vs Vermelho', ffa4: '4 Equipas',
    juggernaut: 'TODOS vs O CHEFE DA SUJIDADE', infeccao: 'INFEÇÃO — foge do Martelo!'
  };
  UI.showMatchBanner(`${modeLabels[data.mode] || data.mode} · ${getMapLabel(data.map)}`, 3500);

  document.getElementById('click-to-play').classList.remove('hidden-flex');
  document.getElementById('click-to-play').classList.add('active');
  enterMatchUI();
});

Net.on('player:left', data => { if (game) game.removeRemotePlayer(data.id); delete scoreboardState[data.id]; });

Net.on('player:state', data => { if (game) game.updateRemoteState(data.id, data); });

Net.on('shot:fired', data => { if (game && data.id !== myId) game.remoteShotEffect(data.id, data.weapon); });

Net.on('grenade:thrown', data => { if (game) game.spawnRemoteGrenade(data); });

Net.on('player:damaged', data => {
  if (!game) return;
  if (data.id === myId) {
    game.health = data.health;
    UI.setHealthBar(data.health, game.isBoss);
    if (data.health <= 0 && game.alive) {
      game.alive = false;
    }
  } else {
    game.setRemoteDamaged(data.id, data.health);
    if (scoreboardState[data.id]) {} // health não entra no placar
  }
  if (game.isBoss && data.id === myId) UI.setBossBar(true, data.health);
});

Net.on('player:respawn', info => {
  if (!game) return;
  if (info.id === myId) {
    game.localRespawn();
  } else {
    game.respawnRemote(info);
  }
});

Net.on('kill:feed', data => {
  UI.pushKillFeed(data.line);
  if (data.attackerId === myId) UI.showHitMarker({ kill: true, head: data.headshot });
  if (scoreboardState[data.attackerId]) scoreboardState[data.attackerId].kills++;
  if (scoreboardState[data.targetId]) scoreboardState[data.targetId].deaths++;
  if (data.targetId === myId) {
    UI.showMatchBanner('FOSTE DESINFETADO 🧽 — a reaparecer...', 2400);
  }
});

Net.on('match:end', data => {
  matchStarted = false;
  game.unlockPointer();
  document.getElementById('pause-overlay').classList.remove('active');
  document.getElementById('click-to-play').classList.remove('active');
  document.getElementById('click-to-play').classList.add('hidden-flex');
  UI.showMatchBanner(data.reason, 0);
  UI.showScoreboard(true, data.scoreboard);
  exitMatchUI();
  setTimeout(() => {
    UI.hideMatchBanner();
  }, 6000);
});

UI.showScreen('screen-main');

// ---------------------------------------------------------------------------
// Controlos táteis (mobile): joystick virtual, olhar por arrasto e botões.
// Tudo fica escondido e sem listeners ativos em PC (isTouch===false).
// ---------------------------------------------------------------------------
if (isTouch) {
  const joystickZone = document.getElementById('touch-joystick-zone');
  const joystickBase = document.getElementById('touch-joystick-base');
  const joystickKnob = document.getElementById('touch-joystick-knob');
  const lookZone = document.getElementById('touch-look-zone');
  const JOY_RADIUS = 46;

  let joyTouchId = null;
  let joyCenter = { x: 0, y: 0 };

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

  function endJoystick(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) {
        joyTouchId = null;
        joystickKnob.style.left = '33px';
        joystickKnob.style.top = '33px';
        if (game) game.setTouchMove(0, 0);
      }
    }
  }
  joystickZone.addEventListener('touchend', endJoystick);
  joystickZone.addEventListener('touchcancel', endJoystick);

  function updateJoystick(clientX, clientY) {
    let dx = clientX - joyCenter.x;
    let dy = clientY - joyCenter.y;
    const dist = Math.hypot(dx, dy);
    if (dist > JOY_RADIUS) { dx = (dx / dist) * JOY_RADIUS; dy = (dy / dist) * JOY_RADIUS; }
    joystickKnob.style.left = (33 + dx) + 'px';
    joystickKnob.style.top = (33 + dy) + 'px';
    if (game) game.setTouchMove(dx / JOY_RADIUS, -dy / JOY_RADIUS);
  }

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
        if (game) game.addLookDelta(dx, dy);
      }
    }
  }, { passive: false });

  function endLook(e) {
    for (const t of e.changedTouches) if (t.identifier === lookTouchId) lookTouchId = null;
  }
  lookZone.addEventListener('touchend', endLook);
  lookZone.addEventListener('touchcancel', endLook);

  // Botões de ação
  function bindHoldButton(id, onDown, onUp) {
    const el = document.getElementById(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); onDown(); }, { passive: false });
    if (onUp) {
      el.addEventListener('touchend', e => { e.preventDefault(); onUp(); }, { passive: false });
      el.addEventListener('touchcancel', e => { e.preventDefault(); onUp(); }, { passive: false });
    }
  }

  let fireInterval = null;
  bindHoldButton('touch-btn-fire', () => {
    if (!game) return;
    game.fire();
    clearInterval(fireInterval);
    fireInterval = setInterval(() => game.fire(), 60);
  }, () => clearInterval(fireInterval));

  bindHoldButton('touch-btn-jump', () => { if (game) game.keys['Space'] = true; }, () => { if (game) game.keys['Space'] = false; });
  bindHoldButton('touch-btn-reload', () => { if (game) game.reload(); });
  bindHoldButton('touch-btn-grenade', () => {
    if (!game) return;
    game.setWeapon('granada_lixivia');
    setTimeout(() => game.fire(), 30);
  });
  bindHoldButton('touch-btn-weapon-prev', () => { if (game) game.cycleWeapon(-1); });
  bindHoldButton('touch-btn-weapon-next', () => { if (game) game.cycleWeapon(1); });
  bindHoldButton('touch-btn-zoom', () => { if (game) game.toggleZoom(); });
  bindHoldButton('touch-btn-pause', () => requestPause());
}
