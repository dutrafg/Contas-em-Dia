function auditRegression() {
  const out = [];
  const test = (module, id, fn) =>
    out.push(
      check(
        module,
        "R2-" + id,
        fn,
        "Resultado esperado confirmado em cenário sintético",
        "Resultado divergente",
      ),
    );
  const item = (o = {}) => ({
    id: "a",
    title: "Teste",
    type: "saida",
    date: "2026-12-10",
    status: "previsto",
    category: "Mercado",
    cents: 100,
    ...o,
  });
  const base = (o = {}) => ({ ...initial(), items: [item()], ...o });
  const rejects = (fn) => {
    try {
      fn();
      return false;
    } catch {
      return true;
    }
  };
  const recurring = () => {
    let d = base();
    d.items[0].recurringId = "a";
    d.recurring = [createRecurring(d.items[0])];
    return d;
  };
  const invalid = [
    ["id vazio", { id: "" }],
    ["id longo", { id: "x".repeat(132) }],
    ["id numérico", { id: 1 }],
    ["título vazio", { title: " " }],
    ["título longo", { title: "x".repeat(101) }],
    ["título não textual", { title: null }],
    ["categoria vazia", { category: "" }],
    ["categoria longa", { category: "x".repeat(46) }],
    ["categoria reservada", { category: "__proto__" }],
    ["tipo inválido", { type: "transferencia" }],
    ["data impossível", { date: "2026-02-30" }],
    ["data formato incorreto", { date: "2026-2-01" }],
    ["valor zero", { cents: 0 }],
    ["valor negativo", { cents: -1 }],
    ["valor fracionário", { cents: 1.5 }],
    ["valor excessivo", { cents: 99999999901 }],
    ["valor textual", { cents: "10" }],
    ["situação inválida", { status: "pendente" }],
    ["nota longa", { notes: "x".repeat(501) }],
    ["nota numérica", { notes: 1 }],
    ["recorrência órfã", { recurringId: "x" }],
    ["recorrência numérica", { recurringId: 1 }],
    [
      "parcela índice zero",
      { installment: { index: 0, total: 2, groupId: "g" } },
    ],
    ["parcela total um", { installment: { index: 1, total: 1, groupId: "g" } }],
    [
      "parcela total 61",
      { installment: { index: 1, total: 61, groupId: "g" } },
    ],
    [
      "parcela índice maior",
      { installment: { index: 3, total: 2, groupId: "g" } },
    ],
    [
      "parcela grupo vazio",
      { installment: { index: 1, total: 2, groupId: "" } },
    ],
    [
      "parcela entrada",
      { type: "entrada", installment: { index: 1, total: 2, groupId: "g" } },
    ],
  ];
  for (const [id, patch] of invalid)
    test("validação", id, () =>
      rejects(() => validate(base({ items: [item(patch)] }))),
    );
  for (const [id, patch] of [
    ["versão desconhecida", { version: 9 }],
    ["itens ausentes", { items: null }],
    ["limites array", { limits: [] }],
    ["limite negativo", { limits: { Mercado: -1 } }],
    ["limite fracionário excessivo", { limits: { Mercado: 0.001 } }],
    ["limite textual", { limits: { Mercado: "1" } }],
    ["limite acima do teto", { limits: { Mercado: 1000000000 } }],
    ["limite chave reservada", { limits: JSON.parse('{"__proto__":1}') }],
    ["categorias array inválido", { categories: null }],
    ["categoria de tipo inválido", { categories: [1] }],
    [
      "categoria acima do máximo",
      { categories: Array.from({ length: 501 }, (_, i) => "C" + i) },
    ],
    ["recorrências não array", { recurring: {} }],
    ["revisão negativa", { revision: -1 }],
    ["revisão decimal", { revision: 0.1 }],
    ["preferência não booleana", { alertPreferences: { sound: "sim" } }],
    ["ID categoria duplicado", { categoryIds: { Mercado: "x", Outros: "x" } }],
  ])
    test("validação", id, () => rejects(() => validate(base(patch))));
  test("validação", "IDs duplicados", () =>
    rejects(() => validate(base({ items: [item(), item()] }))),
  );
  test("validação", "grupo de parcelas duplicado", () =>
    rejects(() =>
      validate(
        base({
          items: [
            item({ installment: { index: 1, total: 2, groupId: "g" } }),
            item({
              id: "b",
              installment: { index: 1, total: 2, groupId: "g" },
            }),
          ],
        }),
      ),
    ),
  );
  test("validação", "normalização não altera fonte", () => {
    let d = base();
    let before = JSON.stringify(d);
    validate(d);
    return before === JSON.stringify(d);
  });
  test("validação", "normalização mantém categoria histórica", () =>
    validate(base({ categories: ["Outros"] })).categories.includes("Mercado"),
  );
  test("validação", "backup roundtrip", () => {
    let d = validate(base());
    return (
      JSON.stringify(validate(JSON.parse(JSON.stringify(d)))) ===
      JSON.stringify(d)
    );
  });
  test("categorias", "identidade preservada ao renomear", () => {
    let d = validate(recurring());
    let id = d.categoryIds.Mercado;
    renameCategory(d, "Mercado", "Compras");
    return (
      validate(d).categoryIds.Compras === id &&
      d.items[0].categoryId === id &&
      d.recurring[0].categoryId === id
    );
  });
  test("categorias", "novo ID diferente após exclusão", () => {
    let d = validate(initial());
    let id = d.categoryIds.Mercado;
    removeCategory(d, "Mercado");
    addCategory(d, "Mercado");
    return d.categoryIds.Mercado !== id;
  });
  test("categorias", "nome equivalente em caixa", () =>
    rejects(() => addCategory(initial(), "mercado")),
  );
  test("categorias", "normaliza espaços", () => {
    let d = initial();
    return addCategory(d, "  Meu   mercado ") === "Meu mercado";
  });
  test("categorias", "protege Outros", () =>
    rejects(() => removeCategory(initial(), "Outros")),
  );
  test("categorias", "protege histórico", () =>
    rejects(() => removeCategory(base(), "Mercado")),
  );
  test("categorias", "protege série sem itens", () => {
    let d = recurring();
    d.items = [];
    return rejects(() => removeCategory(d, "Mercado"));
  });
  test("categorias", "limite vazio rejeitado", () =>
    rejects(() => setLimit(initial(), "Mercado", "")),
  );
  test("categorias", "limite zero permitido", () => {
    let d = initial();
    setLimit(d, "Mercado", 0);
    return d.limits.Mercado === 0;
  });
  test("categorias", "limite removido não volta", () => {
    let d = initial();
    removeLimit(d, "Mercado");
    return !Object.hasOwn(validate(d).limits, "Mercado");
  });
  test("categorias", "alteração de limite redefine marcos", () => {
    let d = initial();
    d.alertMarkers = ["limit:2026-12:Mercado:25", "limit:2026-12:Outro:25"];
    setLimit(d, "Mercado", 1);
    return d.alertMarkers.length === 1 && d.alertMarkers[0].includes("Outro");
  });
  const dates = [
    ["bissexto", "2024-02-29", true],
    ["não bissexto", "2023-02-29", false],
    ["ano secular", "1900-02-29", false],
    ["ano 2000", "2000-02-29", true],
    ["mês zero", "2026-00-01", false],
    ["mês 13", "2026-13-01", false],
    ["dia zero", "2026-12-00", false],
    ["abril 31", "2026-04-31", false],
    ["dezembro 31", "2026-12-31", true],
  ];
  for (const [id, d, expected] of dates)
    test("datas", id, () => isISODate(d) === expected);
  for (const [id, anchor, offset, expected] of [
    ["fevereiro bissexto", "2024-01-31", 1, "2024-02-29"],
    ["fevereiro comum", "2025-01-31", 1, "2025-02-28"],
    ["recupera dia original", "2025-01-31", 2, "2025-03-31"],
    ["virada do ano", "2026-12-31", 1, "2027-01-31"],
    ["abril curto", "2026-03-31", 1, "2026-04-30"],
  ])
    test("datas", id, () => monthlyDate(anchor, offset) === expected);
  test("datas", "offset negativo", () =>
    rejects(() => monthlyDate("2026-01-01", -1)),
  );
  test("datas", "offset decimal", () =>
    rejects(() => monthlyDate("2026-01-01", 0.5)),
  );
  test("recorrências", "materialização idempotente", () => {
    let d = recurring();
    materializeRecurring(d, "2026-12-02", 2);
    return materializeRecurring(d, "2026-12-02", 2) === 0;
  });
  test("recorrências", "mudar data inicial sem duplicar", () => {
    let d = recurring();
    d.items[0].date = "2026-12-12";
    materializeRecurring(d, "2026-12-02", 1);
    return d.items.length === 1;
  });
  test("recorrências", "excluir inicial movida", () => {
    let d = recurring();
    d.items[0].date = "2026-12-12";
    excludeRecurringOccurrence(d, d.items[0]);
    d.items = [];
    materializeRecurring(d, "2026-12-02", 1);
    return !d.items.length;
  });
  test("recorrências", "encerrar inicial futura", () => {
    let d = recurring();
    stopRecurring(d, "a", "2026-12-02");
    return !d.items.length && materializeRecurring(d, "2026-12-02", 2) === 0;
  });
  test("recorrências", "pausa preserva realizado", () => {
    let d = recurring();
    d.items[0].status = "realizado";
    pauseRecurring(d, "a", "2026-12-02");
    return d.items.length === 1;
  });
  test("recorrências", "retoma sem gerar mês pausado", () => {
    let d = recurring();
    pauseRecurring(d, "a", "2026-12-02");
    resumeRecurring(d, "a", "2027-02-01");
    return d.items.every((i) => i.date >= "2027-02-01");
  });
  test("recorrências", "edição futura preserva anterior", () => {
    let d = recurring();
    materializeRecurring(d, "2026-12-02", 3);
    let i = d.items[1];
    editRecurringTerms(d, i, { ...i, cents: 300 }, "future");
    return (
      d.items[0].cents === 100 &&
      d.items[1].cents === 300 &&
      d.items[2].cents === 300 &&
      !!validate(d)
    );
  });
  test("recorrências", "edição futura vale para novos meses", () => {
    let d = recurring();
    materializeRecurring(d, "2026-12-02", 2);
    let i = d.items[1];
    editRecurringTerms(d, i, { ...i, cents: 300 }, "future");
    materializeRecurring(d, "2027-01-02", 2);
    return d.items.some((i) => i.date === "2027-02-10" && i.cents === 300);
  });
  test("recorrências", "edição total preserva realizado", () => {
    let d = recurring();
    d.items[0].status = "realizado";
    materializeRecurring(d, "2026-12-02", 2);
    let i = d.items[1];
    editRecurringTerms(d, i, { ...i, cents: 300 }, "all");
    return d.items[0].cents === 100 && d.items[1].cents === 300;
  });
  test("recorrências", "edição total preserva exceção manual", () => {
    let d = recurring();
    materializeRecurring(d, "2026-12-02", 3);
    d.items[2].cents = 999;
    let i = d.items[1];
    editRecurringTerms(d, i, { ...i, cents: 300 }, "all");
    return d.items[2].cents === 999;
  });
  test("recorrências", "edição série rejeita mudança de data", () => {
    let d = recurring();
    return rejects(() =>
      editRecurringTerms(
        d,
        d.items[0],
        { ...d.items[0], date: "2026-12-11" },
        "all",
      ),
    );
  });
  test(
    "parcelas",
    "quantidade mínima",
    () => createInstallments(item(), 2).length === 2,
  );
  test(
    "parcelas",
    "quantidade máxima",
    () => createInstallments(item(), 60).length === 60,
  );
  test("parcelas", "quantidade inválida", () =>
    rejects(() => createInstallments(item(), 61)),
  );
  test("parcelas", "entrada não parcelável", () =>
    rejects(() => createInstallments(item({ type: "entrada" }), 2)),
  );
  test(
    "parcelas",
    "IDs distintos",
    () => new Set(createInstallments(item(), 60).map((i) => i.id)).size === 60,
  );
  test("parcelas", "realizada inicial e previstas futuras", () => {
    let a = createInstallments(item({ status: "realizado" }), 3);
    return (
      a[0].status === "realizado" &&
      a.slice(1).every((i) => i.status === "previsto")
    );
  });
  test("parcelas", "cancelar só futuras previstas", () => {
    let d = base({
      items: createInstallments(item({ status: "realizado" }), 3),
    });
    return (
      cancelFutureInstallments(d, "a", "2026-12-02") === 2 &&
      d.items.length === 1
    );
  });
  const ledger = base({
    items: [
      item({
        id: "i",
        type: "entrada",
        cents: 10000,
        date: "2026-12-01",
        status: "realizado",
      }),
      item({ id: "s", cents: 2000, date: "2026-12-02", status: "realizado" }),
      item({
        id: "a",
        type: "investimento",
        cents: 1000,
        date: "2026-12-02",
        status: "realizado",
      }),
      item({ id: "p", cents: 3000, date: "2026-12-05" }),
      item({
        id: "f",
        type: "entrada",
        cents: 500,
        date: "2026-12-10",
        status: "realizado",
      }),
    ],
  });
  test("finanças", "saldo realizado", () => balanceCents(ledger) === 7500);
  test(
    "finanças",
    "saldo hoje exclui futuros",
    () => availableTodayCents(ledger, "2026-12-02") === 7000,
  );
  test(
    "finanças",
    "projeção inclui previsto",
    () => projectedBalanceCents(ledger, "2026-12-05") === 4000,
  );
  test(
    "finanças",
    "projeção inclui futuro realizado",
    () => projectedBalanceCents(ledger, "2026-12-10") === 4500,
  );
  test(
    "finanças",
    "limite exclui investimento",
    () => usedCents(ledger, "Mercado", "2026-12") === 2000,
  );
  test(
    "finanças",
    "limite exclui mês diverso",
    () => usedCents(ledger, "Mercado", "2026-11") === 0,
  );
  test("finanças", "base vazia", () => balanceCents(initial()) === 0);
  test(
    "finanças",
    "um centavo",
    () =>
      balanceCents(
        base({ items: [item({ status: "realizado", cents: 1 })] }),
      ) === -1,
  );
  for (const [id, spent, expected] of [
    ["abaixo 25%", 24, 0],
    ["exato 25%", 25, 1],
    ["exato 50%", 50, 2],
    ["exato 75%", 75, 3],
    ["exato 100%", 100, 4],
    ["acima 100%", 101, 4],
  ])
    test("alertas", id, () => {
      let d = base({
        limits: { Mercado: 1 },
        items: [item({ status: "realizado", cents: spent })],
      });
      return (
        collectAlerts(d, "2026-12-10").filter((a) => a.type === "limit")
          .length === expected
      );
    });
  test("alertas", "sem duplicar aviso", () => {
    let d = base({
      limits: { Mercado: 1 },
      items: [item({ status: "realizado" })],
    });
    collectAlerts(d, "2026-12-10");
    return collectAlerts(d, "2026-12-10").length === 0;
  });
  test("alertas", "sexta conta vencida", () => {
    let d = base({
      items: Array.from({ length: 6 }, (_, i) =>
        item({ id: String(i), date: "2026-12-01" }),
      ),
    });
    return (
      collectAlerts(d, "2026-12-02").filter((a) => a.type === "overdue")
        .length === 6
    );
  });
  test("alertas", "vencimento em dois dias", () =>
    pendingAlerts(base(), "2026-12-08").some((a) => a.type === "due"),
  );
  test(
    "alertas",
    "vencimento em três dias",
    () => !pendingAlerts(base(), "2026-12-07").some((a) => a.type === "due"),
  );
  test("alertas", "desativação de vencimentos", () => {
    let d = base({ alertPreferences: { due: false } });
    return !pendingAlerts(d, "2026-12-11").some((a) => a.type === "overdue");
  });
  test(
    "alertas",
    "desativação de saldo negativo",
    () =>
      !pendingAlerts(
        base({ alertPreferences: { negative: false } }),
        "2026-12-11",
      ).some((a) => a.type === "negative"),
  );
  test("integridade", "rascunho recusado mantém fonte", () => {
    let d = base();
    return (
      commitDraft(
        d,
        (x) => (x.items = []),
        () => false,
      ) === false && d.items.length === 1
    );
  });
  return out;
}
// Matrizes de fronteiras e invariantes: cada cenário tem uma entrada e um oráculo explícitos.
function auditRC3() {
  const out = [];
  const t = (module, id, fn) =>
    out.push(
      check(
        module,
        "R3-" + id,
        fn,
        "Resultado esperado confirmado em cenário sintético",
        "Resultado divergente",
      ),
    );
  const rejects = (fn) => {
    try {
      fn();
      return false;
    } catch {
      return true;
    }
  };
  const item = (o = {}) => ({
    id: "x",
    title: "Teste",
    type: "saida",
    date: "2026-12-01",
    status: "realizado",
    category: "Mercado",
    cents: 100,
    ...o,
  });
  const base = (o = {}) => ({ ...initial(), ...o });
  // Calendário civil: cada mês e os anos seculares têm oráculo explícito.
  for (const [year, days] of [
    [2024, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]],
    [2025, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]],
    [1900, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]],
    [2000, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]],
  ]) {
    for (let m = 0; m < 12; m++) {
      const prefix = `${year}-${String(m + 1).padStart(2, "0")}-`;
      t(
        "datas",
        `último dia ${year}-${m + 1}`,
        () => isISODate(prefix + days[m]) && !isISODate(prefix + (days[m] + 1)),
      );
    }
  }
  for (const [anchor, offset, expected] of [
    ["2025-01-31", 1, "2025-02-28"],
    ["2024-01-30", 1, "2024-02-29"],
    ["2024-01-29", 1, "2024-02-29"],
    ["2025-01-31", 2, "2025-03-31"],
    ["2025-03-31", 1, "2025-04-30"],
    ["2025-05-31", 1, "2025-06-30"],
    ["2025-08-31", 1, "2025-09-30"],
    ["2025-10-31", 1, "2025-11-30"],
    ["2025-12-31", 1, "2026-01-31"],
    ["2024-02-29", 12, "2025-02-28"],
    ["2099-12-31", 2, "2100-02-28"],
    ["2399-12-31", 2, "2400-02-29"],
  ])
    t(
      "datas",
      `âncora ${anchor} + ${offset}`,
      () => monthlyDate(anchor, offset) === expected,
    );
  for (const v of [
    null,
    0,
    20261201,
    "2026-00-01",
    "2026-13-01",
    "2026-12-00",
    "2026-12-32",
    "26-12-01",
    "2026-12-01T00:00:00Z",
    "2026-12-01 ",
    "2026/12/01",
    "10000-01-01",
  ])
    t("datas", `rejeita ${String(v)}`, () => !isISODate(v));
  // Conversão de reais legados e invariantes de limites.
  for (const [raw, cents] of [
    ["0.01", 1],
    ["0.09", 9],
    ["0.10", 10],
    ["0.29", 29],
    ["0.57", 57],
    ["1.01", 101],
    ["175.25", 17525],
    ["999999999", 99999999900],
  ])
    t("limites", `centavos ${raw}`, () => {
      const d = validate(initial());
      setLimit(d, "Mercado", raw);
      return limitInCents(validate(d), "Mercado") === cents;
    });
  for (const raw of [
    "1.001",
    "1e2",
    "0x10",
    "Infinity",
    "-0.01",
    null,
    true,
    [],
    {},
    "1,00",
    "999999999.01",
    " ",
  ])
    t("limites", `rejeita ${JSON.stringify(raw)}`, () =>
      rejects(() => setLimit(initial(), "Mercado", raw)),
    );
  t(
    "limites",
    "migração v1 preserva zero",
    () =>
      limitInCents(validate(base({ limits: { Mercado: 0 } })), "Mercado") === 0,
  );
  t(
    "limites",
    "migração v1 mantém centavos",
    () =>
      limitInCents(
        validate(base({ limits: { Mercado: 12.34 } })),
        "Mercado",
      ) === 1234,
  );
  t("limites", "espelho divergente rejeitado", () => {
    const d = validate(initial());
    d.limits.Mercado = 1;
    return rejects(() => validate(d));
  });
  t("limites", "ID mantém valor após renomear", () => {
    const d = validate(initial());
    setLimit(d, "Mercado", "19.99");
    renameCategory(d, "Mercado", "Feira");
    return limitInCents(validate(d), "Feira") === 1999;
  });
  t("limites", "remover elimina mapa de centavos", () => {
    const d = validate(initial()),
      id = d.categoryIds.Mercado;
    removeLimit(d, "Mercado");
    return !Object.hasOwn(validate(d).limitCentsById, id);
  });
  t("limites", "excluir categoria elimina mapa de centavos", () => {
    const d = validate(initial()),
      id = d.categoryIds.Mercado;
    removeCategory(d, "Mercado");
    return !Object.hasOwn(validate(d).limitCentsById, id);
  });
  t("limites", "ID reservado rejeitado", () =>
    rejects(() => validate(base({ categoryIds: { Mercado: "__proto__" } }))),
  );
  // Independência de tipo, situação e data em saldo atual e projetado.
  for (const [type, sign] of [
    ["entrada", 1],
    ["saida", -1],
    ["investimento", -1],
  ])
    for (const status of ["realizado", "previsto"])
      for (const date of ["2026-11-30", "2026-12-01", "2026-12-02"]) {
        t("finanças", `${type}/${status}/${date}`, () => {
          const d = base({ items: [item({ type, status, date, cents: 123 })] });
          const past = date <= "2026-12-01";
          return (
            availableTodayCents(d, "2026-12-01") ===
              (status === "realizado" && past ? sign * 123 : 0) &&
            projectedBalanceCents(d, "2026-12-01") ===
              (past ? sign * 123 : 0) &&
            balanceCents(d) === (status === "realizado" ? sign * 123 : 0)
          );
        });
      }
  for (const [spent, expected] of [
    [249, 0],
    [250, 1],
    [251, 1],
    [499, 1],
    [500, 2],
    [501, 2],
    [749, 2],
    [750, 3],
    [751, 3],
    [999, 3],
    [1000, 4],
    [1001, 4],
  ])
    t("alertas", `limiar com orçamento 1000c e gasto ${spent}c`, () => {
      const d = validate(
        base({ limits: { Mercado: 10 }, items: [item({ cents: spent })] }),
      );
      return (
        collectAlerts(d, "2026-12-01", { recordEvent: false }).filter(
          (x) => x.type === "limit",
        ).length === expected
      );
    });
  t(
    "parcelas",
    "fim do ano e fevereiro",
    () =>
      createInstallments(item({ date: "2025-12-31" }), 3)
        .map((x) => x.date)
        .join(",") === "2025-12-31,2026-01-31,2026-02-28",
  );
  t("parcelas", "não altera lançamento de origem", () => {
    const x = item();
    const prior = JSON.stringify(x);
    createInstallments(x, 3);
    return JSON.stringify(x) === prior;
  });
  t("parcelas", "cancelamento preserva atrasadas", () => {
    const d = base({
      items: createInstallments(
        item({ date: "2026-01-31", status: "previsto" }),
        3,
      ),
    });
    return (
      cancelFutureInstallments(d, "x", "2026-02-01") === 2 &&
      d.items[0].date === "2026-01-31"
    );
  });
  t("recorrências", "horizonte zero não modifica", () => {
    const d = base({ recurring: [createRecurring(item())] });
    return (
      materializeRecurring(d, "2026-12-01", 0) === 0 && d.items.length === 0
    );
  });
  t("recorrências", "horizonte acima de 120 rejeitado", () =>
    rejects(() => materializeRecurring(initial(), "2026-12-01", 121)),
  );
  t("recorrências", "idempotência por ano", () => {
    const d = base({
      recurring: [createRecurring(item({ date: "2025-12-31" }))],
    });
    materializeRecurring(d, "2026-12-01", 12);
    const n = d.items.length;
    return (
      materializeRecurring(d, "2026-12-01", 12) === 0 && n === d.items.length
    );
  });
  return out;
}
// Regressões da RC4: oráculos independentes e dados exclusivamente sintéticos.
function auditRC4() {
  const out = [];
  const t = (id, fn) =>
    out.push(
      check(
        "integridade RC4",
        id,
        fn,
        "Oráculo sintético confirmado",
        "Resultado divergente",
      ),
    );
  const item = (id, cents = 100) => ({
    id,
    title: "Teste",
    category: "Mercado",
    date: "2026-12-01",
    type: "saida",
    status: "realizado",
    cents,
  });
  t("RC4 marcador de alerta preservado na renomeação", () => {
    const d = validate({
      ...initial(),
      items: [item("x", 1000)],
      limits: { Mercado: 10 },
    });
    collectAlerts(d, "2026-12-01", { recordEvent: false });
    renameCategory(d, "Mercado", "Compras");
    return !collectAlerts(d, "2026-12-01", { recordEvent: false }).some(
      (x) => x.type === "limit",
    );
  });
  t("RC4 granular alteração individual", () => {
    const d = [item("a"), item("b")],
      n = structuredClone(d);
    n[1].cents++;
    const diff = recordDelta(d, n);
    return (
      diff.put.length === 1 &&
      diff.put[0].id === "b" &&
      diff.undoPut[0].cents === 100 &&
      !diff.remove.length
    );
  });
  t("RC4 granular inclusão e exclusão", () => {
    const diff = recordDelta([item("a")], [item("b")]);
    return (
      diff.remove[0] === "a" &&
      diff.undoRemove[0] === "b" &&
      diff.undoPut[0].id === "a"
    );
  });
  t("RC4 histórico reversível mantém ordem e saldo", () => {
    const d = validate({ ...initial(), items: [item("b"), item("a")] });
    const n = structuredClone(d);
    n.items.reverse();
    n.items[0].cents = 9;
    n.revision++;
    const prev = undoFinancial(n, makeFinancialUndo(d, n));
    return (
      prev.items.map((x) => x.id).join(",") === "b,a" &&
      balanceCents(prev) === -200 &&
      prev.revision === d.revision
    );
  });
  t("RC4 histórico fora de sequência rejeitado", () => {
    const d = validate(initial()),
      n = { ...d, revision: 1 };
    try {
      undoFinancial({ ...n, revision: 2 }, makeFinancialUndo(d, n));
      return false;
    } catch {
      return true;
    }
  });
  t("RC4 metadados sem lançamentos", () => {
    const d = validate({ ...initial(), items: [item("x")] });
    const p = splitFinancial(d),
      m = orderedMeta(p);
    return (
      !Object.hasOwn(m, "items") &&
      !Object.hasOwn(m, "recurring") &&
      decodeFinancial(m, p.items, p.recurring).items[0].id === "x"
    );
  });
  t("RC4 detecta inconsistência de índice", () => {
    try {
      orderRecords([item("x")], ["y"]);
      return false;
    } catch {
      return true;
    }
  });
  return out;
}
async function auditVerifiedBackup() {
  if (!globalThis.crypto?.subtle)
    return [
      result(
        "backup",
        "RC4 SHA-256",
        "info",
        "Não executado: WebCrypto indisponível",
      ),
    ];
  const r = [];
  const run = async (id, fn) => {
    try {
      if (!(await fn())) throw Error("Resultado divergente");
      r.push(result("backup", id, "ok", "WebCrypto em fixture sintética"));
    } catch (e) {
      r.push(result("backup", id, "fail", e.name || "Error"));
    }
  };
  const d = validate(initial());
  const e = await verifiedBackup(d);
  await run(
    "RC4 SHA-256 roundtrip",
    async () =>
      JSON.stringify(await readVerifiedBackup(e)) === JSON.stringify(d),
  );
  await run("RC4 SHA-256 detecta alteração", async () => {
    try {
      await readVerifiedBackup({ ...e, payload: e.payload + " " });
      return false;
    } catch {
      return true;
    }
  });
  await run("RC4 SHA-256 recusa revisão divergente", async () => {
    try {
      await readVerifiedBackup({ ...e, revision: e.revision + 1 });
      return false;
    } catch {
      return true;
    }
  });
  return r;
}
// Casos reproduzidos na RC4, mantidos como testes permanentes.
function auditRC5() {
  const out = [];
  const t = (id, fn) =>
    out.push(
      check(
        "integridade RC5",
        id,
        fn,
        "Oráculo sintético confirmado",
        "Resultado divergente",
      ),
    );
  const item = (i) => ({
    id: "rc5-" + i,
    title: "Teste",
    category: "Outros",
    type: "saida",
    cents: 100,
    date: "2026-11-01",
    status: "previsto",
  });
  t("RC5 5100 avisos ativos sem repetição após validação", () => {
    let d = validate({
      ...initial(),
      items: Array.from({ length: 5100 }, (_, i) => item(i)),
      alertPreferences: {
        limits: false,
        due: true,
        negative: false,
        sound: false,
        system: false,
      },
    });
    if (collectAlerts(d, "2026-12-02", { recordEvent: false }).length !== 5100)
      return false;
    d = validate(d);
    return collectAlerts(d, "2026-12-02", { recordEvent: false }).length === 0;
  });
  t("RC5 propriedades reordenadas não produzem escrita", () => {
    const a = item(1),
      b = Object.fromEntries(Object.entries(a).reverse());
    return recordDelta([a], [b]).put.length === 0;
  });
  t("RC5 alterações aninhadas detectadas", () => {
    const a = { ...item(1), extra: { values: [1, 2] } },
      b = structuredClone(a);
    b.extra.values[1] = 3;
    return recordDelta([a], [b]).put.length === 1;
  });
  t("RC5 data gregoriana 2772 combinações", () => {
    for (const y of [100, 400, 1900, 2000, 2024, 2100, 9999])
      for (let m = 1; m <= 12; m++)
        for (let day = 0; day <= 32; day++) {
          const str = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
            ref = new Date(Date.UTC(y, m - 1, day));
          if (
            isISODate(str) !==
            (ref.getUTCFullYear() === y &&
              ref.getUTCMonth() === m - 1 &&
              ref.getUTCDate() === day)
          )
            return false;
        }
    return true;
  });
  t("RC5 painel de avisos pagina 120 registros", () => {
    const d = validate(initial()),
      alerts = Array.from({ length: 120 }, (_, i) => ({
        message: "Aviso " + i,
      }));
    const html = createViews({
      data: () => d,
      alerts: () => alerts,
      alertPage: () => 1,
      tab: () => "resumo",
    }).summary();
    return (
      html.includes("data-alert-page") &&
      html.includes("Aviso 50") &&
      !html.includes("Aviso 119")
    );
  });
  t("RC5 resumo sem limites apresenta estado vazio", () =>
    createViews({
      data: () => validate({ ...initial(), limits: {} }),
      tab: () => "resumo",
    })
      .summary()
      .includes("Nenhum limite configurado"),
  );
  return out;
}
// Regressões reproduzidas na RC5; dados exclusivamente sintéticos.
function auditRC6() {
  const out = [];
  const t = (id, fn) =>
    out.push(
      check(
        "integridade RC6",
        id,
        fn,
        "Oráculo sintético confirmado",
        "Resultado divergente",
      ),
    );
  const item = (i) => ({
    id: "rc6-" + i,
    title: "Item " + i,
    type: "saida",
    date: "2026-12-01",
    status: "previsto",
    category: "Outros",
    cents: 100,
  });
  t("RC6 agenda diária pagina 121 lançamentos", () => {
    const html = createViews({
      data: () => ({
        ...initial(),
        items: Array.from({ length: 121 }, (_, i) => item(i)),
      }),
      viewMonth: () => "2026-12",
      selected: () => "2026-12-01",
      dayPage: () => 2,
    }).calendar();
    return (
      (html.match(/data-edit=/g) || []).length === 21 &&
      html.includes("Item 120")
    );
  });
  t("RC6 pagina 121 recorrências", () => {
    const html = createViews({
      data: () => ({
        ...initial(),
        recurring: Array.from({ length: 121 }, (_, i) =>
          createRecurring(item(i)),
        ),
      }),
      seriesPage: () => 2,
    }).entries();
    return (
      (html.match(/data-recurring=/g) || []).length === 42 &&
      html.includes("Item 120")
    );
  });
  t("RC6 recorrência no último mês do ano 9999", () => {
    const d = {
      ...initial(),
      recurring: [createRecurring({ ...item(1), date: "9999-12-01" })],
    };
    return (
      materializeRecurring(d, "9999-12-01") === 1 &&
      d.items[0].date === "9999-12-01"
    );
  });
  t(
    "RC6 aviso de vencimento no ano 9999",
    () =>
      pendingAlerts(
        {
          ...initial(),
          items: [{ ...item(1), date: "9999-12-31" }],
          alertPreferences: { due: true, limits: false, negative: false },
        },
        "9999-12-30",
      ).length === 1,
  );
  t("RC6 categoria Outros preservada em backup vazio", () =>
    validate({ ...initial(), categories: [], limits: {} }).categories.includes(
      "Outros",
    ),
  );
  t("RC6 delta edição com ordem preservada", () => {
    const a = item(1),
      b = item(2),
      next = { ...a, cents: 101 };
    const d = recordDelta([a, b], [next, b]);
    return (
      d.put.length === 1 &&
      d.put[0] === next &&
      d.undoPut[0] === a &&
      d.remove.length === 0
    );
  });
  return out;
}
// Regressoes RC7: apenas fixtures sintéticas.
function auditRC7() {
  const out = [];
  const t = (id, fn) =>
    out.push(
      check(
        "integridade RC7",
        id,
        fn,
        "Oráculo sintético confirmado",
        "Resultado divergente",
      ),
    );
  const item = (id, over = {}) => ({
    id,
    title: "Teste",
    type: "saida",
    date: "2026-12-01",
    status: "previsto",
    category: "Outros",
    cents: 100,
    ...over,
  });
  t("RC7 excluir categoria elimina somente seus marcadores", () => {
    const d = validate(initial());
    d.alertMarkers = [
      "limit:2026-12:Mercado:25",
      "limit:2026-12:Mercado:50",
      "negative:2026-12-01",
    ];
    removeCategory(d, "Mercado");
    return (
      d.alertMarkers.length === 1 && d.alertMarkers[0] === "negative:2026-12-01"
    );
  });
  t("RC7 colisão de ID de ocorrência impede geração parcial", () => {
    const d = initial();
    d.recurring = [createRecurring(item("serie"))];
    d.items = [item("serie:2027-01-01", { date: "2027-01-01" })];
    const before = JSON.stringify(d);
    try {
      materializeRecurring(d, "2026-12-01", 2);
      return false;
    } catch (e) {
      return /colis/i.test(e.message) && JSON.stringify(d) === before;
    }
  });
  t("RC7 colisão de ID inicial não passa silenciosamente", () => {
    const d = initial();
    d.recurring = [createRecurring(item("serie"))];
    d.items = [item("serie")];
    try {
      materializeRecurring(d, "2026-12-01", 1);
      return false;
    } catch (e) {
      return /colis/i.test(e.message);
    }
  });
  t("RC7 ocorrência inicial editada segue idempotente", () => {
    const d = initial();
    d.recurring = [createRecurring(item("serie"))];
    d.items = [item("serie", { date: "2026-12-03", recurringId: "serie" })];
    return (
      materializeRecurring(d, "2026-12-01", 2) === 1 &&
      d.items.length === 2 &&
      materializeRecurring(d, "2026-12-01", 2) === 0
    );
  });
  t(
    "RC7 decimal de lançamento conserva 29 centavos",
    () =>
      decimalCents("0.29") === 29 && decimalCents("999999999") === 99999999900,
  );
  t("RC7 decimal rejeita expoente e excesso de casas", () =>
    [
      "1e2",
      "0.001",
      "0",
      "-1",
      "NaN",
      "Infinity",
      "1,50",
      "999999999.01",
    ].every((v) => {
      try {
        decimalCents(v);
        return false;
      } catch {
        return true;
      }
    }),
  );
  return out;
}
// Regressões RC8: oráculos explícitos, sem dados reais.
function auditRC8() {
  const out = [];
  const t = (id, fn) =>
    out.push(
      check(
        "integridade RC8",
        id,
        fn,
        "Oráculo confirmado",
        "Resultado divergente",
      ),
    );
  const item = (
    type,
    cents,
    date,
    status = "realizado",
    category = "Mercado",
  ) => ({ type, cents, date, status, category });
  const d = {
    items: [
      item("entrada", 10000, "2026-11-30"),
      item("entrada", 50000, "2026-12-01"),
      item("saida", 12345, "2026-12-02"),
      item("investimento", 5000, "2026-12-02"),
      item("saida", 2000, "2026-12-05", "previsto"),
      item("entrada", 1000, "2027-01-01"),
    ],
  };
  t("RC8 conciliação de saldo mensal", () => {
    const s = financialSnapshot(d, "2026-12-03", "2026-12", "2026-12-31");
    return (
      s.opening === 10000 &&
      s.entrada === 50000 &&
      s.saida === 12345 &&
      s.investimento === 5000 &&
      s.closing === 42655 &&
      s.available === 42655 &&
      s.projected === 40655 &&
      s.categories.get("Mercado") === 12345
    );
  });
  t("RC8 base vazia", () => {
    const s = financialSnapshot({ items: [] }, "2026-12-03", "2026-12");
    return s.available === 0 && s.closing === 0 && s.projected === 0;
  });
  t(
    "RC8 NaN não aparece como zero",
    () =>
      formatCents(NaN) === "Valor inválido" &&
      formatCents(Infinity) === "Valor inválido" &&
      formatCents(1.1) === "Valor inválido",
  );
  t(
    "RC8 centavos exatos",
    () =>
      formatCents(29).endsWith("0,29") &&
      formatCents(-29).endsWith("0,29") &&
      formatCents(-29).startsWith("-"),
  );
  t("RC8 categorias conciliadas", () => {
    const s = financialSnapshot(d, "2026-12-03", "2026-12");
    return [...s.categories.values()].reduce((a, b) => a + b, 0) === s.saida;
  });
  return out;
}

