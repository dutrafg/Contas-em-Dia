export function simulateBudget(fixed, extra, fixedPct=10, extraPct=30) {
  const cents = n => Math.round(Math.min(999999999, Math.max(0, Number(n) || 0)) * 100);
  const pct = n => Math.min(100, Math.max(0, Number(n) || 0));
  const a = cents(fixed), b = cents(extra), total = a+b;
  const fromFixed = Math.round(a*pct(fixedPct)/100);
  const fromExtra = Math.round(b*pct(extraPct)/100);
  const target = Math.round(total*0.2);
  const essentials = Math.round(total*0.5);
  const saved = fromFixed+fromExtra;
  const required = Math.max(0,target-fromFixed);
  return {total, fromFixed, fromExtra, target, essentials, wants:total-essentials-target, saved, available:total-saved, annual:saved*12, gap:Math.max(0,target-saved), excess:Math.max(0,saved-target), required, requiredPct:b ? required/b*100 : null, feasible:required<=b, achieved:total>0&&saved>=target, actualPct:total?saved/total*100:0};
}

// Planejamento temporário: não grava lançamentos, logs de valores ou dados financeiros.
const state = {fixed:"", extra:"", fixedPct:"10", extraPct:"30", open:false};
const money = c => new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(c/100);
const percent = n => n.toLocaleString("pt-BR",{maximumFractionDigits:2})+"%";
export function budgetSimulatorView() {
  return `<section class="panel" aria-labelledby="budget-sim-title"><details id="budget-sim" ${state.open?"open":""}><summary id="budget-sim-title"><strong>Simulador financeiro 50/30/20</strong></summary><p class="hint">Planeje o dinheiro para despesas essenciais (50%), gastos pessoais (30%) e futuro (20%). A simulação não altera seus lançamentos.</p><div class="form-grid"><label>Salário fixo (R$)<input id="budget-fixed" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="0,00"></label><label>Renda extra mensal (R$)<input id="budget-extra" type="number" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="0,00"></label><label>Guardar do salário (%)<input id="budget-fixed-pct" type="number" min="0" max="100" step="0.01" inputmode="decimal"></label><label>Guardar da renda extra (%)<input id="budget-extra-pct" type="number" min="0" max="100" step="0.01" inputmode="decimal"></label></div><p class="hint">Use a soma dos recebimentos líquidos de clientes ou outras rendas extras.</p><div id="budget-result" aria-live="polite"></div><div class="actions"><button type="button" id="budget-match" class="secondary">Ajustar renda extra para atingir 20%</button><button type="button" id="budget-clear" class="secondary">Limpar simulação</button></div><p class="hint">Projeção de 12 meses com renda constante, sem juros. Não é um lançamento nem uma transferência.</p></details></section>`;
}
export function bindBudgetSimulator(root, event) {
  const panel=root.querySelector("#budget-sim");
  if(!panel)return;
  const fields={fixed:panel.querySelector("#budget-fixed"),extra:panel.querySelector("#budget-extra"),fixedPct:panel.querySelector("#budget-fixed-pct"),extraPct:panel.querySelector("#budget-extra-pct")};
  const result=panel.querySelector("#budget-result"), match=panel.querySelector("#budget-match");
  const refresh=()=>{
    const valid=Object.values(fields).every(field=>field.validity.valid);
    if(!valid){result.textContent="Informe valores não negativos e percentuais entre 0 e 100.";match.disabled=true;return;}
    const m=simulateBudget(state.fixed,state.extra,state.fixedPct,state.extraPct);
    const rows=[["Renda total",m.total],["Essenciais (50%)",m.essentials],["Gastos pessoais (30%)",m.wants],["Meta futuro (20%)",m.target],["Guardar do salário",m.fromFixed],["Guardar da renda extra",m.fromExtra],["Reserva mensal simulada",m.saved],["Disponível para despesas",m.available],["Reserva em 12 meses",m.annual]];
    const required=m.requiredPct===null?(m.required?"Sem renda extra para completar a meta":"Nenhum complemento necessário"):m.feasible?percent(m.requiredPct):"Acima de 100% — ajuste o percentual fixo ou a renda";
    result.innerHTML=`<div class="item-list">${rows.map(([label,c])=>`<div class="item"><div class="item-info">${label}</div><strong class="amount">${money(c)}</strong></div>`).join("")}</div><p><strong>Complemento necessário:</strong> ${money(m.required)} (${required})</p><p><strong>${m.total===0?"Informe suas rendas":m.achieved?"Meta atingida":"Meta ainda não atingida"}</strong> · ${percent(m.actualPct)} da renda guardada. ${m.gap?"Faltam "+money(m.gap):m.excess?"Acima da meta em "+money(m.excess):""}</p>`;
    match.disabled=!m.total||!m.feasible||m.requiredPct===null;
  };
  const fill=()=>Object.entries(fields).forEach(([k,f])=>{f.value=state[k]});
  fill();
  for(const [key,field] of Object.entries(fields))field.addEventListener("input",()=>{state[key]=field.value;refresh()});
  panel.addEventListener("toggle",()=>{state.open=panel.open});
  match.addEventListener("click",()=>{
    const m=simulateBudget(state.fixed,state.extra,state.fixedPct,state.extraPct);
    if(!m.feasible||m.requiredPct===null)return;
    state.extraPct=String(Math.min(100,Math.ceil(m.requiredPct*100)/100));
    fields.extraPct.value=state.extraPct;refresh();event?.("simulador","target_adjusted","info");
  });
  panel.querySelector("#budget-clear").addEventListener("click",()=>{
    Object.assign(state,{fixed:"",extra:"",fixedPct:"10",extraPct:"30"});fill();refresh();event?.("simulador","cleared","info");
  });
  refresh();
}
