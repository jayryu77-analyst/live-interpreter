// 마이크 소리를 16kHz 16비트로 바꿔 40ms씩 내보냅니다.
class Mic extends AudioWorkletProcessor{
  constructor(){super();this.b=new Int16Array(640);this.n=0}
  process([input]){
    const c=input[0];
    if(c)for(const v of c){
      const x=Math.max(-1,Math.min(1,v));
      this.b[this.n++]=x<0?x*32768:x*32767;
      if(this.n===640){this.port.postMessage(this.b.buffer,[this.b.buffer]);this.b=new Int16Array(640);this.n=0}
    }
    return true;
  }
}
registerProcessor('mic',Mic);
