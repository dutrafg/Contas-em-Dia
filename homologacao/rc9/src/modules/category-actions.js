  function refreshSelect(select, categories, selected2) {
    select.replaceChildren(...categories.map((name) => new Option(name, name)));
    select.value = selected2;
  }
  function bindCategoryPicker(ctx) {
    const select = document.querySelector('#entry-form [name="category"]');
    const tools = document.querySelector("#category-tools");
    const input = document.querySelector("#category-name");
    const toggle = document.querySelector("#edit-categories");
    toggle.onclick = () => {
      tools.hidden = !tools.hidden;
      toggle.setAttribute("aria-expanded", String(!tools.hidden));
      if (!tools.hidden) input.focus();
    };
    async function change(action, callback) {
      try {
        const draft = structuredClone(ctx.data());
        const selected2 = callback(draft);
        if (!await ctx.store(false,draft)) return;
        refreshSelect(select, ctx.data().categories, selected2);
        ctx.onChanged();
        input.value = "";
        log("categorias", action);
        ctx.toast("Categoria atualizada");
      } catch (error) {
        log("categorias", "change_failed", "warning", { message: error.message });
        ctx.toast(error.message);
      }
    }
    document.querySelector("#category-add").onclick = () => change("created", (draft) => addCategory(draft, input.value));
    document.querySelector("#category-rename").onclick = () => change(
      "renamed",
      (draft) => renameCategory(draft, select.value, input.value)
    );
    document.querySelector("#category-remove").onclick = () => {
      const name = select.value;
      if (!confirm(`Excluir a categoria ${name}?`)) return;
      change("removed", (draft) => {
        removeCategory(draft, name);
        return "Outros";
      });
    };
  }
  function bindBudgetEditor(ctx) {
    const data2 = () => ctx.data();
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
      const weeklyInput = input.cloneNode();
      delete weeklyInput.dataset.newLimit;
      weeklyInput.dataset.weeklyLimit = name;
      weeklyInput.setAttribute("aria-label", `Limite semanal para ${name}`);
      weeklyInput.placeholder = "Sem limite semanal";
      wrapper.append(input, weeklyInput, remove);
      host.append(label);
      [...select.options].find((option) => option.value === name)?.remove();
      select.value = "";
      document.querySelector("#add-limit-row").disabled = select.options.length <= 1;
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
    document.querySelector("#limit-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const draft = structuredClone(data2());
      try {
        const form2 = event.currentTarget;
        const retainedLimits = new Set(
          [...form2.querySelectorAll("[data-limit]")].map(
            (input) => input.dataset.limit
          )
        );
        for (const name of Object.keys(draft.limits))
          if (!retainedLimits.has(name)) removeLimit(draft, name);
        for (const input of event.currentTarget.querySelectorAll("[data-limit]"))
          setLimit(draft, input.dataset.limit, input.value);
        for (const input of event.currentTarget.querySelectorAll(
          "[data-new-limit]"
        ))
          setLimit(draft, input.dataset.newLimit, input.value || "0");
        for (const input of form2.querySelectorAll("[data-weekly-limit]"))
          weeklyLimit(draft, input.dataset.weeklyLimit, input.value);
        if (!await ctx.store(true, draft))
          throw Error(
            "N\xE3o foi poss\xEDvel salvar. Confira o armazenamento e tente novamente."
          );
        log("limites", "all_saved", "info", {
          categories: Object.keys(data2().limits).length
        });
        ctx.toast("Todos os limites foram salvos");
      } catch (error) {
        log("limites", "save_failed", "error", { message: error.message });
        ctx.toast(error.message);
      }
    });
    document.querySelector("#add-category-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if(ctx.canChangeCategory && !ctx.canChangeCategory())return;
      try {
        const draft=structuredClone(data2());
        const name = addCategory(
          draft,
          new FormData(event.currentTarget).get("name")
        );
        log("categorias", "created");
        if (await ctx.store(true,draft)) ctx.toast(`Categoria ${name} criada`);
      } catch (error) {
        ctx.toast(error.message);
      }
    });
    document.querySelectorAll("[data-rename]").forEach(
      (button) => button.onclick = async () => {
        if(ctx.canChangeCategory && !ctx.canChangeCategory())return;
        const oldName = button.dataset.rename;
        const name = prompt("Novo nome da categoria:", oldName);
        if (name === null) return;
        try {
          const draft=structuredClone(data2());
          renameCategory(draft, oldName, name);
          log("categorias", "renamed");
          if (await ctx.store(true,draft))
            ctx.toast("Categoria renomeada e hist\xF3rico atualizado");
        } catch (error) {
          ctx.toast(error.message);
        }
      }
    );
    document.querySelectorAll("[data-remove]").forEach(
      (button) => button.onclick = async () => {
        if(ctx.canChangeCategory && !ctx.canChangeCategory())return;
        const name = button.dataset.remove;
        if (!confirm(`Excluir a categoria ${name}?`)) return;
        try {
          const draft=structuredClone(data2());
          removeCategory(draft, name);
          log("categorias", "removed");
          if (await ctx.store(true,draft)) ctx.toast("Categoria exclu\xEDda");
        } catch (error) {
          ctx.toast(error.message);
        }
      }
    );
  }

