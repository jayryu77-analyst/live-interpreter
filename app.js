import {Link} from './gemini.js';
const $=i=>document.getElementById(i);
const LANGS={en:'영어',ja:'일본어','zh-Hans':'중국어',es:'스페인어',fr:'프랑스어',de:'독일어',vi:'베트남어',th:'태국어',id:'인도네시아어'};
const HELLO={en:'Please speak. I will translate.',ja:'どうぞお話しください。通訳します。','zh-Hans':'请讲，我来翻译。',es:'Hable, por favor. Yo traduzco.',fr:'Parlez, je vous traduis.',de:'Bitte sprechen Sie. Ich übersetze.',vi:'Mời bạn nói, tôi sẽ dịch.',th:'เชิญพูดได้เลย ฉันจะแปลให้',id:'Silakan bicara, saya akan menerjemahkan.'};
const store={get(k,d=''){try{return localStorage.getItem('rt.'+k)??d}catch{return d}},set(k,v){try{localStorage.setItem('rt.'+k,v);return true}catch{return false}},del(k){try{localStorage.removeItem('rt.'+k)}catch{}}};

let mode=store.get('mode','listen'),on=false,starting=false,links=[],stream=null,inCtx=null,outCtx=null,gain=null,playUntil=0,lock=null;
let sound=store.get('sound','1')==='1';
let rec=fresh();
function fresh(){return{id:'r'+Date.now(),at:Date.now(),lines:[]}}
const stat=t=>{$('stat').textContent=t};

/* ---------- 화면 ---------- */
for(const k in LANGS)$('lang').add(new Option(LANGS[k],k));
$('lang').value=LANGS[store.get('lang','en')]?store.get('lang','en'):'en';
$('key').value=store.get('key');$('gloss').value=store.get('gloss');
$('phones').checked=store.get('phones','0')==='1';$('faceOn').checked=store.get('face','1')==='1';
function draw(){
  const talk=mode==='talk';
  $('mListen').setAttribute('aria-pressed',!talk);$('mTalk').setAttribute('aria-pressed',talk);
  $('lang').hidden=!talk;$('lang').disabled=on||starting;$('bDim').hidden=talk||!on;
  $('face').hidden=!(talk&&$('faceOn').checked&&(on||rec.lines.length));
  if(!rec.lines.length)$('faceText').textContent=HELLO[$('lang').value];
  $('bSound').textContent=sound?'소리 켜짐':'소리 꺼짐';$('bSound').setAttribute('aria-pressed',sound);
  $('go').textContent=starting?'연결하는 중':on?'통역 멈추기':'통역 시작';$('go').classList.toggle('on',on);
  $('empty').hidden=!!rec.lines.length;
  $('eTitle').textContent=talk?'번갈아 말하면 양쪽으로 통역합니다':'강연을 한국어로 들으세요';
  $('eText').textContent=!store.get('key')?'처음 한 번만 설정에서 구글 API 키를 넣어 주세요.':talk?'한국어로 말하면 '+LANGS[$('lang').value]+'로, '+LANGS[$('lang').value]+'로 말하면 한국어로 바꿉니다. 버튼을 다시 누를 필요가 없습니다.':'언어는 자동으로 알아냅니다. 이어폰을 꽂으면 번역을 소리로 들을 수 있습니다.';
}
const nearEnd=()=>{const m=$('main');return m.scrollHeight-m.scrollTop-m.clientHeight<180};
const toEnd=()=>{const m=$('main');m.scrollTop=m.scrollHeight};
function rowEl(l){const r=document.createElement('div');r.className='row '+l.dir;const s=document.createElement('div'),t=document.createElement('div');s.className='s';t.className='t';r.append(s,t);$('rows').append(r);l.el=r;paint(l)}
function paint(l){l.el.children[0].textContent=l.src.trim();l.el.children[1].textContent=l.tgt.trim();}
function redraw(){$('rows').replaceChildren();rec.lines.forEach(rowEl);draw();toEnd()}

