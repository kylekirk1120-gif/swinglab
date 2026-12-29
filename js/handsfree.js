/* ---------- hands-free recording ----------
   The phone watches you and tells you out loud what it sees, so it works with the screen facing away. First it gets you in frame. Then, every
   time you stand still over the ball, it records. After your finish it stops, saves the swing, reads it and says the result. */
const free={drill:{kind:'free'},id:null,watch:null,guide:null,state:'',framed:false,goneAt:0,clip:null,recorderFailed:false,reading:null,swings:[],caught:0,voice:localStorage.getItem('voice')!=='off'};

/* Everything it can tell you: big words to read from the ball, a line for up close, beeps that mean the same without the words ([pitch, ms] each), and the words it says. */
const CUES={
  loading:{big:'Getting ready…'},
  busy:{big:'One moment…',small:'The body tracking is busy or starting again',say:'One moment. I’m not ready yet.'},
  start:{big:'Step back',small:'About 10 feet. I’ll say out loud when you’re in frame. No voice? Volume up, silent mode off.'},
  gone:{big:'Can’t see you',small:'Stand about 10 feet in front of the phone, head and feet in view',beeps:[[440,300]],say:'I can’t see you. Stand about ten feet in front of the phone.'},
  fix:{beeps:[[440,300]]}, // the framing check brings the words
  framed:{big:'In frame ✓',small:'Set up to the ball and stand still',beeps:[[660,130],[990,220]],say:'You’re in frame. Set up to the ball.'},
  setup:{big:'In frame ✓',small:'Set up to the ball and stand still'},
  recording:{big:'Recording',small:'Swing when you’re ready',beeps:[[1175,380]],say:'Recording.'},
  caught:{big:'Got it ✓',small:'Saving…',beeps:[[1320,90],[1320,90]],say:'Got it. One moment.'},
  missed:{big:'Not recorded',small:'Set up again',beeps:[[660,150],[440,260]],say:'That one did not record. Set up again.'},
  unsaved:{big:'Not saved',beeps:[[660,150],[440,260]],say:'I could not save that one. Your phone may be full.'},
  reading:{big:'Reading…'},
  unread:{big:'Couldn’t read it',beeps:[[660,150],[440,260]],say:'I saved that swing, but I could not read it.'},
  result:{small:'Set up to the next ball when you’re ready',beeps:[[880,140]]},
  back:{big:'Step back',small:'The phone had turned the camera off. It’s on again.',say:'The camera is on again.'},
  broken:{big:'Can’t record',beeps:[[660,150],[440,260]],say:'I can’t record on this phone right now.'}
};
/** Tell the golfer one thing, every way at once. */
function cue(name,more={}){
  const c={...CUES[name],...more};$('#cam').dataset.cue=name;$('#freeSay b').textContent=c.big||'';$('#freeSay span').textContent=c.small||'';
  let after=0;for(const [pitch,ms] of c.beeps||[]){beep(pitch,ms,after);after+=ms+70}
  if(c.say)speak(c.say,after); // after the beeps: phones turn other sounds down while they talk
}
function speak(text,after=0){
  if(!free.voice||!window.speechSynthesis)return;clearTimeout(speak.timer);if(speechSynthesis.speaking)speechSynthesis.cancel();
  const say=()=>speechSynthesis.speak(new SpeechSynthesisUtterance(text));after?speak.timer=setTimeout(say,after):say();
}
/** On iPhones, "playback" lets the beeps sound while the phone is on silent. It also pauses music from other apps, so it is only on while hands-free is. */
function overrideSilentMode(on){if(navigator.audioSession)navigator.audioSession.type=on?'playback':'auto'}
/** Phones only allow sound that starts with a tap, so make some right away when hands-free is opened. */
function wakeSound(){overrideSilentMode(free.voice);beep(660,60);speak('Prop up the phone and step back about ten feet. I’ll tell you when you’re in frame.')}

