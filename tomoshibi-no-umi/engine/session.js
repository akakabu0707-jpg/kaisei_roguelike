/* Connect a run to the same battle rules used by automated players. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./run.js'), require('./combat.js'));
  else root.LanternSession = factory(root.LanternRun, root.LanternCombat);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Run, Combat) {
  'use strict';
  function random(run) {
    run.rng = (Math.imul(run.rng, 1664525) + 1013904223) >>> 0;
    return run.rng / 0x100000000;
  }
  function choose(run, choices) {
    if (!choices.length) throw new Error('Empty content pool');
    return choices[Math.floor(random(run) * choices.length)];
  }
  function create(config, content) {
    const run = Run.create({ ...config, rules: content.rules });
    return { version: 1, run, battle: null, rewards: null, event: null, eventHistory: [], notice: null };
  }
  function enter(session, nodeId, content) {
    const run = session.run;
    if (!Run.available(run).includes(nodeId)) return false;
    const node = run.route.flat().find(item => item.id === nodeId);
    const poolFor = type => {
      if (type === 'boss' && run.stage === content.rules.stages && run.difficulty === 'hard' && content.encounters.finalHard) {
        return content.encounters.finalHard[0];
      }
      const byStage = content.encounters[type];
      return byStage && byStage[run.stage - 1];
    };
    if (['battle', 'elite', 'boss'].includes(node.type)) {
      const pool = poolFor(node.type);
      if (!pool || !pool.length) throw new Error('Missing encounter pool');
      if (pool.some(id => !content.catalog.enemies.some(enemy => enemy.id === id))) throw new Error('Unknown encounter');
    }
    if (!Run.enter(run, nodeId)) return false;
    session.notice = null;
    if (run.phase === 'event' && content.events?.length) {
      const seen = session.eventHistory || (session.eventHistory = []);
      const available = content.events.filter(event => !seen.includes(event.id));
      const event = choose(run, available.length ? available : content.events);
      session.event = event.id;
      seen.push(event.id);
    }
    if (['battle', 'elite', 'boss'].includes(run.phase)) {
      const pool = poolFor(run.phase);
      if (!pool || !pool.length) throw new Error('Missing encounter pool');
      const enemyId = choose(run, pool);
      session.battle = Combat.initialize({ catalog: content.catalog, deck: run.deck, enemyId,
        hp: run.hp, maxHp: run.maxHp, relics: run.relics, seed: run.rng,
        enemyHealthScale: run.phase==='battle' ? (content.rules.normalHealthByStage?.[run.stage-1]??1) : 1 });
      if (session.battle.phase !== 'player') finishBattle(session, content);
    }
    return true;
  }
  function makeRewards(session, content) {
    const run = session.run;
    const pool = content.catalog.cards.filter(card => card.rarity !== 'starter');
    const choices = [];
    while (pool.length && choices.length < 3) {
      const roll = random(run);
      const rarity = roll < 0.65 ? 'common' : roll < 0.93 ? 'uncommon' : 'rare';
      let eligible = pool.filter(card => card.rarity === rarity);
      if (!eligible.length) eligible = pool;
      const chosen = choose(run, eligible);
      choices.push(chosen.id);
      pool.splice(pool.indexOf(chosen), 1);
    }
    return choices;
  }
  function finishBattle(session, content) {
    const battle = session.battle, run = session.run;
    if (!battle || !['won', 'lost'].includes(battle.phase)) return false;
    run.rng = battle.rng;
    if (battle.phase === 'lost') {
      Run.resolve(run, { hp: 0 });
      session.battle = null;
      return true;
    }
    const relics = (content.catalog.relics || []).filter(relic => !run.relics.includes(relic.id));
    const relic = run.phase === 'elite' && relics.length ? choose(run, relics).id : null;
    session.rewards = { cards: makeRewards(session, content), hp: battle.player.hp, relic };
    session.battle = null;
    return true;
  }
  function chooseReward(session, cardId) {
    if (!session.rewards || (cardId !== null && !session.rewards.cards.includes(cardId))) return false;
    const result = { hp: session.rewards.hp, addCard: cardId, addRelic: session.rewards.relic };
    session.rewards = null;
    return Run.resolve(session.run, result);
  }
  function eventChoices(session, content) {
    if (session.run.phase !== 'event' || !session.event) return [];
    const event = content.events?.find(item => item.id === session.event);
    if (!event) return [];
    const run = session.run;
    return event.choices.map(choice => {
      const cost = choice.effects.filter(effect => effect.type === 'hp_cost').reduce((n,effect) => n + effect.amount,0);
      const needsStarter = choice.effects.some(effect => effect.type === 'remove_starter');
      const hasStarter = run.deck.length > 1 && run.deck.some(id => content.catalog.cards.some(card => card.id === id && card.rarity === 'starter'));
      const needsRelic = choice.effects.some(effect => effect.type === 'random_relic');
      const relicAvailable = (content.catalog.relics || []).some(relic => !run.relics.includes(relic.id));
      const needsCard = choice.effects.some(effect => effect.type === 'random_card');
      const cardAvailable = content.catalog.cards.some(card => card.rarity !== 'starter');
      return {...choice, available: run.hp > cost && (!needsStarter || hasStarter) && (!needsRelic || relicAvailable) && (!needsCard || cardAvailable)};
    });
  }
  function resolveNoncombat(session, action, content) {
    if (session.run.phase === 'rest') {
      if (action !== 'heal') return false;
      const hp = Math.min(session.run.maxHp, session.run.hp + Math.ceil(session.run.maxHp * 0.25));
      return Run.resolve(session.run, { hp });
    }
    if (session.run.phase === 'event') {
      if (!session.event && action === 'continue') return Run.resolve(session.run);
      if (!content) return false;
      const choice = eventChoices(session, content).find(item => item.id === action && item.available);
      if (!choice) return false;
      const run = session.run;
      const allowed = new Set(['hp_cost','heal','max_hp','random_card','random_relic','remove_starter']);
      if (choice.effects.some(effect=>!allowed.has(effect.type)||(['hp_cost','heal','max_hp'].includes(effect.type)&&(!Number.isInteger(effect.amount)||effect.amount<0)))) throw new Error('Invalid event effect');
      if (['random_card','random_relic','remove_starter'].some(type=>choice.effects.filter(effect=>effect.type===type).length>1)) throw new Error('Duplicate event effect');
      const oldHp=run.hp,oldMax=run.maxHp;
      let hp = run.hp, addCard = null, addRelic = null, removedCard = null;
      for (const effect of choice.effects) {
        if (effect.type === 'hp_cost') hp -= effect.amount;
        else if (effect.type === 'heal') hp = Math.min(run.maxHp,hp+effect.amount);
        else if (effect.type === 'max_hp') { run.maxHp += effect.amount; hp += effect.amount; }
        else if (effect.type === 'random_card') addCard = choose(run,content.catalog.cards.filter(card=>card.rarity!=='starter')).id;
        else if (effect.type === 'random_relic') addRelic = choose(run,(content.catalog.relics||[]).filter(relic=>!run.relics.includes(relic.id))).id;
        else if (effect.type === 'remove_starter') {const ids=new Set(content.catalog.cards.filter(card=>card.rarity==='starter').map(card=>card.id));removedCard=run.deck.splice(run.deck.findIndex(id=>ids.has(id)),1)[0]}
        else throw new Error('Unknown event effect');
      }
      session.event=null;
      session.notice={type:'event',hpDelta:hp-oldHp,maxHpDelta:run.maxHp-oldMax,addCard,addRelic,removedCard};
      return Run.resolve(run,{hp,addCard,addRelic});
    }
    return false;
  }
  function nextStage(session, content) { return Run.nextStage(session.run, content.rules); }
  return { create, enter, finishBattle, chooseReward, resolveNoncombat, eventChoices, nextStage };
});
