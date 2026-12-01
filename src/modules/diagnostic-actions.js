import { auditAsync } from "../core/audit.js";
import { exportLogs, log } from "../core/logger.js";

// Conecta a varredura completa e a exportação do relatório aos botões da tela.
export function bindDiagnosticActions(ctx) {
  document
    .querySelector("#verify")
    ?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.classList.add("busy");
      button.textContent = "Verificando…";
      const started = performance.now();
      log("diagnostico", "scan_started");
      try {
        const checks = await auditAsync(
          ctx.data(),
          ctx.diskStatus(),
          ctx.auditOptions(),
        );
        ctx.setChecks(checks);
        log("diagnostico", "scan_completed", "info", {
          checks: checks.length,
          failures: checks.filter((check) => check.status === "fail").length,
          durationMs: Math.round(performance.now() - started),
        });
        ctx.render();
      } catch (error) {
        log("diagnostico", "scan_failed", "error", { message: error.message });
        ctx.toast("Falha no diagnóstico: " + error.message);
        button.disabled = false;
        button.classList.remove("busy");
        button.textContent = "↻ Verificar tudo";
      }
    });

  // Mantém o usuário informado enquanto cada botão prepara seu arquivo JSON.
  document.querySelectorAll("[data-download-logs]").forEach((button) => {
    button.addEventListener("click", async () => {
      const label = button.querySelector(".download-label");
      const idleLabel =
        label?.dataset.idleLabel || label?.textContent || "Baixar JSON";
      button.disabled = true;
      button.classList.add("busy");
      if (label) label.textContent = "Gerando relatório…";
      const started = performance.now();
      log("diagnostico", "report_started");
      try {
        const checks = await auditAsync(
          ctx.data(),
          ctx.diskStatus(),
          ctx.auditOptions(),
        );
        ctx.setChecks(checks);
        const payload = exportLogs(
          ctx.data(),
          ctx.diskStatus(),
          checks,
          ctx.backupState?.() || {},
        );
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(payload, null, 2)], {
            type: "application/json",
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 450));
        const link = document.createElement("a");
        link.href = url;
        link.download = `contas-em-dia-diagnostico-${ctx.today()}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        log("diagnostico", "report_downloaded", "info", {
          checks: checks.length,
          durationMs: Math.round(performance.now() - started),
        });
        button.classList.remove("busy");
        button.classList.add("done");
        if (label) label.textContent = "Relatório baixado";
        ctx.toast("Relatório JSON gerado");
      } catch (error) {
        log("diagnostico", "report_failed", "error", {
          message: error.message,
        });
        if (label) label.textContent = "Tentar novamente";
        ctx.toast("Falha ao gerar relatório: " + error.message);
      } finally {
        button.disabled = false;
        setTimeout(() => {
          button.classList.remove("busy", "done");
          if (label) label.textContent = idleLabel;
        }, 1800);
      }
    });
  });
}
