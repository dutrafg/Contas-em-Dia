// Centraliza o ciclo de vida das URLs temporárias dos downloads locais.
function downloadLocalFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

// Os dados brutos permanecem no dispositivo e a transação de recuperação nunca grava.
function showStorageRecovery(error) {
  const app = document.querySelector("#app");
  app.innerHTML = `<main class="recovery-screen"><section class="panel" aria-labelledby="recovery-title">
    <h1 id="recovery-title" tabindex="-1">Não foi possível abrir o armazenamento financeiro</h1>
    <p>Os dados existentes foram preservados. Se precisar de ajuda para recuperar o banco, guarde uma cópia local.</p>
    <p id="recovery-privacy">A cópia de recuperação pode conter informações financeiras e não tem senha. Guarde-a em local seguro.</p>
    <div class="actions"><button class="primary" id="recovery-download" aria-describedby="recovery-privacy">Baixar cópia de recuperação</button>
    <button class="secondary" id="recovery-retry">Tentar novamente</button></div>
    <p id="recovery-status" role="status"></p></section></main>`;
  app.querySelector("#recovery-title").focus();
  app.querySelector("#recovery-retry").onclick = () => location.reload();
  const button = app.querySelector("#recovery-download");
  const status = app.querySelector("#recovery-status");
  button.disabled = !financialDB;
  if (!financialDB) status.textContent = "O navegador não disponibilizou o banco para gerar a cópia.";
  button.onclick = async () => {
    button.disabled = true;
    try {
      const tables = await readRecoverySnapshot(financialDB);
      const payload = { format: "ced-recuperacao-indexeddb-v1", version: APP_VERSION, tables };
      downloadLocalFile(new Blob([JSON.stringify(payload)], { type: "application/json" }),
        `contas-em-dia-recuperacao-${localISODate()}.json`);
      status.textContent = "Cópia de recuperação gerada. O banco existente continua protegido.";
      log("store", "database_recovery_downloaded", "info");
    } catch (failure) {
      status.textContent = "O navegador não conseguiu gerar uma cópia de recuperação.";
      log("store", "database_recovery_failed", "error", { errorName: failure.name });
    } finally {
      button.disabled = false;
    }
  };
  log("store", "database_init_failed", "error", { errorName: error.name });
}

