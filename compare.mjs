// Offline-only, uses the public SDK without modifying its source.
import { readFileSync, writeFileSync } from 'node:fs';
import { runMatch, makeHouseBot, verifyReplay, RULES_S3, rulesHash, urbanFamilyFor } from './vendor-current/arena-sim.mjs';

const opts = Object.fromEntries(process.argv.slice(2).map(x => x.split('=')));
const files = (opts.controllers || 'controller-baseline.js,controller.js').split(',');
const seedCount = Number(opts.seeds || 20);
const seedStart = Number(opts.start || 1);
const opponents = (opts.opponents || 'brawler,holder,random,hunter').split(',');
const starterSource = opponents.includes('official-starter') ? readFileSync(new URL('./vendor-current/house-starter.js', import.meta.url), 'utf8') : null;
const live = JSON.parse(readFileSync(new URL('./vendor-current/rules-live.json', import.meta.url), 'utf8'));
const rules = opts.rules === 'sdk' ? RULES_S3 : live.rules;
// Official docs say s3.0.1 changes only family weights. The SDK omits this
// version's terrain revision entry, so pass its documented s3 height clamp
// explicitly through the SDK's public terrain option, equally for both bots.
const terrain = opts.rules === 'sdk' ? undefined : { heightClamp: true };
const stats = [];
const quantile = (a, p) => [...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)] || 0;
for (const file of files) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const all = {file, games:0,wins:0,losses:0,draws:0,errors:0,aborted:0,
    verified:0,verificationFailed:0,refused:0,refusalReasons:{},
    dealt:0,taken:0,perOpponent:{},perFamily:{},gamesDetail:[]};
  const helloTimes=[], tickTimes=[];
  function fresh() {
    delete globalThis.controller;
    new Function(source)();
    const bot = globalThis.controller;
    if (!bot || typeof bot.tick !== 'function') throw new Error('missing controller');
    return {
      draft:h=>bot.draft?.(h),
      hello:h=>{const t=performance.now();try{bot.hello(h);}finally{helloTimes.push(performance.now()-t);}},
      tick:o=>{const t=performance.now();try{return bot.tick(o);}catch(e){all.errors++;return {units:[]};}finally{tickTimes.push(performance.now()-t);}}
    };
  }
  const started=performance.now();
  for(const opponent of opponents) {
    const per=all.perOpponent[opponent]={wins:0,losses:0,draws:0};
    for(let s=seedStart;s<seedStart+seedCount;s++) {
      const seed=(s*2654435761)>>>0;
      for(const side of [0,1]) {
        const me=fresh();
        let house;
        if(opponent==='official-starter') {
          delete globalThis.controller;
          new Function(starterSource)();
          house=globalThis.controller;
        } else house=makeHouseBot({style:opponent,seed:7});
        const family=urbanFamilyFor(seed,rules.urban.families);
        const detail={opponent,seedIndex:s,seed,side,family,refused:0};
        let r;
        try {
          r=runMatch(seed,side===0?me:house,side===0?house:me,{
            rules,terrain,
            onTick:(state,events)=>{
              const sideOf=id=>state.units.find(u=>u.id===id)?.side;
              for(const e of events) {
                if(e.kind==='refused' && e.side===side){all.refused++;detail.refused++;all.refusalReasons[e.reason]=(all.refusalReasons[e.reason]||0)+1;}
                if(e.kind==='hit'||e.kind==='splash'){
                  for(const v of e.kind==='hit'?[{unit:e.unit,damage:e.damage}]:e.victims){
                    const vside=sideOf(v.unit);
                    if(vside===side)all.taken+=v.damage;else if(vside!==undefined)all.dealt+=v.damage;
                  }
                }
              }
            }
          });
        }catch(e){all.aborted++;detail.error=String(e);all.gamesDetail.push(detail);continue;}
        all.games++;
        const outcome=r.final.winner===side?'wins':r.final.winner===1-side?'losses':'draws';
        all[outcome]++;per[outcome]++;
        const fam=all.perFamily[family] ||= {wins:0,losses:0,draws:0};
        fam[outcome]++;
        Object.assign(detail,{outcome,ticks:r.final.tick,reason:r.final.reason,score:r.final.score});
        const check=verifyReplay(r.replay,{rules,terrain});
        if(check.ok)all.verified++;else {all.verificationFailed++;detail.verification=check.reason;}
        all.gamesDetail.push(detail);
      }
    }
    console.log(JSON.stringify({file,opponent,...per,games:all.games,errors:all.errors}));
  }
  all.elapsedMs=performance.now()-started;
  all.winRate=all.wins/all.games;
  all.refusedPerGame=all.refused/all.games;
  all.profile={helloCalls:helloTimes.length,helloMaxMs:quantile(helloTimes,1),tickCalls:tickTimes.length,tickP99Ms:quantile(tickTimes,.99),tickMaxMs:quantile(tickTimes,1),ticksOver08Ms:tickTimes.filter(t=>t>.8).length};
  stats.push(all);
  console.log(JSON.stringify({file,games:all.games,wins:all.wins,losses:all.losses,draws:all.draws,verified:all.verified,refusedPerGame:all.refusedPerGame,profile:all.profile,elapsedMs:all.elapsedMs}));
}
const report={offlineOnly:true,rulesVersion:rules.version,rulesHash:rulesHash(rules),liveHash:live.rules_hash,
  sdkVersion:RULES_S3.version,terrainCompatibilityOverride:terrain||null,seedStart,seedCount,
  opponents,sides:[0,1],houseSeed:7,stats};
const output=opts.output||'comparison.json';
writeFileSync(new URL(output,import.meta.url),JSON.stringify(report,null,2));
console.log(`Saved ${output}`);
