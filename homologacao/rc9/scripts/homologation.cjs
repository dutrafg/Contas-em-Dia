// Bloqueia o check de homologação sem apagar as evidências do executor.
const fs = require('node:fs');
const path = require('node:path');
const directory = process.env.CED_BROWSER_EVIDENCE || 'browser-results';
let observed;
try {
  observed = JSON.parse(fs.readFileSync(path.join(directory,'browser.json'),'utf8'));
} catch (error) {
  observed = {checks:[], error:error.message};
}
const required = [
  'Injeção de falha de persistência: quota',
  'Injeção de falha de persistência: abort',
  'Injeção de falha de persistência: unavailable',
  'Quota de armazenamento nativa do IndexedDB',
  'Backup automático com arquivo OPFS real',
  'Importação de backups sintéticos da RC8 e RC9',
  'Seletor nativo de arquivo para backup automático'
];
const unresolved = required.flatMap(name => {
  const check = observed.checks.find(entry => entry.name === name);
  return check?.status === 'aprovado' ? [] : [
    {name,status:check?.status || 'não executado',reason:check?.reason || check?.observed?.reason}
  ];
});
if (observed.error) unresolved.push({name:'Executor E2E',status:'falhou',reason:observed.error});
for (const check of observed.checks) {
  if (check.status==='falhou' && !required.includes(check.name)) {
    unresolved.push({name:check.name,status:check.status,reason:check.reason || check.observed});
  }
}
const gate = {status:unresolved.length?'bloqueado':'aprovado',unresolved};
fs.mkdirSync(directory,{recursive:true});
fs.writeFileSync(path.join(directory,'homologation.json'),JSON.stringify(gate,null,2)+'\n');
console.log(JSON.stringify(gate,null,2));
if (unresolved.length) process.exitCode = 1;
