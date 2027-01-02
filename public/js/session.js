// Quem decide as regras da partida: no Solo é o próprio browser (LocalSession),
// no multijogador é o servidor (NetSession). O motor usa os dois da mesma forma
// e recebe tudo o que acontece como eventos em game.onMatchEvent().
import * as Net from './network.js';
import { Match } from './rules.mjs';

export class LocalSession {
  constructor(game, options) {
    this.game = game;
    this.local = true;
    this.time = 0; // relógio próprio: a pausa pára a partida
    this.stateTimer = 0;
    this.queue = [];
    this.match = new Match({ ...options, solo: true, clock: () => this.time * 1000 });
  }

  run(events) { if (events.length) this.queue.push(...events); }

  hit(by, targetId, damage, info) {
    if (targetId === this.game.myId && this.game.inSafeZone) return;
    this.run(this.match.hit(by, targetId, damage, info));
  }

  hitJuice(by, team, damage) { this.run(this.match.hitJuice(by, team, damage)); }
  placeBlock(by, cell) { this.run(this.match.placeBlock(by, cell)); }
  hitBlock(by, cell, damage) { this.run(this.match.hitBlock(by, cell, damage)); }
  // A loja está aberta com o jogo em pausa, por isso entrega logo os eventos.
  buy(by, item) { this.run(this.match.buy(by, item)); this.flush(); }
  setPosition(id, x, y, z) { this.match.setPosition(id, x, y, z); }

  update(dt) {
    this.time += dt;
    this.run(this.match.tick());
    this.stateTimer += dt;
    if (this.stateTimer >= 0.25) {
      this.stateTimer = 0;
      this.run([{ type: 'state', ...this.match.publicState() }]);
    }
    this.flush();
  }

  flush() {
    for (let i = 0; this.queue.length && i < 1000; i++) this.game.onMatchEvent(this.queue.shift());
  }
}

export class NetSession {
  constructor() { this.local = false; }

  hit(by, targetId, damage, { weapon, headshot, knock } = {}) {
    Net.send('player:hit', { targetId, damage: Math.round(damage), weapon, headshot: !!headshot, knock });
  }

  hitJuice(by, team, damage) { Net.send('juice:hit', { team, damage: Math.round(damage) }); }
  placeBlock(by, cell) { Net.send('block:place', { x: cell.x, y: cell.y, z: cell.z }); }
  hitBlock(by, cell, damage) { Net.send('block:hit', { x: cell.x, y: cell.y, z: cell.z, damage: Math.round(damage) }); }
  buy(by, item) { Net.send('shop:buy', { item }); }
  setPosition() {}
  update() {}
  flush() {}
}
