/* ---------- share: a report picture, or a slow-motion video ---------- */
/** The sharpest saved picture nearest to a moment of the swing. */
async function pictureAt(r,t){
  let strip=null;try{strip=await DB.get(r.id,'strips')}catch(e){}
  const best=strip&&strip.frames.length&&strip.frames.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a),img=new Image();
  const url=best?URL.createObjectURL(best.blob):Object.entries(r.analysis.thumbs).reduce((a,b)=>Math.abs(r.analysis.phases[b[0]]-t)<Math.abs(r.analysis.phases[a[0]]-t)?b:a)[1];
  img.src=url;await img.decode();if(best)URL.revokeObjectURL(url);return img;
}
/** Draw a picture so it fills a box (edges cropped), turned if the camera had mirrored it. */
function fillBox(x,img,bx,by,bw,bh,flip){
  const k=Math.max(bw/img.width,bh/img.height),w=img.width*k,h=img.height*k;
  x.save();x.beginPath();x.roundRect(bx,by,bw,bh,14);x.clip();x.translate(bx+bw/2,by+bh/2);if(flip)x.scale(-1,1);x.drawImage(img,-w/2,-h/2,w,h);x.restore();
}
function wrapText(x,text,left,top,width,lineHeight,maxLines){
  const lines=[''];for(const w of text.split(' ')){const last=lines.length-1,next=(lines[last]+' '+w).trim();if(x.measureText(next).width>width&&lines[last])lines.push(w);else lines[last]=next}
  lines.slice(0,maxLines).forEach((l,k)=>x.fillText(k===maxLines-1&&lines.length>maxLines?l+'…':l,left,top+k*lineHeight));return top+Math.min(lines.length,maxLines)*lineHeight;
}
const SCORE_COLOR={good:'#4cc38a',warn:'#ffb224',bad:'#ff6b6f'};
async function reportPicture(r){
  const a=r.analysis,it=a.issues[0],W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d'),font=(px,w=400)=>{x.font=`${w} ${px}px system-ui,-apple-system,"Segoe UI",sans-serif`};
  x.fillStyle='#0f1412';x.fillRect(0,0,W,H);
  const m=it&&a.metrics.find(k=>k.id===it.metric);
  fillBox(x,await pictureAt(r,a.phases[m?m.phase:'impact']),40,40,520,860,r.flip);
  x.textBaseline='top';x.fillStyle='#8fa39a';font(28);x.fillText([r.club,viewName(a.view),new Date(r.created).toLocaleDateString()].filter(Boolean).join(' · '),600,52,440);
  x.strokeStyle=SCORE_COLOR[scoreLevel(a.score)];x.lineWidth=14;x.beginPath();x.arc(710,230,100,0,Math.PI*2);x.stroke();
  x.fillStyle='#e8efe9';x.textAlign='center';font(84,700);x.fillText(a.score.toFixed(1),710,180);font(24);x.fillStyle='#8fa39a';x.fillText('out of 10',710,270);x.textAlign='left';
  const good=a.metrics.filter(k=>k.status==='good').length;x.fillStyle='#e8efe9';font(34,600);wrapText(x,`${good} of ${a.metrics.length} checks look good`,600,380,440,42,2);
  x.fillStyle='#ffd98a';font(26,600);x.fillText(it?'Work on this first':'Nice swing',600,500);
  x.fillStyle='#fff';font(44,700);let y=wrapText(x,it?it.title:'Nothing major to fix',600,540,440,52,3);
  if(it){x.fillStyle='#c9d6cf';font(28);y=wrapText(x,it.fix,600,y+14,440,38,Math.floor((900-y-14)/38))}
  for(const [k,[id,,name]] of PHASE_LIST.entries()){
    const bx=40+k*126,img=new Image();img.src=a.thumbs[id];await img.decode();fillBox(x,img,bx,940,118,250,r.flip);
    x.fillStyle=SCORE_COLOR[worst(a.metrics.filter(q=>q.phase===id))]||'#2c3833';x.fillRect(bx,1200,118,8);x.fillStyle='#8fa39a';font(22);x.textAlign='center';x.fillText(name,bx+59,1218);x.textAlign='left';
  }
  x.fillStyle='#4cc38a';font(30,700);x.fillText('SwingLab',40,1286);
  return new Promise(res=>c.toBlob(res,'image/png'));
}
async function sharePicture(r){
  try{shareFile(new File([await reportPicture(r)],fileName(r)+' report.png',{type:'image/png'}),'Report picture saved.')}
  catch(e){console.error(e);toast("Couldn't make the picture: "+e.message,5000)}
}

/** Plays the swing in slow motion onto a canvas, with whatever lines and drawings are switched on, and records that. */
let makingVideo=false;
async function slowMotionVideo(p){
  const r=p.rec,a=r.analysis,v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
  v.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';document.body.appendChild(v);
  try{
    v.src=urlFor(r);await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=()=>no(new Error('the video would not open'))});
    const k=Math.min(1,720/Math.min(v.videoWidth,v.videoHeight)),c=document.createElement('canvas');c.width=Math.round(v.videoWidth*k/2)*2;c.height=Math.round(v.videoHeight*k/2)*2;
    const x=c.getContext('2d'),W=c.width,H=c.height,lw=Math.max(2,Math.min(W,H)/200),flip=p.flip,down=a.phases.impact-a.phases.top;
    const from=Math.max(p.c0,a.phases.address-0.6*down),to=Math.min(p.c1-0.05,a.phases.finish+0.8*down),speed=a.rhythm.slow>=4?1:0.25;
    const draw=()=>{
      x.setTransform(flip?-1:1,0,0,1,flip?W:0,0);x.drawImage(v,0,0,W,H);x.setTransform(1,0,0,1,0,0);
      const f=state.showPose&&SwingAI.nearestFrame(a.frames,v.currentTime,0.12);if(f)SwingAI.drawPose(x,f.lm,W,H,lw*0.8,flip);
      drawSwingLines(x,a,{W,H,lw,flip});for(const s of r.drawings)drawShape(x,s,W,H,lw,false);
      const at=PHASE_LIST.reduce((b,q)=>a.phases[q[0]]<=v.currentTime+0.01?q:b);label(x,`${at[1]} · ${a.score.toFixed(1)} / 10`,W/2,H-lw*12,lw*1.4);
    };
    v.currentTime=from;await new Promise(ok=>{v.onseeked=ok});draw();
    const mime=pickMime(),chunks=[],rec=new MediaRecorder(c.captureStream(30),{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:6e6});
    rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);const stopped=new Promise(ok=>{rec.onstop=ok});
    rec.start();v.playbackRate=speed;await v.play();
    await new Promise(ok=>{const step=()=>{draw();v.currentTime>=to||v.ended?ok():requestAnimationFrame(step)};step()});
    v.pause();setTimeout(()=>rec.stop(),300);await stopped;
    return new Blob(chunks,{type:rec.mimeType||mime||'video/webm'});
  }finally{v.removeAttribute('src');v.load();v.remove()}
}
async function shareVideo(p){
  if(makingVideo)return;if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){toast("This browser can't make videos. The report picture still works.",5000);return}
  makingVideo=true;toast('Making a slow-motion video. Keep this page open for a few seconds…',60000);
  try{const b=await slowMotionVideo(p);shareFile(new File([b],`${fileName(p.rec)} slow motion.${b.type.includes('mp4')?'mp4':'webm'}`,{type:b.type.split(';')[0]}),'Video saved.')}
  catch(e){console.error(e);toast("Couldn't make the video: "+e.message,5000)}
  makingVideo=false;
}
