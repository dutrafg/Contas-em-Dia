// Teste de contrato do SW em VM: não simula instalação física como aprovada.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const path=process.argv[2],out=process.argv[3],source=fs.readFileSync(path,'utf8');
const release = fs.readFileSync(require('node:path').join(__dirname, '..', 'RELEASE_VERSION'), 'utf8').trim();
assert.match(release, /^\d+\.\d+\.\d+(?:-rc\.\d+)?$/);
const scope = 'https://example.invalid/ced/';
const cacheName = `contas-em-dia-${release}-/ced/`;
function harness({failInstall=false,missing=false}={}){
 const handlers={},calls={add:[],deleted:[],claims:0,skip:0,network:[]};
 const cache={addAll:async xs=>{calls.add=xs.map(x=>[x.url,x.cache]);if(failInstall)throw Error('rede indisponível')},match:async req=>missing?undefined:{cached:typeof req==='string'?req:req.url}};
 const self={registration:{scope},clients:{claim:async()=>{calls.claims++}},skipWaiting:async()=>{calls.skip++},addEventListener:(name,fn)=>handlers[name]=fn};
 const caches={open:async name=>{assert.equal(name,cacheName);return cache},keys:async()=>[cacheName,'contas-em-dia-1.7.0-rc.20-/ced/','contas-em-dia-1.7.0-rc.20-/outro/','outro-app','contas-em-dia-1.7.0-rc.20-/ced/sub/'],delete:async name=>{calls.deleted.push(name);return true}};
 vm.runInNewContext(source,{self,caches,URL,Request,fetch:async req=>{calls.network.push(req.url);return {network:req.url}}});
 function emit(type,fields={}){let result;handlers[type]({...fields,waitUntil:p=>result=p,respondWith:p=>result=p});return result;}
 return {calls,emit};
}
const req=(url,mode='cors',method='GET')=>({url,mode,method});const checks=[];
async function test(name,fn){try{await fn();checks.push({name,status:'ok'})}catch(e){checks.push({name,status:'fail',detail:e.message})}}
(async()=>{
 await test('Instalação solicita cinco arquivos do próprio escopo sem cache HTTP',async()=>{let h=harness();await h.emit('install');assert.deepEqual(Array.from(h.calls.add,x=>x[0]),['','index.html','manifest.webmanifest','icon-192.png','icon-512.png'].map(x=>scope+x));assert(h.calls.add.every(x=>x[1]==='reload'));assert.equal(h.calls.skip,0)});
 await test('Falha do precache rejeita instalação',async()=>{let h=harness({failInstall:true});await assert.rejects(h.emit('install'),/rede indisponível/)});
 await test('Ativação remove apenas cache antigo do escopo exato',async()=>{let h=harness();await h.emit('activate');assert.deepEqual(h.calls.deleted,['contas-em-dia-1.7.0-rc.20-/ced/']);assert.equal(h.calls.claims,1)});
 await test('Atualização só chama skipWaiting por comando explícito',async()=>{let h=harness();h.emit('message',{data:{type:'OTHER'}});assert.equal(h.calls.skip,0);await h.emit('message',{data:{type:'ACTIVATE_UPDATE'}});assert.equal(h.calls.skip,1)});
 await test('Navegação usa shell da versão ativa',async()=>{let h=harness();for(const x of ['','index.html']){let r=await h.emit('fetch',{request:req(scope+x,'navigate')});assert.equal(r.cached,scope+'index.html')}assert.equal(h.calls.network.length,0)});
 await test('Cache miss recorre à rede',async()=>{let h=harness({missing:true});let r=await h.emit('fetch',{request:req(scope,'navigate')});assert.equal(r.network,scope)});
 await test('Não intercepta POST, outra origem, outro escopo nem recurso desconhecido',async()=>{let h=harness();for(const r of [req(scope,'navigate','POST'),req('https://other.invalid/ced/','navigate'),req('https://example.invalid/ced2/index.html','navigate'),req(scope+'dados.json')])assert.equal(h.emit('fetch',{request:r}),undefined)});
 await test('Ícones e manifesto servidos pelo cache',async()=>{let h=harness();for(const name of ['icon-192.png','icon-512.png','manifest.webmanifest'])assert.equal((await h.emit('fetch',{request:req(scope+name)})).cached,scope+name)});
 const result={swSha256:crypto.createHash('sha256').update(source).digest('hex'),scope:'Node VM: contrato de eventos e cache; não comprova SW real, HTTPS ou instalação',checks};fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(checks.some(c=>c.status!=='ok'))process.exitCode=1;
})();