function startHandsFree(drill){free.drill=drill;openCamera('free')}
/** A new round: forgets everything about the last one. */
function startRound(){
  const check=free.drill.fault&&SwingAI.CHECKS[checkOf(free.drill.fault)];$('#freeGuide').innerHTML=SwingAI.setupPicture(check&&check.view||'faceon',state.hand);
  dropClip();Object.assign(free,{id:uid(),watch:SwingAI.createSwingWatcher(),guide:SwingAI.createFramingGuide(),state:'',framed:false,recorderFailed:false,swings:[],caught:0});
  $('#freeResult').hidden=true;freeBoxes();stepBack();
}
function stepBack(){cue('start',cam.facing==='user'?{}:{small:CUES.start.small+' Want to see yourself? Tap ⟲ and turn the screen to you.'})}
/** Check the framing from scratch, and say so again when it's right. */
function checkFrameAgain(){free.guide=SwingAI.createFramingGuide()}
/** The camera was cut off and is on again. */
function handsFreeAgain(){if(free.reading===free.id)return;dropClip();checkFrameAgain();cue('back')}
/** No looks possible for a while: another breakdown is still finishing, or the tracking is starting again. */
function handsFreeBusy(ms){if(ms>1500&&$('#cam').dataset.cue!=='busy'){dropClip();checkFrameAgain();cue('busy')}}
/** After every look. lm: body points (null = nobody there). tip: the first thing wrong with the framing, if any. */
function handsFreeTick(lm,tip){
  const now=performance.now()/1000,was=free.state,st=free.state=free.watch(now,lm,camV.videoWidth,camV.videoHeight);
  $('#freeGuide').hidden=!!lm;if($('#cam').dataset.cue==='busy')stepBack();
  if(st==='done')return finishClip();
  if(st==='swinging'){if(was!=='swinging'&&free.clip)free.clip.handsUp=now-free.clip.from;return}
  if(st==='empty'){
    dropClip();
    if(was!=='empty'){free.goneAt=now;checkFrameAgain()}
    if(now-free.goneAt>(free.framed?12:8)){free.goneAt=free.framed?Infinity:now;cue('gone')} // once is enough when you only went to get a ball
    return;
  }
  const {problem,news}=free.guide(now,tip);
  if(st==='waiting'){
    dropClip();if(was==='ready')problem?cue('fix',{big:problem.big,small:problem.text,beeps:[]}):cue('setup');
    if(news==='framed'){cue('framed',free.framed?{say:'In frame.'}:{});free.framed=true}
    else if(news){$('#freeResult').hidden=true;cue('fix',{...news,small:news.text})}
    return;
  }
  // Ready: standing still over the ball. A fresh start now and then keeps the files small while you wait.
  if(!free.clip||!free.clip.rec.alive||now-free.clip.from>20)startClip(now);
  if(free.clip&&free.clip.rec.running&&!free.clip.told){
    free.clip.told=free.framed=true;$('#freeResult').hidden=true;cue('recording',problem?{small:problem.text,say:'Recording. '+problem.say}:{});
  }
}
function startClip(now){
  const told=!!free.clip&&free.clip.rec.alive&&free.clip.told;dropClip();
  try{const clip={from:now,told,keep:false};clip.rec=recordCamera(8e6,video=>clip.keep?keepSwing(video,clip.handsUp||0):recorderTrouble('The recording stopped by itself.'));free.clip=clip}
  catch(e){recorderTrouble(e.message)}
}
/** The recorder didn't start or gave up: start the camera again once. If that doesn't help, say so. */
function recorderTrouble(message){
  console.warn('recorder',message);if(cam.stream.getVideoTracks()[0].readyState==='ended'){reviveCamera();return} // not the recorder: the phone turned the camera off
  if(document.hidden||cam.starting)return;
  if(!free.recorderFailed){free.recorderFailed=true;startStream();return}
  free.state='over';cue('broken',{small:`${message} Close this, film with the phone’s own camera and import the video.`});
}
function dropClip(){const c=free.clip;free.clip=null;if(c)c.rec.drop()}
function finishClip(){
  const c=free.clip;free.clip=null;if(!c||!c.rec.alive){cue('missed');return}
  free.reading=free.id;c.keep=true;setTimeout(()=>c.rec.stop(),250);
}
/** Saves the swing first, whatever happens next, then reads it. handsUp: when the hands went up, in seconds from the start of the clip.
 *  The swing starts within the 2 seconds before that; the wait over the ball is skipped. */
