var DEFAULT_CATEGORIES = [
  "Outros",
  "Mercado",
  "Cart\xE3o de cr\xE9dito",
  "Moradia",
  "Contas",
  "Transporte",
  "Sa\xFAde",
  "Lazer",
  "Sal\xE1rio",
  "Investimentos",
];
function normalizeCategories(data2) {
  const values = Array.isArray(data2.categories)
    ? data2.categories
    : DEFAULT_CATEGORIES;
  const referenced = [
    ...data2.items.map((item) => item.category),
    ...Object.keys(data2.limits),
    ...(data2.recurring ?? []).flatMap((series) => [
      series.category,
      ...(series.terms || []).map((t) => t.category),
    ]),
  ];
  data2.categories = [
    .../* @__PURE__ */ new Set([...values, ...referenced, "Outros"]),
  ];
  if (data2.categories.length > 500)
    throw Error("O backup excede o limite de 500 categorias");
  // IDs persistem nas renomeações; nomes permanecem no formato de backup v1.
  const previous = data2.categoryIds || {};
  const ids = new Set();
  data2.categoryIds = Object.fromEntries(
    data2.categories.map((name) => {
      const id = Object.hasOwn(previous, name) ? previous[name] : newId();
      if (
        typeof id !== "string" ||
        !id ||
        id.length > 120 ||
        ["__proto__", "constructor", "prototype"].includes(id) ||
        ids.has(id)
      )
        throw Error("Identificador de categoria inválido ou duplicado");
      ids.add(id);
      return [name, id];
    }),
  );
  for (const item of [
    ...data2.items,
    ...(data2.recurring || []),
    ...(data2.recurring || []).flatMap((s) => s.terms || []),
  ]) {
    if (
      item.categoryId !== undefined &&
      item.categoryId !== data2.categoryIds[item.category]
    )
      throw Error("Vínculo de categoria inconsistente");
    item.categoryId = data2.categoryIds[item.category];
  }
  return data2;
}
function categoryName(value2, categories, current = null) {
  const name = String(value2 ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name || name.length > 45)
    throw Error("Use um nome de 1 a 45 caracteres");
  if (["__proto__", "constructor", "prototype"].includes(name.toLowerCase()))
    throw Error("Esse nome n\xE3o pode ser usado como categoria");
  if (
    categories.some(
      (item) =>
        item !== current &&
        item.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"),
    )
  )
    throw Error("Essa categoria j\xE1 existe");
  return name;
}
function addCategory(data2, value2) {
  const name = categoryName(value2, data2.categories);
  if (data2.categories.length >= 500)
    throw Error("Limite de 500 categorias atingido");
  data2.categories.push(name);
  if (data2.categoryIds)
    Object.defineProperty(data2.categoryIds, name, {
      value: newId(),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return name;
}
function renameCategory(data2, oldName, value2) {
  if (oldName === "Outros")
    throw Error("A categoria Outros \xE9 necess\xE1ria");
  if (!data2.categories.includes(oldName))
    throw Error("Categoria n\xE3o encontrada");
  const name = categoryName(value2, data2.categories, oldName);
  if (name === oldName) return name;
  data2.categories = data2.categories.map((item) =>
    item === oldName ? name : item,
  );
  if (data2.categoryIds && Object.hasOwn(data2.categoryIds, oldName)) {
    Object.defineProperty(data2.categoryIds, name, {
      value: data2.categoryIds[oldName],
      enumerable: true,
      writable: true,
      configurable: true,
    });
    delete data2.categoryIds[oldName];
  }
  data2.items.forEach((item) => {
    if (item.category === oldName) item.category = name;
  });
  for (const series of data2.recurring ?? []) {
    if (series.category === oldName) series.category = name;
    for (const t of series.terms || [])
      if (t.category === oldName) t.category = name;
  }
  if (Object.hasOwn(data2.limits, oldName)) {
    data2.limits[name] = data2.limits[oldName];
    delete data2.limits[oldName];
  }
  // Migra o marcador sem emitir novamente um alerta já reconhecido.
  data2.alertMarkers = (data2.alertMarkers || []).map((m) =>
    m.startsWith("limit:") && m.slice(14, m.lastIndexOf(":")) === oldName
      ? m.slice(0, 14) + name + m.slice(m.lastIndexOf(":"))
      : m,
  );
  return name;
}
function removeCategory(data2, name) {
  if (name === "Outros") throw Error("A categoria Outros \xE9 necess\xE1ria");
  if (!data2.categories.includes(name))
    throw Error("Categoria n\xE3o encontrada");
  if (data2.items.some((item) => item.category === name))
    throw Error(
      "Esta categoria tem lan\xE7amentos. Renomeie-a para manter o hist\xF3rico.",
    );
  if (
    (data2.recurring ?? []).some(
      (series) =>
        series.category === name ||
        (series.terms || []).some((t) => t.category === name),
    )
  )
    throw Error(
      "Esta categoria tem recorr\xEAncias. Renomeie-a para manter os v\xEDnculos.",
    );
  data2.categories = data2.categories.filter((item) => item !== name);
  delete data2.limits[name];
  data2.alertMarkers = (data2.alertMarkers || []).filter(
    (m) => !m.startsWith("limit:") || m.slice(14, m.lastIndexOf(":")) !== name,
  );
  if (data2.limitCentsById && data2.categoryIds?.[name])
    delete data2.limitCentsById[data2.categoryIds[name]];
  if (data2.weeklyLimitCentsById)
    delete data2.weeklyLimitCentsById[data2.categoryIds?.[name]];
  if (data2.categoryIds) delete data2.categoryIds[name];
}
function limitInCents(data2, name) {
  const id = data2.categoryIds?.[name];
  if (id && data2.limitCentsById && Object.hasOwn(data2.limitCentsById, id))
    return data2.limitCentsById[id];
  return Math.round(Number(data2.limits?.[name] || 0) * 100);
}
// O navegador normaliza o campo numérico para ponto decimal. Conversão exata, sem expoente.
function decimalCents(raw, allowZero = false) {
  if (!["number", "string"].includes(typeof raw))
    throw Error("Informe um valor decimal válido");
  const text = String(raw).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text))
    throw Error("Informe um valor com até duas casas decimais, sem expoente");
  const [integer, fraction = ""] = text.split(".");
  const cents = Number(integer) * 100 + Number(fraction.padEnd(2, "0"));
  if (
    !Number.isSafeInteger(cents) ||
    cents > MAX_ITEM_CENTS ||
    cents < (allowZero ? 0 : 1)
  )
    throw Error("Informe um valor válido");
  return cents;
}
function setLimit(data2, name, raw) {
  if (!data2.categories.includes(name))
    throw Error("Selecione uma categoria v\xE1lida");
  const cents = decimalCents(raw, true);
  const rounded = cents / 100;
  if (data2.limits[name] !== rounded)
    data2.alertMarkers = (data2.alertMarkers || []).filter(
      (m) =>
        !m.startsWith(`limit:`) || m.slice(14, m.lastIndexOf(":")) !== name,
    );
  Object.defineProperty(data2.limits, name, {
    value: rounded,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  if (data2.limitCentsById && data2.categoryIds?.[name])
    data2.limitCentsById[data2.categoryIds[name]] = cents;
}
function removeLimit(data2, name) {
  if (!data2.categories.includes(name))
    throw Error("Categoria n\xE3o encontrada");
  data2.alertMarkers = (data2.alertMarkers || []).filter(
    (m) => !m.startsWith("limit:") || m.slice(14, m.lastIndexOf(":")) !== name,
  );
  if (data2.limitCentsById && data2.categoryIds?.[name])
    delete data2.limitCentsById[data2.categoryIds[name]];
  if (data2.weeklyLimitCentsById)
    delete data2.weeklyLimitCentsById[data2.categoryIds?.[name]];
  return delete data2.limits[name];
}
