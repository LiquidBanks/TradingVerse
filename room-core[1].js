/* TradingVerse Realtime — platform-agnostic room logic.
   Runs under plain Node (server-node.js) or PartyKit (party/index.js).
   The room owns: world clock, the market tape, earnings, roster, firms, chat, leaderboard. */

const DAY_START=8.5*60, MKT_OPEN=9.5*60, MKT_CLOSE=16*60, DAY_END=24*60;
const MIN_MKT=1.5, MIN_OFF=6.0, DAYS_PER_Q=5;

const STOCK_DEFS=[
  ['NVDA','Nvidia','Semis','Mega',185.4,0.74,1.25,0.0042,1],
  ['MSFT','Microsoft','Mega Tech','Mega',512.2,0.78,0.95,0.0030,2],
  ['AAPL','Apple','Mega Tech','Mega',243.1,0.62,0.9,0.0030,3],
  ['AMZN','Amazon','Mega Tech','Mega',228.6,0.66,1.05,0.0035,4],
  ['META','Meta Platforms','Mega Tech','Mega',680.3,0.64,1.1,0.0038,5],
  ['TSLA','Tesla','Mega Tech','Mega',329.8,0.48,1.45,0.0062,1],
  ['AVGO','Broadcom','Semis','Mega',342.5,0.7,1.15,0.0040,2],
  ['AMD','AMD','Semis','Large',162.7,0.55,1.3,0.0052,3],
  ['MRVL','Marvell','Semis','Large',96.4,0.6,1.25,0.0050,4],
  ['PLTR','Palantir','AI Cloud','Large',138.2,0.52,1.5,0.0065,5],
  ['VRT','Vertiv','Power & Cooling','Large',118.9,0.66,1.3,0.0052,1],
  ['CRWV','CoreWeave','AI Cloud','Mid',118.6,0.56,1.7,0.0085,2],
  ['NBIS','Nebius','AI Cloud','Mid',92.8,0.62,1.65,0.0082,3],
  ['IREN','IREN Ltd','AI Cloud','Mid',46.2,0.74,1.8,0.0095,4],
  ['OKLO','Oklo','Power & Cooling','Mid',61.4,0.5,1.75,0.0090,5],
  ['IONQ','IonQ','Quantum','Mid',38.7,0.42,1.85,0.0105,1],
  ['APLD','Applied Digital','AI Cloud','Small',14.8,0.46,1.9,0.0125,2],
  ['WULF','TeraWulf','AI Cloud','Small',9.6,0.44,1.95,0.0135,3],
];
const SECTORS=['Semis','Mega Tech','AI Cloud','Power & Cooling','Quantum'];
const CAP_JUMP={Mega:0.035,Large:0.05,Mid:0.08,Small:0.115};

function gaussOf(rnd){let u=0,v=0;while(!u)u=rnd();while(!v)v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}

