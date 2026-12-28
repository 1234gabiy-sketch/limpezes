/**
 * LIMPEZES - Servidor Node.js (Express + Socket.io)
 * Gere salas, jogadores, sincronização de posições, tiros, vida, votação e modos de jogo.
 */

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 5000,
  pingTimeout: 10000
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.send('ok'));

const PORT = process.env.PORT || 3000;

// ---------------------------------------------------------------------------
// Constantes de jogo
// ---------------------------------------------------------------------------
const MAPS = ['casa_banho', 'supermercado', 'cozinha'];
const MODES = ['ffa', 'tdm', 'ffa4', 'juggernaut', 'infeccao'];
const VOTE_SECONDS = 30;
const KILL_LIMIT = { ffa: 20, tdm: 30, ffa4: 30, juggernaut: 15, infeccao: 0 };
const RESPAWN_MS = 3000;
const WEAPON_BASE_HEALTH = 100;
const JUGGERNAUT_HEALTH = 500;

const TEAM_COLORS_2 = ['azul', 'vermelho'];
const TEAM_COLORS_4 = ['azul', 'vermelho', 'verde', 'amarelo'];

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function randomPick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ---------------------------------------------------------------------------
// Estado em memória
// ---------------------------------------------------------------------------
/** roomCode -> Room */
const rooms = new Map();

class Room {
  constructor(code, hostId, isPublic) {
    this.code = code;
    this.hostId = hostId;
    this.isPublic = isPublic;
    this.players = new Map(); // id -> player state
    this.state = 'lobby'; // lobby | voting | playing | ended
    this.map = randomPick(MAPS);
    this.mode = 'ffa';
    this.votes = { map: {}, mode: {} };
    this.voteEndsAt = null;
    this.voteTimer = null;
    this.juggernautId = null;
    this.infectedIds = new Set();
    this.killFeed = [];
    this.createdAt = Date.now();
  }

  publicSummary() {
    return {
      code: this.code,
      count: this.players.size,
      mode: this.mode,
      map: this.map,
      state: this.state
    };
  }

  broadcastLobby() {
    io.to(this.code).emit('lobby:update', {
      code: this.code,
      hostId: this.hostId,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, avatar: p.avatar
      })),
      state: this.state,
      map: this.map,
      mode: this.mode,
      voteEndsAt: this.voteEndsAt
    });
  }

  maybeStartVoting() {
    if (this.state !== 'lobby') return;
    if (this.players.size >= 2) {
      this.state = 'voting';
      this.votes = { map: {}, mode: {} };
      this.voteEndsAt = Date.now() + VOTE_SECONDS * 1000;
      clearTimeout(this.voteTimer);
      this.voteTimer = setTimeout(() => this.finishVoting(), VOTE_SECONDS * 1000);
      this.broadcastLobby();
    }
  }

  cancelVotingIfEmpty() {
    if (this.state === 'voting' && this.players.size < 2) {
      clearTimeout(this.voteTimer);
      this.state = 'lobby';
      this.voteEndsAt = null;
      this.broadcastLobby();
    }
  }

  finishVoting() {
    if (this.state !== 'voting') return;
    // Apurar vencedor dos mapas
    const mapTally = {};
    MAPS.forEach(m => (mapTally[m] = 0));
    Object.values(this.votes.map).forEach(v => { if (mapTally[v] !== undefined) mapTally[v]++; });
    let bestMap = this.map, bestMapCount = -1;
    for (const m of MAPS) if (mapTally[m] > bestMapCount) { bestMapCount = mapTally[m]; bestMap = m; }

    const modeTally = {};
    MODES.forEach(m => (modeTally[m] = 0));
    Object.values(this.votes.mode).forEach(v => { if (modeTally[v] !== undefined) modeTally[v]++; });
    let bestMode = this.mode, bestModeCount = -1;
    for (const m of MODES) if (modeTally[m] > bestModeCount) { bestModeCount = modeTally[m]; bestMode = m; }

    this.map = bestMap;
    this.mode = bestMode;
    this.startMatch();
  }

  startMatch() {
    this.state = 'playing';
    this.voteEndsAt = null;
    this.killFeed = [];
    this.infectedIds.clear();
    this.juggernautId = null;

    const ids = [...this.players.keys()];

    // Reset stats e posições
    ids.forEach((id, idx) => {
      const p = this.players.get(id);
      p.kills = 0;
      p.deaths = 0;
      p.health = WEAPON_BASE_HEALTH;
      p.alive = true;
      p.weapon = 'martelo_esfregona' in {} ? p.weapon : p.weapon; // no-op, mantém arma escolhida
      p.spawnIndex = idx;
    });

    if (this.mode === 'tdm') {
      ids.forEach((id, idx) => {
        this.players.get(id).team = TEAM_COLORS_2[idx % 2];
      });
    } else if (this.mode === 'ffa4') {
      ids.forEach((id, idx) => {
        this.players.get(id).team = TEAM_COLORS_4[idx % 4];
      });
    } else if (this.mode === 'juggernaut') {
      const bossId = randomPick(ids);
      this.juggernautId = bossId;
      ids.forEach(id => {
        const p = this.players.get(id);
        p.team = id === bossId ? 'chefe_sujidade' : 'limpadores';
        if (id === bossId) {
          p.health = JUGGERNAUT_HEALTH;
          p.isBoss = true;
        } else {
          p.isBoss = false;
        }
      });
    } else if (this.mode === 'infeccao') {
      const patientZero = randomPick(ids);
      this.infectedIds.add(patientZero);
      ids.forEach(id => {
        const p = this.players.get(id);
        p.team = this.infectedIds.has(id) ? 'infetados' : 'limpos';
        if (this.infectedIds.has(id)) p.weapon = 'martelo_esfregona';
      });
    } else {
      ids.forEach(id => (this.players.get(id).team = 'ffa'));
    }

    io.to(this.code).emit('match:start', {
      map: this.map,
      mode: this.mode,
      killLimit: KILL_LIMIT[this.mode] || 20,
      players: ids.map(id => this.serializePlayer(id))
    });
  }

  serializePlayer(id) {
    const p = this.players.get(id);
    if (!p) return null;
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      team: p.team,
      health: p.health,
      alive: p.alive,
      kills: p.kills,
      deaths: p.deaths,
      isBoss: !!p.isBoss,
      weapon: p.weapon
    };
  }

  endMatch(reasonText) {
    this.state = 'ended';
    const scoreboard = [...this.players.values()]
      .map(p => ({ id: p.id, name: p.name, kills: p.kills, deaths: p.deaths, team: p.team }))
      .sort((a, b) => b.kills - a.kills);
    io.to(this.code).emit('match:end', { reason: reasonText, scoreboard });
    setTimeout(() => {
      if (rooms.get(this.code) === this) {
        this.state = 'lobby';
        this.broadcastLobby();
        this.maybeStartVoting(); // com 2 ou mais na sala, começa logo nova votação
      }
    }, 8000);
  }
}

