// One-unit rescue. Use a trusted list of seats not yet asked AFTER the actor.
// No read access to other players, their cards or canSave(). Values are heuristic.
function laterDistribution(seats,need,rate) {
  let d=Array(need+1).fill(0);d[0]=1;
  for(const s of seats){
    if(!s.eligible)continue;
    const will=s.willingness??({self:1,ally:.8,enemy:0,unknown:.1})[s.relation];
    if(!will)continue;
    const q=s.rate??Math.min(1,rate+(s.relation==="self"?5/164:0));
    let own=Array(need+1).fill(0);own[Math.min(s.knownUnits??0,need)]=1;
    for(let i=0;i<s.unknownSlots;i++){
      const next=Array(need+1).fill(0);
      for(let j=0;j<=need;j++){
        next[j]+=own[j]*(1-q);next[Math.min(need,j+1)]+=own[j]*q;
      }
      own=next;
    }
    own=own.map(x=>x*will);own[0]+=1-will;
    const next=Array(need+1).fill(0);
    for(let j=0;j<=need;j++)for(let k=0;k<=need;k++)next[Math.min(j+k,need)]+=d[j]*own[k];
    d=next;
  }
  return d;
}
function decideRescue(x){
  const fallback=reason=>({action:"fallback",reason});
  const prob=v=>Number.isFinite(v)&&v>=0&&v<=1;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const relation=r=>["self","ally","enemy","unknown"].includes(r);
  if(!x||x.rulesKnown!==true||x.orderKnown!==true)return fallback("rules-or-order");
  if(!Number.isSafeInteger(x.targetHp)||x.targetHp>0||x.targetHp< -7||
    !Number.isFinite(x.actorHp)||!count(x.ownPeaches)||!x.ownPeaches||!relation(x.relationship)||
    !Array.isArray(x.later)||x.later.length>15)return fallback("context");
  const rate=x.peachRate??12/164;
  if(!prob(rate)||!prob(x.selfRisk??0)||!prob(x.allyProbability??0))return fallback("prior");
  const ids=new Set();
  for(const s of x.later){
    if(!s||typeof s.id!=="string"||!s.id||ids.has(s.id)||s.id===x.actorId||typeof s.eligible!=="boolean"||
       !relation(s.relation)||!count(s.unknownSlots)||s.unknownSlots>60||!count(s.knownUnits??0)||
       !prob(s.willingness??0)||!prob(s.rate??0))return fallback("later-seat");
    ids.add(s.id);
  }
  const need=1-x.targetHp;
  if(x.relationship==="self")return {action:"save",reason:"self",planned:Math.min(need,x.ownPeaches)};
  if(x.relationship==="enemy")return {action:"decline",reason:"enemy",planned:0};
  // No permission to substitute hidden identity when public evidence is absent.
  if(x.relationship==="unknown"&&x.allyProbability==null)return fallback("uncertain-relationship");
  const value=x.relationship==="ally"?1:Math.max(0,2*x.allyProbability-1);
  const dist=laterDistribution(x.later,need,rate);
  const tail=n=>n<=0?1:Math.max(0,Math.min(1,dist.slice(n).reduce((a,b)=>a+b,0)));
  const base=tail(need),risk=x.selfRisk??(x.actorHp<=1 ? .55:x.actorHp<=2 ? .22:.08);
  let best=0,score=0,cost=0;
  for(let k=1;k<=Math.min(need,x.ownPeaches);k++){
    cost+=.12;
    if(k===x.ownPeaches)cost+=.18+.65*risk+(x.actorHp<=1 ? .08:0);
    const gain=value*(tail(need-k)-base)-cost;
    if(gain>score+.025){score=gain;best=k;}
  }
  // Issue only ONE legal response and recompute at the next request.
  return {action:best?"save":"decline",reason:best?"marginal-rescue":"reserve",
    planned:best,need,pWithout:base,pWith:tail(need-best),score};
}
export { decideRescue, laterDistribution };
