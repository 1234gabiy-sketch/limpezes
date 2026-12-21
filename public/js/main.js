// Ponto de entrada: liga menus, rede e motor 3D.
import * as Net from './network.js';
import * as UI from './ui.js';
import { Game } from './engine.js';
import { getMapLabel } from './maps.js';

Net.connect();
UI.initMenuBackground();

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
      } else if (matchStarted) {
        document.getElementById('pause-overlay').classList.add('active');
      }
    },
    onHealthChange: (health, isBoss) => UI.setHealthBar(health, isBoss),
    onWeaponChange: state => UI.setWeaponHud(state),
    onKillFeedLine: line => UI.pushKillFeed(line),
    onWhiteout: active => UI.setWhiteout(active),
    onLocalDied: () => {
      UI.showMatchBanner('FOSTE DESINFETADO 🧽 — a reaparecer...', 2500);
      setTimeout(() => game.localRespawn(), 2600);
    },
    onLocalKill: () => { scoreboardState[myId] && (scoreboardState[myId].kills = (scoreboardState[myId].kills || 0) + 1); },
    onScoreboardToggle: () => { UI.showScoreboard(true, Object.values(scoreboardState)); },
    onPauseRequest: () => {
      if (!matchStarted) return;
      document.getElementById('pause-overlay').classList.add('active');
      game.unlockPointer();
      game.paused = true;
    }
  });
  game.applySettings(settingsState);
}
createGame();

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
}

function quitToMenu() {
  matchStarted = false;
  if (game) game.stopMatch();
  document.getElementById('pause-overlay').classList.remove('active');
  if (!isSoloMatch) Net.send('room:leave');
  isSoloMatch = false;
  currentRoomCode = null;
  UI.showScreen('screen-main');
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
  if (data.state === 'lobby' && !document.getElementById('screen-game').classList.contains('active')) {
    // partida terminou, voltámos ao lobby
  }
  if ((data.state === 'lobby' || data.state === 'voting') && matchStarted) {
    // Servidor reiniciou a sala após o fim da partida anterior
    matchStarted = false;
    UI.showScreen('screen-lobby');
  }
});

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
});

Net.on('player:left', data => { if (game) game.removeRemotePlayer(data.id); delete scoreboardState[data.id]; });

Net.on('player:state', data => { if (game) game.updateRemoteState(data.id, data); });

Net.on('shot:fired', () => { /* som/flash de terceiros poderia entrar aqui */ });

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
  if (scoreboardState[data.attackerId]) scoreboardState[data.attackerId].kills++;
  if (scoreboardState[data.targetId]) scoreboardState[data.targetId].deaths++;
  if (data.targetId === myId) {
    UI.showMatchBanner('FOSTE DESINFETADO 🧽 — a reaparecer...', 2400);
  }
});

Net.on('match:end', data => {
  matchStarted = false;
  game.unlockPointer();
  UI.showMatchBanner(data.reason, 0);
  UI.showScoreboard(true, data.scoreboard);
  setTimeout(() => {
    UI.hideMatchBanner();
  }, 6000);
});

UI.showScreen('screen-main');