// Verifica a precisão da apresentação e a rejeição antes da soma.
function auditRC9() {
  const baseItem = { type: "entrada", status: "realizado", date: "2026-12-01" };
  return [
    check(
      "finanças",
      "RC9 formatação no limite seguro",
      () =>
        formatCents(Number.MAX_SAFE_INTEGER).endsWith("90.071.992.547.409,91"),
      "Centavos preservados",
      "Centavos divergentes",
    ),
    check(
      "finanças",
      "RC9 data de projeção dentro do calendário",
      () =>
        isProjectionDate("2026-12-03", "2026-12-03") &&
        !isProjectionDate("10000-01-01", "2026-12-03") &&
        !isProjectionDate("2026-12-02", "2026-12-03"),
      "Data válida a partir de hoje",
      "Data inválida aceita",
    ),
    check(
      "finanças",
      "RC9 rejeita centavos fracionários que somam inteiro",
      () => {
        try {
          financialSnapshot(
            {
              items: [
                { ...baseItem, cents: 1.25 },
                { ...baseItem, cents: 1.75 },
              ],
            },
            "2026-12-01",
            "2026-12",
          );
          return false;
        } catch (error) {
          return error.message === "Lançamento inválido no cálculo financeiro";
        }
      },
      "Itens inválidos rejeitados",
      "Agregação inválida",
    ),
  ];
}

