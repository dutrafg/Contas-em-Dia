import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {entrySearchModel as old} from './rc39_reference.mjs';
import {entrySearchModel as current} from '../src/domain/finance.mjs';
const checks=[];const test=(name,fn)=>{try{fn();checks.push({name,status:'ok'})}catch(e){checks.push({name,status:'fail',detail:e.message})}};
const words=['Café','CAFE\u0301','Açúcar','İstanbul','ı','Straße','ΣΟΣ','ΣΟσ','ΜΑΪΟΣ','Łódź','日本語','😀','ﬃ','K','𝔄','ñ','\u0345','a\u0301','\u0000','\u007f','Ångström'];
const items=Array.from({length:100000},(_,i)=>({id:String(i),title:i%3?words[i%words.length]:'Compra mercado',category:i%2?'Mercado':'Outros',notes:i%7?'':'Café',type:i%5?'saida':'entrada',status:i%3?'realizado':'previsto',date:`2026-12-${String(i%31+1).padStart(2,'0')}`,cents:100+i%10,...(i%10===0?{portfolioEventId:'p'}:{})}));
const small=items.slice(0,500);const compare=(list,args)=>assert.deepEqual(current(list,...args),old(list,...args));
test('Unicode, marcas combinantes e caixa contextual',()=>{for(const text of [...words,'σ','ς','istanbul','STRASSE','cafe','resgate',''])compare(small,['todos',{text},null,1])});
test('ASCII completo e consultas cruzando campos',()=>{for(let n=0;n<128;n++)compare(small,['todos',{text:String.fromCharCode(n)},null,0]);for(const text of ['mercado cafe','compra mercado mercado','cafe resgate'])compare(small,['todos',{text},null,0])});
test('100 mil: filtros, valores, limites de página e ordem',()=>{for(const args of [['todos',{text:'cafe'},null,19],['todos',{text:'compra mercado'},null,1000],['previsto',{text:'cafe',category:'Mercado'},105,3],['resgate',{text:'resgate'},null,1],['todos',{},null,1999]])compare(items,args)});
test('Nenhuma mutação e consultas depois de edição',()=>{const list=structuredClone(small);const before=JSON.stringify(list);compare(list,['todos',{text:'cafe'},null,0]);assert.equal(JSON.stringify(list),before);list[0].title='mudança';compare(list,['todos',{text:'mudanca'},null,0])});
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];const bench=[];for(const [name,q] of [['textual mista',{text:'cafe'}],['textual ASCII',{text:'compra mercado'}],['sem texto',{}]]){const f=[old,current],times=[[],[]];for(let i=0;i<2;i++)for(const fn of f)fn(items,'todos',q,null,19);for(let i=0;i<7;i++)for(const k of [i%2,1-i%2]){const t=performance.now();f[k](items,'todos',q,null,19);times[k].push(performance.now()-t)}const [beforeMs,afterMs]=times.map(median);bench.push({name,beforeMs,afterMs,changePercent:100*(afterMs/beforeMs-1),records:items.length,repetitions:7})}
console.log(JSON.stringify({moduleSha256:createHash('sha256').update(readFileSync(new URL('../src/domain/finance.mjs',import.meta.url))).digest('hex'),referenceSha256:createHash('sha256').update(readFileSync(new URL('./rc39_reference.mjs',import.meta.url))).digest('hex'),node:process.version,checks,bench},null,2));if(checks.some(x=>x.status!=='ok'))process.exitCode=1;
