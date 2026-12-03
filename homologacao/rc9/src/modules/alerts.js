  var currencyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  var money = formatCents;
  var dateLabelFormatter = new Intl.DateTimeFormat("pt-BR");
  var dateLabel = (date) => dateLabelFormatter.format(new Date(`${date}T12:00:00`));
  function operationalAlert(kind) {
    if (kind === "backup")
      return {
        id: "backup-status",
        type: "backup",
        message: "A c\xF3pia em arquivo precisa de aten\xE7\xE3o. Confira Ajustes."
      };
    if (kind === "storage")
      return {
        id: "storage-save-failed",
        type: "backup",
        message: "Os dados deste dispositivo n\xE3o foram salvos. Libere espa\xE7o e tente novamente."
      };
    return null;
  }
  function pendingAlerts(data2, today3) {
    const preferences = data2.alertPreferences || {};
    const alerts = [];
    const month3 = today3.slice(0, 7);
    if (preferences.limits !== false) {
      const expenses=monthlyExpenseIndex(data2,month3);
      for (const category of Object.keys(data2.limits || {})) {
        const limitCents = limitInCents(data2,category);
        if (limitCents <= 0) continue;
        const spentCents = expenses.get(category)||0;
        const reached = [25, 50, 75, 100].filter(
          (milestone) => BigInt(spentCents) * 100n >= BigInt(limitCents) * BigInt(milestone)
        );
        const highest = reached.at(-1);
        if (highest)
          alerts.push({
            id: `limit:${month3}:${category}:${highest}`,
            type: "limit",
            message: `${category}: ${money(spentCents)} de ${money(limitCents)} gastos (${highest}% do limite).`
          });
      }
    }
    if (preferences.due !== false) {
      const end = /* @__PURE__ */ new Date(`${today3}T12:00:00`);
      end.setDate(end.getDate() + 2);
      const endISO = end.getFullYear()>9999?"9999-12-31":localISODate(end);
      const due = (data2.items || []).filter((item) => item.status === "previsto" && item.type === "saida").filter(
        (item) => item.date < today3 || item.date >= today3 && item.date <= endISO
      ).sort((a, b) => a.date.localeCompare(b.date));
      for (const item of due) {
        const overdue = item.date < today3;
        alerts.push({
          id: `due:${overdue ? "overdue" : "soon"}:${item.id}:${item.date}`,
          type: overdue ? "overdue" : "due",
          message: overdue ? `${item.title || "Uma conta"} venceu em ${dateLabel(item.date)}. Confira se j\xE1 foi paga.` : `${item.title || "Uma conta"} vence em ${dateLabel(item.date)}.`
        });
      }
    }
    if (preferences.negative !== false) {
      let running = 0;
      const future = new Map();
      for (const item of data2.items) {
        const delta = item.type === "entrada" ? item.cents : -item.cents;
        if (item.date <= today3) running += delta;
        else future.set(item.date,(future.get(item.date)||0)+delta);
      }
      let date = running < 0 ? today3 : null;
      if (!date) for (const day of [...future.keys()].sort()) { running += future.get(day); if (running < 0) {date=day;break;} }
      if (date)
        alerts.push({
          id: `negative:${date}`,
          type: "negative",
          message: `O saldo previsto ficar\xE1 abaixo de zero em ${dateLabel(date)}.`
        });
    }
    return alerts;
  }
  function collectAlerts(data2, today3, { recordEvent = true } = {}) {
    const preferences = data2.alertPreferences || {};
    const markers = new Set(data2.alertMarkers || []);
    const activeMarkers = new Set();
    const alerts = [];
    const month3 = today3.slice(0, 7);
    if (preferences.limits !== false) {
      const expenses=monthlyExpenseIndex(data2,month3);
      for (const category of Object.keys(data2.limits || {})) {
        const limitCents = limitInCents(data2,category);
        if (limitCents <= 0) continue;
        const spentCents = expenses.get(category)||0;
        for (const milestone of [25, 50, 75, 100]) {
          const marker = `limit:${month3}:${category}:${milestone}`;
          const reached=BigInt(spentCents) * 100n >= BigInt(limitCents) * BigInt(milestone);
          if(reached)activeMarkers.add(marker);
          if (reached && !markers.has(marker)) {
            alerts.push({
              id: marker,
              type: "limit",
              message: `${category}: ${money(spentCents)} de ${money(limitCents)} gastos (${milestone}% do limite).`
            });
            markers.add(marker);
          }
        }
      }
    }
    if (preferences.due !== false) {
      const current = pendingAlerts(
        {
          ...data2,
          alertPreferences: { ...preferences, limits: false, negative: false }
        },
        today3
      );
      for (const alert of current) {
        const marker = alert.id;
        activeMarkers.add(marker);
        if (!markers.has(marker)) {
          alerts.push(alert);
          markers.add(marker);
        }
      }
    }
    if (preferences.negative !== false) {
      const current = pendingAlerts(
        {
          ...data2,
          alertPreferences: { ...preferences, limits: false, due: false }
        },
        today3
      ).find((alert) => alert.type === "negative");
      if(current)activeMarkers.add(current.id);
      if (current && !markers.has(current.id)) {
        alerts.push(current);
        markers.add(current.id);
      }
    }
    // Não descarta avisos ainda ativos; limita apenas marcadores históricos.
    data2.alertMarkers = [...[...markers].filter(m=>!activeMarkers.has(m)).slice(-5000), ...activeMarkers];
    if (alerts.length && recordEvent)
      log("alertas", "alerts_created", "info", { count: alerts.length });
    return alerts;
  }

