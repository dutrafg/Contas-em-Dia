const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validateEvidence} = require('../scripts/homologation.cjs');
const required = require('../scripts/required-browser-checks.json');
const expected = {commit:'a'.repeat(40),buildSha256:'b'.repeat(64)};
const fixture = () => ({...expected,browser:'fixture',
  checks:required.map(name=>({name,status:name.startsWith('Seletor nativo')?'bloqueado':'aprovado',observed:{}}))});
test('Manifesto aceita os checks automatizados e mantém o consentimento externo bloqueado', () => {
  const result = validateEvidence(fixture(),expected);
  assert.equal(result.length,1);
  assert.equal(result[0].status,'bloqueado');
});
test('Gate rejeita evidência faltante, duplicada, desconhecida, inválida e de outro commit', () => {
  for (const mutate of [
    r=>r.checks.shift(),
    r=>r.checks.push(r.checks[0]),
    r=>r.checks.push({name:'extra',status:'aprovado',observed:{}}),
    r=>delete r.checks[0].observed,
    r=>r.checks[0].status='informativo',
    r=>r.commit='outro',
    r=>r.buildSha256='outro',
  ]) {
    const r=fixture(); mutate(r);
    assert(validateEvidence(r,expected).some(x=>!x.name.startsWith('Seletor nativo')));
  }
  const spoof=fixture();
  spoof.checks.find(x=>x.name.startsWith('Seletor nativo')).status='aprovado';
  assert.equal(validateEvidence(spoof,expected).at(0).status,'bloqueado');
});