/* ---------- 자막 묶기 ---------- */
// 번역 글자가 오기 시작하면 줄을 만들고, 문장이 끝나거나 잠시 멈추면 줄을 닫습니다.
const SENT=/[^.!?。！？]*[.!?。！？]+["'”’)\s]*/g;
// 대화 모드에서는 두 연결이 같은 소리를 듣습니다. 상대 언어로 된 앞부분을 덜어 냅니다.
function own(t,dir){
  if(dir==='in')return t.replace(/^[^]*[가-힣][.!?\s]*/,'');
  const p=t.match(/[^.!?。！？]+[.!?。！？]*\s*/g)||[];while(p.length&&!/[가-힣]/.test(p[0]))p.shift();return p.join('');
}
class Track{
  constructor(dir){this.dir=dir;this.src='';this.line=null;this.timer=0}
  addSrc(t){if(this.line){this.line.src+=t;paint(this.line)}else{this.src+=t;if(this.src.length>600)this.src=this.src.slice(-400)}live(this)}
  addTgt(t){
    const e=nearEnd();
    if(!this.line){if(!t.trim())return;this.line={dir:this.dir,at:Date.now(),src:mode==='talk'?own(this.src,this.dir):this.src,tgt:''};this.src='';live(this);rec.lines.push(this.line);rowEl(this.line);draw()}
    this.line.tgt+=t;paint(this.line);face(this.line);if(e)toEnd();
    clearTimeout(this.timer);
    if(this.line.tgt.length>70&&/[.!?。！？]["'”’)]*\s*$/.test(this.line.tgt))this.close(true);
    else this.timer=setTimeout(()=>this.close(false),3500);
  }
  close(split){
    clearTimeout(this.timer);const l=this.line;if(!l){if(!split)this.src='';return}
    if(split){ // 원문이 번역보다 앞서 가므로, 번역한 문장 수만큼만 이 줄에 남깁니다.
      const n=(l.tgt.match(SENT)||[]).length,parts=l.src.match(SENT)||[];
      if(parts.length){const keep=parts.slice(0,n).join('');this.src=l.src.slice(keep.length);l.src=keep}
    }
    paint(l);this.line=null;live(this);save();
  }
}
// 번역이 오기 전에도 알아들은 말을 바로 보여 줍니다.
let liveFrom=null;
function live(tr){
  const t=(tr.line?'':mode==='talk'?own(tr.src,tr.dir):tr.src).trim();
  if(!t&&liveFrom&&liveFrom!==tr)return;
  liveFrom=t?tr:null;const e=nearEnd();$('live').textContent=t.slice(-240);if(t)$('empty').hidden=true;if(e)toEnd();
  if(mode==='talk'&&t&&tr.dir==='in')$('faceText').textContent=t.slice(-160);
}
function face(l){if(mode==='talk')$('faceText').textContent=(l.dir==='out'?l.tgt:l.src).trim().slice(-160)}

/* ---------- 소리 ---------- */
const b64=buf=>{const u=new Uint8Array(buf);let s='';for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s)};
const SILENCE=b64(new ArrayBuffer(1280));
function play(data){
  if(!sound||!outCtx)return;
  const bin=atob(data),n=bin.length>>1;if(!n)return;
  const buf=outCtx.createBuffer(1,n,24000),ch=buf.getChannelData(0);
  for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|bin.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;ch[i]=v/32768}
  const s=outCtx.createBufferSource();s.buffer=buf;s.connect(gain);
  const now=outCtx.currentTime;if(playUntil<now)playUntil=now+.08;
  const rate=playUntil-now>4?1.15:1;s.playbackRate.value=rate; // 밀리면 조금 빨리 읽어 따라잡습니다.
  s.start(playUntil);playUntil+=buf.duration/rate;
}
// 강연은 한국어로만 옮기므로 스피커 소리가 다시 번역되지 않습니다. 마이크를 막는 건 대화 모드뿐입니다.
const speaking=()=>outCtx&&sound&&mode==='talk'&&!$('phones').checked&&playUntil+.2>outCtx.currentTime;

async function openMic(){
  const id=$('micSel').value,talk=mode==='talk';
  return navigator.mediaDevices.getUserMedia({audio:{...(id?{deviceId:{exact:id}}:{}),channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
}
async function listMics(){
  try{
    const keep=$('micSel').value||store.get('mic'),d=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='audioinput'&&x.deviceId&&x.deviceId!=='default');
    $('micSel').replaceChildren(new Option('자동 선택',''),...d.map((x,i)=>new Option(x.label||'마이크 '+(i+1),x.deviceId)));
    if(d.some(x=>x.deviceId===keep))$('micSel').value=keep;
  }catch{}
}
async function wake(){try{lock=await navigator.wakeLock?.request('screen')}catch{}}

/* ---------- 시작과 멈춤 ---------- */
async function start(){
  if(starting||on)return;
  const key=store.get('key');if(!key){$('dSet').showModal();$('key').focus();return}
  starting=true;stat('');draw();
  try{
    outCtx=new AudioContext();gain=outCtx.createGain();gain.connect(outCtx.destination);outCtx.resume();playUntil=0;
    try{stream=await openMic()}catch(x){
      if(x.name==='OverconstrainedError'){$('micSel').value='';store.set('mic','');stream=await openMic()}
      else throw new Error(x.name==='NotAllowedError'?'마이크를 허용해 주세요':'마이크를 열지 못했습니다');
    }
    listMics();
    const jobs=mode==='talk'?[['ko','in'],[$('lang').value,'out']]:[['ko','in']];
    links=jobs.map(([target,dir])=>{
      const tr=new Track(dir);
      const k=new Link({key,target,glossary:$('gloss').value.trim().slice(0,3000),on:{
        src:t=>tr.addSrc(t),tgt:t=>tr.addTgt(t),audio:play,end:()=>tr.close(false),
        state:(s,m)=>{if(s==='on'&&on)stat('듣는 중');if(s==='retry')stat('다시 연결하는 중');if(s==='noGloss')alertOnce();if(s==='dead')stop(m)}}});
      k.track=tr;return k;
    });
    await Promise.all(links.map(k=>k.start()));
    inCtx=new AudioContext({sampleRate:16000});
    await inCtx.audioWorklet.addModule('mic-worklet.js');
    const node=new AudioWorkletNode(inCtx,'mic',{numberOfOutputs:0});
    inCtx.createMediaStreamSource(stream).connect(node);
    let was=false;
    node.port.onmessage=e=>{
      if(!on)return;const s=speaking();if(s!==was){was=s;stat(s?'번역을 읽는 중':'듣는 중')}
      const d=s?SILENCE:b64(e.data);for(const k of links)k.send(d);
    };
    stream.getAudioTracks()[0].onended=()=>stop('마이크 연결이 끊겼습니다');
    on=true;starting=false;stat('듣는 중');wake();draw();
  }catch(x){starting=false;await stop(x.message||'시작하지 못했습니다')}
}
let noted=false;function alertOnce(){if(!noted){noted=true;setTimeout(()=>stat('용어집 없이 통역합니다'),300)}}
async function stop(msg){
  on=false;starting=false;
  for(const k of links){k.stop();k.track.close(false)}links=[];
  stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});stream=null;
  for(const c of[inCtx,outCtx])try{await c?.close()}catch{}
  inCtx=outCtx=null;try{await lock?.release()}catch{}lock=null;
  $('dim').hidden=true;$('live').textContent='';save();draw();stat(typeof msg==='string'?msg:'멈췄습니다');
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&on){wake();outCtx?.resume();inCtx?.resume()}});

