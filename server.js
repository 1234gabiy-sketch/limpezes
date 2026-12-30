/**
 * LIMPEZES - Servidor Node.js (Express + Socket.io)
 * Gere salas, a votação em duas rondas (mapa + modo, depois sub-modos) e a
 * partida. As regras do jogo estão em public/js/rules.mjs, partilhadas com o Solo.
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
const VOTE_SECONDS = Number(process.env.VOTE_SECONDS) || 30;
const SUBVOTE_SECONDS = Number(process.env.SUBVOTE_SECONDS) || 20;
const ALL_VOTED_SECONDS = 3;
const TICK_MS = 100;
const MAX_PLAYERS = 16;

let rules = null;   // public/js/rules.mjs
let mapdata = null; // public/js/mapdata.mjs

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

const randomPick = arr => arr[Math.floor(Math.random() * arr.length)];
const finite = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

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
    this.players = new Map(); // id -> { id, name, avatar, pos, rot, weapon }
    this.state = 'lobby'; // lobby | voting | subvoting | playing | ended
    this.map = randomPick(mapdata.STATIC_MAPS);
    this.mode = 'ffa';
    this.subs = {};
    this.votes = {};
    this.voteEndsAt = null;
    this.voteTimer = null;
    this.match = null;
    this.loop = null;
  }

  emit(event, data) { io.to(this.code).emit(event, data); }

  publicSummary() {
    return {
      code: this.code,
      count: this.players.size,
      mode: this.mode,
      modeLabel: rules.MODES[this.mode].label,
      map: this.map,
      state: this.state
    };
  }

  lobbyData() {
    return {
      code: this.code,
      hostId: this.hostId,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
      state: this.state,
      map: this.map,
      mode: this.mode,
      voteEndsIn: this.voteEndsAt ? Math.max(0, this.voteEndsAt - Date.now()) : null,
      votes: this.votes
    };
  }

  broadcastLobby() { this.emit('lobby:update', this.lobbyData()); }

  setVoteTimer(seconds) {
    clearTimeout(this.voteTimer);
    this.voteEndsAt = Date.now() + seconds * 1000;
    this.voteTimer = setTimeout(() => this.finishVoting(), seconds * 1000);
  }

  categories() {
    return this.state === 'voting' ? ['map', 'mode'] : this.state === 'subvoting' ? rules.MODES[this.mode].subs : [];
  }

  validVote(category, value) {
    if (this.state === 'voting') {
      return category === 'map' ? mapdata.STATIC_MAPS.includes(value) : rules.MODE_KEYS.includes(value);
    }
    return rules.SUBMODES[category].options.some(([v]) => v === value);
  }

  castVote(id, category, value) {
    if (!this.categories().includes(category) || !this.validVote(category, value)) return;
    (this.votes[category] = this.votes[category] || {})[id] = value;
    this.emit('vote:update', { votes: this.votes });
    // Toda a gente já votou em tudo: não vale a pena esperar o relógio todo.
    const everyone = this.categories().every(c => [...this.players.keys()].every(pid => this.votes[c] && this.votes[c][pid]));
    if (everyone && this.voteEndsAt - Date.now() > ALL_VOTED_SECONDS * 1000) {
      this.setVoteTimer(ALL_VOTED_SECONDS);
      this.broadcastLobby();
    }
  }

  maybeStartVoting() {
    if (this.state !== 'lobby' || this.players.size < 2) return;
    this.state = 'voting';
    this.votes = { map: {}, mode: {} };
    this.setVoteTimer(VOTE_SECONDS);
    this.broadcastLobby();
  }

  cancelVotingIfEmpty() {
    if ((this.state === 'voting' || this.state === 'subvoting') && this.players.size < 2) {
      clearTimeout(this.voteTimer);
      this.state = 'lobby';
      this.voteEndsAt = null;
      this.votes = {};
      this.broadcastLobby();
    }
  }

  // 1.ª ronda: mapa e modo. 2.ª ronda: os sub-modos do modo que ganhou.
  finishVoting() {
    if (this.state === 'voting') {
      this.mode = rules.tallyVotes(this.votes.mode, rules.MODE_KEYS, 'ffa');
      this.map = rules.MODES[this.mode].map ||
        rules.tallyVotes(this.votes.map, mapdata.STATIC_MAPS, randomPick(mapdata.STATIC_MAPS));
      this.state = 'subvoting';
      this.votes = {};
      for (const key of rules.MODES[this.mode].subs) this.votes[key] = {};
      this.setVoteTimer(SUBVOTE_SECONDS);
      this.broadcastLobby();
    } else if (this.state === 'subvoting') {
      this.subs = {};
      const defaults = rules.defaultSubs(this.mode);
      for (const key of rules.MODES[this.mode].subs) {
        const options = rules.SUBMODES[key].options.map(([v]) => v);
        this.subs[key] = rules.tallyVotes(this.votes[key], options, defaults[key]);
      }
      this.startMatch();
    }
  }

  startMatch() {
    clearTimeout(this.voteTimer);
    this.state = 'playing';
    this.voteEndsAt = null;
    this.match = new rules.Match({
      mode: this.mode,
      subs: this.subs,
      map: mapdata.getMapData(this.map),
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name }))
    });
    const players = [...this.match.players.values()].map(mp => {
      const p = this.players.get(mp.id);
      const info = this.match.describePlayer(mp);
      p.pos = { x: info.spawn.x, y: info.spawn.y, z: info.spawn.z };
      p.rot = { y: info.spawn.yaw };
      this.match.setPosition(p.id, p.pos.x, p.pos.y, p.pos.z);
      return { ...info, avatar: p.avatar, weapon: p.weapon };
    });
    this.emit('match:start', {
      map: this.map,
      mode: this.mode,
      subs: this.match.cfg.subs,
      players,
      state: this.match.publicState()
    });
    let ticks = 0;
    clearInterval(this.loop);
    this.loop = setInterval(() => {
      if (!this.match || this.state !== 'playing') return;
      this.dispatch(this.match.tick());
      if (++ticks % 4 === 0 && this.state === 'playing') {
        this.emit('match:event', { type: 'state', ...this.match.publicState() });
      }
    }, TICK_MS);
  }

  // Envia os eventos das regras: os pessoais só ao próprio, o resto à sala.
  dispatch(events) {
    let end = null;
    for (const ev of events) {
      if (ev.type === 'end') end = ev;
      else if (ev.to) io.to(ev.to).emit('match:event', ev);
      else this.emit('match:event', ev);
    }
    if (end) this.endMatch(end);
  }

  endMatch(end) {
    if (this.state !== 'playing') return;
    this.state = 'ended';
    clearInterval(this.loop);
    this.emit('match:event', { type: 'state', ...this.match.publicState() });
    this.emit('match:end', { reason: end.reason, winner: end.winner, scoreboard: end.scoreboard });
    this.voteTimer = setTimeout(() => {
      if (rooms.get(this.code) !== this) return;
      this.state = 'lobby';
      this.match = null;
      this.votes = {};
      this.broadcastLobby();
      this.maybeStartVoting(); // com 2 ou mais na sala, começa logo nova votação
    }, 8000);
  }

  dispose() {
    clearTimeout(this.voteTimer);
    clearInterval(this.loop);
    rooms.delete(this.code);
  }
}

function getOrNull(code) {
  return rooms.get(String(code || '').toUpperCase()) || null;
}

function removePlayerFromRoom(socket, room) {
  if (!room || !room.players.has(socket.id)) return;
  room.players.delete(socket.id);
  socket.leave(room.code);
  if (room.players.size === 0) {
    room.dispose();
    return;
  }
  if (room.hostId === socket.id) room.hostId = [...room.players.keys()][0];
  for (const votes of Object.values(room.votes)) delete votes[socket.id];
  io.to(room.code).emit('player:left', { id: socket.id });
  if (room.state === 'playing' && room.match) room.dispatch(room.match.remove(socket.id));
  room.cancelVotingIfEmpty();
  room.broadcastLobby();
}

io.on('connection', socket => {
  let currentRoomCode = null;
  const room = () => getOrNull(currentRoomCode);
  // Sala com partida a decorrer onde este jogador está mesmo a jogar.
  const playing = () => {
    const r = room();
    return r && r.state === 'playing' && r.match && r.match.players.has(socket.id) ? r : null;
  };
  // Um cliente com dados estragados nunca deita o servidor abaixo.
  const on = (event, handler) => socket.on(event, data => {
    try {
      handler(data && typeof data === 'object' ? data : {});
    } catch (err) {
      console.error(`[LIMPEZES] erro em ${event}:`, err);
    }
  });

  function joinRoom(target, name, avatar) {
    removePlayerFromRoom(socket, room()); // nunca em duas salas ao mesmo tempo
    currentRoomCode = target.code;
    socket.join(target.code);
    target.players.set(socket.id, {
      id: socket.id,
      name: String(name || 'Jogador').slice(0, 16),
      avatar: avatar && typeof avatar === 'object' ? avatar : {},
      pos: { x: 0, y: 0, z: 0 },
      rot: { y: 0 },
      weapon: 'spray_limpa_vidros'
    });
    socket.emit('room:joined', { code: target.code, you: socket.id, hostId: target.hostId });
    target.broadcastLobby();
    target.maybeStartVoting();
  }

  on('room:create', data => {
    let code;
    do { code = makeRoomCode(); } while (rooms.has(code));
    const created = new Room(code, socket.id, !!data.isPublic);
    rooms.set(code, created);
    joinRoom(created, data.name, data.avatar);
  });

  on('room:join', data => {
    const target = getOrNull(data.code);
    const error = message => socket.emit('room:error', { message });
    if (!target) return error('Sala não encontrada. Verifica o código, chico.');
    if (target.state === 'playing') return error('Partida já a decorrer nesta sala. Tenta outra.');
    if (target.players.size >= MAX_PLAYERS) return error('Sala cheia. Demasiada limpeza para uma casa de banho só.');
    joinRoom(target, data.name, data.avatar);
  });

  on('room:list', () => {
    socket.emit('room:list', [...rooms.values()]
      .filter(r => r.isPublic && r.state !== 'playing')
      .map(r => r.publicSummary()));
  });

  on('room:leave', () => {
    removePlayerFromRoom(socket, room());
    currentRoomCode = null;
  });

  on('vote:cast', data => {
    const r = room();
    if (r && r.players.has(socket.id)) r.castVote(socket.id, String(data.category), String(data.value));
  });

  on('player:update', data => {
    const r = playing();
    if (!r) return;
    const p = r.players.get(socket.id);
    const me = r.match.players.get(socket.id);
    if (!me.alive) return;
    if (data.pos) {
      p.pos = { x: finite(data.pos.x), y: finite(data.pos.y), z: finite(data.pos.z) };
      r.match.setPosition(socket.id, p.pos.x, p.pos.y, p.pos.z);
    }
    if (data.rot) p.rot = { y: finite(data.rot.y) };
    if (data.weapon) p.weapon = String(data.weapon);
    socket.to(r.code).emit('player:state', {
      id: socket.id, pos: p.pos, rot: p.rot, weapon: p.weapon, anim: String(data.anim || 'idle')
    });
  });

  on('shot:fired', data => {
    const r = playing();
    if (r) socket.to(r.code).emit('shot:fired', { ...data, id: socket.id });
  });

  on('grenade:thrown', data => {
    const r = playing();
    if (r) socket.to(r.code).emit('grenade:thrown', { ...data, id: socket.id });
  });

  on('player:hit', data => {
    const r = playing();
    if (!r) return;
    r.dispatch(r.match.hit(socket.id, String(data.targetId), data.damage,
      { weapon: String(data.weapon), headshot: !!data.headshot, knock: data.knock }));
  });

  on('player:fell', () => {
    const r = playing();
    if (r && r.match.map.voidY !== undefined) r.dispatch(r.match.fall(socket.id));
  });

  on('juice:hit', data => {
    const r = playing();
    if (r) r.dispatch(r.match.hitJuice(socket.id, String(data.team), data.damage));
  });

  on('block:place', data => {
    const r = playing();
    if (r) r.dispatch(r.match.placeBlock(socket.id, data));
  });

  on('block:hit', data => {
    const r = playing();
    if (r) r.dispatch(r.match.hitBlock(socket.id, data, data.damage));
  });

  on('shop:buy', data => {
    const r = playing();
    if (r) r.dispatch(r.match.buy(socket.id, String(data.item)));
  });

  socket.on('chat:message', text => {
    const r = room();
    const p = r && r.players.get(socket.id);
    if (p) io.to(r.code).emit('chat:message', { name: p.name, text: String(text).slice(0, 140) });
  });

  socket.on('disconnect', () => removePlayerFromRoom(socket, room()));
});

Promise.all([import('./public/js/rules.mjs'), import('./public/js/mapdata.mjs')]).then(([r, m]) => {
  rules = r;
  mapdata = m;
  server.listen(PORT, () => {
    console.log(`[LIMPEZES] Servidor a brilhar na porta ${PORT} - cheira a lixívia fresca.`);
  });
}).catch(err => {
  console.error('[LIMPEZES] não arrancou:', err);
  process.exit(1);
});
