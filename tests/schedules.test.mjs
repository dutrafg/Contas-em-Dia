import test from "node:test";
import assert from "node:assert/strict";
import {
  monthlyDate,
  createInstallments,
  createRecurring,
  materializeRecurring,
  stopRecurring,
  pauseRecurring,
  resumeRecurring,
  cancelFutureInstallments,
  excludeRecurringOccurrence,
} from "../src/modules/schedules.js";

// Confere ajuste do dia em meses curtos e em ano bissexto.
test("parcelas usam o último dia disponível em meses curtos", () => {
  assert.equal(monthlyDate("2026-01-31", 1), "2026-02-28");
  assert.equal(monthlyDate("2024-01-31", 1), "2024-02-29");
  assert.equal(monthlyDate("2026-01-31", 2), "2026-03-31");
  assert.throws(() => monthlyDate("2026-02-30", 1), /data válida/);
});

test("pausar e retomar recorrência preserva a série e não duplica previsões", () => {
  const series = createRecurring({
    id: "conta-mensal",
    title: "Internet",
    type: "saida",
    cents: 5000,
    date: "2026-12-10",
    category: "Contas",
    notes: "",
  });
  const data = { recurring: [series], items: [] };
  materializeRecurring(data, "2026-12-01", 2);
  assert.equal(pauseRecurring(data, series.id, "2026-12-01"), true);
  assert.equal(data.recurring.length, 1);
  assert.equal(data.items.length, 0);
  resumeRecurring(data, series.id, "2026-12-01");
  assert.ok(data.items.length >= 2);
  const currentCount = data.items.length;
  assert.equal(materializeRecurring(data, "2026-12-01"), 0);
  assert.equal(data.items.length, currentCount);
});

test("cancelamento de parcelas futuras mantém lançamentos já realizados", () => {
  const rows = createInstallments(
    {
      id: "compra",
      type: "saida",
      cents: 1000,
      date: "2026-12-01",
      status: "realizado",
    },
    3,
  );
  rows[1].status = "realizado";
  const data = { items: rows };
  assert.equal(cancelFutureInstallments(data, "compra", "2026-12-01"), 1);
  assert.equal(data.items.length, 2);
  assert.ok(data.items.every((row) => row.status === "realizado"));
});

// Confere que uma ocorrência removida permanece excluída nas próximas gerações.
test("excluir uma ocorrência recorrente não a recria", () => {
  const series = createRecurring({
    id: "conta-excluida",
    title: "Energia",
    type: "saida",
    cents: 8000,
    date: "2026-12-08",
    category: "Contas",
    notes: "",
  });
  const data = { recurring: [series], items: [] };
  materializeRecurring(data, "2026-12-01", 1);
  const occurrence = data.items.find((item) => item.date === "2026-12-08");
  assert.ok(excludeRecurringOccurrence(data, occurrence));
  data.items = data.items.filter((item) => item.id !== occurrence.id);
  assert.equal(materializeRecurring(data, "2026-12-01", 1), 0);
});

// Garante que a ocorrência inicial registrada não seja duplicada pela série.
test("série ignora a ocorrência inicial já salva e cria as próximas", () => {
  const series = createRecurring({
    id: "conta-inicial",
    title: "Energia",
    type: "saida",
    cents: 8000,
    date: "2026-12-08",
    category: "Contas",
    notes: "",
  });
  const initial = {
    id: series.id,
    recurringId: series.id,
    title: series.title,
    type: series.type,
    cents: series.cents,
    date: series.anchor,
    category: series.category,
    status: "realizado",
  };
  const data = { recurring: [series], items: [initial] };

  assert.equal(materializeRecurring(data, "2026-12-01", 2), 1);
  assert.equal(
    data.items.filter((item) => item.date === series.anchor).length,
    1,
  );
  assert.ok(data.items.some((item) => item.date === "2027-01-08"));
});

// Confere que valores ajustados à mão sobrevivem à pausa e à retomada.
test("pausar recorrência preserva previsão que a pessoa editou", () => {
  const series = createRecurring({
    id: "conta-ajustada",
    title: "Internet",
    type: "saida",
    cents: 5000,
    date: "2026-12-10",
    category: "Contas",
    notes: "",
  });
  const data = { recurring: [series], items: [] };
  materializeRecurring(data, "2026-12-01", 1);
  const forecast = data.items.find((item) => item.date === "2026-12-10");
  forecast.cents = 6000;
  pauseRecurring(data, series.id, "2026-12-01");
  assert.equal(data.items[0].cents, 6000);
  resumeRecurring(data, series.id, "2026-12-01");
  assert.equal(data.items[0].cents, 6000);
});

test("parcelas são únicas, mensais e identificadas pelo grupo", () => {
  globalThis.crypto ??= { randomUUID: () => Math.random().toString(36) };
  const installments = createInstallments(
    {
      id: "compra-1",
      type: "saida",
      cents: 10000,
      date: "2026-01-31",
      status: "realizado",
    },
    3,
  );
  assert.deepEqual(
    installments.map((item) => item.date),
    ["2026-01-31", "2026-02-28", "2026-03-31"],
  );
  assert.deepEqual(
    installments.map((item) => item.status),
    ["realizado", "previsto", "previsto"],
  );
  assert.ok(
    installments.every((item) => item.installment.groupId === "compra-1"),
  );
  assert.throws(
    () => createInstallments({ type: "entrada", date: "2026-01-01" }, 3),
    /despesas/,
  );
});

test("recorrências não duplicam ocorrências e podem encerrar previsões futuras", () => {
  const series = createRecurring({
    id: "salario-serie",
    title: "Salário",
    type: "entrada",
    cents: 300000,
    date: "2026-12-05",
    category: "Salário",
    notes: "",
  });
  const data = { recurring: [series], items: [] };
  assert.equal(materializeRecurring(data, "2026-12-01", 2), 2);
  assert.equal(materializeRecurring(data, "2026-12-01", 2), 0);
  const first = data.items[0];
  first.status = "realizado";
  stopRecurring(data, series.id, "2026-12-01");
  assert.deepEqual(
    data.items.map((item) => item.id),
    [first.id],
  );
  assert.equal(data.items[0].status, "realizado");
  assert.equal(data.recurring.length, 1);
  assert.equal(data.recurring[0].endedAt, "2026-12-01");
});