// Verifica a resposta pública ao conjunto de falhas de armazenamento.
function auditRC10() {
  return [
    check(
      "armazenamento",
      "RC10 mensagens de escrita sem detalhes internos",
      () => {
        const message = (name) =>
          financialSaveMessage(new DOMException("detalhe interno", name));
        return (
          message("QuotaExceededError").includes("espaço") &&
          message("AbortError").includes("interrompida") &&
          message("InvalidStateError").includes("indisponível") &&
          !message("UnknownError").includes("detalhe interno")
        );
      },
      "Mensagens de erro direcionam a recuperação",
      "Mensagem de recuperação incorreta",
    ),
  ];
}

// Compara o fechamento de relatório com um resultado sintético conhecido.
function auditReports() {
  const data = {
    items: [
      {
        id: "qa1",
        title: "Entrada",
        date: "2026-12-01",
        cents: 100,
        type: "entrada",
        status: "realizado",
        category: "Outros",
      },
      {
        id: "qa2",
        title: "Aporte",
        date: "2026-12-02",
        cents: 29,
        type: "investimento",
        status: "realizado",
        category: "Outros",
      },
      {
        id: "qa3",
        title: "Previsão",
        date: "2026-12-03",
        cents: 1,
        type: "saida",
        status: "previsto",
        category: "Outros",
      },
    ],
    revision: 1,
  };
  return [
    check(
      "relatorios",
      "RC11 concilia fechamento e previsão",
      () => {
        const r = buildFinancialReport(data, {
          first: "2026-12-01",
          last: "2026-12-31",
          cutoff: "2026-12-03",
        });
        return (
          r.totals.closing === 71 &&
          r.totals.projected === 70 &&
          r.totals.investimento === 29 &&
          r.rows.length === 3
        );
      },
      "Centavos conciliados",
      "Divergência no relatório",
    ),
  ];
}

