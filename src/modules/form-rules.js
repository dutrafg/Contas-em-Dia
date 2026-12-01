// Oculta, desabilita e limpa campos que não se aplicam a um aporte.
export function updateScheduleAvailability(
  type,
  fieldset,
  recurring,
  installmentCount,
) {
  const unavailable = type === "investimento";
  if (fieldset) {
    fieldset.hidden = unavailable;
    fieldset.disabled = unavailable;
  }
  if (unavailable) {
    if (recurring) recurring.checked = false;
    if (installmentCount) installmentCount.value = "1";
  }
  return !unavailable;
}
