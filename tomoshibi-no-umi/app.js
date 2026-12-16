'use strict';
const content=LanternContent, Run=LanternRun, Combat=LanternCombat, Session=LanternSession, Save=LanternSave;
const app=document.getElementById('app'),cards=Object.fromEntries(content.catalog.cards.map(x=>[x.id,x])),enemies=Object.fromEntries(content.catalog.enemies.map(x=>[x.id,x])),relics=Object.fromEntries((content.catalog.relics||[]).map(x=>[x.id,x]));
const labels={battle:'戦闘',elite:'強敵',boss:'最奥',rest:'休息',event:'出来事'};
let session=null,selected=-1,gesture=null,message='',storageError=false,mapChoice=null,rewardChoice=null,eventChoice=null,showInventory=false,showStatusHelp=false,showIntentHelp=false,battleCue='',busy=false,drawStart=-1,pileCue='',turnDeal=false,combatFeedback=null,finishingBattle=null,statusFeedback=null,transitioning=false;
function delay(ms,fn){const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;setTimeout(fn,reduced?Math.min(ms,60):ms)}
function lockBattle(value){busy=value;const end=document.getElementById('end');if(end)end.disabled=value;const zone=document.getElementById('zone');if(zone)zone.setAttribute?.('aria-busy',String(value));if(!value){document.getElementById('turnBanner')?.classList?.remove('visible');document.querySelector?.('.damage-pop')?.remove()}}
function turnBanner(text){const el=document.getElementById('turnBanner');if(el){el.textContent=text;el.classList?.add('visible')}}
function transitionTo(action,label='進行中'){
  if(transitioning)return;
  const root=document.querySelector?.('main');
  if(!root?.append){action();return}
  transitioning=true;const overlay=document.createElement('div');overlay.className='screen-transition';overlay.innerHTML=`<span class="transition-light">✧</span><span>${label}</span>`;root.append(overlay);
  delay(280,()=>{action();delay(400,()=>{overlay.remove();transitioning=false})});
}
function setRewardChoice(id){if(transitioning)return;rewardChoice=id;app.querySelectorAll('[data-card]').forEach(el=>el.classList?.toggle('chosen',el.dataset.card===id));const confirmButton=document.getElementById('rewardConfirm');if(confirmButton)confirmButton.disabled=false}
function setMapChoice(id){if(transitioning)return;mapChoice=id;app.querySelectorAll('[data-node]').forEach(el=>el.classList?.toggle('chosen',el.dataset.node===id));const confirmButton=document.getElementById('mapConfirm');if(confirmButton)confirmButton.disabled=false}
function persist(){try{Save.save(localStorage,session);storageError=false}catch(e){storageError=true}}
function effects(list){return list.map(e=>({damage:`攻撃 ${e.amount}${e.hits>1?` × ${e.hits}`:''}`,damage_block:`攻撃 ${e.amount}＋現在の防御`,damage_if_status:`攻撃 ${e.amount}（相手が${content.catalog.statuses?.find(s=>s.id===e.status)?.name||e.status}なら＋${e.bonus}）`,damage_exhaust:`攻撃 ${e.amount}＋消耗したカードの枚数`,block_discard:`捨て札1枚につき防御 ${e.amount}`,block_exhaust:`防御 ${e.amount}＋消耗したカードの枚数`,retain_block:`防御を次の${e.amount}ターン持ち越す`,next_energy:`次のターンのルーン +${e.amount}`,next_draw:`次のターンに${e.amount}枚追加で引く`,remove_block:`相手の防御を${e.amount}減らす`,discard_random:`手札をランダムに${e.amount}枚捨てる`,exhaust_random:`手札をランダムに${e.amount}枚消耗`,cleanse:`弱体を各 ${e.amount} 減らす`,block:`防御 ${e.amount}`,draw:`${e.amount}枚引く`,heal:`回復 ${e.amount}`,energy:`ルーン +${e.amount}`,apply_status:`${e.target==='self'?'自身に':'相手に'}${content.catalog.statuses?.find(s=>s.id===e.status)?.name||e.status} ${e.amount}`}[e.type]||'効果')).join('・')}
function glyph(type){
  const shapes={
    attack:'<path d="M18.5 2.5 22 2l-.5 3.5L10 17l-3-3L18.5 2.5ZM5 13l6 6M7.8 16.2 3 21M2 19l3 3"/>',
    defense:'<path d="M12 2 20 5v6c0 5-3.3 8.4-8 11-4.7-2.6-8-6-8-11V5l8-3Z"/>',
    negative:'<path d="M12 2C9 6 5 9.5 5 14a7 7 0 0 0 14 0c0-4.5-4-8-7-12ZM8.5 15l2 2 5-5"/>',
    positive:'<path d="M12 3v18M3 12h18M6 6l12 12M18 6 6 18"/>',
    lantern:'<path d="M9 3h6M10 3V1m4 2V1M6 7l2-3h8l2 3M7 8h10l-1 12H8L7 8ZM12 10v8M6 21h12"/>',
    stack:'<rect x="6" y="5" width="13" height="16" rx="1"/><path d="M4 18H3V3h13v1"/>',
    discard:'<rect x="5" y="5" width="14" height="16" rx="1"/><path d="M9 2h10v1M8 9l6 6m0-6-6 6"/>',
  };
  return `<svg class="ui-glyph ${type}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[type]||shapes.negative}</svg>`;
}
function intentIcons(intent){
  const description=effects(intent.effects);
  return `<div class="intent-icons" aria-label="次の行動：${description}" title="${description}">${intent.effects.map(e=>{
    const kind=e.type.startsWith('damage')?'attack':e.type.startsWith('block')?'defense':e.type==='apply_status'&&e.target==='self'?'positive':'negative';
    const status=e.type==='apply_status'?({weak:'衰',vulnerable:'脆',strength:'力',poison:'毒',frail:'虚',bleed:'血'}[e.status]||'異'):'';
    const amount=Number.isFinite(e.amount)?e.amount:'';const qualifier=e.type==='damage_block'?'+◈':e.type==='damage_if_status'?'?':'';
    return `<span class="intent-piece ${kind}">${glyph(kind)}${status?`<small>${status}</small>`:''}<b>${amount}${qualifier}${e.hits>1?'×'+e.hits:''}</b></span>`;
  }).join('')}</div>`;
}
function slashEffect(side){return `<svg class="hit-effect ${side}" viewBox="0 0 160 160" aria-hidden="true"><path class="slash-halo" d="M30 122 Q74 78 128 33"/><path class="slash-core" d="M30 122 Q74 78 128 33"/><path class="slash-spark" d="M41 48 55 45 M116 112l9-8 M113 26l5-8 M35 100l-10 4"/></svg>`}
function guardEffect(){return `<svg class="guard-effect" viewBox="0 0 160 160" aria-hidden="true"><path d="M80 22 125 38v35c0 31-20 53-45 66-25-13-45-35-45-66V38Z"/></svg>`}
function enemyArtwork(enemy){const n=Number(enemy.id.slice(-2))||1;if(enemy.tier==='boss'){if(enemy.id==='boss_hard_1')return 'warden';if(n>=30)return n%2?'luminous':'sentinel';return n%2?'sentinel':'warden'}if(enemy.tier==='elite')return n%2?'guardian':'warden';return ['wanderer','guardian','creature','pilgrim-foe'][n%4]}
function statuses(unit){return Object.entries(unit.statuses).filter(([,n])=>n>0).map(([id,n])=>`${content.catalog.statuses?.find(s=>s.id===id)?.name||id} ${n}`).join(' / ')||'なし'}
function noticeText(notice){if(!notice)return '';const parts=[];if(notice.hpDelta)parts.push(`体力 ${notice.hpDelta>0?'+':''}${notice.hpDelta}`);if(notice.maxHpDelta)parts.push(`最大体力 +${notice.maxHpDelta}`);if(notice.addCard&&cards[notice.addCard])parts.push(`カード獲得：${cards[notice.addCard].name}`);if(notice.removedCard&&cards[notice.removedCard])parts.push(`カードを手放した：${cards[notice.removedCard].name}`);if(notice.addRelic&&relics[notice.addRelic])parts.push(`遺物獲得：${relics[notice.addRelic].name}（${relicDescription(relics[notice.addRelic])}）`);return parts.join('<br>')||'旅を続ける'}
function relicDescription(relic){const trigger={battle_start:'戦闘開始時',turn_start:'ターン開始時',turn_end:'ターン終了時',card_played:'カード使用後',after_enemy_turn:'敵の行動後',battle_end:'戦闘勝利時'}[relic.trigger]||'発動時',c=relic.condition||{},parts=[];if(c.cardEffect)parts.push(`${({damage:'攻撃',block:'防御',draw:'ドロー',apply_status:'状態変化',cleanse:'浄化',energy:'ルーン獲得',heal:'回復',damage_block:'防御に応じた攻撃',damage_if_status:'条件攻撃',block_discard:'捨て札に応じた防御',damage_exhaust:'消耗に応じた攻撃',block_exhaust:'消耗に応じた防御',exhaust_random:'手札の消耗',discard_random:'手札の廃棄'})[c.cardEffect]||c.cardEffect}を含むカード`);if(c.cardStatus)parts.push(`${content.catalog.statuses?.find(s=>s.id===c.cardStatus)?.name||c.cardStatus}を付与するカード`);if(c.minCost!==undefined)parts.push(`コスト${c.minCost}以上`);if(c.maxCost!==undefined)parts.push(`コスト${c.maxCost}以下`);if(c.every)parts.push(`条件を${c.every}回満たすごと`);if(c.once)parts.push('戦闘中1回');if(c.oncePerTurn)parts.push('各ターン1回');if(c.minTurn)parts.push(`${c.minTurn}ターン目以降`);if(c.maxHpPercent!==undefined)parts.push(`体力${c.maxHpPercent}%以下`);if(c.minBlock!==undefined)parts.push(`防御${c.minBlock}以上`);if(c.minHand!==undefined)parts.push(`手札${c.minHand}枚以上`);if(c.maxHand!==undefined)parts.push(`手札${c.maxHand}枚以下`);if(c.minDiscard!==undefined)parts.push(`捨て札${c.minDiscard}枚以上`);if(c.minExhaust!==undefined)parts.push(`消耗${c.minExhaust}枚以上`);if(c.minEnergy!==undefined)parts.push(`ルーン${c.minEnergy}以上`);if(c.maxEnergy!==undefined)parts.push(`ルーン${c.maxEnergy}以下`);if(c.minDamageTaken!==undefined)parts.push(`${c.minDamageTaken}以上の被害`);if(c.maxDamageTaken===0)parts.push('被害なし');else if(c.maxDamageTaken!==undefined)parts.push(`被害${c.maxDamageTaken}以下`);if(c.blockBroken)parts.push('防御が尽きたとき');if(c.wasAttack===true)parts.push('相手の攻撃');if(c.wasAttack===false)parts.push('相手の攻撃以外');for(const [who,key] of [['自身','playerStatus'],['相手','enemyStatus']])if(c[key])parts.push(`${who}が${content.catalog.statuses?.find(s=>s.id===c[key])?.name||c[key]}状態`);return `${trigger}${parts.length?'（'+parts.join('・')+'）':''}：${effects(relic.effects)}`}
function mapLines(route){
  const step=88,height=(route.length+1)*step,coords=n=>({x:route[n.row].length===1?100:n.column===0?200/3:400/3,y:height-(n.row+1)*step-step/2});
  const curve=(a,b)=>{const mid=(a.y+b.y)/2;return `<path d="M ${a.x} ${a.y} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${b.y}"/>`};
  const start={x:100,y:height-step/2};
  return route[0].map(node=>curve(start,coords(node))).join('')+route.flat().flatMap(n=>n.next.map(id=>curve(coords(n),coords(route.flat().find(x=>x.id===id))))).join('');
}

