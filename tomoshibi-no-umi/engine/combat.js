/* Shared deterministic rules: usable by both browser and automated players. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LanternCombat = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_HAND = 10;
  function rand(state) {
    state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
    return state.rng / 0x100000000;
  }
  function shuffle(state, pile) {
    for (let i = pile.length - 1; i > 0; i--) {
      const j = Math.floor(rand(state) * (i + 1));
      [pile[i], pile[j]] = [pile[j], pile[i]];
    }
  }
  function indexById(list) { return Object.fromEntries(list.map(item => [item.id, item])); }
  function initialize({ catalog, deck, enemyId, hp, maxHp, relics = [], seed = 1, enemyHealthScale = 1 }) {
    const cards = indexById(catalog.cards), enemies = indexById(catalog.enemies);
    if (!enemies[enemyId] || !deck.length || deck.some(id => !cards[id])) throw new Error('Invalid battle setup');
    if (!Number.isInteger(hp) || !Number.isInteger(maxHp) || hp < 1 || hp > maxHp) throw new Error('Invalid player health');
    if (!Number.isFinite(enemyHealthScale) || enemyHealthScale <= 0 || enemyHealthScale > 5) throw new Error('Invalid enemy health scaling');
    const enemy = enemies[enemyId];
    const enemyHp=Math.max(1,Math.round(enemy.hp*enemyHealthScale));
    const firstMove = enemy.moves.findIndex(move => !move.when);
    if (firstMove < 0) throw new Error('Enemy requires a regular move');
    const state = { version: 1, rng: (seed >>> 0) || 1, phase: 'player', turn: 1,
      player: { hp, maxHp, block: 0, statuses: {} },
      enemy: { id: enemyId, hp: enemyHp, maxHp: enemyHp, block: 0, statuses: {}, moveIndex: firstMove, usedMoves: [] },
      energy: 3, maxEnergy: 3, nextEnergy: 0, nextDraw: 0, retainBlock: 0, draw: [...deck], hand: [], discard: [], exhaust: [], relics: [...relics], relicState: {}, log: [] };
    shuffle(state, state.draw);
    trigger(state, catalog, 'battle_start');
    if (state.phase === 'player') trigger(state, catalog, 'turn_start');
    if (state.phase === 'player') drawCards(state, 5);
    if (state.phase === 'won') trigger(state, catalog, 'battle_end');
    return state;
  }
  function drawCards(state, amount) {
    for (let n = 0; n < amount && state.hand.length < MAX_HAND; n++) {
      if (!state.draw.length) {
        state.draw = state.discard.splice(0);
        shuffle(state, state.draw);
      }
      if (!state.draw.length) break;
      state.hand.push(state.draw.pop());
    }
  }
  function harm(state, source, target, amount) {
    let value = Math.max(0, amount + (source.statuses.strength || 0));
    if (source.statuses.weak > 0) value = Math.floor(value * 0.75);
    if (target.statuses.vulnerable > 0) value = Math.floor(value * 1.5);
    const absorbed = Math.min(target.block, value);
    target.block -= absorbed;
    target.hp = Math.max(0, target.hp - (value - absorbed));
    if (target === state.enemy && target.hp === 0) state.phase = 'won';
    if (target === state.player && target.hp === 0) state.phase = 'lost';
  }
  function gainBlock(unit, amount) {
    unit.block += unit.statuses.frail > 0 ? Math.floor(amount * 0.75) : amount;
  }
  function apply(state, effect, actor) {
    const source = actor === 'enemy' ? state.enemy : state.player;
    const opponent = actor === 'enemy' ? state.player : state.enemy;
    const target = effect.target === 'self' ? source : opponent;
    switch (effect.type) {
      case 'damage':
        for (let i = 0; i < (effect.hits || 1) && state.phase === 'player'; i++) harm(state, source, target, effect.amount);
        break;
      case 'damage_block': harm(state, source, target, effect.amount + source.block); break;
      case 'damage_if_status': harm(state, source, target, effect.amount + ((target.statuses[effect.status] || 0) > 0 ? effect.bonus : 0)); break;
      case 'damage_exhaust': if (actor === 'player') harm(state, source, target, effect.amount + state.exhaust.length); break;
      case 'block_discard': if (actor === 'player') gainBlock(source, effect.amount * state.discard.length); break;
      case 'block_exhaust': if (actor === 'player') gainBlock(source, effect.amount + state.exhaust.length); break;
      case 'retain_block': if (actor === 'player') state.retainBlock = (state.retainBlock || 0) + effect.amount; break;
      case 'next_energy': if (actor === 'player') state.nextEnergy = (state.nextEnergy || 0) + effect.amount; break;
      case 'next_draw': if (actor === 'player') state.nextDraw = (state.nextDraw || 0) + effect.amount; break;
      case 'remove_block': target.block = Math.max(0, target.block - effect.amount); break;
      case 'discard_random':
      case 'exhaust_random':
        if (actor === 'player') for (let i = 0; i < effect.amount && state.hand.length; i++) {
          const index = Math.floor(rand(state) * state.hand.length);
          (effect.type === 'discard_random' ? state.discard : state.exhaust).push(state.hand.splice(index, 1)[0]);
        }
        break;
      case 'cleanse': for (const id of ['weak','vulnerable','poison','frail','bleed']) if (source.statuses[id]) source.statuses[id] = Math.max(0, source.statuses[id] - effect.amount); break;
      case 'block': gainBlock(source, effect.amount); break;
      case 'draw': if (actor === 'player') drawCards(state, effect.amount); break;
      case 'heal': source.hp = Math.min(source.maxHp, source.hp + effect.amount); break;
      case 'energy': if (actor === 'player') state.energy += effect.amount; break;
      case 'apply_status': target.statuses[effect.status] = (target.statuses[effect.status] || 0) + effect.amount; break;
      default: throw new Error(`Unknown effect: ${effect.type}`);
    }
  }
  function trigger(state, catalog, event, context = {}) {
    const relics = indexById(catalog.relics || []);
    const matchesEffect = (actual, expected) => actual === expected ||
      (expected === 'damage' && ['damage_block','damage_if_status','damage_exhaust'].includes(actual)) ||
      (expected === 'block' && ['block_discard','block_exhaust'].includes(actual));
    for (const id of state.relics) {
      const relic = relics[id];
      if (!relic || relic.trigger !== event) continue;
      const condition = relic.condition || {};
      if (condition.cardEffect && !context.card?.effects.some(e => matchesEffect(e.type, condition.cardEffect))) continue;
      if (condition.cardStatus && !context.card?.effects.some(e => e.type === 'apply_status' && e.status === condition.cardStatus)) continue;
      if (condition.minCost !== undefined && (!context.card || context.card.cost < condition.minCost)) continue;
      if (condition.maxCost !== undefined && (!context.card || context.card.cost > condition.maxCost)) continue;
      if (condition.playerStatus && !(state.player.statuses[condition.playerStatus] > 0)) continue;
      if (condition.enemyStatus && !(state.enemy.statuses[condition.enemyStatus] > 0)) continue;
      if (condition.minBlock !== undefined && state.player.block < condition.minBlock) continue;
      if (condition.minHand !== undefined && state.hand.length < condition.minHand) continue;
      if (condition.maxHand !== undefined && state.hand.length > condition.maxHand) continue;
      if (condition.minDiscard !== undefined && state.discard.length < condition.minDiscard) continue;
      if (condition.minExhaust !== undefined && state.exhaust.length < condition.minExhaust) continue;
      if (condition.minEnergy !== undefined && state.energy < condition.minEnergy) continue;
      if (condition.maxEnergy !== undefined && state.energy > condition.maxEnergy) continue;
      if (condition.minDamageTaken !== undefined && (context.damageTaken === undefined || context.damageTaken < condition.minDamageTaken)) continue;
      if (condition.maxDamageTaken !== undefined && (context.damageTaken === undefined || context.damageTaken > condition.maxDamageTaken)) continue;
      if (condition.blockBroken !== undefined && context.blockBroken !== condition.blockBroken) continue;
      if (condition.wasAttack !== undefined && context.wasAttack !== condition.wasAttack) continue;
      if (condition.maxHpPercent !== undefined && state.player.hp / state.player.maxHp * 100 > condition.maxHpPercent) continue;
      if (condition.minTurn && state.turn < condition.minTurn) continue;
      const counter = (state.relicState || (state.relicState = {}))[id] || {seen:0,used:false};
      state.relicState[id] = counter;
      counter.seen++;
      if (condition.once && counter.used) continue;
      if (condition.oncePerTurn && counter.lastTurn === state.turn) continue;
      if (condition.every && counter.seen % condition.every !== 0) continue;
      counter.used = true;
      counter.lastTurn = state.turn;
      for (const effect of relic.effects) apply(state, effect, 'player');
    }
  }
  function playCard(state, catalog, handIndex) {
    if (state.phase !== 'player' || !Number.isInteger(handIndex) || handIndex < 0 || handIndex >= state.hand.length) return false;
    const id = state.hand[handIndex], card = indexById(catalog.cards)[id];
    if (!card || state.energy < card.cost) return false;
    state.energy -= card.cost;
    state.hand.splice(handIndex, 1);
    for (const effect of card.effects) {
      if (state.phase !== 'player') break;
      apply(state, effect, 'player');
    }
    (card.exhaust ? state.exhaust : state.discard).push(id);
    if (state.phase === 'player' && state.player.statuses.bleed > 0) {
      state.player.hp = Math.max(0, state.player.hp - state.player.statuses.bleed);
      if (state.player.hp === 0) state.phase = 'lost';
    }
    if (state.phase === 'lost') return true;
    trigger(state, catalog, 'card_played', {card});
    if (state.phase === 'won') trigger(state, catalog, 'battle_end');
    return true;
  }
  function decay(unit, id) { if (unit.statuses[id] > 0) unit.statuses[id]--; }
  function applyPoison(state, target) {
    const amount = target.statuses.poison || 0;
    if (amount <= 0) return;
    target.hp = Math.max(0, target.hp - amount);
    target.statuses.poison = amount - 1;
    if (target.hp === 0) state.phase = target === state.enemy ? 'won' : 'lost';
  }
  function chooseNextMove(state, enemy) {
    const used = state.enemy.usedMoves || (state.enemy.usedMoves = []);
    // Conditional moves take precedence only when preparing the next intent.
    // An already displayed intent is never silently changed mid-turn.
    const conditional = enemy.moves.findIndex((move, index) => {
      const condition = move.when;
      if (!condition) return false;
      // Persistent reactive conditions must not lock the enemy into the same move forever.
      if (state.enemy.moveIndex === index && !condition.allowRepeat) return false;
      if (condition.once && used.includes(index)) return false;
      if (condition.maxHpPercent !== undefined && state.enemy.hp / state.enemy.maxHp * 100 > condition.maxHpPercent) return false;
      if (condition.minHpPercent !== undefined && state.enemy.hp / state.enemy.maxHp * 100 < condition.minHpPercent) return false;
      if (condition.minTurn !== undefined && state.turn + 1 < condition.minTurn) return false;
      if (condition.everyTurns !== undefined && (state.turn + 1) % condition.everyTurns !== 0) return false;
      if (condition.playerBlockMin !== undefined && state.player.block < condition.playerBlockMin) return false;
      if (condition.playerStatus && !(state.player.statuses[condition.playerStatus] > 0)) return false;
      if (condition.enemyStatus && !(state.enemy.statuses[condition.enemyStatus] > 0)) return false;
      return true;
    });
    if (conditional >= 0) return conditional;
    const regular = enemy.moves.map((move, index) => move.when ? -1 : index).filter(index => index >= 0);
    if (!regular.length) throw new Error('Enemy requires a regular move');
    const previous = regular.indexOf(state.enemy.moveIndex);
    return regular[(previous + 1) % regular.length];
  }
  function endTurn(state, catalog) {
    if (state.phase !== 'player') return false;
    trigger(state, catalog, 'turn_end');
    if (state.phase === 'won') { trigger(state, catalog, 'battle_end'); return true; }
    if (state.phase !== 'player') return true;
    state.discard.push(...state.hand.splice(0));
    // Effects applied by the enemy this turn must survive into the next player turn.
    decay(state.player, 'weak');
    decay(state.player, 'frail');
    decay(state.player, 'bleed');
    decay(state.enemy, 'vulnerable');
    applyPoison(state, state.enemy);
    if (state.phase === 'won') { trigger(state, catalog, 'battle_end'); return true; }
    const enemy = indexById(catalog.enemies)[state.enemy.id];
    const move = enemy.moves[state.enemy.moveIndex % enemy.moves.length];
    const vulnerableBeforeMove = state.player.statuses.vulnerable || 0;
    const hpBeforeMove = state.player.hp, blockBeforeMove = state.player.block;
    if (move.when && move.when.once && !(state.enemy.usedMoves || []).includes(state.enemy.moveIndex)) {
      (state.enemy.usedMoves || (state.enemy.usedMoves = [])).push(state.enemy.moveIndex);
    }
    state.enemy.block = 0;
    for (const effect of move.effects) {
      if (state.phase !== 'player') break;
      apply(state, effect, 'enemy');
    }
    decay(state.enemy, 'weak');
    decay(state.enemy, 'frail');
    if (vulnerableBeforeMove > 0) decay(state.player, 'vulnerable');
    if (state.phase !== 'player') return true;
    const blockBroken = blockBeforeMove > 0 && state.player.block === 0;
    state.enemy.moveIndex = chooseNextMove(state, enemy);
    if (state.retainBlock > 0) state.retainBlock--; else state.player.block = 0;
    trigger(state, catalog, 'after_enemy_turn', {damageTaken: hpBeforeMove - state.player.hp,
      blockBroken,
      wasAttack: move.effects.some(e => ['damage','damage_block','damage_if_status'].includes(e.type))});
    if (state.phase === 'won') { trigger(state, catalog, 'battle_end'); return true; }
    if (state.phase !== 'player') return true;
    applyPoison(state, state.player);
    if (state.phase !== 'player') return true;
    const bonusEnergy = state.nextEnergy || 0, bonusDraw = state.nextDraw || 0;
    state.nextEnergy = 0; state.nextDraw = 0;
    state.energy = state.maxEnergy + bonusEnergy;
    state.turn++;
    trigger(state, catalog, 'turn_start');
    if (state.phase === 'player') drawCards(state, 5 + bonusDraw);
    if (state.phase === 'won') trigger(state, catalog, 'battle_end');
    return true;
  }
  function intent(state, catalog) {
    const enemy = indexById(catalog.enemies)[state.enemy.id];
    return enemy.moves[state.enemy.moveIndex % enemy.moves.length];
  }
  function forecast(state, catalog) {
    const preview = JSON.parse(JSON.stringify(state));
    const before = preview.player.hp;
    endTurn(preview, catalog);
    return { healthLoss: before - preview.player.hp, remainingBlock: preview.player.block,
      resultingStatuses: preview.player.statuses };
  }
  return { initialize, playCard, endTurn, intent, forecast, MAX_HAND };
});
