/* ---------- practice page: today's plan, focus drills, bad-shot fixer, rhythm trainer, basics ---------- */
const practice={page:'home',fault:null,miss:null,session:null};
const DRILL_SWINGS=5;
const ownSwings=()=>state.recs.filter(r=>r.analysis&&!r.isModel);
const words=text=>esc(SwingAI.sided(text,state.hand)); // "lead/trail" in the golfer's own left/right
const checkOf=fault=>Object.keys(SwingAI.CHECKS).find(id=>SwingAI.CHECKS[id].low===fault||SwingAI.CHECKS[id].high===fault);
const isToday=ms=>new Date(ms).toDateString()===new Date().toDateString();
const plural=(n,word)=>`${n} ${word}${n===1?'':'s'}`;

function renderPractice(){
  const el=$('#practiceBody');if(!window.SwingAI){el.innerHTML=`<p class="hint">${loadingText()}</p>`;return}
  el.innerHTML={home:practiceHome,focus:focusPage,fault:faultPage,miss:missPage,rhythm:rhythmPage,basics:basicsPage,session:sessionPage}[practice.page]();
}
function openPractice(page,more={}){stopRhythm();Object.assign(practice,{page,...more});showView('practice');$('#practice').scrollTop=0}
const pageHead=(title,back='home')=>`<div class="row"><button data-go="${back}">‹ Back</button><b class="ptitle">${title}</b></div>`;

/* A practice round = the swings recorded in one hands-free session. */
function rounds(){
  const by=new Map();for(const r of state.recs)if(r.practice&&r.analysis){if(!by.has(r.practice.id))by.set(r.practice.id,[]);by.get(r.practice.id).push(r)}
  return [...by.values()].map(list=>list.sort((a,b)=>a.created-b.created)).sort((a,b)=>b[0].created-a[0].created);
}
const roundName=p=>p.kind==='focus'?`Focus: ${SwingAI.sided(SwingAI.FAULTS[p.fault].title,state.hand)}`:p.kind==='miss'?`Fix a bad shot: ${SwingAI.MISSES[p.miss].title}`:'Hands-free practice';
const averageScore=list=>list.reduce((s,r)=>s+r.analysis.score,0)/list.length;

function practiceHome(){
  const swings=ownSwings(),{recent,faults}=SwingAI.focusFault(swings),f=faults[0],streak=SwingAI.practiceStreak(swings);
  const goal=f?DRILL_SWINGS:3,done=Math.min(goal,swings.filter(r=>isToday(r.created)&&(!f||r.practice&&r.practice.fault===f.id)).length);
  const boxes=Array.from({length:goal},(_,k)=>`<i class="${k<done?'on':''}"></i>`).join('');
  const today=f?`<h4>${done>=goal?'Done for today: ':''}${goal} swings on “${esc(f.title)}”</h4><p>It showed up in ${f.seen} of your last ${f.of} swings filmed from that side. Fixing one thing at a time works best.</p>${picture(f.id,state.hand)}
      <div class="boxes">${boxes}</div><button class="primary big" data-go="fault" data-fault="${f.id}">${done>=goal?'Do another round':'Start'}</button>`
    :`<h4>Record 3 swings</h4><p>${swings.length?'Nothing needs fixing in your recent swings. Film the other camera angle too.':'SwingLab needs a few swings to see what to work on first.'}</p><div class="boxes">${boxes}</div><button class="primary big" data-start="free">Start hands-free</button>`;
  const card=(attr,title,text)=>`<button class="pcard" ${attr}><b>${title}</b><small>${text}</small></button>`,past=rounds().slice(0,5);
  return `<div class="row" style="justify-content:space-between"><b class="ptitle">Practice</b><span class="hint">${state.hand==='left'?'Left':'Right'}-handed${streak?` · ${plural(streak,'day')} in a row`:''}</span></div>
    <div class="fix"><span class="lbl">Today</span>${today}</div>
    <div class="pcards">${card('data-start="free"','Hands-free practice','Prop up the phone and swing. It says out loud when you’re in frame, records by itself, scores the swing and tells you the main fix.')}
      ${card('data-go="focus"','Focus drill',`Pick one fault and do ${DRILL_SWINGS} swings on it. You hear after each ball whether you got it.`)}
      ${card('data-go="miss"','Fix a bad shot','Slicing? Hitting it fat? See which of your faults cause it, and how much.')}
      ${card('data-go="rhythm"','Rhythm trainer','Three beeps at the 3 : 1 pace good players use: back, top, strike.')}
      ${card('data-go="basics"','Basics','Grip, ball position, stance, posture and aim in one minute.')}</div>
    ${past.length?`<div class="h2">Past rounds</div>${past.map(l=>`<button class="pcard" data-go="session" data-session="${l[0].practice.id}"><b>${esc(roundName(l[0].practice))}</b><small>${niceDate(l[0].created)} · ${plural(l.length,'swing')} · average ${averageScore(l).toFixed(1)}</small></button>`).join('')}`:''}`;
}

