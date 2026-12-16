/* Run progression and route selection, independent from presentation. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LanternRun = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function nextRandom(run) {
    run.rng = (Math.imul(run.rng, 1664525) + 1013904223) >>> 0;
    return run.rng / 0x100000000;
  }
  function pick(run, list) {
    if (!list.length) throw new Error('Cannot select from an empty pool');
    return list[Math.floor(nextRandom(run) * list.length)];
  }
  function generateStage(run, rules) {
    const rows = [];
    for (let row = 0; row < rules.rows; row++) {
      const count = rules.mapPattern?.[row] ?? (row === rules.rows - 1 ? 1 : 2);
      rows.push(Array.from({ length: count }, (_, column) => ({
        id: `${run.stage}-${row}-${column}`, row, column,
        type: row === rules.rows - 1 ? 'boss' : row === 0 ? 'battle' : pick(run, rules.nodeTypes),
        next: [],
      })));
    }
    if (rules.restBeforeBoss && rules.rows >= 4) {
      const beforeBoss = rows[rows.length - 2];
      const risky = rules.nodeTypes.filter(type => type === 'battle' || type === 'elite');
      beforeBoss[0].type = 'rest';
      beforeBoss[1].type = risky.length ? pick(run, risky) : 'battle';
    }
    for (let row = 0; row < rows.length - 1; row++) {
      const current = rows[row], following = rows[row + 1];
      if (following.length === 1) {
        for (const node of current) node.next = [following[0].id];
      } else if (rules.restBeforeBoss && row === rows.length - 3) {
        // Every route can choose between recovery and a riskier final stop.
        for (const node of current) node.next = following.map(next => next.id);
      } else {
        // Both lanes remain reachable, but only one lane gains a crossing.
        const crossing = Math.floor(nextRandom(run) * current.length);
        for (let column = 0; column < current.length; column++) {
          current[column].next = column === crossing
            ? following.map(node => node.id)
            : [following[column].id];
        }
      }
    }
    return rows;
  }
  function create({ seed = 1, difficulty, deck, maxHp = 60, rules }) {
    if (!['normal', 'hard'].includes(difficulty)) throw new Error('Invalid difficulty');
    if (!Array.isArray(deck) || !deck.length || !rules || rules.rows < 2) throw new Error('Invalid run configuration');
    const run = { version: 1, rng: (seed >>> 0) || 1, difficulty, stage: 1, hp: maxHp, maxHp,
      deck: [...deck], relics: [], gold: 0, phase: 'map', currentNode: null, route: null };
    run.route = generateStage(run, rules);
    return run;
  }
  function available(run) {
    if (run.phase !== 'map') return [];
    if (!run.currentNode) return run.route[0].map(n => n.id);
    const node = run.route.flat().find(n => n.id === run.currentNode);
    return node ? node.next : [];
  }
  function enter(run, id) {
    if (!available(run).includes(id)) return false;
    const node = run.route.flat().find(n => n.id === id);
    run.currentNode = id;
    run.phase = node.type;
    return true;
  }
  function resolve(run, { hp = run.hp, addCard = null, addRelic = null, gold = 0 } = {}) {
    if (run.phase === 'map' || run.phase === 'won' || run.phase === 'lost') return false;
    if (!Number.isInteger(hp) || hp < 0 || hp > run.maxHp || !Number.isInteger(gold) || gold < 0) throw new Error('Invalid result');
    run.hp = hp;
    if (addCard) run.deck.push(addCard);
    if (addRelic && !run.relics.includes(addRelic)) run.relics.push(addRelic);
    run.gold += gold;
    if (hp === 0) run.phase = 'lost';
    else if (run.phase === 'boss') run.phase = 'stage_complete';
    else run.phase = 'map';
    return true;
  }
  function nextStage(run, rules) {
    if (run.phase !== 'stage_complete') return false;
    if (run.stage >= rules.stages) { run.phase = 'won'; return true; }
    run.stage++;
    run.currentNode = null;
    run.route = generateStage(run, rules);
    run.phase = 'map';
    return true;
  }
  return { create, available, enter, resolve, nextStage };
});
