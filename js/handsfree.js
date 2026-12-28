/* ---------- hands-free recording ----------
   The phone watches you. Stand still over the ball: it beeps and records. After your finish it stops, reads the swing and says the
   result out loud. The result stays up until you set up to the next ball. Nothing to press in between. */
const free={drill:{kind:'free'},id:null,watch:null,state:'',clip:null,reading:false,swings:[],voice:localStorage.getItem('voice')!=='off'};
const FREE_TEXT={empty:'Step into the picture',waiting:'Set up to the ball and stand still',ready:'Recording. Swing when you like',swinging:'Recording…',reading:'Reading your swing…'};

function speak(text){
  if(!free.voice||!window.speechSynthesis)return;speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
function startHandsFree(drill){free.drill=drill;openCamera('free')}
/** Phones only allow sound that starts with a tap, so make some right away when hands-free is opened. */
function wakeSound(){beep(660,60);speak('Set up to the ball.')}

/** Called when the camera opens in hands-free mode, and again after every swing. */
function resetHandsFree(newRound){
  dropClip();free.watch=SwingAI.createSwingWatcher();free.state='';free.reading=false;
  if(newRound){free.id=uid();free.swings=[];$('#freeResult').hidden=true;freeBoxes()}
}
function handsFreeTick(lm){
  const now=performance.now()/1000,was=free.state,st=free.state=free.watch(now,lm,camV.videoWidth,camV.videoHeight);
  $('#freeGuide').hidden=!!lm;
  if(st==='ready'&&was!=='ready'){beep(1046,160);$('#freeResult').hidden=true}
  // While you wait over the ball, start a fresh clip now and then so files stay small.
  if(st==='ready'&&(!free.clip||now-free.clip.from>20))startClip(now);
  if(st==='swinging'&&was!=='swinging'&&free.clip)free.clip.handsUp=now-free.clip.from;
  if(st==='waiting'||st==='empty')dropClip();
  if(st==='done')return finishClip();
  if(st!==was)$('#freeSay').textContent=FREE_TEXT[st];
}
function startClip(now){
  dropClip();
  const mime=pickMime(),chunks=[],rec=new MediaRecorder(cam.stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:8e6}),clip=free.clip={rec,from:now,keep:false};
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  rec.onstop=()=>{if(clip.keep)readSwing(new Blob(chunks,{type:rec.mimeType||mime||'video/webm'}),clip.handsUp||0)};
  rec.start();
}
function dropClip(){const c=free.clip;free.clip=null;if(c&&c.rec.state!=='inactive')c.rec.stop()}
function finishClip(){
  const c=free.clip;free.clip=null;if(!c)return;
  free.reading=true;c.keep=true;beep(660,120);$('#freeSay').textContent=FREE_TEXT.reading;setTimeout(()=>c.rec.stop(),250);
}
/** handsUp: when the hands went up, in seconds from the start of the clip. The swing starts within the 2 seconds before that; the wait over the ball is skipped. */
async function readSwing(blob,handsUp){
  const file=new File([blob],`swing.${blob.type.includes('mp4')?'mp4':'webm'}`,{type:blob.type,lastModified:Date.now()});
  const {kind,fault,miss,goal}=free.drill,round=free.id,here=()=>camOpen()&&free.id===round&&cam.mode==='free';
  const rec=await addSwing(file,{club:$('#freeClub').value,practice:{id:free.id,kind,fault,miss}}),wait=handsUp-2;
  if(wait>0&&rec.duration){rec.clip={start:wait,end:rec.duration};rec.duration-=wait}
  try{await analyzeRec(rec,{maxFrames:90,stills:false})}
  catch(e){ // it couldn't be read (out of the picture, say): not worth keeping
    console.warn('hands-free',e.message);await deleteSwing(rec);
    if(here()){toast('That swing couldn’t be read. Set up again.');speak('I could not read that swing. Set up again.');resetHandsFree()}
    return;
  }
  renderLibrary();refreshPicks();if($('#practice').classList.contains('on'))renderPractice();
  if(!here())return;
  if(!verdict(rec).unseen)free.swings.push(rec); // filmed from the wrong angle: saved, but it doesn't use up a ball of the drill
  showFreeResult(rec);
  if(!goal||free.swings.length<goal){resetHandsFree();return}
  $('#freeSay').textContent='Round finished';setTimeout(()=>{if(here())endHandsFree()},6000);
}
const camOpen=()=>$('#cam').classList.contains('on');

