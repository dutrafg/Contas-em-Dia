import test from "node:test";
import assert from "node:assert/strict";
import { simulateBudget, budgetSimulatorView } from "../src/modules/budget-simulator.js";
test("regra 10/30 com renda fixa e extra",()=>{
  const m=simulateBudget(1000,1000);
  assert.equal(m.total,200000);
  assert.equal(m.target,40000);
  assert.equal(m.saved,40000);
  assert.equal(m.annual,480000);
  assert.equal(m.available,160000);
  assert.equal(m.requiredPct,30);
  assert.equal(m.achieved,true);
});
test("renda insuficiente ou ausente",()=>{
  assert.equal(simulateBudget(1000,0).feasible,false);
  assert.equal(simulateBudget(1000,10).feasible,false);
  assert.equal(simulateBudget(0,0).achieved,false);
  assert.equal(simulateBudget(0,0).requiredPct,null);
});
test("limites e fechamento em centavos",()=>{
  const m=simulateBudget(0.03,0.04,-1,200);
  assert.equal(m.saved,4);
  assert.equal(m.essentials+m.wants+m.target,m.total);
  assert.equal(m.saved+m.available,m.total);
  assert.equal(simulateBudget(-1,-2).total,0);
});
test("controles e aviso de simulação na tela",()=>{
  const view=budgetSimulatorView();
  for(const id of ["budget-fixed","budget-extra","budget-fixed-pct","budget-extra-pct","budget-match","budget-clear","budget-result"])assert.ok(view.includes('id="'+id+'"'));
  assert.ok(view.includes("não altera seus lançamentos"));
});