function getOrNull(code) {
  return rooms.get((code || '').toUpperCase()) || null;
}

function removePlayerFromRoom(socket, room) {
  if (!room) return;
  room.players.delete(socket.id);
  socket.leave(room.code);
  if (room.players.size === 0) {
    clearTimeout(room.voteTimer);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === socket.id) {
    room.hostId = [...room.players.keys()][0];
  }
  room.cancelVotingIfEmpty();
  room.broadcastLobby();
  io.to(room.code).emit('player:left', { id: socket.id });
}

io.on('connection', socket => {
  let currentRoomCode = null;

  socket.on('room:create', (payload = {}) => {
    const code = (() => {
      let c;
      do { c = makeRoomCode(); } while (rooms.has(c));
      return c;
    })();
    const room = new Room(code, socket.id, !!payload.isPublic);
    rooms.set(code, room);
    joinRoom(room, payload.name, payload.avatar);
  });

  socket.on('room:join', (payload = {}) => {
    const room = getOrNull(payload.code);
    if (!room) {
      socket.emit('room:error', { message: 'Sala não encontrada. Verifica o código, chico.' });
      return;
    }
    if (room.state === 'playing') {
      socket.emit('room:error', { message: 'Partida já a decorrer nesta sala. Tenta outra.' });
      return;
    }
    joinRoom(room, payload.name, payload.avatar);
  });

  socket.on('room:list', () => {
    const list = [...rooms.values()]
      .filter(r => r.isPublic && r.state !== 'playing')
      .map(r => r.publicSummary());
    socket.emit('room:list', list);
  });

  socket.on('room:leave', () => {
    const room = getOrNull(currentRoomCode);
    removePlayerFromRoom(socket, room);
    currentRoomCode = null;
  });

  socket.on('solo:start', () => {
    socket.emit('solo:ready');
  });

  function joinRoom(room, name, avatar) {
    currentRoomCode = room.code;
    socket.join(room.code);
    room.players.set(socket.id, {
      id: socket.id,
      name: (name || 'Jogador').slice(0, 16),
      avatar: avatar || {},
      pos: { x: 0, y: 1, z: 0 },
      rot: { y: 0 },
      health: WEAPON_BASE_HEALTH,
      alive: true,
      team: 'ffa',
      kills: 0,
      deaths: 0,
      weapon: 'spray_limpa_vidros',
      isBoss: false
    });
    socket.emit('room:joined', {
      code: room.code,
      you: socket.id,
      hostId: room.hostId
    });
    room.broadcastLobby();
    room.maybeStartVoting();
  }

  socket.on('vote:cast', ({ category, value }) => {
    const room = getOrNull(currentRoomCode);
    if (!room || room.state !== 'voting') return;
    if (category === 'map' && MAPS.includes(value)) room.votes.map[socket.id] = value;
    if (category === 'mode' && MODES.includes(value)) room.votes.mode[socket.id] = value;
    io.to(room.code).emit('vote:update', { map: room.votes.map, mode: room.votes.mode });
  });

  socket.on('player:update', state => {
    const room = getOrNull(currentRoomCode);
    if (!room || room.state !== 'playing') return;
    const p = room.players.get(socket.id);
    if (!p || !p.alive) return;
    if (state.pos) p.pos = state.pos;
    if (state.rot) p.rot = state.rot;
    if (state.weapon) p.weapon = state.weapon;
    socket.to(room.code).emit('player:state', {
      id: socket.id,
      pos: p.pos,
      rot: p.rot,
      weapon: p.weapon,
      anim: state.anim || 'idle'
    });
  });

  socket.on('shot:fired', data => {
    const room = getOrNull(currentRoomCode);
    if (!room || room.state !== 'playing') return;
    socket.to(room.code).emit('shot:fired', { id: socket.id, ...data });
  });

  socket.on('grenade:thrown', data => {
    const room = getOrNull(currentRoomCode);
    if (!room || room.state !== 'playing') return;
    socket.to(room.code).emit('grenade:thrown', { id: socket.id, ...data });
  });

  socket.on('player:hit', ({ targetId, damage, weapon, headshot }) => {
    const room = getOrNull(currentRoomCode);
    if (!room || room.state !== 'playing') return;
    const attacker = room.players.get(socket.id);
    const target = room.players.get(targetId);
    if (!attacker || !target || !target.alive) return;
    if (attacker.team !== 'ffa' && attacker.team === target.team) return; // sem fogo amigo

    const dmg = Math.max(1, Math.min(100, Number(damage) || 10));
    target.health = Math.max(0, target.health - dmg);
    io.to(room.code).emit('player:damaged', { id: targetId, health: target.health, by: socket.id });

    if (target.health <= 0) {
      handleElimination(room, attacker, target, weapon, !!headshot);
    }
  });

  socket.on('chat:message', text => {
    const room = getOrNull(currentRoomCode);
    if (!room) return;
    const p = room.players.get(socket.id);
    if (!p) return;
    io.to(room.code).emit('chat:message', { name: p.name, text: String(text).slice(0, 140) });
  });

  socket.on('disconnect', () => {
    const room = getOrNull(currentRoomCode);
    removePlayerFromRoom(socket, room);
  });
});

