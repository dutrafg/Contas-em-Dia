// Contrato das transações: fila de requisições e rollback simulados. Não é IndexedDB nativo.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const js=fs.readFileSync(process.argv[2],'utf8'),checks=[];
const s={crypto:crypto.webcrypto,structuredClone,console,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},location:{protocol:'file:',origin:'null'},navigator:{},window:{},performance,TextEncoder,TextDecoder,Blob,URL,DOMException,setTimeout,clearTimeout,btoa,atob};
vm.createContext(s);vm.runInContext(js.slice(0,js.indexOf('// CED_RUNTIME_BOOT'))+'globalThis.qa={initial,validate,financialTransaction,commitIndexedDB,readFinancialCurrent,orderedMeta,splitFinancial,undoFinancial,makeFinancialUndo};})();',s);const q=s.qa;
const clone=x=>structuredClone(x);const snap=x=>JSON.stringify(Object.fromEntries(Object.entries(x).map(([k,v])=>[k,[...v]])));const valid=()=>q.validate(q.initial());
const item=(id,cents=100)=>({id,title:'QA',category:'Outros',type:'entrada',cents,date:'2026-01-01',status:'realizado'});
function connection(data,{head=true,legacy=false,extra=[]}={}){
 const tables={state:new Map(),items:new Map(),recurring:new Map(),history:new Map()};
 if(head){const parts=q.splitFinancial(data);tables.state.set('head',q.orderedMeta(parts));for(const i of [...parts.items,...extra])tables.items.set(i.id,i);for(const i of parts.recurring)tables.recurring.set(i.id,i);}
 else for(const i of extra)tables.items.set(i.id,i);
 if(legacy)tables.state.set('current',clone(data));
 return {tables,transaction(names,mode){const draft=clone(tables),queue=[];let aborted=false;const tx={error:null,abort(){aborted=true;queueMicrotask(()=>tx.onabort?.())},objectStore(name){const map=draft[name];const request=fn=>{const r={};queue.push(()=>{r.result=clone(fn());r.onsuccess?.()});return r};return {get:k=>request(()=>map.get(k)),getAll:()=>request(()=>[...map.values()]),getAllKeys:()=>request(()=>[...map.keys()].sort((a,b)=>a-b)),put:(v,k)=>request(()=>map.set(k??v.id??v.revision,clone(v))),delete:k=>request(()=>map.delete(k))}}};queueMicrotask(()=>{try{while(queue.length&&!aborted)queue.shift()();if(!aborted){if(mode!=='readonly')for(const k of names)tables[k]=draft[k];tx.oncomplete?.()}}catch(e){tx.error=e;tx.abort()}});return tx}};
}
async function test(name,fn){try{await fn();checks.push({name,status:'ok'})}catch(e){checks.push({name,status:'fail',detail:e.message})}}
(async()=>{
 await test('histórico órfão sem metadados não permite inicialização',async()=>{const d=valid(),c=connection(d,{head:false});c.tables.history.set(0,d);const before=clone(c.tables);await assert.rejects(q.commitIndexedDB(d,{},c));assert.equal(snap(c.tables),snap(before))});
 await test('cópia de migração órfã impede inicialização',async()=>{const d=valid(),c=connection(d,{head:false});c.tables.state.set('legacy-v1',d);const before=clone(c.tables);await assert.rejects(q.commitIndexedDB(d,{},c));assert.equal(snap(c.tables),snap(before))});
 await test('migração não sobrescreve cópia anterior existente',async()=>{const d=valid(),c=connection(d,{head:false,legacy:true});c.tables.state.set('legacy-v1',{...d,revision:8});const before=clone(c.tables);await assert.rejects(q.commitIndexedDB(d,{},c));assert.equal(snap(c.tables),snap(before))});
 await test('banco realmente vazio pode inicializar',async()=>{const d=valid(),c=connection(d,{head:false});const saved=await q.commitIndexedDB(d,{},c);assert.equal(saved.revision,1);assert.equal(c.tables.state.get('head').revision,1)});
 await test('banco v2 com cópia de migração preserva original',async()=>{const d=valid(),c=connection(d);c.tables.state.set('legacy-v1',clone(d));const saved=await q.commitIndexedDB(d,{},c);assert.equal(saved.revision,1);assert.deepEqual(c.tables.state.get('legacy-v1'),clone(d))});
 console.log(JSON.stringify({runtimeSha256:crypto.createHash('sha256').update(js).digest('hex'),scope:'VM com contrato de transação simulado e rollback, não IndexedDB nativo',checks},null,2));if(checks.some(x=>x.status!=='ok'))process.exitCode=1;
})();
