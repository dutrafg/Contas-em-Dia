  function bindDiagnosticActions(ctx) {
    document.querySelector("#verify")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.classList.add("busy");
      button.textContent = "Verificando\u2026";
      const started = performance.now();
      log("diagnostico", "scan_started");
      try {
        const checks = await auditAsync(
          ctx.data(),
          ctx.diskStatus(),
          ctx.auditOptions()
        );
        ctx.setChecks(checks);
        log("diagnostico", "scan_completed", "info", {
          checks: checks.length,
          failures: checks.filter((check2) => check2.status === "fail").length,
          durationMs: Math.round(performance.now() - started)
        });
        ctx.render();
      } catch (error) {
        log("diagnostico", "scan_failed", "error", { message: error.message });
        ctx.toast("Falha no diagn\xF3stico: " + error.message);
        button.disabled = false;
        button.classList.remove("busy");
        button.textContent = "\u21BB Verificar tudo";
      }
    });
    document.querySelectorAll("[data-download-logs]").forEach((button) => {
      button.addEventListener("click", async () => {
        const label = button.querySelector(".download-label");
        const idleLabel = label?.dataset.idleLabel || label?.textContent || "Baixar JSON";
        button.disabled = true;
        button.classList.add("busy");
        if (label) label.textContent = "Gerando relat\xF3rio\u2026";
        const started = performance.now();
        log("diagnostico", "report_started");
        try {
          const checks = await auditAsync(
            ctx.data(),
            ctx.diskStatus(),
            ctx.auditOptions()
          );
          ctx.setChecks(checks);
          const payload = exportLogs(
            ctx.data(),
            ctx.diskStatus(),
            checks,
            ctx.backupState?.() || {},
            ctx.auditOptions().loadIssue
          );
          const url = URL.createObjectURL(
            new Blob([JSON.stringify(payload, null, 2)], {
              type: "application/json"
            })
          );
          await new Promise((resolve) => setTimeout(resolve, 450));
          const link = document.createElement("a");
          link.href = url;
          link.download = `contas-em-dia-diagnostico-${ctx.today()}.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1e4);
          log("diagnostico", "report_downloaded", "info", {
            checks: checks.length,
            durationMs: Math.round(performance.now() - started)
          });
          button.classList.remove("busy");
          button.classList.add("done");
          if (label) label.textContent = "Relat\xF3rio baixado";
          ctx.toast("Relat\xF3rio JSON gerado");
        } catch (error) {
          log("diagnostico", "report_failed", "error", {
            message: error.message
          });
          if (label) label.textContent = "Tentar novamente";
          ctx.toast("Falha ao gerar relat\xF3rio: " + error.message);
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