/* ---------- 기록 (이 폰에만) ---------- */
const ids=()=>{try{return JSON.parse(store.get('ids','[]'))}catch{return[]}};
function save(){
  if(!rec.lines.length)return;
  const ok=store.set(rec.id,JSON.stringify({id:rec.id,at:rec.at,lines:rec.lines.map(({el,...l})=>l)}));
  const a=ids();if(!a.includes(rec.id)){a.unshift(rec.id);store.set('ids',JSON.stringify(a))}
  if(!ok)stat('저장 공간이 부족합니다. 옛 기록을 지워 주세요');
}
const when=t=>new Date(t).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'});
const text=r=>'통역 기록 '+when(r.at)+'\n\n'+r.lines.map(l=>l.src.trim()+'\n→ '+l.tgt.trim()).join('\n\n');
function list(){
  $('items').replaceChildren();
  const rs=ids().map(i=>{try{return JSON.parse(store.get(i,'null'))}catch{return null}}).filter(Boolean);
  $('lst').textContent=rs.length?'기록은 이 폰에만 저장됩니다.':'아직 기록이 없습니다.';
  for(const r of rs){
    const d=document.createElement('div');d.className='it';
    const b=document.createElement('b'),s=document.createElement('small'),a=document.createElement('div');
    b.textContent=r.lines[0].tgt.trim().slice(0,50);s.textContent=when(r.at)+' · '+r.lines.length+'줄';
    const mk=(t,f,c)=>{const x=document.createElement('button');x.textContent=t;x.onclick=()=>f(x);if(c)x.className=c;a.append(x)};
    mk('열기',()=>{if(on){stat('통역을 멈춘 뒤 열어 주세요');$('dList').close();return}rec=r;redraw();$('dList').close()});
    mk('공유',async x=>{try{if(navigator.share)await navigator.share({text:text(r)});else{await navigator.clipboard.writeText(text(r));x.textContent='복사했습니다'}}catch(e){if(e.name!=='AbortError')x.textContent='공유 실패'}});
    mk('삭제',x=>{if(x.textContent==='삭제'){x.textContent='정말 삭제';return}store.del(r.id);store.set('ids',JSON.stringify(ids().filter(i=>i!==r.id)));if(rec.id===r.id&&!on){rec=fresh();redraw()}list()},'d');
    d.append(b,s,a);$('items').append(d);
  }
}

/* ---------- 버튼 ---------- */
const setMode=async m=>{if(mode===m||starting)return;if(on)await stop();mode=m;store.set('mode',m);draw()};
$('mListen').onclick=()=>setMode('listen');$('mTalk').onclick=()=>setMode('talk');
$('lang').onchange=()=>{store.set('lang',$('lang').value);draw()};
$('go').onclick=()=>on?stop():start();
$('bSound').onclick=()=>{sound=!sound;store.set('sound',sound?'1':'0');if(gain)gain.gain.value=sound?1:0;draw()};
$('bDim').onclick=()=>{$('dim').hidden=false};$('dim').onclick=()=>{$('dim').hidden=true};
$('bSet').onclick=()=>{$('dSet').showModal();listMics()};
$('bList').onclick=()=>{save();$('dList').showModal();list()};
$('bNew').onclick=async()=>{if(on)await stop();save();rec=fresh();redraw();$('dList').close()};
document.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('dSet').addEventListener('close',()=>{store.set('key',$('key').value.trim());store.set('gloss',$('gloss').value);store.set('mic',$('micSel').value);store.set('phones',$('phones').checked?'1':'0');store.set('face',$('faceOn').checked?'1':'0');draw()});
addEventListener('pagehide',save);
draw();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