function handleElimination(room, attacker, target, weapon, headshot) {
  target.alive = false;
  target.deaths++;
  attacker.kills++;

  const verbs = ['desinfetou', 'esfregou', 'deu polimento a', 'passou a esfregona em', 'borrifou', 'eliminou a sujidade de'];
  const feedLine = `${attacker.name} ${randomPick(verbs)} ${target.name}${headshot ? ' 🎯 na cabeça' : ''}`;
  io.to(room.code).emit('kill:feed', { line: feedLine, attackerId: attacker.id, targetId: target.id, weapon, headshot });

  if (room.mode === 'infeccao') {
    // vítima passa para os infetados, a menos que o atacante também já seja infetado (fogo amigo infetado->limpo é raro aqui)
    if (!room.infectedIds.has(target.id)) {
      room.infectedIds.add(target.id);
      target.team = 'infetados';
      target.weapon = 'martelo_esfregona';
    }
  }

  if (room.mode === 'juggernaut' && target.id === room.juggernautId) {
    // chefe caiu: termina a ronda, limpadores venceram
    room.endMatch('Equipa de Limpeza eliminou o Chefe da Sujidade!');
    return;
  }

  // Respawn
  setTimeout(() => {
    if (!rooms.has(room.code) || room.state !== 'playing') return;
    const p = room.players.get(target.id);
    if (!p) return;
    p.alive = true;
    p.health = p.isBoss ? JUGGERNAUT_HEALTH : WEAPON_BASE_HEALTH;
    io.to(room.code).emit('player:respawn', room.serializePlayer(target.id));
  }, RESPAWN_MS);

  checkWinConditions(room);
}

function checkWinConditions(room) {
  if (room.mode === 'infeccao') {
    const alive = [...room.players.values()];
    const cleanLeft = alive.filter(p => !room.infectedIds.has(p.id));
    if (cleanLeft.length === 0 && alive.length > 0) {
      room.endMatch('Os Infetados venceram! Ninguém ficou limpo.');
    }
    return;
  }

  const limit = KILL_LIMIT[room.mode] || 20;
  if (room.mode === 'tdm' || room.mode === 'ffa4') {
    const teamScores = {};
    for (const p of room.players.values()) {
      teamScores[p.team] = (teamScores[p.team] || 0) + p.kills;
    }
    for (const [team, score] of Object.entries(teamScores)) {
      if (score >= limit) {
        room.endMatch(`Equipa ${team} atingiu o limite de eliminações!`);
        return;
      }
    }
  } else {
    for (const p of room.players.values()) {
      if (p.kills >= limit) {
        room.endMatch(`${p.name} dominou a limpeza com ${p.kills} eliminações!`);
        return;
      }
    }
  }
}

server.listen(PORT, () => {
  console.log(`[LIMPEZES] Servidor a brilhar na porta ${PORT} - cheira a lixívia fresca.`);
});