function title(){if(document.querySelector){document.querySelector('main').dataset.stage='title';document.querySelector('main').dataset.screen='title'};const saved=Save.load(localStorage,content);app.innerHTML=`<div class="title-art"><div class="title-copy"><span class="eyebrow">THE SEA OF LANTERNS</span><h1>灯火の海</h1><p>小さな巡礼</p></div></div><p class="title-lead">灯りをたずさえ、塔を登る。</p><div class="rewards"><button id="normal">旅をはじめる</button><button id="hard">旅をはじめる ・ ハード</button>${saved.session?'<button id="resume" class="gold">続きから</button>':''}${saved.error?'<p>保存データを読み込めません。元のデータは残しています。</p>':''}</div>`;document.getElementById('normal').onclick=()=>start('normal',!!(saved.session||saved.error));document.getElementById('hard').onclick=()=>start('hard',!!(saved.session||saved.error));if(saved.session)document.getElementById('resume').onclick=()=>{session=saved.session;render()}}
function start(difficulty,hasSave){if(hasSave&&!confirm('現在の中断データを上書きして最初から始めますか？'))return;session=Session.create({seed:Math.floor(Math.random()*0xffffffff),difficulty,deck:content.starterDeck,maxHp:75},content);persist();render()}
function render(){if(!session){title();return}persist();const r=session.run,shownBattle=session.battle||finishingBattle;if(document.querySelector){const root=document.querySelector('main');root.dataset.stage=String(r.stage);root.dataset.screen=showInventory||showStatusHelp||showIntentHelp?'overlay':shownBattle?'battle':session.rewards?'reward':r.phase};let html=`<div class="game-hud"><div class="hud-health"><span class="hud-heart">♥</span><b>${shownBattle?shownBattle.player.hp:r.hp}</b><span class="hud-max"> / ${r.maxHp}</span></div><div class="hud-stage"><span class="hud-star">✦</span> ${r.stage} <span class="hud-divider">/</span> ${content.rules.stages}</div><button id="inventory" class="inventory-button" aria-label="所持品を開く">◈ <span>${r.relics.length}</span></button></div>${storageError?'<p>保存できません。ブラウザの保存設定を確認してください。</p>':''}`;
if(showInventory){const counts={};for(const id of r.deck)counts[id]=(counts[id]||0)+1;const piles=session.battle?`<p>山札 ${session.battle.draw.length}枚・捨て札 ${session.battle.discard.length}枚・消耗 ${session.battle.exhaust.length}枚</p>`:'';html+=`<section class="panel"><h2>所持品</h2>${r.relics.length?r.relics.map(id=>`<p><strong>${relics[id].name}</strong><br>${relicDescription(relics[id])}</p>`).join(''):'<p>遺物はまだありません</p>'}<h2>デッキ ${r.deck.length}枚</h2>${piles}${Object.entries(counts).map(([id,n])=>`<p><strong>${cards[id].name} × ${n}</strong><br>コスト ${cards[id].cost}・${effects(cards[id].effects)}${cards[id].exhaust?'・使用後消耗':''}</p>`).join('')}<button id="closeInventory">戻る</button></section>`;app.innerHTML=html;document.getElementById('closeInventory').onclick=()=>{showInventory=false;render()};return}
if(showIntentHelp&&session.battle){const intent=Combat.intent(session.battle,content.catalog);html+=`<section class="panel"><h2>相手の行動</h2><p>${effects(intent.effects)}</p><button id="closeIntentHelp">戻る</button></section>`;app.innerHTML=html;document.getElementById('closeIntentHelp').onclick=()=>{showIntentHelp=false;render()};return}
if(showStatusHelp){html+='<section class="panel"><h2>状態の説明</h2><p>衰弱：与える攻撃ダメージが減少。</p><p>脆弱：受ける攻撃ダメージが増加。</p><p>腕力：攻撃1回ごとのダメージが増加。</p><p>毒：手番の開始時に防御を無視して体力が減り、値が1減少。</p><p>虚弱：得られる防御が減少。</p><p>出血：カードを使うたび防御を無視して体力が減る。ターンの終了時に値が1減少。</p><button id="closeStatusHelp">戻る</button></section>';app.innerHTML=html;document.getElementById('closeStatusHelp').onclick=()=>{showStatusHelp=false;render()};return}
if(shownBattle){const b=shownBattle,e=enemies[b.enemy.id],intent=Combat.intent(b,content.catalog),forecast=Combat.forecast(b,content.catalog),scheduled=[b.retainBlock?`防御持越 ${b.retainBlock}`:'',b.nextEnergy?`次ルーン +${b.nextEnergy}`:'',b.nextDraw?`次ドロー +${b.nextDraw}`:''].filter(Boolean).join(' / ');html+=`<section class="battle-panel"><div class="battle-art stage-${r.stage} ${battleCue}"><div class="battle-vignette"></div>${statusFeedback?`<div class="status-effect" role="status"><span>✦</span>${statusFeedback}</div>`:''}${slashEffect('hero')}${slashEffect('enemy')}${guardEffect()}<div id="turnBanner" class="turn-banner" aria-live="polite"></div>${combatFeedback?`<div class="damage-pop ${combatFeedback.side}">−${combatFeedback.amount}</div>`:''}<img class="hero-art" src="assets/pilgrim.png" alt="仮面の巡礼者"><div class="enemy-unit ${e.tier==='boss'?'boss-unit':e.tier==='elite'?'elite-unit':''}"><button id="intentHelp" class="enemy-marker" aria-label="相手の行動を確認">${intentIcons(intent)}</button><img class="enemy-art" src="assets/${enemyArtwork(e)}.png" onerror="this.onerror=null;this.src='assets/guardian.png'" alt=""></div><div class="unit-status hero-status"><div class="health-bar"><i style="width:${100*b.player.hp/b.player.maxHp}%"></i></div><span>♥ ${b.player.hp}　${b.player.block?`◈ ${b.player.block}`:''}</span></div><div class="unit-status foe-status"><div class="health-bar"><i style="width:${100*b.enemy.hp/b.enemy.maxHp}%"></i></div><span>♥ ${b.enemy.hp} / ${b.enemy.maxHp}　${b.enemy.block?`◈ ${b.enemy.block}`:''}</span></div></div><div class="battle-caption"><span>${statuses(b.player)!=='なし'?statuses(b.player):'巡礼者'}${scheduled?` · ${scheduled}`:''}</span><button id="statusHelp" class="status-button">状態の説明</button><span>${statuses(b.enemy)!=='なし'?statuses(b.enemy):e.name}</span></div></section><div class="message" id="detail">${message||'手札に触れ、上に払って離す'}</div><div id="zone" class="hand ${turnDeal?'turn-deal':''}" tabindex="0" aria-label="手札"></div><div class="battle-bottom"><div class="energy-orb" aria-label="灯り ${b.energy} / ${b.maxEnergy}">${glyph('lantern')}<strong>${b.energy}<small> / ${b.maxEnergy}</small></strong></div><div class="pile-count ${pileCue}"><span class="draw-pile" aria-label="山札 ${b.draw.length}枚">${glyph('stack')}<b>${b.draw.length}</b></span><span class="discard-pile" aria-label="捨て札 ${b.discard.length}枚">${glyph('discard')}<b>${b.discard.length}</b></span></div><button id="end" class="gold">ターン終了 <span>❯</span></button></div>`}
else if(session.rewards){const relic=session.rewards.relic&&relics[session.rewards.relic];html+='<h2>戦利品</h2>'+(relic?`<div class="panel"><strong>${relic.name}</strong><p>${relicDescription(relic)}</p><p class="muted">カードの選択後に獲得</p></div>`:'')+'<p class="muted">カードを選んでから決定</p><div class="rewards">'+session.rewards.cards.map(id=>`<button data-card="${id}" class="reward-choice ${rewardChoice===id?'chosen':''}"><span class="reward-cost">${cards[id].cost}</span><span class="reward-illustration"><img src="assets/card-${cards[id].effects.some(e=>e.type.startsWith('damage'))?'attack':cards[id].effects.some(e=>e.type==='block')?'defense':'skill'}.png" alt=""></span><span class="reward-text"><strong>${cards[id].name}</strong><small>${effects(cards[id].effects)}${cards[id].exhaust?'・使用後消耗':''}</small></span></button>`).join('')+`<button id="rewardConfirm" class="gold" ${rewardChoice?'':'disabled'}>選んだカードを受け取る</button><button id="skip">カードを受け取らない</button></div>`}
else if(r.phase==='map'){const avail=Run.available(r);if(!avail.includes(mapChoice))mapChoice=null;const choices=avail.map(id=>r.route.flat().find(n=>n.id===id)),height=(r.route.length+1)*88;html+=`<h2>道を選ぶ</h2><div class="map"><div class="map-inner" style="height:${height}px"><svg aria-hidden="true" viewBox="0 0 200 ${height}" preserveAspectRatio="none">${mapLines(r.route)}</svg><div class="nodes"><span class="map-origin" aria-label="旅の始まり"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M22 7v23h-2L7 29c1 7 7 11 17 11s16-4 17-11H26V8L22 7Zm-3 5L8 27h11V12Zm8 2v13h10L27 14Z"/><path d="M7 43c5-3 8 3 13 0s8 3 13 0 8 3 10 1" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg></span></div>`+r.route.map(row=>'<div class="nodes">'+row.map(n=>avail.includes(n.id)?`<button data-node="${n.id}" class="map-node available ${mapChoice===n.id?'chosen':''}"><span class="node-icon">${{battle:'⚔',elite:'✦',boss:'♜',rest:'♨',event:'？'}[n.type]}</span><span>${labels[n.type]}</span></button>`:`<span class="map-node ${r.currentNode===n.id?'visited':''}"><span class="node-icon">${{battle:'⚔',elite:'✦',boss:'♜',rest:'♨',event:'？'}[n.type]}</span><span>${labels[n.type]}</span></span>`).join('')+'</div>').join('')+`</div></div><div class="map-controls">${session.notice?`<div class="map-notice" role="status">${noticeText(session.notice)}<button id="dismissNotice">閉じる</button></div>`:''}<p class="muted">光る地点を選んで進む</p><button id="mapConfirm" class="gold" ${mapChoice?'':'disabled'}>この道を進む</button></div>`}
else if(r.phase==='rest')html+='<div class="scene-symbol resting" aria-hidden="true">✧</div><h2>休息</h2><p class="scene-copy">灯りのそばで、しばし羽を休める。</p><button id="rest" class="gold scene-action">休む</button>';
else if(r.phase==='event'){const event=content.events?.find(item=>item.id===session.event);if(!event)html+='<h2>出来事</h2><button id="event">進む</button>';else{const choices=Session.eventChoices(session,content);if(!choices.some(choice=>choice.id===eventChoice&&choice.available))eventChoice=null;html+=`<div class="scene-symbol" aria-hidden="true">◇</div><h2>${event.name}</h2><p class="scene-copy">${event.text}</p><div class="rewards">`+choices.map(choice=>`<button data-event="${choice.id}" ${choice.available?'':'disabled'} ${eventChoice===choice.id?'class="chosen"':''}>${choice.text}${choice.available?'':'（選択不可）'}</button>`).join('')+`<button id="eventConfirm" class="gold" ${eventChoice?'':'disabled'}>決定する</button></div>`}}
else if(r.phase==='stage_complete')html+=r.stage<content.rules.stages?'<h2>さらに高みへ</h2><p class="muted">道はまだ続いている。</p><button id="next" class="gold">進む</button>':'<h2>旅路の終わり</h2><p class="muted">ここまで辿り着いた。</p><button id="next" class="gold">進む</button>'; 
else html=`<div class="ending-screen"><div class="ending-mark">✧</div><h2>${r.phase==='won'?'踏破':'挑戦終了'}</h2><p>${r.phase==='won'?'灯りとともに、ここまで辿り着いた。':'灯りは、まだ消えていない。'}</p><button id="title" class="gold">タイトルへ</button></div>`;
app.innerHTML=html;
battleCue='';
if(r.phase==='map'){const map=app.querySelector?.('.map'),focus=map?.querySelector?.('.map-node.available');if(map&&focus){const a=map.getBoundingClientRect(),b=focus.getBoundingClientRect(),desired=map.scrollTop+b.top-a.top-(map.clientHeight-b.height)*.55;map.scrollTop=Math.min(desired,Math.max(0,(map.scrollHeight-map.clientHeight)*.75))}}
app.querySelectorAll('[data-node]').forEach(b=>b.onclick=()=>setMapChoice(b.dataset.node));app.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>setRewardChoice(b.dataset.card));app.querySelectorAll('[data-event]').forEach(b=>b.onclick=()=>{eventChoice=b.dataset.event;render()});
const bind=(id,fn)=>{const el=document.getElementById(id);if(el)el.onclick=fn};bind('inventory',()=>{if(busy)return;showInventory=true;render()});bind('statusHelp',()=>{if(busy)return;showStatusHelp=true;render()});bind('intentHelp',()=>{if(busy)return;showIntentHelp=true;render()});bind('dismissNotice',()=>{session.notice=null;render()});bind('mapConfirm',()=>{if(!mapChoice||transitioning)return;const target=mapChoice;transitionTo(()=>{if(Session.enter(session,target,content)){mapChoice=null;message='';render()}},'塔を進む')});bind('rewardConfirm',()=>{if(!rewardChoice||transitioning)return;const choice=rewardChoice;transitionTo(()=>{if(Session.chooseReward(session,choice)){rewardChoice=null;render()}},'道を進む')});bind('skip',()=>{if(transitioning)return;transitionTo(()=>{rewardChoice=null;Session.chooseReward(session,null);render()},'道を進む')});bind('rest',()=>{Session.resolveNoncombat(session,'heal');render()});bind('event',()=>{Session.resolveNoncombat(session,'continue',content);render()});bind('eventConfirm',()=>{if(eventChoice&&Session.resolveNoncombat(session,eventChoice,content)){eventChoice=null;render()}});bind('next',()=>{Session.nextStage(session,content);render()});bind('title',()=>{session=null;showInventory=false;showStatusHelp=false;showIntentHelp=false;title()});bind('end',endPlayerTurn);if(session.battle){setupHand();if(busy)lockBattle(true)}drawStart=-1;pileCue='';turnDeal=false;combatFeedback=null;statusFeedback=null}
function endPlayerTurn(){
  if(busy||!session?.battle)return;
  const battle=session.battle,intent=Combat.intent(battle,content.catalog),attacks=intent.effects.some(e=>e.type.startsWith('damage')),debuffs=intent.effects.filter(e=>e.type==='apply_status'&&e.target!=='self'&&['weak','vulnerable','poison','frail','bleed'].includes(e.status));
  lockBattle(true);gesture=null;selected=-1;
  const zone=document.getElementById('zone');zone?.classList?.add('discarding');
  const detail=document.getElementById('detail');if(detail)detail.textContent='手札を捨て札へ';
  delay(440,()=>{
    if(session?.battle!==battle){lockBattle(false);return}
    turnBanner('相手の手番');
    if(detail)detail.textContent='相手の手番';
    delay(520,()=>{
      if(session?.battle!==battle){lockBattle(false);return}
      battleCue=attacks?'enemy-turn':'enemy-action';
      const previousHp=battle.player.hp;
      Combat.endTurn(battle,content.catalog);finishBattle();
      if(!session.battle){
        finishingBattle=battle;
        if(battle.phase==='won')battleCue='';
        render();lockBattle(true);
        if(battle.phase==='won')document.querySelector?.('.battle-art')?.classList?.add('defeated');
        delay(battle.phase==='won'?1450:360,()=>{finishingBattle=null;render();lockBattle(false)});return;
      }
      if(battle.player.hp<previousHp)combatFeedback={side:'hero',amount:previousHp-battle.player.hp};
      const applied=debuffs.filter(e=>(battle.player.statuses[e.status]||0)>0);if(applied.length){statusFeedback=applied.map(e=>`${content.catalog.statuses?.find(x=>x.id===e.status)?.name||e.status} ${e.amount}`).join('・');battleCue+=' status-applied'}
      drawStart=0;pileCue='drawing';turnDeal=true;message='';render();
      delay(380,()=>{if(session?.battle===battle)turnBanner('あなたの手番')});delay(960,()=>lockBattle(false));
    });
  });
}
function finishBattle(){if(session.battle&&session.battle.phase!=='player')Session.finishBattle(session,content)}
function setupHand(){
  const zone=document.getElementById('zone'),b=session.battle;
  const describe=id=>`${cards[id].name}：${effects(cards[id].effects)}${cards[id].exhaust?'・使用後消耗':''}`;
  function drawHand(){
    zone.innerHTML='';const w=zone.clientWidth,card=Math.min(w*.30,128);
    b.hand.forEach((id,i)=>{const count=b.hand.length,mid=(count-1)/2,spacing=Math.min(card*.40,count>1?(w-card)/(count-1):0),offset=i-mid,x=w/2+offset*spacing;const el=document.createElement('div');el.style.setProperty?.('--fan-angle',(offset*Math.min(6,24/Math.max(1,count-1)))+'deg');el.style.setProperty?.('--fan-y',(offset*offset*1.8)+'px');el.className='card'+(cards[id].cost>b.energy?' unaffordable':'')+(i===selected?' selected':'')+(drawStart>=0&&i>=drawStart?' dealt':'');el.style.setProperty?.('--deal-index',i);el.style.left=x+'px';el.style.zIndex=i+1;el.innerHTML=`<span class="card-cost">${cards[id].cost}</span><img class="card-motif" src="assets/card-${cards[id].effects.some(e=>e.type.startsWith('damage'))?'attack':cards[id].effects.some(e=>e.type==='block')?'defense':'skill'}.png" alt=""><strong>${cards[id].name}</strong><span class="card-effect">${effects(cards[id].effects)}${cards[id].exhaust?'・消耗':''}</span>`;el.addEventListener?.('animationend',event=>{if(event.animationName==='card-deal')el.classList.remove('dealt')});zone.append(el)});
  }
  function syncHand(dragY=0,tracking=false){
    zone.classList?.toggle('tracking',tracking);
    Array.from(zone.children).forEach((el,i)=>{
      const active=i===selected;
      if(active)el.classList?.remove('dealt');
      el.classList?.toggle('selected',active);
      el.style.setProperty?.('--drag-y',(active?Math.max(-140,Math.min(0,dragY)):0)+'px');
    });
  }
  function nearest(x){const w=zone.clientWidth,c=Math.min(w*.30,128),n=b.hand.length,spacing=Math.min(c*.40,n>1?(w-c)/(n-1):0);return n<=1?0:Math.max(0,Math.min(n-1,Math.round((x-w/2)/spacing+(n-1)/2)))}
  function use(index){
    if(busy)return;
    selected=-1;const chosen=cards[b.hand[index]];
    if(!chosen||chosen.cost>b.energy){message='灯りが足りない';render();return}
    const previousCount=b.hand.length,card=zone.children[index];lockBattle(true);
    card?.classList?.add('playing');const detail=document.getElementById('detail');if(detail)detail.textContent=chosen.name;
    delay(120,()=>{
      if(session?.battle!==b){lockBattle(false);return}
      battleCue=chosen.effects.some(e=>e.type.startsWith('damage'))?'player-attack':'player-guard';
      const previousHp=b.enemy.hp;
      message=Combat.playCard(b,content.catalog,index)?'':'灯りが足りない';
      if(b.hand.length>previousCount-1)drawStart=previousCount-1;
      if(b.enemy.hp<previousHp)combatFeedback={side:'enemy',amount:previousHp-b.enemy.hp};
      pileCue=chosen.exhaust?'exhausting':'discarded';finishBattle();
      if(!session.battle){finishingBattle=b;render();lockBattle(true);if(b.phase==='won')document.querySelector?.('.battle-art')?.classList?.add('defeated');delay(b.phase==='won'?1450:360,()=>{finishingBattle=null;render();lockBattle(false)});return}
      render();delay(350,()=>lockBattle(false));
    });
  }
  drawHand();
  zone.onpointerdown=e=>{
    if(busy||!b.hand.length||e.button>0)return;
    e.preventDefault();selected=nearest(e.clientX-zone.getBoundingClientRect().left);
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,anchorX:e.clientX,anchorY:e.clientY,start:selected,armed:false,mode:'pending'};
    zone.setPointerCapture(e.pointerId);document.getElementById('detail').textContent=describe(b.hand[selected]);syncHand();
  };
  zone.onpointermove=e=>{
    if(busy||!gesture||gesture.id!==e.pointerId)return;
    const dx=e.clientX-gesture.x,horizontal=e.clientX-gesture.anchorX,vertical=e.clientY-gesture.anchorY;
    if(gesture.mode!=='vertical'&&vertical < -10 && -vertical > Math.abs(horizontal)*.6)gesture.mode='vertical';
    if(gesture.mode==='vertical'){
      gesture.armed=vertical <= -38;syncHand(vertical,vertical < -3);
      if(vertical > -6 && Math.abs(horizontal)>20){gesture.mode='horizontal';gesture.anchorX=e.clientX;gesture.anchorY=e.clientY;gesture.armed=false}
    }else{
      const next=Math.max(0,Math.min(b.hand.length-1,gesture.start+Math.round(dx/Math.max(30,Math.min(48,zone.clientWidth*.105)))));
      if(next!==selected){selected=next;gesture.mode='horizontal';gesture.anchorX=e.clientX;gesture.anchorY=e.clientY;gesture.armed=false;syncHand()}
      else{gesture.armed=false;syncHand(vertical,vertical < -3)}
    }
    document.getElementById('detail').textContent=gesture.armed?`離すと使用：${describe(b.hand[selected])}`:describe(b.hand[selected]);
  };
  function finish(e){
    if(!gesture||gesture.id!==e.pointerId)return;
    if(e.type==='pointerup'&&Number.isFinite(e.clientX)&&Number.isFinite(e.clientY))zone.onpointermove(e);
    const index=selected,play=e.type==='pointerup'&&gesture.armed;gesture=null;
    zone.classList?.remove('tracking');
    if(play)use(index);else{selected=-1;message='キャンセル';syncHand();document.getElementById('detail').textContent=message}
  }
  zone.onpointerup=finish;zone.onpointercancel=finish;zone.onlostpointercapture=finish;
  zone.onkeydown=e=>{if(busy||!b.hand.length)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();selected=selected<0?0:Math.max(0,Math.min(b.hand.length-1,selected+(e.key==='ArrowRight'?1:-1)));document.getElementById('detail').textContent=describe(b.hand[selected]);syncHand()}else if(e.key==='Enter'&&selected>=0){e.preventDefault();use(selected)}else if(e.key==='Escape'){selected=-1;syncHand();document.getElementById('detail').textContent='キャンセル'}};
}
function boot(){
  if(typeof window==='undefined'||typeof Image==='undefined'){title();return}
  const load=src=>new Promise(resolve=>{const image=new Image();image.onload=resolve;image.onerror=resolve;image.src=src;if(image.complete)resolve()});
  const minimum=new Promise(resolve=>setTimeout(resolve,400));
  const timeout=new Promise(resolve=>setTimeout(resolve,3500));
  const assets=Promise.allSettled([load('assets/tower.png'),load('assets/arena.png'),load('assets/pilgrim.png'),document.fonts?.ready||Promise.resolve()]);
  Promise.all([minimum,Promise.race([assets,timeout])]).then(()=>title());
}
boot();
