const { test } = require("node:test");
const assert = require("node:assert/strict");
const { validateEvidence } = require("../scripts/homologation.cjs");
const required = require("../scripts/required-browser-checks.json");
const expected = { commit: "a".repeat(40), buildSha256: "b".repeat(64) };
const manual = (name) =>
  name.startsWith("Seletor nativo") || name.startsWith("Instalação física");
const fixture = () => ({
  ...expected,
  browser: "fixture",
  checks: required.map((name) => ({
    name,
    status: manual(name) ? "bloqueado" : "aprovado",
    observed: {},
  })),
});
test("Manifesto aceita os checks automatizados e mantém o consentimento externo bloqueado", () => {
  const result = validateEvidence(fixture(), expected);
  assert.equal(result.length, 2);
  assert(result.every((x) => x.status === "bloqueado"));
});
test("Gate rejeita evidência faltante, duplicada, desconhecida, inválida e de outro commit", () => {
  for (const mutate of [
    (r) => r.checks.shift(),
    (r) => r.checks.push(r.checks[0]),
    (r) => r.checks.push({ name: "extra", status: "aprovado", observed: {} }),
    (r) => delete r.checks[0].observed,
    (r) => (r.checks[0].status = "informativo"),
    (r) => (r.commit = "outro"),
    (r) => (r.buildSha256 = "outro"),
  ]) {
    const r = fixture();
    mutate(r);
    assert(validateEvidence(r, expected).some((x) => !manual(x.name)));
  }
  const spoof = fixture();
  for (const check of spoof.checks)
    if (manual(check.name)) check.status = "aprovado";
  const issues = validateEvidence(spoof, expected);
  assert.equal(issues.length, 2);
  assert(issues.every((x) => x.status === "bloqueado"));
});
