/* Storage is injected so the same validation runs in browser and tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LanternSave = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const KEY = 'lantern_sea_small_v2';
  function save(storage, session) {
    if (!session || session.version !== 1 || !session.run || session.run.version !== 1) throw new Error('Invalid session');
    storage.setItem(KEY, JSON.stringify(session));
  }
  function load(storage, content) {
    let raw;
    try { raw = storage.getItem(KEY); } catch (_) { return { session:null, error:'storage_unavailable' }; }
    if (!raw) return { session:null, error:null };
    try {
      const session = JSON.parse(raw), run = session.run;
      if (session.version !== 1 || !run || run.version !== 1 || !Array.isArray(run.deck) || !Array.isArray(run.route)) throw new Error('Unsupported save');
      const cards = new Set(content.catalog.cards.map(card => card.id));
      const enemies = new Set(content.catalog.enemies.map(enemy => enemy.id));
      const relics = new Set((content.catalog.relics || []).map(relic => relic.id));
      const statuses = new Set((content.catalog.statuses || []).map(status => status.id));
      const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
      const phases=new Set(['map','battle','elite','boss','rest','event','stage_complete','won','lost']);
      if (!phases.has(run.phase)||!['normal','hard'].includes(run.difficulty)||!integer(run.stage,1,content.rules.stages)||!integer(run.maxHp,1,100000)||!integer(run.hp,0,run.maxHp)||!integer(run.rng,0,0xffffffff)) throw new Error('Invalid run');
      if ((run.phase==='lost')!==(run.hp===0)) throw new Error('Invalid run outcome');
      if (!run.deck.length||run.deck.some(id => !cards.has(id)) || !Array.isArray(run.relics) || run.relics.some(id => !relics.has(id)) || new Set(run.relics).size!==run.relics.length) throw new Error('Unknown save content');
      if (!run.route.length||run.route.some(row=>!Array.isArray(row)||!row.length)) throw new Error('Invalid route');
      const nodes=run.route.flat(), ids=new Set(nodes.map(node=>node?.id));
      if (ids.size!==nodes.length||nodes.some(node=>!node||typeof node.id!=='string'||!Array.isArray(node.next)||node.next.some(id=>!ids.has(id)))) throw new Error('Invalid route links');
      if (run.route.some((row,index)=>row.some((node,column)=>node.row!==index||node.column!==column||!['battle','elite','boss','rest','event'].includes(node.type)||node.next.some(id=>!run.route[index+1]?.some(next=>next.id===id))))) throw new Error('Invalid route ordering');
      if (run.currentNode!==null&&!ids.has(run.currentNode)) throw new Error('Unknown current route');
      const fighting=['battle','elite','boss'].includes(run.phase);
      if (!!session.battle&&!!session.rewards) throw new Error('Conflicting battle state');
      if ((!!session.battle||!!session.rewards)!==fighting) throw new Error('Incomplete battle state');
      if (session.battle) {
        const b=session.battle,p=b.player,e=b.enemy,validStatuses=unit=>unit&&unit.statuses&&typeof unit.statuses==='object'&&Object.entries(unit.statuses).every(([key,value])=>statuses.has(key)&&integer(value,0,100000));
        const definition=content.catalog.enemies.find(enemy=>enemy.id===e?.id);
        if (b.version!==1||b.phase!=='player'||!enemies.has(e?.id)||!definition||!integer(e.moveIndex,0,definition.moves.length-1)||!validStatuses(p)||!validStatuses(e)||!integer(p.maxHp,1,100000)||!integer(p.hp,1,p.maxHp)||p.maxHp!==run.maxHp||!integer(e.maxHp,1,100000)||!integer(e.hp,1,e.maxHp)||!integer(p.block,0,100000)||!integer(e.block,0,100000)||!integer(b.energy,0,100000)||!integer(b.maxEnergy,0,100000)||!integer(b.turn,1,100000)||!integer(b.rng,0,0xffffffff)) throw new Error('Invalid battle');
        if (['nextEnergy','nextDraw','retainBlock'].some(key=>b[key]!==undefined&&!integer(b[key],0,100000))) throw new Error('Invalid delayed effects');
        if (!Array.isArray(b.relics)||b.relics.length!==run.relics.length||b.relics.some((id,i)=>id!==run.relics[i])) throw new Error('Invalid battle relics');
        if (['hand','draw','discard','exhaust'].some(pile=>!Array.isArray(b[pile])||b[pile].some(id=>!cards.has(id)))) throw new Error('Invalid battle piles');
        if (b.hand.length>10) throw new Error('Invalid hand size');
        const count=list=>list.reduce((map,id)=>(map[id]=(map[id]||0)+1,map),Object.create(null));
        const expected=count(run.deck),actual=count([...b.hand,...b.draw,...b.discard,...b.exhaust]);
        if (Object.keys(expected).some(id=>expected[id]!==actual[id])||Object.keys(actual).some(id=>expected[id]!==actual[id])) throw new Error('Invalid card conservation');
      }
      if (session.rewards && (!Array.isArray(session.rewards.cards)||session.rewards.cards.some(id=>!cards.has(id))||!integer(session.rewards.hp,1,run.maxHp)||(session.rewards.relic&&!relics.has(session.rewards.relic)))) throw new Error('Invalid rewards');
      if (session.event && (run.phase!=='event'||!content.events?.some(event=>event.id===session.event))) throw new Error('Invalid event');
      if (session.notice && (session.notice.type!=='event'||['addCard','removedCard'].some(key=>session.notice[key]&&!cards.has(session.notice[key]))||(session.notice.addRelic&&!relics.has(session.notice.addRelic)))) throw new Error('Invalid notice');
      return { session, error:null };
    } catch (_) {
      // Leave the original untouched so a future migration can recover it.
      return { session:null, error:'invalid_save' };
    }
  }
  function clear(storage) { storage.removeItem(KEY); }
  return { save, load, clear };
});