/** What to say about this swing: the drill's own check when there is one, else the score and the main fault. */
function verdict(rec){
  const a=rec.analysis,{kind,fault}=free.drill;
  if(kind==='focus'){
    const m=a.metrics.find(x=>x.id===checkOf(fault)),need=SwingAI.CHECKS[checkOf(fault)].view;
    if(!m)return {unseen:true,status:'warn',big:'?',title:need?`Move the phone: this needs the ${viewName(need).toLowerCase()} angle`:'Couldn’t see that part of the swing',say:need?`I can't see that from here. Film ${viewName(need).toLowerCase()}.`:'I could not see that part.'};
    if(m.status==='good')return {status:'good',big:'✓',title:plain(m,a),note:m.display,say:'Good one.'};
    return {status:m.status,big:String(m.score),title:m.status==='warn'?'Close. '+plain(m,a):plain(m,a),note:`You: ${m.display}. Goal: ${m.target}.`,say:m.status==='warn'?'Close.':`Not yet. ${plain(m,a)}.`};
  }
  const it=a.issues[0];return {status:scoreLevel(a.score),big:a.score.toFixed(1),title:it?it.title:'Nothing major to fix',note:it?it.fix:'',say:`${a.score.toFixed(1)}. ${it?it.title:'Great swing'}.`};
}
function showFreeResult(rec){
  const v=verdict(rec),box=$('#freeResult'),video=$('video',box),a=rec.analysis;
  box.className=v.status;$('.n',box).textContent=v.big;$('h3',box).textContent=v.title;$('p',box).textContent=v.note||'';box.hidden=false;freeBoxes();
  // Play the swing again in slow motion, over and over, until the next ball.
  const from=Math.max(0,a.phases.address-0.2),to=a.phases.finish+0.3;
  video.src=urlFor(rec);video.muted=true;video.defaultPlaybackRate=video.playbackRate=0.25;
  video.onloadedmetadata=()=>{video.currentTime=from;video.play().catch(()=>{})};video.ontimeupdate=()=>{if(video.currentTime>to)video.currentTime=from};
  const done=free.drill.goal&&free.swings.length>=free.drill.goal;
  speak(v.say+(done?' Round finished.':free.drill.kind==='focus'&&!v.unseen?` ${free.swings.length} of ${free.drill.goal}.`:''));
}
function freeBoxes(){
  const {goal}=free.drill,mark=r=>r?verdict(r).status:'';
  $('#freeBoxes').innerHTML=goal?Array.from({length:goal},(_,k)=>`<i class="on ${mark(free.swings[k])}">${free.swings[k]?'':k+1}</i>`).join(''):free.swings.length?`<span>${plural(free.swings.length,'swing')}</span>`:'';
}
/** Finish: show the round's summary, or just close when nothing was recorded. */
function endHandsFree(){
  const swings=free.swings.length,{kind,miss}=free.drill;closeCamera();
  if(!swings)return;kind==='miss'?openPractice('miss',{miss}):openPractice('session',{session:free.id});
}
function closeHandsFree(){dropClip();free.reading=false;const v=$('#freeResult video');v.pause();v.removeAttribute('src');v.load();$('#freeResult').hidden=true;if(window.speechSynthesis)speechSynthesis.cancel()}

$('#freeClub').innerHTML='<option value="">Club?</option>'+CLUBS.map(c=>`<option>${c}</option>`).join('');
$('#freeClub').onchange=e=>{state.lastClub=e.target.value;localStorage.setItem('lastClub',state.lastClub)};
$('#freeVoice').onclick=()=>{free.voice=!free.voice;localStorage.setItem('voice',free.voice?'on':'off');showVoice();speak('Voice on.')};
function showVoice(){$('#freeVoice').textContent=free.voice?'🔊 Voice on':'🔇 Voice off'}
$('#freeEnd').onclick=endHandsFree;
$('#camSwitch').onclick=()=>{if(cam.rec||cam.count)return;cam.facing=cam.facing==='user'?'environment':'user';dropClip();startStream()};
showVoice();