class Room{
  constructor(send,bcast,now){
    this.sendTo=send;       /* (connId, str) */
    this.bcast=bcast;       /* (str) */
    this.now=now||(()=>Date.now());
    this.players={};        /* connId -> {id,name,firm,cfg,x,z,sc,yaw,sp,nw,aum,t} */
    this.firms={};          /* name -> {name,founder,t} */
    this.day=1;this.clockMin=DAY_START;this.openedToday=false;this.closedToday=false;
    this.stocks=STOCK_DEFS.map(d=>({sym:d[0],name:d[1],sector:d[2],cap:d[3],px:d[4],open:d[4],prev:d[4],q:d[5],beta:d[6],vol:d[7],eDay:d[8],shock:0}));
    this.seed=(Math.random()*1e9)|0;
    this.chatLog=[];
    this.posDirty={};
    this.snapTimer=null;this.tickTimer=null;
  }
  start(){
    const self=this;
    this.tickTimer=setInterval(()=>self.tick(),1000);
    this.snapTimer=setInterval(()=>self.snap(),120);
  }
  stop(){clearInterval(this.tickTimer);clearInterval(this.snapTimer);}
  quarter(){return Math.floor((this.day-1)/DAYS_PER_Q)+1;}
  dayOfQ(){return ((this.day-1)%DAYS_PER_Q)+1;}
  /* ---- world clock + tape ---- */
  tick(){
    const inMkt=this.clockMin>=MKT_OPEN&&this.clockMin<MKT_CLOSE;
    this.clockMin+=inMkt?MIN_MKT:MIN_OFF;
    if(!this.openedToday&&this.clockMin>=MKT_OPEN){
      this.openedToday=true;
      this.runEarnings();
      this.bcast(JSON.stringify({t:'ev',k:'open',day:this.day}));
    }
    if(!this.closedToday&&this.clockMin>=MKT_CLOSE){
      this.closedToday=true;
      this.stocks.forEach(s=>{s.prev=s.px;});
      this.bcast(JSON.stringify({t:'ev',k:'close',day:this.day}));
    }
    if(this.clockMin>=DAY_END){
      const wasQEnd=this.dayOfQ()===DAYS_PER_Q;
      this.day++;this.clockMin=DAY_START;this.openedToday=false;this.closedToday=false;
      this.stocks.forEach(s=>{s.open=s.px;});
      if(wasQEnd)this.bcast(JSON.stringify({t:'ev',k:'qEnd',q:this.quarter()-1,day:this.day}));
      this.bcast(JSON.stringify({t:'ev',k:'newDay',day:this.day,q:this.quarter()}));
    }
    if(this.clockMin>=MKT_OPEN&&this.clockMin<MKT_CLOSE)this.marketTick();
    this.bcast(JSON.stringify({t:'px',day:this.day,min:Math.round(this.clockMin),v:this.stocks.map(s=>[s.sym,+s.px.toFixed(2)])}));
  }
  marketTick(){
    const rnd=Math.random;
    const mkt=0.00012+0.003*gaussOf(rnd);
    const secF={};SECTORS.forEach(sec=>secF[sec]=0.0018*gaussOf(rnd));
    this.stocks.forEach(s=>{
      let r=(s.q-0.45)*0.00035+s.beta*mkt*0.35+secF[s.sector]*0.7+s.vol*gaussOf(rnd);
      if(Math.abs(s.shock)>0.0005){const b=s.shock*0.35;r+=b;s.shock-=b;}else s.shock=0;
      s.px=Math.max(0.25,s.px*(1+r));
    });
    if(Math.random()<0.04){
      const s=this.stocks[Math.floor(Math.random()*this.stocks.length)];
      const up=Math.random()<0.5;
      s.shock+=(up?1:-1)*(0.004+Math.random()*0.01);
      this.bcast(JSON.stringify({t:'ev',k:'news',sym:s.sym,up}));
    }
  }
  runEarnings(){
    const out=[];
    this.stocks.forEach(s=>{
      if(s.eDay!==this.dayOfQ())return;
      const surprise=(s.q-0.5)*2+gaussOf(Math.random)*0.6;
      const move=Math.max(-2.2,Math.min(2.2,surprise))*CAP_JUMP[s.cap];
      s.px=Math.max(0.25,s.px*(1+move));s.open=s.px;
      out.push([s.sym,+move.toFixed(4)]);
    });
    if(out.length)this.bcast(JSON.stringify({t:'ev',k:'earnings',v:out}));
  }
  /* ---- presence ---- */
  snap(){
    const ids=Object.keys(this.posDirty);
    if(!ids.length)return;
    const rows=ids.map(id=>{const p=this.players[id];return p?[p.id,p.sc,+p.x.toFixed(2),+p.z.toFixed(2),+p.yaw.toFixed(2),+p.sp.toFixed(1)]:null;}).filter(Boolean);
    this.posDirty={};
    if(rows.length)this.bcast(JSON.stringify({t:'snap',p:rows}));
  }
  roster(){return Object.values(this.players).map(p=>({id:p.id,n:p.name,f:p.firm,sc:p.sc,nw:p.nw,aum:p.aum,day:this.day}));}
  leaderboard(){
    const fl={};
    Object.values(this.players).forEach(p=>{
      const f=p.firm||('(solo) '+p.name);
      fl[f]=fl[f]||{firm:f,nw:0,aum:0,n:0};
      fl[f].nw+=p.nw||0;fl[f].aum+=p.aum||0;fl[f].n++;
    });
    return {firms:Object.values(fl).sort((a,b)=>b.aum-a.aum),players:Object.values(this.players).map(p=>({n:p.name,f:p.firm,nw:p.nw||0,aum:p.aum||0})).sort((a,b)=>b.nw-a.nw)};
  }
  /* ---- connection events ---- */
  onJoin(connId){
    /* wait for hello before adding to roster */
  }
  onMessage(connId,raw){
    let m;try{m=JSON.parse(raw);}catch(e){return;}
    const p=this.players[connId];
    if(m.t==='hello'){
      const name=String(m.name||'Trader').slice(0,24);
      const firm=m.firm?String(m.firm).slice(0,28):null;
      this.players[connId]={id:connId,name,firm,cfg:m.cfg||null,x:-73,z:3.5,sc:'street',yaw:Math.PI,sp:0,nw:m.nw||0,aum:m.aum||0,t:this.now()};
      if(firm&&!this.firms[firm])this.firms[firm]={name:firm,founder:name,t:this.now()};
      this.sendTo(connId,JSON.stringify({t:'init',id:connId,day:this.day,min:Math.round(this.clockMin),q:this.quarter(),
        stocks:this.stocks.map(s=>({sym:s.sym,px:+s.px.toFixed(2),open:+s.open.toFixed(2),q:s.q})),
        firms:Object.keys(this.firms),roster:this.roster(),lb:this.leaderboard(),chat:this.chatLog.slice(-8)}));
      this.bcast(JSON.stringify({t:'joined',id:connId,n:name,f:firm,cfg:m.cfg||null}));
    }
    else if(!p)return;
    else if(m.t==='pos'){
      p.x=+m.x||0;p.z=+m.z||0;p.sc=String(m.sc||'street');p.yaw=+m.yaw||0;p.sp=+m.sp||0;p.t=this.now();
      this.posDirty[connId]=1;
    }
    else if(m.t==='stat'){p.nw=Math.round(+m.nw||0);p.aum=Math.round(+m.aum||0);}
    else if(m.t==='chat'){
      const msg={from:p.name,f:p.firm,m:String(m.m||'').slice(0,140),t:this.now()};
      this.chatLog.push(msg);if(this.chatLog.length>50)this.chatLog.shift();
      this.bcast(JSON.stringify({t:'chat',from:msg.from,f:msg.f,m:msg.m}));
    }
    else if(m.t==='trade'){
      this.bcast(JSON.stringify({t:'trade',n:p.name,f:p.firm,sym:String(m.sym||'').slice(0,6),side:m.side==='buy'?'buy':'sell',qty:Math.min(9e6,Math.max(0,Math.floor(+m.qty||0)))}));
    }
    else if(m.t==='firm'){
      const firm=String(m.name||'').slice(0,28);
      if(!firm)return;
      p.firm=firm;
      if(!this.firms[firm])this.firms[firm]={name:firm,founder:p.name,t:this.now()};
      this.bcast(JSON.stringify({t:'roster',roster:this.roster(),firms:Object.keys(this.firms)}));
    }
    else if(m.t==='lb'){this.sendTo(connId,JSON.stringify({t:'lb',lb:this.leaderboard()}));}
  }
  onLeave(connId){
    const p=this.players[connId];
    if(!p)return;
    delete this.players[connId];delete this.posDirty[connId];
    this.bcast(JSON.stringify({t:'left',id:connId,n:p.name}));
  }
}
if(typeof module!=='undefined')module.exports={Room,STOCK_DEFS};
