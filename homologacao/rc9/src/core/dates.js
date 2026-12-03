function localISODate(date = /* @__PURE__ */ new Date()) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month3 = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month3}-${day}`;
}
function isISODate(value2) {
  if (typeof value2 !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value2))
    return false;
  const year = Number(value2.slice(0, 4)),
    month3 = Number(value2.slice(5, 7)),
    day = Number(value2.slice(8, 10));
  // Mantém o intervalo aceito pelo esquema legado (100–9999).
  if (year < 100 || month3 < 1 || month3 > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    day <=
    (month3 === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month3) ? 30 : 31)
  );
}

// A interface de previsão aceita somente datas civis a partir de hoje.
function isProjectionDate(value, today) {
  return isISODate(value) && value >= today;
}
