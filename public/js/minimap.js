// Minimapa: mostra ~40 m à tua volta (norte sempre para cima).
import { TEAM_IDS, TEAM_INFO } from './rules.mjs';

const RANGE = 40;

export function drawMinimap(canvas, game) {
  const size = canvas.clientWidth || 140;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const scale = size / (RANGE * 2);
  const center = game.camera.position;
  const px = x => size / 2 + (x - center.x) * scale;
  const pz = z => size / 2 + (z - center.z) * scale;
  const near = (x, z) => Math.abs(x - center.x) < RANGE + 4 && Math.abs(z - center.z) < RANGE + 4;
  const rect = (b, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(px(b.x0), pz(b.z0), Math.max(1.5, (b.x1 - b.x0) * scale), Math.max(1.5, (b.z1 - b.z0) * scale));
  };
  const dot = (x, z, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px(x), pz(z), r, 0, Math.PI * 2);
    ctx.fill();
  };
  const circle = (x, z, r, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px(x), pz(z), r * scale, 0, Math.PI * 2);
    ctx.stroke();
  };

  ctx.fillStyle = '#0a1a22';
  ctx.fillRect(0, 0, size, size);

  const islands = game.data.voidY !== undefined;
  for (const b of game.data.solids) {
    if (b.x1 < center.x - RANGE || b.x0 > center.x + RANGE || b.z1 < center.z - RANGE || b.z0 > center.z + RANGE) continue;
    if (islands && b.y1 <= 0.01 && b.y1 > -0.5) rect(b, '#2f6b4a'); // chão das ilhas
    else if (b.y1 > 0.5 && b.y0 < 1.8) rect(b, '#3b7db5');
  }
  for (const block of game.world.blocks.values()) {
    if (!near(block.x, block.z)) continue;
    const team = TEAM_INFO[block.team];
    rect({ x0: block.x, x1: block.x + 1, z0: block.z, z1: block.z + 1 }, team ? team.css : '#ffe27a');
  }

  if (game.shopZone) circle(game.shopZone.x, game.shopZone.z, game.shopZone.radius, '#3dffa0');
  if (game.cfg.mode === 'koth') circle(game.data.koth.x, game.data.koth.z, game.data.koth.r, '#ffffff');
  if (game.cfg.zone && game.zoneRadius) circle(0, 0, game.zoneRadius, '#aefcd0');
  if (game.cfg.mode === 'juicewars') {
    for (const g of game.data.generators) dot(g.x, g.z, 2.5, g.team === null ? '#ffd700' : '#cfd8dd');
    for (const juice of game.objectives.juices.values()) {
      const s = 6;
      // fica preso à borda quando está fora do mapa, para saberes para onde ir
      const x = Math.max(s, Math.min(size - s, px(juice.x)));
      const y = Math.max(s, Math.min(size - s, pz(juice.z)));
      ctx.fillStyle = juice.hp > 0 ? TEAM_INFO[juice.team].css : '#555';
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      ctx.strokeStyle = '#000';
      ctx.strokeRect(x - s / 2, y - s / 2, s, s);
    }
  }

  const myTeam = game.me ? game.me.team : 'ffa';
  for (const actor of game.actors.values()) {
    if (!actor.alive || !near(actor.body.x, actor.body.z)) continue;
    const mate = actor.team !== 'ffa' && actor.team === myTeam;
    const teamColor = TEAM_IDS.includes(actor.team) || actor.team === 'infetados' ? TEAM_INFO[actor.team].css : '#ff4d4d';
    dot(actor.body.x, actor.body.z, mate ? 2.6 : 3.2, mate ? TEAM_INFO[actor.team].css : teamColor);
  }

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-game.camera.rotation.y);
  ctx.fillStyle = '#ffd400';
  ctx.strokeStyle = '#000';
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(4.5, 5);
  ctx.lineTo(-4.5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
