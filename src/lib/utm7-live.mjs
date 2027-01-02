/** Oferta para quem já é cliente (upsell pelo WhatsApp): addWhatsappClicks põe esse nome na oferta. */
export const isUpsell = (e) => /^Já é cliente · /.test(e.offer ?? "");

/** Tipo usado nos filtros do Ao vivo: o checkout de upsell fica separado do checkout dos anúncios. */
export const liveKind = (e) => (e.event === "initiate_checkout" && isUpsell(e) ? "upsell_checkout" : e.event);

/**
 * Ao vivo por pessoa: cada lead aparece uma vez por dia e oferta em page view, checkout (IC) e clique no WhatsApp,
 * a mesma regra dos totais. Fica a primeira entrada, com quantas vezes repetiu e o maior
 * tempo/rolagem entre as visitas. Pix e vendas não são agrupados: cada pagamento conta.
 */
export function livePerPerson(events) {
  const groups = new Map();
  const keyOf = (e) =>
    e.lead && ["page_view", "initiate_checkout", "whatsapp_click"].includes(e.event)
      ? `${liveKind(e)}|${e.offer_id ?? ""}|${e.lead}|${String(e.timestamp).slice(0, 10)}`
      : null;
  for (const e of events) {
    const key = keyOf(e);
    if (!key) continue;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { first: e, times: 1, stay: e.stay, checkouts: [e.checkout] });
      continue;
    }
    g.times++;
    g.checkouts.push(e.checkout);
    if (String(e.timestamp) < String(g.first.timestamp)) g.first = e;
    if (e.stay)
      g.stay = {
        seconds: Math.max(e.stay.seconds, g.stay?.seconds ?? 0),
        scroll: Math.max(e.stay.scroll, g.stay?.scroll ?? 0),
        offer: e.stay.offer || Boolean(g.stay?.offer),
      };
  }
  return events.flatMap((e) => {
    const key = keyOf(e);
    if (!key) return [{ ...e, times: 1 }];
    const g = groups.get(key);
    if (g.first !== e) return [];
    // Quem abriu mais de um checkout conta uma vez e mostra os dois.
    const checkout = [...new Set(g.checkouts.filter(Boolean))].sort().join(" + ");
    return [{ ...e, times: g.times, ...(checkout ? { checkout } : {}), ...(g.stay ? { stay: g.stay } : {}) }];
  });
}
