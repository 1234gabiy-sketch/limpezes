// Camada de rede: encapsula o socket.io-client e expõe um pequeno event bus.
const listeners = {};
let socket = null;

export function connect() {
  if (socket) return socket;
  socket = io({ transports: ['websocket', 'polling'] });
  const relay = [
    'room:joined', 'room:error', 'room:list',
    'lobby:update', 'player:left',
    'vote:update', 'match:start', 'match:end',
    'player:state', 'player:damaged', 'player:respawn',
    'shot:fired', 'grenade:thrown', 'kill:feed', 'chat:message'
  ];
  relay.forEach(evt => {
    socket.on(evt, data => emit(evt, data));
  });
  socket.on('connect', () => emit('connected', socket.id));
  socket.on('disconnect', () => emit('disconnected'));
  return socket;
}

export function on(evt, cb) {
  (listeners[evt] = listeners[evt] || []).push(cb);
}

export function off(evt, cb) {
  if (!listeners[evt]) return;
  listeners[evt] = listeners[evt].filter(fn => fn !== cb);
}

function emit(evt, data) {
  (listeners[evt] || []).forEach(cb => cb(data));
}

export function send(evt, data) {
  if (!socket) return;
  socket.emit(evt, data);
}

export function myId() {
  return socket ? socket.id : null;
}
