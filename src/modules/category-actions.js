import {
  addCategory,
  renameCategory,
  removeCategory,
  removeLimit,
  setLimit,
} from "./categories.js";
import { log } from "../core/logger.js";

// Atualiza o seletor sem fechar o lançamento que o usuário está preenchendo.
function refreshSelect(select, categories, selected) {
  select.replaceChildren(...categories.map((name) => new Option(name, name)));
  select.value = selected;
}

// Ativa criação, renomeação e exclusão dentro do formulário de lançamento.
export function bindCategoryPicker(ctx) {
  const select = document.querySelector('#entry-form [name="category"]');
  const tools = document.querySelector("#category-tools");
  const input = document.querySelector("#category-name");
  const toggle = document.querySelector("#edit-categories");
  toggle.onclick = () => {
    tools.hidden = !tools.hidden;
    toggle.setAttribute("aria-expanded", String(!tools.hidden));
    if (!tools.hidden) input.focus();
  };
  // Persiste a alteração sem reconstruir o diálogo e perder os campos preenchidos.
  function change(action, callback) {
    try {
      const selected = callback();
      if (!ctx.store(false)) return;
      refreshSelect(select, ctx.data().categories, selected);
      ctx.onChanged();
      input.value = "";
      log("categorias", action);
      ctx.toast("Categoria atualizada");
    } catch (error) {
      log("categorias", "change_failed", "warning", { message: error.message });
      ctx.toast(error.message);
    }
  }
  document.querySelector("#category-add").onclick = () =>
    change("created", () => addCategory(ctx.data(), input.value));
  document.querySelector("#category-rename").onclick = () =>
    change("renamed", () =>
      renameCategory(ctx.data(), select.value, input.value),
    );
  document.querySelector("#category-remove").onclick = () => {
    const name = select.value;
    if (!confirm(`Excluir a categoria ${name}?`)) return;
    change("removed", () => {
      removeCategory(ctx.data(), name);
      return "Outros";
    });
  };
}

// Conecta edição de categorias e limites na página de orçamento.
export function bindBudgetEditor(ctx) {
  const data = () => ctx.data();
  document.querySelector("#add-limit-row")?.addEventListener("click", () => {
    const select = document.querySelector("#add-limit-category");
    const name = select.value;
    if (!name) return ctx.toast("Escolha uma categoria para incluir");
    const host = document.querySelector("#new-limit-rows");
    const label = document.createElement("label");
    const wrapper = document.createElement("span");
    const input = document.createElement("input");
    const remove = document.createElement("button");
    label.className = "new-limit-row";
    wrapper.className = "inline-limit";
    input.type = "number";
    input.min = "0";
    input.max = "999999999";
    input.step = "0.01";
    input.inputMode = "decimal";
    input.placeholder = "Sem limite";
    input.dataset.newLimit = name;
    input.setAttribute("aria-label", `Limite mensal para ${name}`);
    remove.type = "button";
    remove.dataset.removeLimit = name;
    remove.textContent = "Remover";
    label.append(document.createTextNode(name), wrapper);
    wrapper.append(input, remove);
    host.append(label);
    [...select.options].find((option) => option.value === name)?.remove();
    select.value = "";
    document.querySelector("#add-limit-row").disabled =
      select.options.length <= 1;
    input.focus();
  });
  document.querySelector("#limit-form")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-limit]");
    if (!button) return;
    const name = button.dataset.removeLimit;
    button.closest("label").remove();
    const select = document.querySelector("#add-limit-category");
    if (![...select.options].some((option) => option.value === name))
      select.add(new Option(name, name));
    select.value = "";
    document.querySelector("#add-limit-row").disabled = false;
  });
  document.querySelector("#limit-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const previous = structuredClone(data());
    try {
      const form = event.currentTarget;
      const retainedLimits = new Set(
        [...form.querySelectorAll("[data-limit]")].map(
          (input) => input.dataset.limit,
        ),
      );
      for (const name of Object.keys(data().limits))
        if (!retainedLimits.has(name)) removeLimit(data(), name);
      for (const input of event.currentTarget.querySelectorAll("[data-limit]"))
        setLimit(data(), input.dataset.limit, input.value);
      for (const input of event.currentTarget.querySelectorAll(
        "[data-new-limit]",
      ))
        if (input.value.trim() !== "")
          setLimit(data(), input.dataset.newLimit, input.value);
      if (!ctx.store())
        throw Error(
          "Não foi possível salvar. Confira o armazenamento e tente novamente.",
        );
      log("limites", "all_saved", "info", {
        categories: Object.keys(data().limits).length,
      });
      ctx.toast("Todos os limites foram salvos");
    } catch (error) {
      Object.assign(data(), previous);
      log("limites", "save_failed", "error", { message: error.message });
      ctx.toast(error.message);
    }
  });
  document
    .querySelector("#add-category-form")
    ?.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const name = addCategory(
          data(),
          new FormData(event.currentTarget).get("name"),
        );
        log("categorias", "created");
        if (ctx.store()) ctx.toast(`Categoria ${name} criada`);
      } catch (error) {
        ctx.toast(error.message);
      }
    });
  document.querySelectorAll("[data-rename]").forEach(
    (button) =>
      (button.onclick = () => {
        const oldName = button.dataset.rename;
        const name = prompt("Novo nome da categoria:", oldName);
        if (name === null) return;
        try {
          renameCategory(data(), oldName, name);
          log("categorias", "renamed");
          if (ctx.store())
            ctx.toast("Categoria renomeada e histórico atualizado");
        } catch (error) {
          ctx.toast(error.message);
        }
      }),
  );
  document.querySelectorAll("[data-remove]").forEach(
    (button) =>
      (button.onclick = () => {
        const name = button.dataset.remove;
        if (!confirm(`Excluir a categoria ${name}?`)) return;
        try {
          removeCategory(data(), name);
          log("categorias", "removed");
          if (ctx.store()) ctx.toast("Categoria excluída");
        } catch (error) {
          ctx.toast(error.message);
        }
      }),
  );
}