/* ---- focus drill ---- */
function focusPage(){
  const swings=ownSwings().sort((a,b)=>b.created-a.created).slice(0,30),seen=SwingAI.frequentFaults(swings),row=(id,title,note,share)=>`<button class="pcard" data-go="fault" data-fault="${id}"><b>${esc(title)}</b><small>${note}</small>${share!=null?`<div class="bar"><i style="width:${Math.round(share*100)}%"></i></div>`:''}</button>`;
  const groups=PHASE_LIST.map(([phase,name])=>[name,Object.entries(SwingAI.CHECKS).filter(([id,c])=>c.phase===phase&&!c.rhythm).flatMap(([,c])=>[c.low,c.high]).filter(Boolean)]);
  return `${pageHead('Focus drill')}
    ${seen.filter(f=>f.metric!=='tempo').length?`<div class="h2">What shows up in your swings</div>${seen.filter(f=>f.metric!=='tempo').slice(0,8).map(f=>row(f.id,f.title,`${f.seen} of ${f.of} swings`,f.share)).join('')}`:'<p class="hint">Once you have a few swings, the faults you repeat most are listed here. You can also pick any drill below.</p>'}
    <div class="h2">Every drill, by part of the swing</div>
    ${groups.map(([name,list])=>`<details class="next"><summary>${name}<span class="hint">${list.length}</span></summary><div class="plist">${list.map(id=>row(id,SwingAI.sided(SwingAI.FAULTS[id].title,state.hand),words(SwingAI.FAULTS[id].what))).join('')}</div></details>`).join('')}`;
}
function faultPage(){
  const id=practice.fault,f=SwingAI.FAULTS[id],check=checkOf(id),c=SwingAI.CHECKS[check],last=SwingAI.faultResults(ownSwings().sort((a,b)=>a.created-b.created),check).slice(-10),good=last.filter(x=>x.metric.status==='good').length;
  return `${pageHead(words(f.title),'focus')}
    <div class="fix"><p>${words(f.what)}</p>${picture(id,state.hand)}
      <div class="stepbox"><b>How to fix it</b>${words(f.fix)}</div><div class="stepbox"><b>The drill</b>${words(f.drill)}</div>
      ${last.length?`<p class="hint">Last ${plural(last.length,'swing')} checked for this: ${good} good.</p>`:''}
      <button class="primary big" data-start="focus" data-fault="${id}">Start ${DRILL_SWINGS} swings</button>
      <p class="hint">${c.view?`Film this one ${viewName(c.view).toLowerCase()}: ${c.view==='dtl'?'phone behind you, pointing along the target line through your hands.':'phone straight in front of your chest.'}`:'Works from either camera angle.'}</p>
      <a class="btn" href="${videoSearch(SwingAI.sided(f.title,state.hand),state.hand)}" target="_blank" rel="noopener">Find a video of a drill ↗</a></div>`;
}
function startFocusDrill(fault){fault&&/^tempo/.test(fault)?openPractice('rhythm'):openPractice('fault',{fault})}