// Exercita a separação dos períodos em uma virada de ano real.
function auditBudget() {
  return [
    check(
      "limites",
      "RC12 semana cruza o ano com consumo separado",
      () => {
        const data = validate(initial());
        data.items = [
          {
            id: "s",
            title: "Despesa sintética",
            type: "saida",
            status: "realizado",
            date: "2024-12-31",
            cents: 29,
            category: "Mercado",
          },
        ];
        weeklyLimit(data, "Mercado", "175");
        const row = budgetSnapshot(data, "2025-01-01").rows.find(
          (x) => x.name === "Mercado",
        );
        return row.weekSpent === 29 && row.spent === 0 && row.weekly === 17500;
      },
      "Semana e mês conciliados",
      "Consumo incorreto",
    ),
  ];
}

// Posição inicial e meta não debitem o caixa.
function auditPortfolio() {
  return [
    check(
      "investimentos",
      "RC13 posição inicial sem efeito no caixa",
      () => {
        const data = initial();
        savePortfolioAccount(data, {
          name: "Teste",
          goal: "Reserva",
          target: "20",
        });
        changePortfolioEvent(data, {
          accountId: data.portfolio.accounts[0].id,
          type: "abertura",
          date: "2026-12-03",
          amount: "30",
        });
        return (
          balanceCents(validate(data)) === 0 &&
          portfolioPosition(data, "2026-12-03")[0].balance === 3000
        );
      },
      "Posição e caixa independentes",
      "Movimento de caixa inesperado",
    ),
  ];
}