async function keepSwing(blob,handsUp){
  const {kind,fault,miss,goal}=free.drill,round=free.id,here=()=>camOpen()&&cam.mode==='free'&&free.id===round;
  if(!blob.size){free.reading=null;if(here())cue('missed');return}
  free.recorderFailed=false;const n=++free.caught;if(here()){cue('caught');freeBoxes()}
  const file=new File([blob],`swing.${blob.type.includes('mp4')?'mp4':'webm'}`,{type:blob.type,lastModified:Date.now()});
  const rec=await addSwing(file,{club:$('#freeClub').value,practice:{id:round,kind,fault,miss}}),wait=handsUp-2,saved=rec.unsaved?'Not saved':`Swing ${n} is saved`;
  if(wait>0&&rec.duration){rec.clip={start:wait,end:rec.duration};rec.duration-=wait}
  if(rec.unsaved&&here())cue('unsaved',{small:'You can still watch it until you close SwingLab'});
  let spoke=Date.now();
  const progress=done=>{if(!here())return;const part=Math.round(done*10)*10;cue('reading',{small:`${saved}. Reading it: ${part}%`});if(Date.now()-spoke>10000){spoke=Date.now();speak(`Still reading. ${part} percent.`)}};
  try{await analyzeRec(rec,{maxFrames:90,stills:false,onProgress:progress})}
  catch(e){console.warn('hands-free',e.message);rec.analysisError=e.message||String(e);save(rec);if(here())cue('unread',{small:`${saved}. ${rec.analysisError}`})}
  free.reading=null;renderLibrary();refreshPicks();if($('#practice').classList.contains('on'))renderPractice();
  if(!rec.analysis||!here())return;
  if(!verdict(rec).unseen)free.swings.push(rec); // what the drill is about couldn't be seen: saved, but it doesn't use up a ball of the drill
  showFreeResult(rec);
  if(goal&&free.swings.length>=goal){free.state='over';setTimeout(()=>{if(here())endHandsFree()},6000)}
}
const camOpen=()=>$('#cam').classList.contains('on');

/** What to say about this swing: the drill's own check when there is one, else the score and the main fault. */
function verdict(rec){
  const a=rec.analysis,{kind,fault}=free.drill;
  if(kind==='focus'){
    const m=a.metrics.find(x=>x.id===checkOf(fault)),need=SwingAI.CHECKS[checkOf(fault)].view,wrongAngle=need&&need!==a.view;
    if(!m)return {unseen:true,status:'warn',big:'?',title:wrongAngle?`Move the phone: this needs the ${viewName(need).toLowerCase()} angle`:'Couldn’t see that part of the swing',say:wrongAngle?`I can't see that from here. Film ${viewName(need).toLowerCase()}.`:'I could not see that part.'};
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
  const {goal,kind}=free.drill,done=goal&&free.swings.length>=goal;
  cue('result',{say:v.say+(done?' Round finished.':kind==='focus'&&!v.unseen?` ${free.swings.length} of ${goal}.`:''),...(done?{small:'Round finished'}:{})});
}
/** How many swings so far: a box for each ball of a drill, or just the number saved. */
function freeBoxes(){
  const {goal}=free.drill,mark=r=>r?verdict(r).status:'';
  $('#freeBoxes').innerHTML=goal?Array.from({length:goal},(_,k)=>`<i class="on ${mark(free.swings[k])}">${free.swings[k]?'':k+1}</i>`).join(''):free.caught?`<span>${plural(free.caught,'swing')} saved</span>`:'';
}
/** Finish: close the camera, then show the round's summary when a swing was caught. */
function endHandsFree(){
  const caught=free.caught||free.reading===free.id,{kind,miss}=free.drill;closeCamera();
  if(!caught)return;kind==='miss'?openPractice('miss',{miss}):openPractice('session',{session:free.id});
}
function closeHandsFree(){
  dropClip();clearTimeout(speak.timer);if(window.speechSynthesis)speechSynthesis.cancel();overrideSilentMode(false);
  const v=$('#freeResult video');v.pause();v.removeAttribute('src');v.load();$('#freeResult').hidden=true;
}

$('#freeClub').innerHTML='<option value="">Club?</option>'+CLUBS.map(c=>`<option>${c}</option>`).join('');
$('#freeClub').onchange=e=>{state.lastClub=e.target.value;localStorage.setItem('lastClub',state.lastClub)};
$('#freeVoice').onclick=()=>{free.voice=!free.voice;localStorage.setItem('voice',free.voice?'on':'off');showVoice();overrideSilentMode(free.voice);if(free.voice)speak('Voice on.');else if(window.speechSynthesis)speechSynthesis.cancel()};
function showVoice(){const b=$('#freeVoice');b.textContent=free.voice?'🔊':'🔇';b.title=free.voice?'Voice is on':'Voice is off (beeps only)';b.setAttribute('aria-label',b.title)}
$('#freeEnd').onclick=endHandsFree;
showVoice();