/* ---- after a round ---- */
function sessionPage(){
  const list=rounds().find(l=>l[0].practice.id===practice.session),unread=state.recs.filter(r=>r.practice&&r.practice.id===practice.session&&!r.analysis);
  const more=(free.reading===practice.session?'<p class="hint">Reading your last swing… It shows up here in a moment.</p>':'')+
    unread.filter(r=>r.analysisError).map(r=>`<button class="pcard" data-open="${r.id}"><b>Saved, but it couldn’t be read</b><small>${esc(r.analysisError)}</small></button>`).join('');
  if(!list)return pageHead('Round')+(more||`<p class="hint">These swings were ${unread.length?'saved, but not read yet. You find them in the Library':'deleted'}.</p>`);
  const p=list[0].practice,check=p.kind==='focus'&&checkOf(p.fault),results=check?SwingAI.faultResults(list,check):[],good=results.filter(x=>x.metric.status==='good').length;
  const before=check&&rounds().find(l=>l[0].created<list[0].created&&l[0].practice.fault===p.fault),was=before&&SwingAI.faultResults(before,check),wasGood=was&&was.filter(x=>x.metric.status==='good').length;
  const best=[...list].sort((a,b)=>b.analysis.score-a.analysis.score)[0],top=SwingAI.frequentFaults(list).slice(0,3);
  return `${pageHead(esc(roundName(p)))}
    <div class="score"><div class="big ${scoreLevel(averageScore(list))}"><b>${averageScore(list).toFixed(1)}</b><small>average</small></div><div class="in"><b>${check?results.length?`${good} of ${results.length} good`:'This fault could not be seen from this camera angle':plural(list.length,'swing')}</b>
      <span class="hint">${was&&was.length?`Last time: ${wasGood} of ${was.length} good. `:''}Best swing ${best.analysis.score.toFixed(1)}.</span></div></div>
    ${check&&good<results.length?`<div class="fix"><span class="lbl">Keep going</span><p>${words(SwingAI.FAULTS[p.fault].fix)}</p>${picture(p.fault,state.hand)}</div>`:''}
    <div class="h2">Swing by swing</div>
    ${list.map((r,k)=>{const m=check&&r.analysis.metrics.find(x=>x.id===check),it=r.analysis.issues[0];return `<button class="pcard line" data-open="${r.id}"><span class="mk ${m?m.status:scoreLevel(r.analysis.score)}">${m?MARK[m.status]:k+1}</span><b>${r.analysis.score.toFixed(1)}</b><small>${m?`${esc(m.display)} (goal ${esc(m.target)})`:it?esc(it.title):'Nothing major to fix'}</small></button>`}).join('')}${more}
    ${!check&&top.length?`<div class="h2">What came up most</div>${top.map(f=>`<button class="pcard" data-go="fault" data-fault="${f.id}"><b>${esc(f.title)}</b><small>${f.seen} of ${f.of} swings</small></button>`).join('')}`:''}
    ${p.kind==='miss'?`<button class="primary big" data-go="miss" data-miss="${p.miss}">See what causes your ${esc(SwingAI.MISSES[p.miss].title.toLowerCase())}</button>`:`<button class="primary big" data-start="${p.kind}" ${p.fault?`data-fault="${p.fault}"`:''}>Go again</button>`}`;
}

