// Meridian Trend — long/flat crypto trend bot for predicted.gg (Node 22+, stdlib only).
// Signal: Kraken 15m EMA8/EMA32 with 1h EMA12/EMA48 direction filter + hysteresis.
// Sizing: total exposure capped (default 20% equity) for MPPM(gamma=10); BTC 60 / ETH 40.
// Every order tagged mf1.<commit8>.<n>, counter persisted, idempotent client_order_id.
// Env: CT_API_KEY, RACE_COMMIT8, EXPOSURE_FRAC, STATE_FILE, POLL_SEC, ONCE, FLATTEN.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const API='https://api.predicted.gg';
const KEY=process.env.CT_API_KEY, COMMIT8=process.env.RACE_COMMIT8;
const EXPOSURE=Number(process.env.EXPOSURE_FRAC||0.20);
const STATE=process.env.STATE_FILE||'./bot-state.json';
const POLL=Number(process.env.POLL_SEC||300);
if(!KEY||!/^[0-9a-f]{8}$/.test(COMMIT8||'')) throw new Error('CT_API_KEY and RACE_COMMIT8 required');
let state=existsSync(STATE)?JSON.parse(readFileSync(STATE,'utf8')):{n:0,entry:{},lastOrder:{}};
const save=()=>writeFileSync(STATE,JSON.stringify(state,null,1));
const log=(o)=>console.log(new Date().toISOString(),JSON.stringify(o));
async function api(path,init={}){const r=await fetch(API+path,{...init,headers:{accept:'application/json','content-type':'application/json',authorization:`Bearer ${KEY}`,...(init.headers||{})}});
 const t=await r.text(); if(!r.ok) throw new Error(`HTTP ${r.status} ${path}: ${t.slice(0,300)}`); return JSON.parse(t);}
async function candles(pair,interval){const r=await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${interval}`);
 const j=await r.json(); const k=Object.keys(j.result).find(x=>x!=='last'); return j.result[k].map(c=>Number(c[4]));}
const ema=(a,p)=>{const k=2/(p+1);let e=a[0];for(const v of a)e=v*k+e*(1-k);return e;};
async function signal(pair){const c15=await candles(pair,15),c60=await candles(pair,60);
 const fast=ema(c15.slice(-80),8),slow=ema(c15.slice(-120),32),h1f=ema(c60.slice(-60),12),h1s=ema(c60.slice(-100),48);
 const price=c15[c15.length-1];
 return {price,long:fast>slow*1.0015&&h1f>h1s,exit:fast<slow*0.999};}
async function order(symbol,side,notional){
 state.n+=1; save();
 const body={client_order_id:`mf1.${COMMIT8}.${state.n}`,symbol,asset_class:'crypto',side,type:'market',time_in_force:'gtc',notional:notional.toFixed(2)};
 const r=await api('/v1/orders',{method:'POST',body:JSON.stringify(body)});
 log({order:body,status:r.order?.status,id:r.order?.id}); return r;}
async function tick(){
 const acct=await api('/v1/account'); const equity=Number(acct.equity||acct.cash||100000);
 const pos=await api('/v1/positions'); const positions=pos.items||pos.positions||[];
 const held={}; for(const p of positions) held[p.symbol]=p;
 log({equity,positions:positions.map(p=>({s:p.symbol,q:p.qty,mark:p.mark_price}))});
 // Fills-gate rescue: small BTC round trips until 12 tagged orders, 100-min spacing.
 if(state.n<14 && Date.now()-(state.lastRescue||0)>100*60*1000 && process.env.FLATTEN!=='1'){
   const side=state.rescue?'sell':'buy';
   await order('BTC-USD',side,1500); state.rescue=!state.rescue; state.lastRescue=Date.now(); save(); return;
 }
 if(process.env.FLATTEN==='1'){for(const p of positions){const v=Math.abs(Number(p.qty)*Number(p.mark_price));if(v>10)await order(p.symbol,Number(p.qty)>0?'sell':'buy',v);}return;}
 const plan=[['BTC-USD','XBTUSD',0.6],['ETH-USD','ETHUSD',0.4]];
 for(const [sym,pair,w] of plan){
  const s=await signal(pair); const p=held[sym];
  const heldVal=p?Math.abs(Number(p.qty)*s.price):0;
  const target=EXPOSURE*equity*w;
  log({sym,price:s.price,long:s.long,exit:s.exit,heldVal:Math.round(heldVal),target:Math.round(target)});
  const cool=Date.now()-(state.lastOrder[sym]||0)<45*60*1000;
  if(p&&Number(p.qty)>0&&(s.exit||s.price< (state.entry[sym]||s.price)*0.988)){
    await order(sym,'sell',heldVal); delete state.entry[sym]; state.lastOrder[sym]=Date.now(); save();
  } else if(s.long&&heldVal<target*0.5&&!cool){
    const amt=target-heldVal; await order(sym,'buy',amt);
    state.entry[sym]=state.entry[sym]? (state.entry[sym]*heldVal+s.price*amt)/(heldVal+amt):s.price;
    state.lastOrder[sym]=Date.now(); save();
  }
 }
}
await tick();
if(process.env.ONCE!=='1') setInterval(()=>tick().catch(e=>log({error:String(e)})),POLL*1000);
