import { projectedBalanceCents, usedCents } from "./finance.js";
import { log } from "../core/logger.js";

// Formata dinheiro para a interface sem converter valores dos registros técnicos.
const money = (cents) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    cents / 100,
  );

// Mostra datas no mesmo formato curto usado no restante do aplicativo.
const dateLabel = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR");

// Cria um aviso simples para uma falha operacional sem mostrar erro técnico.
export function operationalAlert(kind) {
  if (kind === "backup")
    return {
      id: "backup-status",
      type: "backup",
      message: "A cópia em arquivo precisa de atenção. Confira Ajustes.",
    };
  if (kind === "storage")
    return {
      id: "storage-save-failed",
      type: "backup",
      message:
        "Os dados deste dispositivo não foram salvos. Libere espaço e tente novamente.",
    };
  return null;
}

// Calcula pendências atuais para a tela; elas permanecem até a situação mudar.
export function pendingAlerts(data, today) {
  const preferences = data.alertPreferences || {};
  const alerts = [];
  const month = today.slice(0, 7);

  if (preferences.limits !== false) {
    for (const [category, limit] of Object.entries(data.limits || {})) {
      const limitCents = Math.round(Number(limit) * 100);
      if (limitCents <= 0) continue;
      const spentCents = usedCents(data, category, month);
      const reached = [25, 50, 75, 100].filter(
        (milestone) => spentCents * 100 >= limitCents * milestone,
      );
      const highest = reached.at(-1);
      if (highest)
        alerts.push({
          id: `limit:${month}:${category}:${highest}`,
          type: "limit",
          message: `${category}: ${money(spentCents)} de ${money(limitCents)} gastos (${highest}% do limite).`,
        });
    }
  }

  if (preferences.due !== false) {
    const end = new Date(`${today}T12:00:00`);
    end.setDate(end.getDate() + 2);
    const endISO = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
    const due = (data.items || [])
      .filter((item) => item.status === "previsto" && item.type === "saida")
      .filter(
        (item) =>
          item.date < today || (item.date >= today && item.date <= endISO),
      )
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5);
    for (const item of due) {
      const overdue = item.date < today;
      alerts.push({
        id: `due:${overdue ? "overdue" : "soon"}:${item.id}:${item.date}`,
        type: overdue ? "overdue" : "due",
        message: overdue
          ? `${item.title || "Uma conta"} venceu em ${dateLabel(item.date)}. Confira se já foi paga.`
          : `${item.title || "Uma conta"} vence em ${dateLabel(item.date)}.`,
      });
    }
  }

  if (preferences.negative !== false) {
    const futureDates = [
      ...new Set(
        (data.items || [])
          .filter((item) => item.status === "previsto" && item.date >= today)
          .map((item) => item.date),
      ),
    ].sort();
    const date =
      projectedBalanceCents(data, today) < 0
        ? today
        : futureDates.find(
            (candidate) => projectedBalanceCents(data, candidate) < 0,
          );
    if (date)
      alerts.push({
        id: `negative:${date}`,
        type: "negative",
        message: `O saldo previsto ficará abaixo de zero em ${dateLabel(date)}.`,
      });
  }

  return alerts;
}

// Registra cada marco uma vez por período para controlar sons e notificações.
export function collectAlerts(data, today, { recordEvent = true } = {}) {
  const preferences = data.alertPreferences || {};
  const markers = new Set(data.alertMarkers || []);
  const alerts = [];
  const month = today.slice(0, 7);
  if (preferences.limits !== false) {
    for (const [category, limit] of Object.entries(data.limits || {})) {
      const limitCents = Math.round(Number(limit) * 100);
      if (limitCents <= 0) continue;
      const spentCents = usedCents(data, category, month);
      for (const milestone of [25, 50, 75, 100]) {
        const marker = `limit:${month}:${category}:${milestone}`;
        if (
          spentCents * 100 >= limitCents * milestone &&
          !markers.has(marker)
        ) {
          alerts.push({
            id: marker,
            type: "limit",
            message: `${category}: ${money(spentCents)} de ${money(limitCents)} gastos (${milestone}% do limite).`,
          });
          markers.add(marker);
        }
      }
    }
  }
  if (preferences.due !== false) {
    const current = pendingAlerts(
      {
        ...data,
        alertPreferences: { ...preferences, limits: false, negative: false },
      },
      today,
    );
    for (const alert of current) {
      const marker = alert.id;
      if (!markers.has(marker)) {
        alerts.push(alert);
        markers.add(marker);
      }
    }
  }
  if (preferences.negative !== false) {
    const current = pendingAlerts(
      {
        ...data,
        alertPreferences: { ...preferences, limits: false, due: false },
      },
      today,
    ).find((alert) => alert.type === "negative");
    if (current && !markers.has(current.id)) {
      alerts.push(current);
      markers.add(current.id);
    }
  }
  data.alertMarkers = [...markers].slice(-5000);
  if (alerts.length && recordEvent)
    log("alertas", "alerts_created", "info", { count: alerts.length });
  return alerts;
}