/* ---- fix a bad shot ---- */
function missPage(){
  const {MISSES,missCauses,FAULTS}=SwingAI,id=practice.miss;
  if(!id)return `${pageHead('Fix a bad shot')}<p class="hint">What is the ball doing?</p><div class="pcards">${Object.entries(MISSES).map(([k,x])=>`<button class="pcard" data-go="miss" data-miss="${k}"><b>${x.title}</b><small>${words(x.what)}</small></button>`).join('')}</div>`;
  const x=MISSES[id],swings=ownSwings().sort((a,b)=>b.created-a.created).slice(0,10),enough=swings.length>=3,causes=enough?missCauses(id,swings.map(r=>r.analysis)):[],views=new Set(swings.map(r=>r.analysis.view));
  return `<div class="row"><button data-go="miss" data-miss="">‹ Back</button><b class="ptitle">${x.title}</b></div><p class="hint">${words(x.what)}.</p>
    ${!enough?`<div class="fix"><h4>Hit 3 balls first</h4><p>SwingLab compares your swings with the usual causes of this shot. It needs at least 3.</p></div>`
      :causes.length?`<div class="h2">Likely causes in your last ${plural(swings.length,'swing')}</div>${causes.slice(0,5).map((c,k)=>`<div class="pcard cause"><b>${k+1}. ${esc(c.title)}<span class="pts ${k?'warn':'bad'}">${c.share}%</span></b><div class="bar"><i style="width:${c.share}%"></i></div><small>Seen in ${c.seen} of ${plural(c.of,'swing')}. ${words(FAULTS[c.fault].why)}</small>${k?'':picture(c.fault,state.hand)}<button class="${k?'':'primary'}" data-go="fault" data-fault="${c.fault}">Fix this</button></div>`).join('')}`
      :`<div class="fix good"><h4>None of the usual body faults</h4><p>Your last ${plural(swings.length,'swing')} don't show the body movements that cause this shot, so look at the clubface first.</p></div>`}
    <div class="stepbox plain"><b>Video can't see this, so check it yourself</b>${words(x.unseen)}</div>
    ${enough&&views.size<2?`<p class="hint">All your recent swings are filmed ${viewName([...views][0]).toLowerCase()}. Film a few ${views.has('dtl')?'face on':'down the line'} too: some causes only show from there.</p>`:''}
    <button class="${enough?'':'primary'} big" data-start="miss" data-miss="${id}">Record 3 new swings</button>`;
}

/* ---- rhythm trainer: three beeps at 3 : 1 ---- */
const PACES=[['Relaxed',0.9],['Medium',0.8],['Quick',0.7]],rhythm={timer:null,pace:1};
function rhythmPage(){
  const mine=ownSwings().filter(r=>r.analysis.rhythm&&r.analysis.rhythm.ratio).sort((a,b)=>b.created-a.created).slice(0,10),avg=mine.length?mine.reduce((s,r)=>s+r.analysis.rhythm.ratio,0)/mine.length:null;
  return `${pageHead('Rhythm trainer')}<p class="hint">Start back on the first beep, be at the top on the second, and strike the ball on the third. The backswing takes three times as long as the downswing.</p>
    ${avg?`<p>Your last ${plural(mine.length,'swing')}: <b>${avg.toFixed(1)} : 1</b> on average. Goal: about 3 : 1.</p>`:''}
    <div class="seg row">${PACES.map(([n,back],k)=>`<button data-pace="${k}" class="${rhythm.pace===k?'on':''}">${n}<small>${back.toFixed(2)} + ${(back/3).toFixed(2)} s</small></button>`).join('')}</div>
    <div class="beat"><i class="r0">Back</i><i class="r2">Down</i><span id="needle"></span></div>
    <button class="primary big" id="rhythmBtn">${rhythm.timer?'Stop':'Start the beeps'}</button>`;
}
function beatOnce(){
  const back=PACES[rhythm.pace][1],down=back/3;beep(523,90);setTimeout(()=>rhythm.timer&&beep(784,90),back*1000);setTimeout(()=>rhythm.timer&&beep(1175,160),(back+down)*1000);
  const n=$('#needle');if(n)n.animate([{left:'0%',opacity:1},{left:'100%',opacity:1}],{duration:(back+down)*1000});
}
function startRhythm(){stopRhythm();rhythm.timer=setInterval(beatOnce,4500);beatOnce()}
function stopRhythm(){clearInterval(rhythm.timer);rhythm.timer=null}

/* ---- basics ---- */
function basicsPage(){
  const card=(title,text,view)=>`<div class="pcard basic">${view?`<div class="setup">${SwingAI.setupPicture(view,state.hand)}</div>`:''}<div><b>${title}</b><p>${words(text)}</p></div></div>`;
  return `${pageHead('Basics')}<p class="hint">For a ${state.hand}-handed golfer. Change that in the Library under ⋯.</p>
    ${card('Grip','Hold the club in the fingers of your lead hand, not the palm. Looking down you should see two or three knuckles on it. Your trail hand covers the thumb. Both V shapes between thumb and finger point at your trail shoulder. Squeeze about 4 out of 10.')}
    ${card('Ball position','Driver: level with your lead heel. 7 iron: just ahead of the middle of your stance. Wedges: the middle. The longer the club, the farther forward the ball.')}
    ${card('Stance','For a 7 iron, the insides of your feet sit under your shoulders. Go a little wider for the driver and a little narrower for wedges. Turn your lead foot out slightly.','faceon')}
    ${card('Posture','Bend forward from your hips with a straight back until your arms hang freely. Knees soft, weight in the middle of your feet.','dtl')}
    ${card('Aim',`From behind the ball, pick a leaf or a mark on your line just ahead of it. Point the clubface at that mark first. Then set your feet, hips and shoulders alongside that line, like the other rail of a train track. They point slightly ${state.hand==='left'?'right':'left'} of the target.`)}`;
}

$('#practiceBody').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.go!=null){const more={};if(d.fault!=null)more.fault=d.fault;if(d.miss!=null)more.miss=d.miss;else if(d.go==='miss')more.miss=null;if(d.session)more.session=d.session;openPractice(d.go,more)}
  else if(d.start==='focus')startHandsFree({kind:'focus',fault:d.fault,goal:DRILL_SWINGS});
  else if(d.start==='miss')startHandsFree({kind:'miss',miss:d.miss,goal:3});
  else if(d.start)startHandsFree({kind:'free'});
  else if(d.open){const r=state.recs.find(x=>x.id===d.open);if(r)openSwing(r,'analyze')}
  else if(d.pace){rhythm.pace=+d.pace;if(rhythm.timer)startRhythm();renderPractice()}
  else if(b.id==='rhythmBtn'){rhythm.timer?stopRhythm():startRhythm();renderPractice()}
});
