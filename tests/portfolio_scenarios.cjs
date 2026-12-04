const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const file=process.argv[2],out=process.argv[3],js=fs.readFileSync(file,'utf8');
const sandbox={crypto:crypto.webcrypto,structuredClone,console,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},location:{protocol:'file:',origin:'null'},navigator:{},window:{},performance,TextEncoder,TextDecoder,Blob,URL,DOMException,setTimeout,clearTimeout,btoa,atob};vm.createContext(sandbox);vm.runInContext(js.slice(0,js.indexOf('// CED_RUNTIME_BOOT'))+'globalThis.qa={initial,validate,portfolioPosition,financialSnapshot,buildFinancialReport,changePortfolioEvent,savePortfolioAccount,limitInCents,budgetSnapshot,renameCategory,goalPercent};})();',sandbox);
const q=sandbox.qa,failures=[];let passed=0,seed=20261203;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;const started=performance.now();
// Oráculo independente: cada conta possui um livro de saldos BigInt atualizado a cada evento.
for(let k=0;k<10000;k++)try{
 let d=q.initial(), balances=[0n,0n,0n],cash=0n, snapshots=[], inflow=0n,outflow=0n;
 d.portfolio={version:1,accounts:balances.map((_,i)=>({id:`a${i}`,name:`Conta ${i}`,goal:'Meta',target:1+next()%10000000})),events:[]};
 for(let j=0;j<9;j++){
  const date=`2026-12-${String(j+1).padStart(2,'0')}`,a=next()%3,b=(a+1+next()%2)%3;
  let type=j<3?'abertura':['aporte','rendimento','resgate','transferencia'][next()%4];let cents=BigInt(1+next()%9999999);if(type==='resgate'||type==='transferencia'){if(balances[a]===0n)type='aporte';else if(cents>balances[a])cents=balances[a];}
  const e={id:`e${k}-${j}`,accountId:`a${a}`,type,date,cents:Number(cents)};
  if(type==='transferencia'){e.destinationId=`a${b}`;balances[a]-=cents;balances[b]+=cents;}else balances[a]+=type==='resgate'?-cents:cents;
  if(type==='aporte'||type==='resgate'){d.items.push({id:'carteira-'+e.id,portfolioEventId:e.id,date,cents:Number(cents),type:type==='aporte'?'investimento':'entrada',category:'Investimentos',status:'realizado',title:'QA'});if(type==='aporte'){cash-=cents;outflow+=cents;}else{cash+=cents;inflow+=cents;}}
  d.portfolio.events.push(e);snapshots.push({date,balances:[...balances],cash});
 }
 // Reordena eventos para validar corte temporal independente da sequência de armazenamento.
 if(k%2)d.portfolio.events.reverse();d=q.validate(d);
 for(const s of [snapshots[0],snapshots[4],snapshots[8]]){const pos=q.portfolioPosition(d,s.date);for(let i=0;i<3;i++)assert.equal(BigInt(pos[i].balance),s.balances[i]);assert.equal(BigInt(q.financialSnapshot(d,s.date,'2026-12').available),s.cash);}
 const r=q.buildFinancialReport(d,{first:'2026-12-01',last:'2026-12-31',cutoff:'2026-12-09'});assert.equal(BigInt(r.totals.closing),cash);assert.equal(BigInt(r.totals.resgate),inflow);assert.equal(BigInt(r.totals.investimento),outflow);assert.equal(r.totals.entrada,0);
 passed++;
}catch(e){if(failures.length<30)failures.push({case:k,error:e.message});}
const result={runtimeSha256:crypto.createHash('sha256').update(js).digest('hex'),cases:10000,passed,failures,elapsedMs:performance.now()-started,scope:'Carteira com 3 contas, 9 eventos, três cortes, BigInt independente, conciliação de caixa e relatório, ordem de armazenamento variada.'};fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(result);if(passed!==10000)process.exitCode=1;
