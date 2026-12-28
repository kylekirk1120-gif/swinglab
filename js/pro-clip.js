/* ---------- built-in pro ----------
   A tour pro's slow-motion clip that its owner released for anyone to use (CC0). It is fetched only when you tap the button, then kept on this device. */
const PRO_CLIP={
  url:'https://upload.wikimedia.org/wikipedia/commons/9/9e/Suvichaya_Vinijchaitham_Golf_Swing_Slow_Mo_2026.webm',size:'18 MB',
  credit:'Suvichaya Vinijchaitham. Clip by Hut2026 on Wikimedia Commons, released as CC0 (free to use).',
  swings:[
    {title:'Pro · iron, down the line',club:'7 Iron',clip:{start:0.3,end:16.9},impact:9.3},
    {title:'Pro · iron, face on',club:'7 Iron',clip:{start:17.6,end:34.7},impact:26.6},
    {title:'Pro · driver, down the line',club:'Driver',clip:{start:36.1,end:51.4},impact:44.9},
    {title:'Pro · driver, face on',club:'Driver',clip:{start:53.2,end:67.8},impact:61.4}]
};
async function addBuiltInPro(){
  if(state.recs.some(r=>r.builtIn)){toast('The built-in pro is already in your library. Its breakdown may still be running.');return}
  toast(`Getting the pro swings (${PRO_CLIP.size})…`,120000);
  let blob;
  try{const res=await fetch(PRO_CLIP.url);if(!res.ok)throw new Error('the site answered '+res.status);blob=await res.blob()}
  catch(e){toast(`Couldn't get the pro clip (${e.message}). Check your internet connection, or import your own pro clip.`,7000);return}
  const sessionId=uid(),created=Date.now(),recs=[];
  try{await DB.put({id:sessionId,blob,created},'sessions')}catch(e){toast('Save failed: '+e.message);return}
  sessions.set(sessionId,{id:sessionId,blob,created});
  for(const [k,s] of PRO_CLIP.swings.entries()){
    const p=await probeVideo(blob,s.impact);
    if(!p.duration){await DB.del(sessionId,'sessions');sessions.delete(sessionId);toast("This phone or browser can't play the pro clip's format. You can still import your own pro clip.",7000);return}
    const rec={id:uid(),title:s.title,club:s.club,view:'',notes:'',created:created-k,sessionId,clip:{...s.clip},clip0:{...s.clip},thumb:p.thumb,duration:s.clip.end-s.clip.start,
      fps:0,flip:false,drawings:[],isModel:true,builtIn:true,credit:PRO_CLIP.credit,pending:true};
    await DB.put(rec);state.recs.push(rec);recs.push(rec);
  }
  renderLibrary();refreshPicks();queue.add(recs);
  toast('Pro swings added. They are being broken down in the background (see the Library).',6000);
}
