const NEEDS_ACTION = /^(Meta:|A conta Meta|Há mais páginas|Um conjunto|Acesso|Sua sessão|Entre no)/;

/** Describes a failed Meta sync and how long to wait before trying again. */
export function syncFailure(message) {
  const text = String(message || "");
  if (NEEDS_ACTION.test(text)) return { temporary: false, text, retryMs: 600000 };
  return {
    temporary: true,
    text: "A Meta não está entregando os gastos agora. Suas vendas e o funil continuam atualizados. Vou tentar de novo sozinho a cada 2 minutos.",
    retryMs: 120000,
  };
}

/** Valor de connection_id que soma todas as contas; nunca vale para pausar ou mudar orçamento. */
export const ALL_ACCOUNTS = "all";

/** Contas sem relatório ou com mais de 10 minutos. */
export function staleAccounts(accounts, now) {
  return accounts.filter((a) => !a.synced_at || now - Date.parse(a.synced_at) >= 600000);
}
