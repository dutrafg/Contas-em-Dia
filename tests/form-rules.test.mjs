import test from "node:test";
import assert from "node:assert/strict";
import { updateScheduleAvailability } from "../src/modules/form-rules.js";

// Garante que um aporte nunca guarde opções incompatíveis do formulário.
test("aportes escondem repetição e parcelas e limpam seus valores", () => {
  const fieldset = { hidden: false, disabled: false };
  const recurring = { checked: true };
  const installments = { value: "4" };

  assert.equal(
    updateScheduleAvailability(
      "investimento",
      fieldset,
      recurring,
      installments,
    ),
    false,
  );
  assert.deepEqual(fieldset, { hidden: true, disabled: true });
  assert.equal(recurring.checked, false);
  assert.equal(installments.value, "1");
});

// Confere que entrada e despesa mantêm os controles de recorrência disponíveis.
test("entradas e despesas podem usar repetição e parcelas", () => {
  for (const type of ["entrada", "saida"]) {
    const fieldset = { hidden: true, disabled: true };
    assert.equal(updateScheduleAvailability(type, fieldset, null, null), true);
    assert.deepEqual(fieldset, { hidden: false, disabled: false });
  }
});
