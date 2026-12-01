// Categorias iniciais preservam os registros criados antes da personalização.
export const DEFAULT_CATEGORIES = [
  "Outros",
  "Mercado",
  "Cartão de crédito",
  "Moradia",
  "Contas",
  "Transporte",
  "Saúde",
  "Lazer",
  "Salário",
  "Investimentos",
];

// Completa backups antigos sem descartar categorias presentes nos lançamentos.
export function normalizeCategories(data) {
  const values = Array.isArray(data.categories)
    ? data.categories
    : DEFAULT_CATEGORIES;
  data.categories = [
    ...new Set([
      ...values,
      ...data.items.map((item) => item.category),
      ...Object.keys(data.limits),
    ]),
  ];
  return data;
}

// Limita nomes, espaços e duplicações antes de salvar uma categoria.
export function categoryName(value, categories, current = null) {
  const name = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name || name.length > 45)
    throw Error("Use um nome de 1 a 45 caracteres");
  if (
    categories.some(
      (item) =>
        item !== current &&
        item.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"),
    )
  )
    throw Error("Essa categoria já existe");
  return name;
}

// Acrescenta uma categoria e devolve seu nome normalizado.
export function addCategory(data, value) {
  const name = categoryName(value, data.categories);
  data.categories.push(name);
  return name;
}

// Renomeia uma categoria e atualiza todos os lançamentos e limites ligados a ela.
export function renameCategory(data, oldName, value) {
  if (oldName === "Outros") throw Error("A categoria Outros é necessária");
  if (!data.categories.includes(oldName))
    throw Error("Categoria não encontrada");
  const name = categoryName(value, data.categories, oldName);
  if (name === oldName) return name;
  data.categories = data.categories.map((item) =>
    item === oldName ? name : item,
  );
  data.items.forEach((item) => {
    if (item.category === oldName) item.category = name;
  });
  if (Object.hasOwn(data.limits, oldName)) {
    data.limits[name] = data.limits[oldName];
    delete data.limits[oldName];
  }
  return name;
}

// Remove somente categorias sem lançamentos para preservar o histórico financeiro.
export function removeCategory(data, name) {
  if (name === "Outros") throw Error("A categoria Outros é necessária");
  if (!data.categories.includes(name)) throw Error("Categoria não encontrada");
  if (data.items.some((item) => item.category === name))
    throw Error(
      "Esta categoria tem lançamentos. Renomeie-a para manter o histórico.",
    );
  data.categories = data.categories.filter((item) => item !== name);
  delete data.limits[name];
}

// Salva um teto mensal para qualquer categoria existente.
export function setLimit(data, name, raw) {
  if (!data.categories.includes(name))
    throw Error("Selecione uma categoria válida");
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999)
    throw Error("Informe um limite válido");
  data.limits[name] = Math.round(amount * 100) / 100;
}

// Tira uma categoria do orçamento sem apagar a categoria nem seu histórico.
export function removeLimit(data, name) {
  if (!data.categories.includes(name)) throw Error("Categoria não encontrada");
  return delete data.limits[name];
}
