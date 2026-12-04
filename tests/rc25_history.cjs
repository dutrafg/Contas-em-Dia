// Contrato de histórico: snapshots/deltas sintéticos, sem acesso à base pessoal.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const js=fs.readFileSync(process.argv[2],'utf8'),checks=[];
const s={crypto:crypto.webcrypto,structuredClone,console,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},location:{protocol:'file:',origin:'null'},navigator:{},window:{},performance,TextEncoder,TextDecoder,Blob,URL,DOMException,setTimeout,clearTimeout,btoa,atob};
vm.createContext(s);vm.runInContext(js.slice(0,js.indexOf('// CED_RUNTIME_BOOT'))+'globalThis.qa={initial,validate,undoFinancial,makeFinancialUndo,reconstructHistory};})();',s);const q=s.qa;
const clone=x=>JSON.parse(JSON.stringify(x));const item=(id,cents=100)=>({id,title:'QA',category:'Outros',type:'entrada',cents,date:'2026-01-01',status:'realizado'});
function fixtures(){const a=q.validate({...q.initial(),items:[item('a'),item('b')],revision:5});const b=q.validate({...clone(a),items:[item('b',200),item('c')],revision:6});return {a,b,u:clone(q.makeFinancialUndo(a,b))}}
function test(name,fn){try{fn();checks.push({name,status:'ok'})}catch(e){checks.push({name,status:'fail',detail:e.message})}}
test('delta com revision divergente é rejeitado',()=>{let {b,u}=fixtures();u.revision=4;assert.throws(()=>q.undoFinancial(b,u))});
test('delta com meta.revision divergente é rejeitado',()=>{let {b,u}=fixtures();u.meta.revision=4;assert.throws(()=>q.undoFinancial(b,u))});
test('delta com undoPut duplicado é rejeitado',()=>{let {b,u}=fixtures();u.items.undoPut.push(clone(u.items.undoPut[0]));assert.throws(()=>q.undoFinancial(b,u))});
test('delta com undoRemove duplicado é rejeitado',()=>{let {b,u}=fixtures();u.items.undoRemove.push(u.items.undoRemove[0]);assert.throws(()=>q.undoFinancial(b,u))});
test('delta removendo ID inexistente é rejeitado',()=>{let {b,u}=fixtures();u.items.undoRemove.push('ausente');assert.throws(()=>q.undoFinancial(b,u))});
test('delta com ID simultaneamente removido e restaurado é rejeitado',()=>{let {b,u}=fixtures();u.items.undoRemove.push('b');assert.throws(()=>q.undoFinancial(b,u))});
test('snapshot legado com salto de revisão é rejeitado',()=>{let {a,b}=fixtures();a.revision=3;assert.throws(()=>q.undoFinancial(b,a))});
test('formato de histórico desconhecido não é interpretado como legado',()=>{let {a,b}=fixtures();a.format='ced-undo-v99';assert.throws(()=>q.undoFinancial(b,a))});
test('delta legítimo preserva cada campo e ordem',()=>{let {a,b,u}=fixtures();assert.deepEqual(clone(q.undoFinancial(b,u)),clone(a))});
test('snapshot legado imediatamente anterior continua recuperável',()=>{let {a,b}=fixtures();assert.deepEqual(clone(q.undoFinancial(b,a)),clone(a))});
test('cadeia válida mista reconstrói versões anteriores',()=>{let {a,b,u}=fixtures();let prev=q.validate({...clone(a),revision:4,items:[item('antigo',150)]});assert.deepEqual(clone(q.reconstructHistory(b,[u,prev])),[clone(a),clone(prev)])});
console.log(JSON.stringify({runtimeSha256:crypto.createHash('sha256').update(js).digest('hex'),scope:'Node VM: histórico sintético; não é IndexedDB nativo',checks},null,2));if(checks.some(x=>x.status!=='ok'))process.exitCode=1;
