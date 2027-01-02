// O resumo do objetivo no topo do ecrã (lógica pura, para se poder testar).
import { TEAM_IDS, TEAM_INFO, RULES, GUN_LADDER } from './rules.mjs';

export function formatClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const chip = (text, color) => ({ text, color: color || '#f4f9f9' });

/**
 * @param {object} o
 * @param {object} o.cfg      matchConfig
 * @param {object} o.state    Match.publicState()
 * @param {Map} o.players     id -> { name, team, kills, alive, eliminated, lives, level, health }
 * @param {string} o.myId
 * @param {boolean} o.solo
 * @returns {{text:string, color:string}[]}
 */
export function objectiveChips({ cfg, state, players, myId, solo }) {
  const me = players.get(myId);
  if (!me || !state) return [];
  const list = [...players.values()];
  const chips = [];
  const elapsed = state.elapsed || 0;
  const teams = TEAM_IDS.filter(t => list.some(p => p.team === t));
  const standing = group => group.filter(p => !p.eliminated).length;
  const best = (group, value) => group.reduce((a, b) => (value(b) > value(a) ? b : a), group[0]);
  const sideName = side => {
    if (TEAM_IDS.includes(side)) return TEAM_INFO[side].label;
    const p = players.get(side);
    return p ? p.name : side;
  };

  if (cfg.mode === 'ffa') {
    if (cfg.respawn) {
      const limit = solo ? RULES.soloFfaLimit : RULES.ffaLimit;
      chips.push(chip(`🏆 Tu ${me.kills}/${limit}`, '#ffd400'));
      const others = list.filter(p => p !== me);
      if (others.length) {
        const leader = best(others, p => p.kills);
        chips.push(chip(`Líder: ${leader.name} ${leader.kills}`, '#ff8d8d'));
      }
    } else chips.push(chip(`🧍 Vivos ${standing(list)}/${list.length}`, '#ffd400'));
  } else if (cfg.mode === 'tdm' || cfg.mode === 'teams4') {
    const limit = solo ? RULES.soloTeamLimit : RULES.teamLimit;
    for (const t of teams) {
      const text = cfg.respawn
        ? `${TEAM_INFO[t].label} ${state.scores[t] || 0}`
        : `${TEAM_INFO[t].label} 🧍${standing(list.filter(p => p.team === t))}`;
      chips.push(chip(text + (t === me.team ? ' ★' : ''), TEAM_INFO[t].css));
    }
    if (cfg.respawn) chips.push(chip(`até ${limit}`));
  } else if (cfg.mode === 'boss') {
    const boss = list.find(p => p.team === 'chefe');
    const crew = list.filter(p => p.team === 'limpadores');
    if (boss) {
      const goal = cfg.respawn ? ` · ${boss.kills}/${RULES.bossKills[cfg.subs.chefe]}` : '';
      chips.push(chip(`👑 ${boss === me ? 'Tu' : boss.name} ❤${Math.ceil(boss.health)}${goal}`, TEAM_INFO.chefe.css));
    }
    let text = `🧹 Equipa ${standing(crew)}/${crew.length}`;
    if (cfg.respawn && cfg.subs.chefe === 'casual') text += ` · ${state.scores.limpadores || 0}/${RULES.casualTeamKills}`;
    chips.push(chip(text, TEAM_INFO.limpadores.css));
  } else if (cfg.mode === 'juicewars') {
    for (const t of teams) {
      const hp = state.juices ? state.juices[t] : RULES.juiceHp;
      const alive = standing(list.filter(p => p.team === t));
      const text = hp > 0 ? `🧃 ${TEAM_INFO[t].label} ${hp}` : `💥 ${TEAM_INFO[t].label} 🧍${alive}`;
      chips.push(chip(text + (t === me.team ? ' ★' : ''), TEAM_INFO[t].css));
    }
    if (state.suddenDeath) chips.push(chip('☠️ MORTE SÚBITA', '#ff4d4d'));
    else if (elapsed > RULES.suddenDeathMs - 60000) chips.push(chip(`☠️ em ${formatClock(RULES.suddenDeathMs - elapsed)}`, '#ff4d4d'));
  } else if (cfg.mode === 'infeccao') {
    chips.push(chip(`🦠 Infetados ${list.filter(p => p.team === 'infetados').length}`, TEAM_INFO.infetados.css));
    chips.push(chip(`✨ Limpos ${list.filter(p => p.team === 'limpos').length}`, TEAM_INFO.limpos.css));
    chips.push(chip(`⏱ ${formatClock(RULES.infectionMs - elapsed)}`, '#ffd400'));
  } else if (cfg.mode === 'gungame') {
    const total = GUN_LADDER.length;
    chips.push(chip(`🔫 Arma ${me.level + 1}/${total}`, '#ffd400'));
    const others = list.filter(p => p !== me);
    if (others.length) {
      const leader = best(others, p => p.level * 100 + p.kills);
      chips.push(chip(`Líder: ${leader.name} ${leader.level + 1}/${total}`, '#ff8d8d'));
    }
  } else if (cfg.mode === 'koth') {
    const points = state.points || {};
    const mySide = me.team === 'ffa' ? me.id : me.team;
    const mine = Math.floor(points[mySide] || 0);
    chips.push(chip(`🪣 ${me.team === 'ffa' ? 'Tu' : TEAM_INFO[me.team].label} ${mine}/${RULES.kothTarget}`, '#ffd400'));
    const rivals = Object.entries(points).filter(([side]) => side !== mySide).sort((a, b) => b[1] - a[1]);
    if (rivals.length) chips.push(chip(`${sideName(rivals[0][0])} ${Math.floor(rivals[0][1])}/${RULES.kothTarget}`, '#ff8d8d'));
    const holder = state.koth && state.koth.holder;
    const where = !holder ? 'livre' : holder === 'contestado' ? 'disputada' : holder === mySide ? 'é tua!' : sideName(holder);
    chips.push(chip(`Zona: ${where}`, holder === mySide ? '#35d07f' : '#f4f9f9'));
  }

  if (!cfg.respawn) {
    const left = RULES.zoneStartMs - elapsed;
    chips.push(chip(left > 0 ? `🌊 maré em ${formatClock(left)}` : '🌊 a maré está a fechar!', '#aefcd0'));
  } else if (!['infeccao', 'juicewars'].includes(cfg.mode)) {
    const left = RULES.timeLimitMs - elapsed;
    if (left < 120000) chips.push(chip(`⏱ ${formatClock(left)}`));
  }
  if (me.lives > 0) chips.push(chip(`❤️×${me.lives}`, '#ff8d8d'));
  return chips;
}
