// CED_RUNTIME_BOOT
void boot().catch((e) => {
  log("finance", "boot_failed", "error", { errorName: e.name });
  document.querySelector("#app").textContent =
    "Falha na inicialização. Nenhum dado deve ser substituído antes da recuperação.";
});
})();
