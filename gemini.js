// 구글 실시간 통역 연결. 연결 하나가 목표 언어 하나를 맡습니다.
const URL_='wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=';
const MODEL='models/gemini-4-live-translate';
const RENEW=8.5*60*1000; // 구글은 연결을 약 10분마다 끊으므로 그 전에 새로 잇습니다.

export class Link{
  constructor({key,target,glossary,on}){Object.assign(this,{key,target,glossary,on});this.ws=null;this.next=null;this.fails=0;this.closed=false}
  start(){return new Promise((ok,no)=>{this.first={ok,no};this.open()})}
  open(){
    if(this.closed||this.next)return;
    const ws=this.next=new WebSocket(URL_+encodeURIComponent(this.key));
    ws.binaryType='arraybuffer';
    const limit=setTimeout(()=>ws.close(),12000);
    ws.onopen=()=>{
      const setup={model:MODEL,generationConfig:{responseModalities:['AUDIO'],translationConfig:{targetLanguageCode:this.target,echoTargetLanguage:false}},inputAudioTranscription:{},outputAudioTranscription:{}};
      if(this.glossary)setup.systemInstruction={parts:[{text:'Use these exact term translations when they apply:\n'+this.glossary}]};
      ws.send(JSON.stringify({setup}));
    };
    ws.onmessage=e=>{
      let m;try{m=JSON.parse(typeof e.data==='string'?e.data:new TextDecoder().decode(e.data))}catch{return}
      if(m.setupComplete){
        clearTimeout(limit);
        const old=this.ws;this.ws=ws;this.next=null;this.fails=0;
        if(old)setTimeout(()=>old.close(1000),4000); // 남은 번역을 마저 받고 닫습니다.
        clearTimeout(this.renew);this.renew=setTimeout(()=>this.open(),RENEW);
        this.first?.ok();this.first=null;this.on.state('on');
      }
      if(m.goAway)this.open();
      const c=m.serverContent;if(!c||this.closed)return;
      if(c.inputTranscription?.text&&ws===this.ws)this.on.src(c.inputTranscription.text);
      if(c.outputTranscription?.text)this.on.tgt(c.outputTranscription.text);
      for(const p of c.modelTurn?.parts||[])if(p.inlineData?.data)this.on.audio(p.inlineData.data);
      if(c.turnComplete||c.generationComplete)this.on.end();
    };
    ws.onclose=e=>{
      clearTimeout(limit);
      if(this.closed)return;
      if(ws!==this.ws&&ws!==this.next)return; // 교체된 옛 연결
      if(ws===this.next)this.next=null;else this.ws=null;
      const why=reason(e);
      if(this.first){
        if(this.glossary&&e.code===1007&&!/key/i.test(e.reason)){this.glossary='';this.on.state('noGloss');this.open();return}
        this.first.no(new Error(why.text));this.first=null;this.closed=true;return;
      }
      if(this.ws)return; // 갱신만 실패. 지금 연결은 살아 있음
      if(why.stop||++this.fails>5){this.on.state('dead',why.text);return}
      this.on.state('retry');setTimeout(()=>this.open(),Math.min(8000,500*2**this.fails));
    };
  }
  send(b64){if(this.ws?.readyState===1)this.ws.send('{"realtimeInput":{"audio":{"mimeType":"audio/pcm;rate=16000","data":"'+b64+'"}}}')}
  stop(){this.closed=true;clearTimeout(this.renew);for(const w of[this.ws,this.next])try{w?.close(1000)}catch{}}
}
function reason(e){
  const r=e.reason||'';
  if(/api.?key|unauthenticated|permission/i.test(r))return{stop:true,text:'API 키를 확인해 주세요'};
  if(/credit|billing|prepay/i.test(r))return{stop:true,text:'구글 결제 크레딧이 바닥났습니다. 결제를 연결하지 않은 새 프로젝트의 키를 쓰거나 크레딧을 충전해 주세요'};
  if(/quota|exhaust|rate|limit/i.test(r)||e.code===1013)return{stop:true,text:'구글 무료 사용량 한도에 걸렸습니다. 나중에 다시 시도해 주세요'};
  if(/not found|not supported/i.test(r))return{stop:true,text:'구글이 이 통역 모델을 지원하지 않습니다'};
  return{stop:false,text:r?'구글 연결 실패: '+r.slice(0,120):'구글에 연결하지 못했습니다. 인터넷과 API 키를 확인해 주세요'};
}