// Regresões RC16: regras patrimoniais e isolamento de eventos sintéticos.
function auditRC16() {
  const run = (id, fn) => check("RC16", id, fn, "Resultado conferido", "Resultado divergente");
  const fixture = () => {
    const data = validate(initial());
    savePortfolioAccount(data, { name: "Conta teste", goal: "Reserva" });
    const accountId = data.portfolio.accounts[0].id;
    changePortfolioEvent(data, { accountId, type: "abertura", date: "2026-12-01", amount: "100" });
    changePortfolioEvent(data, { accountId, type: "aporte", date: "2026-12-02", amount: "20" });
    changePortfolioEvent(data, { accountId, type: "resgate", date: "2026-12-03", amount: "10" });
    return { data, accountId };
  };
  return [
    run("exclusão sem ID não remove movimento", () => {
      const { data } = fixture(); const before = JSON.stringify(data);
      try { changePortfolioEvent(data, { remove: true }); return false; }
      catch { return JSON.stringify(data) === before; }
    }),
    run("renomeação sincroniza transferências sem mudar caixa", () => {
      const { data, accountId } = fixture(); const before = balanceCents(data);
      savePortfolioAccount(data, { id: accountId, name: "Nova conta", goal: "Reserva" });
      return balanceCents(validate(data)) === before && data.items.every(x => x.title.endsWith("Nova conta"));
    }),
    run("mesmo dia independe da ordem de importação", () => {
      const { data } = fixture();
      data.portfolio.events[0].date = "2026-12-02";
      const withdrawal = data.portfolio.events[2]; withdrawal.date = "2026-12-02";
      data.items.find(i => i.portfolioEventId === withdrawal.id).date = withdrawal.date;
      data.portfolio.events.reverse();
      return portfolioPosition(validate(data), "2026-12-02")[0].balance === 11000;
    }),
    run("saldo negativo em dia anterior permanece proibido", () => {
      const { data } = fixture(); const withdrawal = data.portfolio.events[2];
      withdrawal.date = "2026-11-30";
      data.items.find(i => i.portfolioEventId === withdrawal.id).date = withdrawal.date;
      try { validate(data); return false; } catch { return true; }
    }),
    run("cenário sintético não polui o log operacional", () => {
      const before = JSON.stringify(records()); const data = validate(initial());
      setLimit(data, "Mercado", "100");
      data.items.push({ id: "qa-rc16", date: "2026-12-02", title: "Teste", category: "Mercado", cents: 10000, type: "saida", status: "realizado" });
      const alerts = collectAlerts(data, "2026-12-03");
      return alerts.some(a => a.type === "limit") && JSON.stringify(records()) === before;
    }),
    run("aporte e resgate reconciliam caixa e relatório", () => {
      const { data } = fixture(); const normalized = validate(data);
      const report = buildFinancialReport(normalized, { first: "2026-12-01", last: "2026-12-31", cutoff: "2026-12-03" });
      return report.totals.investimento === 2000 && report.totals.resgate === 1000 && report.totals.entrada === 0 && report.totals.closing === -1000 && portfolioPosition(normalized, "2026-12-03")[0].balance === 11000;
    }),
  ];
}

