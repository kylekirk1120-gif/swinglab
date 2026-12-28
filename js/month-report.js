/* ---------- monthly report (top of the Progress page) ---------- */
const reportMonth={year:new Date().getFullYear(),month:new Date().getMonth()};
function moveMonth(step){const d=new Date(reportMonth.year,reportMonth.month+step,1);reportMonth.year=d.getFullYear();reportMonth.month=d.getMonth();renderProgress()}
function calendar(days){
  const {year,month}=reportMonth,first=new Date(year,month,1).getDay(),count=new Date(year,month+1,0).getDate(),now=new Date(),isToday=d=>now.getFullYear()===year&&now.getMonth()===month&&now.getDate()===d;
  const cell=d=>{const s=days[d];return `<span class="${s!=null?'hit '+scoreLevel(s):''} ${isToday(d)?'today':''}" ${s!=null?`title="Average score ${s.toFixed(1)}"`:''}>${d}</span>`};
  return `<div class="cal">${['S','M','T','W','T','F','S'].map(d=>`<small>${d}</small>`).join('')}${'<span></span>'.repeat(first)}${Array.from({length:count},(_,k)=>cell(k+1)).join('')}</div>`;
}
function monthBlock(all){
  const {year,month}=reportMonth,m=SwingAI.monthReport(all,year,month),streak=SwingAI.practiceStreak(all),now=new Date(),current=now.getFullYear()===year&&now.getMonth()===month;
  const pct=v=>Math.round(v*100)+'%',one=v=>v.toFixed(1),change=m.score!=null&&m.before!=null?m.score-m.before:null;
  const stat=(value,name)=>`<div class="stat"><b>${value}</b><span>${name}</span></div>`;
  const swingButton=(name,r)=>`<button data-open="${r.id}"><b class="${scoreLevel(r.analysis.score)}">${one(r.analysis.score)}</b> ${name}<small>${esc(r.club||'')} ${niceDate(r.created)}</small></button>`;
  return `<div class="month"><div class="row" style="justify-content:space-between"><button data-month="-1" aria-label="Month before">‹</button><b>${new Date(year,month,1).toLocaleDateString(undefined,{month:'long',year:'numeric'})}</b><button data-month="1" aria-label="Month after" ${current?'disabled':''}>›</button></div>
    ${m.swings?`<div class="stats">${stat(one(m.score)+(change==null?'':` <i class="${change>=0?'good':'bad'}">${change>=0?'▲':'▼'} ${one(Math.abs(change))}</i>`),change==null?'average score':'average score, vs the month before')}
        ${stat(m.swings,'swings')}${stat(m.daysPracticed,`day${m.daysPracticed===1?'':'s'} practiced`)}${current&&streak?stat(streak,`day${streak===1?'':'s'} in a row`):''}
        ${m.irons!=null&&m.driver!=null?stat(`${one(m.irons)} / ${one(m.driver)}`,'irons / driver'):''}</div>
      ${m.common?`<div class="line"><span>Shows up most</span><b>${esc(m.common.title)}</b><small>${m.common.seen} of ${m.common.of} swings</small></div>`:''}
      ${m.improved?`<div class="line"><span>Most improved</span><b>${esc(m.improved.title)}</b><small>${pct(m.improved.from)} of swings down to ${pct(m.improved.to)}</small></div>`:''}
      <div class="row best">${swingButton('Best swing',m.best)}${m.worst?swingButton('Lowest swing',m.worst):''}</div>`
      :'<div class="hint">No swings broken down in this month.</div>'}
    ${calendar(m.days)}</div>`;
}
