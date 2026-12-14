// Shared by the n8n "Preparar cache Meta" node and the tests. Never echoes request data.
const OFFLINE =
  "A Meta está fora do ar para relatórios agora. Suas vendas e o funil continuam atualizados.";

/** Turns a Graph error body, or an n8n request failure, into a message for the dashboard. */
export function metaErrorText(raw) {
  if (!raw) return "";
  const graph = typeof raw === "object" && Number.isFinite(Number(raw.code)) && raw.type;
  // Timeouts, dropped connections and non-JSON replies have no Graph code.
  if (!graph) return OFFLINE;
  if (raw.is_transient === true || [1, 2].includes(Number(raw.code))) return OFFLINE;
  return "Meta: " + String(raw.message || "Acesso recusado.").slice(0, 300);
}
