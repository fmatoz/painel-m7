export const META_TAX_FACTOR = 1 / (1 - 0.1215);
export function number(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const s = String(value ?? "").replace(/R\$|\s/g, "");
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : 0;
}

export function dateKey(value) {
  const s = String(value ?? "");
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(s)) {
      const d = new Date(s);
      if (!Number.isNaN(d.getTime()))
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(d);
    }
    return s.slice(0, 10);
  }
  return "";
}

export function sheetRows(valueRange) {
  const rows = valueRange?.values ?? [];
  const headers = rows[0] ?? [];
  return rows.slice(1).map((row) => Object.fromEntries(headers.map((h, i) => [h, row[i] ?? ""])));
}

const normalize = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const ratio = (n, d, m = 1) => (d > 0 ? (n / d) * m : null);
const idFrom = (s) =>
  String(s ?? "")
    .split("||cid:")[0]
    .match(/(?:^|\|)(\d{8,30})(?:$|\|)/)?.[1] ?? "";
const action = (a, type) => number((a ?? []).find((x) => x.action_type === type)?.value);
const eventDate = (row) => dateKey(row.timestamp || row.data);
const isTest = (row) =>
  /diagnostico|diagnostic|^diag_|^audit_|^qa_/i.test(
    `${row.event} ${row.event_id} ${row.payment_id ?? ""}`,
  ) ||
  /diagnostico|qa_sem_venda|validacao_final/i.test(
    `${row.utm_source} ${row.utm_campaign} ${row.utm_content}`,
  ) ||
  /tracking_test=1/.test(row.page_url ?? "") ||
  // Robôs (revisão da Meta etc.) marcados pelo fluxo de captura no user_agent.
  /\[bot:[a-z-]+\]/.test(row.user_agent ?? "");
const emptyMetrics = () => ({
  spend: 0,
  impressions: 0,
  clicks: 0,
  video3s: 0,
  videoPlays: 0,
  metaLpViews: 0,
  metaPurchases: 0,
  pageViews: 0,
  visitors: 0,
  checkouts: 0,
  paymentAttempts: 0,
  purchases: 0,
  pendingSales: 0,
  pendingValue: 0,
  revenue: 0,
  fees: 0,
  refunds: 0,
  refundValue: 0,
  productCost: 0,
  vslPlay: 0,
  vsl25: 0,
  vsl50: 0,
  vsl75: 0,
  vslComplete: 0,
  read25: 0,
  read50: 0,
  read75: 0,
  read100: 0,
  readPlans: 0,
});
const finishMetrics = (m) => ({
  ...m,
  netRevenue: m.revenue - m.fees - m.refundValue,
  profit: m.revenue - m.fees - m.refundValue - m.productCost - m.spend,
  cpa: ratio(m.spend, m.purchases),
  cpc: ratio(m.spend, m.clicks),
  ctr: ratio(m.clicks, m.impressions, 100),
  cpm: ratio(m.spend, m.impressions, 1000),
  roas: ratio(m.revenue, m.spend),
  // ROI no padrão de mercado (ex.: 1,5): retorno líquido ÷ investimento
  roi: ratio(m.revenue - m.fees - m.refundValue - m.productCost, m.spend),
  margin: ratio(m.revenue - m.fees - m.refundValue - m.productCost - m.spend, m.revenue - m.fees - m.refundValue, 100),
  arpu: ratio(m.revenue - m.fees - m.refundValue, m.purchases),
  hookRate: ratio(m.video3s, m.impressions, 100),
  lpRate: ratio(m.visitors, m.clicks, 100),
  costLp: ratio(m.spend, m.visitors),
  metaCostLp: ratio(m.spend, m.metaLpViews),
  metaLpRate: ratio(m.metaLpViews, m.clicks, 100),
  checkoutRate: ratio(m.checkouts, m.visitors, 100),
  costCheckout: ratio(m.spend, m.checkouts),
  costPaymentAttempt: ratio(m.spend, m.paymentAttempts),
  paymentAttemptRate: ratio(m.paymentAttempts, m.checkouts, 100),
  conversionRate: ratio(m.purchases, m.checkouts, 100),
  averageTicket: ratio(m.revenue, m.purchases),
});

const GENERIC_MEDIUM = /^(paid_social|paid|cpc|social|ads?|facebook|instagram|fb|ig|\{\{placement\}\})$/i;
/** Nome legível do posicionamento vindo de utm_medium={{placement}}; vazio se for genérico. */
export function placementOf(row) {
  const raw = String(row?.utm_medium ?? "").trim();
  if (!raw || GENERIC_MEDIUM.test(raw)) return "";
  return raw.replace(/_/g, " ").replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Saldo da conta Meta. Em contas pré-pagas o saldo disponível vem em funding_source_details. */
export function accountBalance(account) {
  if (!account || account.error) return null;
  const display = String(account.funding_source_details?.display_string ?? "");
  const match = display.match(/R\$\s*([\d.]+,\d{2}|[\d,]+\.\d{2}|\d+)/);
  let available = null;
  if (match) {
    const raw = match[1];
    available = Number(raw.includes(",") && raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, ""));
    if (!Number.isFinite(available)) available = null;
  }
  return {
    prepaid: account.is_prepay_account === true,
    available,
    pendingCharge: account.balance != null ? Number(account.balance) / 100 : null,
    display: display.slice(0, 120),
  };
}

/** "Todas as contas": junta os relatórios num só e guarda de qual conta é cada campanha. */
function mergeReports(reports) {
  const synced = reports.filter((r) => r.payload);
  const flat = (pickRows) => synced.flatMap((r) => pickRows(r.payload) ?? []);
  const campaignAccount = new Map();
  for (const r of synced) {
    const ids = [
      ...(r.payload.adsets ?? []).map((s) => s.campaign?.id),
      ...(r.payload.daily ?? []).map((d) => d.campaign_id),
      ...(r.payload.period?.campaign ?? []).map((c) => c.campaign_id),
    ];
    for (const id of ids)
      if (id) campaignAccount.set(String(id), { connection_id: r.connection_id, account: r.name });
  }
  return {
    campaignAccount,
    payload: synced.length
      ? {
          adsets: flat((p) => p.adsets),
          daily: flat((p) => p.daily),
          period: {
            campaign: flat((p) => p.period?.campaign),
            adset: flat((p) => p.period?.adset),
            ad: flat((p) => p.period?.ad),
          },
        }
      : null,
    // A soma é tão recente quanto a conta mais atrasada.
    synced_at: synced.map((r) => String(r.synced_at)).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null,
  };
}

/** Aggregates private source rows. No customer identifiers leave this function. */
export function buildDashboard(sheet, catalog, request) {
  const offers = catalog.offers ?? [];
  const selected = offers.filter((o) => (request.offer_id ? o.id === request.offer_id : o.active));
  const isSelected = (o) => o && selected.some((s) => s.id === o.id);
  const findOffer = (r) =>
    offers.find((o) =>
      [o.name, ...(o.tracking_names ?? [])]
        .map(normalize)
        .some(
          (n) =>
            n && [r.offer_name, r.product_title, r.checkout_title].some((s) => normalize(s) === n),
        ),
    ) ?? null;
  const ranges = sheet?.valueRanges ?? [];
  const rawTracking = sheetRows(ranges.find((r) => /^'?tracking'?\!/.test(r.range)));
  const rawSales = sheetRows(ranges.find((r) => /^'?vendas'?\!/.test(r.range)));
  // Algumas linhas chegam com a coluna "event" vazia; o nome também é o prefixo do event_id.
  const eventName = (r) =>
    r.event ||
    String(r.event_id ?? "").match(
      /^(page_view|initiate_checkout|vsl_(?:play|25|50|75|complete)|leitura_(?:25|50|75|100|planos))_/,
    )?.[1] ||
    "";
  const tracking = rawTracking
    .map((r) => (r.event ? r : { ...r, event: eventName(r) }))
    .filter((r) => !isTest(r));
  const sales = rawSales.filter((r) => !isTest(r));
  const accounts = Array.isArray(catalog.reports) ? catalog.reports : null;
  const merged = accounts ? mergeReports(accounts) : null;
  const report = merged ? merged.payload : (catalog.report?.payload ?? null);
  const adsets = report?.adsets ?? [];
  const ads = new Map();
  const setMap = new Map(adsets.map((s) => [s.id, s]));
  for (const s of adsets)
    for (const a of s.ads?.data ?? [])
      ads.set(a.id, { ...a, adset_id: s.id, campaign_id: s.campaign?.id });
  for (const a of report?.period?.ad ?? [])
    if (!ads.has(a.ad_id))
      ads.set(a.ad_id, {
        id: a.ad_id,
        name: a.ad_name,
        adset_id: a.adset_id,
        campaign_id: a.campaign_id,
      });

  const campaignsByOffer = new Map(
    offers.map((o) => [o.id, new Set((o.campaign_ids ?? []).map(String))]),
  );
  // Campanha com visita rastreada para a oferta entra nela, a menos que outra oferta a liste.
  const listed = new Set(offers.flatMap((o) => (o.campaign_ids ?? []).map(String)));
  for (const r of tracking) {
    const offer = findOffer(r);
    const campaignId = idFrom(r.utm_campaign);
    if (offer && campaignId && (!offer.campaign_ids?.length || !listed.has(campaignId)))
      campaignsByOffer.get(offer.id).add(campaignId);
  }
  // Campanhas novas da conta, ainda sem visita rastreada.
  const assigned = new Set([...campaignsByOffer.values()].flatMap((set) => [...set]));
  const unassigned = new Set(
    adsets.map((s) => s.campaign?.id && String(s.campaign.id)).filter((id) => id && !assigned.has(id)),
  );
  // Uma oferta só, sem lista fixa: a campanha nova passa a ser dela.
  // Somando contas, a campanha nova pode ser de outra oferta: só assume se houver uma oferta ativa.
  if (
    selected.length === 1 &&
    !selected[0].campaign_ids?.length &&
    (!accounts || offers.filter((o) => o.active).length === 1)
  )
    for (const id of unassigned) campaignsByOffer.get(selected[0].id).add(id);
  const campaignIds = new Set(selected.flatMap((o) => [...campaignsByOffer.get(o.id)]));
  // Vendo todas as ofertas: mostra a campanha nova mesmo sem dono definido.
  if (!request.offer_id) for (const id of unassigned) campaignIds.add(id);
  const campaignOffer = (id) => offers.find((o) => campaignsByOffer.get(o.id)?.has(id));
  const resolve = (r) => {
    let campaign_id = idFrom(r.utm_campaign),
      adset_id = idFrom(r.utm_term),
      ad_id = idFrom(r.utm_content_original || r.utm_content || r.utm_content_raw);
    const ad = ads.get(ad_id);
    if (ad) {
      campaign_id ||= ad.campaign_id;
      adset_id ||= ad.adset_id;
    }
    if (setMap.has(adset_id)) campaign_id ||= setMap.get(adset_id).campaign?.id;
    return { campaign_id, adset_id, ad_id };
  };
  const matches = (a) =>
    (!request.campaign_id || request.campaign_id === a.campaign_id) &&
    (!request.adset_id || request.adset_id === a.adset_id);
  const inPeriod = (d) => d && d >= request.since && d <= request.until;
  const totals = emptyMetrics(),
    daily = new Map(),
    groups = { campaign: new Map(), adset: new Map(), ad: new Map() };
  const unique = {
    visitors: new Set(),
    checkouts: new Set(),
    vslPlay: new Set(),
    vsl25: new Set(),
    vsl50: new Set(),
    vsl75: new Set(),
    vslComplete: new Set(),
    read25: new Set(),
    read50: new Set(),
    read75: new Set(),
    read100: new Set(),
    readPlans: new Set(),
  };
  const groupUnique = new Map();
  for (
    let d = new Date(request.since + "T12:00:00Z");
    d.toISOString().slice(0, 10) <= request.until;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const date = d.toISOString().slice(0, 10);
    daily.set(date, { date, ...emptyMetrics() });
  }
  const group = (level, id, a = {}) => {
    const key = id || "unattributed";
    if (!groups[level].has(key)) {
      const set = setMap.get(level === "adset" ? id : a.adset_id);
      const ad = ads.get(id);
      const name = level === "ad" ? ad?.name : level === "adset" ? set?.name : set?.campaign?.name;
      groups[level].set(key, {
        id: key,
        level,
        name: name || (id ? `ID ${id}` : "Sem atribuição"),
        campaign_id: a.campaign_id || (level === "campaign" ? id : ""),
        adset_id: a.adset_id || (level === "adset" ? id : ""),
        status:
          level === "campaign"
            ? set?.campaign?.status
            : level === "adset"
              ? set?.effective_status
              : ad?.effective_status,
        budgetMinor: level === "adset" ? number(set?.daily_budget) : null,
        frequency: null,
        ...emptyMetrics(),
      });
    }
    return groups[level].get(key);
  };
  const add = (field, value, date, a, dedupe = "") => {
    if (dedupe) {
      if (unique[field].has(dedupe)) return;
      unique[field].add(dedupe);
    }
    totals[field] += value;
    if (daily.has(date)) daily.get(date)[field] += value;
    for (const level of ["campaign", "adset", "ad"]) {
      const id = a[level + "_id"] || "";
      const g = group(level, id, a);
      if (dedupe) {
        const k = `${level}:${g.id}:${field}`;
        if (!groupUnique.has(k)) groupUnique.set(k, new Set());
        const seen = groupUnique.get(k);
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
      }
      g[field] += value;
    }
  };
  const byClick = new Map();
  for (const r of tracking)
    if (r.click_id) {
      const a = resolve(r);
      if (a.ad_id || a.campaign_id)
        byClick.set(r.click_id, { ...a, offer: findOffer(r), placement: placementOf(r) });
    }
  // Posicionamento vem de utm_medium={{placement}} (ex.: Instagram_Reels).
  const placements = new Map();
  const place = (name, field, value = 1) => {
    if (!name) return;
    if (!placements.has(name))
      placements.set(name, { name, pageViews: 0, checkouts: 0, purchases: 0, revenue: 0 });
    placements.get(name)[field] += value;
  };
  // Feed "Ao vivo": eventos um a um, com a mesma filtragem dos totais.
  const live = [];
  const leadOf = new Map(); // click_id -> id do navegador, para ligar vendas ao mesmo lead
  // Código curto e estável por lead (hash), sem expor o id do navegador.
  const leadCode = (id) => {
    if (!id) return "";
    let h = 2166136261;
    for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
  };
  const pushLive = (r, event, a, offer, placement, lead, extra = {}) =>
    live.push({ timestamp: String(r.timestamp || r.data || ""), event, ...a, offer_id: offer.id, offer: offer.name, placement, lead: leadCode(lead), ...extra });
  let unidentifiable = 0,
    unattributedCheckouts = 0;
  const eventIds = new Set();
  const vslFields = {
    vsl_play: "vslPlay",
    vsl_25: "vsl25",
    vsl_50: "vsl50",
    vsl_75: "vsl75",
    vsl_complete: "vslComplete",
    // Leitura da página (rolagem e chegada na seção de planos), mesma deduplicação da VSL.
    leitura_25: "read25",
    leitura_50: "read50",
    leitura_75: "read75",
    leitura_100: "read100",
    leitura_planos: "readPlans",
  };
  // Saída da página (LP): tempo visível e rolagem máxima por visita (id da página no event_id).
  // offer_value = segundos*10000 + (chegou na oferta ? 1000 : 0) + % rolado; vale o maior da visita.
  const pageKey = (r, prefix) =>
    String(r.event_id || "").startsWith(prefix + "_")
      ? String(r.event_id).slice(prefix.length + 1).replace(/__vid_.*$/, "")
      : "";
  const exits = new Map();
  for (const r of tracking) {
    if (r.event !== "saida") continue;
    const key = pageKey(r, "saida");
    const v = Math.max(0, Math.round(Number(r.offer_value) || 0));
    if (!key || !v) continue;
    const e = { seconds: Math.floor(v / 10000), offer: Math.floor(v / 1000) % 10 === 1, scroll: Math.min(100, v % 1000) };
    const old = exits.get(key);
    if (!old || e.seconds > old.seconds || e.scroll > old.scroll)
      exits.set(key, {
        seconds: Math.max(e.seconds, old?.seconds ?? 0),
        scroll: Math.max(e.scroll, old?.scroll ?? 0),
        offer: e.offer || !!old?.offer,
      });
  }
  for (const r of tracking) {
    if (r.event === "saida") continue;
    const offer = findOffer(r);
    if (!isSelected(offer)) continue;
    const date = eventDate(r);
    let a = resolve(r);
    // Só conta quem veio de anúncio: IDs da Meta na UTM ou herdados da mesma sessão (click_id).
    if (!a.ad_id && !a.campaign_id) {
      const inherited = byClick.get(r.click_id);
      if (!inherited) continue;
      a = { campaign_id: inherited.campaign_id, adset_id: inherited.adset_id, ad_id: inherited.ad_id };
    }
    if (!inPeriod(date) || !matches(a)) continue;
    if (r.event_id && eventIds.has(r.event_id)) continue;
    if (r.event_id) eventIds.add(r.event_id);
    const browser = String(r.event_id).match(/__vid_([A-Za-z0-9_-]{8,100})$/)?.[1];
    const identity = browser || r.click_id || r.event_id;
    const placement = placementOf(r) || byClick.get(r.click_id)?.placement || "";
    if (browser && r.click_id) leadOf.set(r.click_id, browser);
    if (r.event === "page_view" || r.event === "initiate_checkout")
      pushLive(r, r.event, a, offer, placement, browser || r.click_id || "",
        r.event === "page_view" ? { page: pageKey(r, "page_view") } : {});
    if (r.event === "page_view") {
      add("pageViews", 1, date, a);
      place(placement, "pageViews");
      if (browser) add("visitors", 1, date, a, `${offer.id}:${date}:${browser}`);
      else unidentifiable++;
    }
    if (r.event === "initiate_checkout" && identity) {
      const key = `${offer.id}:${date}:${identity}`;
      if (!a.ad_id && !unique.checkouts.has(key)) unattributedCheckouts++;
      if (!unique.checkouts.has(key)) place(placement, "checkouts");
      add("checkouts", 1, date, a, key);
    }
    if (vslFields[r.event] && identity)
      add(vslFields[r.event], 1, date, a, `${offer.id}:${date}:${identity}`);
  }
  const paid = new Map(),
    attempts = new Map(),
    pending = new Map(),
    failed = new Set(),
    reversed = new Map();
  for (const r of sales) {
    const payment = String(r.payment_id || "").trim();
    if (!payment) continue;
    // Only payment-stage evidence counts here. LP clicks and cart abandonment do not.
    const attemptEvent = String(r.event || "").toLowerCase();
    const attemptStatus = String(r.payment_status || "").toLowerCase();
    const stageStatuses =
      /^(unpaid|pending|waiting_payment|processing|in_process|authorized|paid|approved|completed|refused|declined|rejected|failed|denied)$/;
    const isAttempt =
      (attemptEvent === "pix_gerado" && (!attemptStatus || stageStatuses.test(attemptStatus))) ||
      (attemptEvent === "purchase" &&
        /^(paid|approved|completed|)$/.test(attemptStatus) &&
        number(r.value_gross) > 0) ||
      (attemptEvent.startsWith("payment_") &&
        stageStatuses.test(attemptEvent.slice(8)) &&
        (!attemptStatus || stageStatuses.test(attemptStatus)));
    // Pendente: Pix/boleto gerado aguardando pagamento. Só conta se o mesmo payment_id nunca for pago.
    if (
      (attemptEvent === "pix_gerado" &&
        (!attemptStatus || /^(unpaid|pending|waiting_payment)$/.test(attemptStatus))) ||
      /^(payment_)?(unpaid|pending|waiting_payment)$/.test(attemptEvent)
    ) {
      const previous = pending.get(payment);
      if (!previous || String(r.timestamp) < String(previous.timestamp)) pending.set(payment, r);
    }
    if (
      /^(refused|declined|rejected|failed|denied|canceled|cancelled|expired)$/.test(attemptStatus) ||
      /^payment_(refused|declined|rejected|failed|denied|canceled|cancelled|expired)$/.test(attemptEvent)
    )
      failed.add(payment);
    if (isAttempt) {
      const previous = attempts.get(payment);
      if (!previous || String(r.timestamp) < String(previous.timestamp)) attempts.set(payment, r);
    }
    if (
      r.event === "purchase" &&
      (r.payment_status === "" || /^(paid|approved|completed)$/i.test(r.payment_status)) &&
      number(r.value_gross) > 0
    ) {
      if (!paid.has(payment) || String(r.timestamp) < String(paid.get(payment).timestamp))
        paid.set(payment, r);
    }
    if (
      /^(refund|refunded|chargeback|payment_refund|payment_refunded|payment_chargeback|payment_chargedback)$/.test(
        r.event,
      )
    ) {
      if (!reversed.has(payment) || String(r.timestamp) < String(reversed.get(payment).timestamp))
        reversed.set(payment, r);
    }
  }
  const recent = [];
  let unattributedPurchases = 0;
  const salesContext = (r) => {
    const fallback = byClick.get(r.click_id);
    const resolved = resolve(r);
    const a = {
      campaign_id: resolved.campaign_id || fallback?.campaign_id || "",
      adset_id: resolved.adset_id || fallback?.adset_id || "",
      ad_id: resolved.ad_id || fallback?.ad_id || "",
    };
    const offer = findOffer(r) || fallback?.offer || campaignOffer(a.campaign_id);
    return { a, offer, date: eventDate(r) };
  };
  // Cliente por telefone ou e-mail: quem gera 2 Pix conta uma vez.
  const customerKeys = (r) => {
    const phone = String(r.phone || "").replace(/\D+/g, "").slice(-9);
    const email = String(r.email || "").trim().toLowerCase();
    return [phone && `f${phone}`, email && `e${email}`].filter(Boolean);
  };
  const attemptSeen = new Set();
  for (const r of [...attempts.values()].sort((x, y) => String(x.timestamp).localeCompare(String(y.timestamp)))) {
    const { a, offer, date } = salesContext(r);
    if (!isSelected(offer) || !inPeriod(date) || !matches(a)) continue;
    const keys = customerKeys(r).map((k) => `${date}:${k}`);
    if (keys.some((k) => attemptSeen.has(k))) continue;
    for (const k of keys) attemptSeen.add(k);
    add("paymentAttempts", 1, date, a);
  }
  // Pix pendente conta uma vez por cliente: quem gera 2 Pix ou já pagou outro não infla a conta.
  const paidCustomers = new Set([...paid.values()].flatMap(customerKeys));
  const seenCustomers = new Set();
  const openPending = [...pending]
    .filter(([payment]) => !paid.has(payment) && !failed.has(payment) && !reversed.has(payment))
    .sort((x, y) => String(y[1].timestamp).localeCompare(String(x[1].timestamp)));
  for (const [, r] of openPending) {
    const keys = customerKeys(r);
    if (keys.some((k) => paidCustomers.has(k) || seenCustomers.has(k))) continue;
    for (const k of keys) seenCustomers.add(k);
    const { a, offer, date } = salesContext(r);
    if (!isSelected(offer) || !inPeriod(date) || !matches(a)) continue;
    add("pendingSales", 1, date, a);
    add("pendingValue", number(r.value_gross), date, a);
  }
  for (const r of paid.values()) {
    const { a, offer, date } = salesContext(r);
    if (!isSelected(offer) || !inPeriod(date) || !matches(a)) continue;
    add("purchases", 1, date, a);
    add("revenue", number(r.value_gross), date, a);
    const salePlacement = placementOf(r) || byClick.get(r.click_id)?.placement || "";
    place(salePlacement, "purchases");
    place(salePlacement, "revenue", number(r.value_gross));
    add("fees", number(r.fee_value), date, a);
    add("productCost", number(offer.cost_per_sale), date, a);
    if (!a.ad_id) unattributedPurchases++;
    recent.push({
      date,
      timestamp: r.timestamp,
      offer: offer.name,
      value: number(r.value_gross),
      method: r.payment_method || "",
      attributed: Boolean(a.ad_id),
    });
  }
  const livePix = new Set();
  for (const r of [...new Set([...attempts.values(), ...paid.values()])].sort((x, y) =>
    String(x.timestamp).localeCompare(String(y.timestamp)),
  )) {
    const isPaid = paid.get(String(r.payment_id).trim()) === r;
    if (!isPaid && String(r.event).toLowerCase() !== "pix_gerado") continue;
    const { a, offer, date } = salesContext(r);
    if (!isSelected(offer) || !inPeriod(date) || !matches(a)) continue;
    // Pix gerado aparece uma vez por cliente no dia, como no funil.
    if (!isPaid) {
      const keys = customerKeys(r).map((k) => `${date}:${k}`);
      if (keys.some((k) => livePix.has(k))) continue;
      for (const k of keys) livePix.add(k);
    }
    pushLive(r, isPaid ? "purchase" : "pix_gerado", a, offer,
      placementOf(r) || byClick.get(r.click_id)?.placement || "",
      leadOf.get(r.click_id) || r.click_id || "",
      { value: number(r.value_gross) });
  }
  for (const [payment, r] of reversed) {
    const enriched = { ...paid.get(payment) };
    for (const [key, value] of Object.entries(r)) if (value !== "") enriched[key] = value;
    const context = salesContext(enriched);
    const { a, offer, date } = context;
    if (!isSelected(offer) || !inPeriod(date) || !matches(a)) continue;
    add("refunds", 1, date, a);
    add("refundValue", number(r.value_gross) || number(paid.get(payment)?.value_gross), date, a);
  }
  // Meta metrics are independent of Sheets conversions and never replace actual sales.
  for (const r of report?.daily ?? []) {
    if (!campaignIds.has(r.campaign_id)) continue;
    const a = { campaign_id: r.campaign_id, adset_id: r.adset_id, ad_id: r.ad_id };
    if (!matches(a) || !inPeriod(r.date_start)) continue;
    const values = {
      // A Meta informa o gasto sem impostos; o débito real inclui PIS/Cofins + ISS (12,15% por dentro).
      spend: number(r.spend) * META_TAX_FACTOR,
      impressions: number(r.impressions),
      clicks: number(r.inline_link_clicks),
      video3s: action(r.actions, "video_view"),
      videoPlays: action(r.video_play_actions, "video_view"),
      metaLpViews: action(r.actions, "landing_page_view"),
      metaPurchases:
        action(r.actions, "offsite_conversion.fb_pixel_purchase") ||
        action(r.actions, "omni_purchase"),
    };
    for (const [field, value] of Object.entries(values)) add(field, value, r.date_start, a);
  }
  // Keep zero-delivery entities visible. Frequency comes from exact period/level rows.
  for (const s of adsets) {
    const a = { campaign_id: s.campaign?.id, adset_id: s.id };
    if (!campaignIds.has(a.campaign_id) || !matches(a)) continue;
    group("campaign", a.campaign_id, a);
    group("adset", s.id, a);
    for (const ad of s.ads?.data ?? []) group("ad", ad.id, { ...a, ad_id: ad.id });
  }
  for (const level of ["campaign", "adset", "ad"])
    for (const r of report?.period?.[level] ?? []) {
      const g = groups[level].get(r[level + "_id"]);
      if (g) {
        g.frequency = number(r.frequency) || null;
        g.name = r[level + "_name"] || g.name;
      }
    }
  const views = {};
  for (const level of ["campaign", "adset", "ad"])
    views[level] = [...groups[level].values()]
      .map(finishMetrics)
      .map((g) => (merged ? { ...g, ...merged.campaignAccount.get(g.campaign_id) } : g))
      .sort((a, b) => b.spend - a.spend || b.revenue - a.revenue || a.name.localeCompare(b.name));
  const knownVisitorCount = unique.visitors.size;
  return {
    offers,
    connections: catalog.connections ?? [],
    account: accountBalance(report?.account),
    ...(accounts
      ? {
          accounts: accounts.map((r) => ({
            id: r.connection_id,
            name: r.name,
            synced_at: r.payload ? r.synced_at : null,
            balance: accountBalance(r.payload?.account),
          })),
        }
      : {}),
    audit: catalog.audit ?? [],
    since: request.since,
    until: request.until,
    totals: finishMetrics(totals),
    daily: [...daily.values()].map(finishMetrics),
    tables: views,
    placements: [...placements.values()].sort(
      (a, b) => b.purchases - a.purchases || b.checkouts - a.checkouts || b.pageViews - a.pageViews,
    ),
    live: (() => {
      const name = new Map();
      for (const level of ["campaign", "adset", "ad"])
        for (const g of groups[level].values()) name.set(level + g.id, g.name);
      for (const [id, ad] of ads) if (!name.has("ad" + id)) name.set("ad" + id, ad.name);
      return live
        .sort((x, y) => y.timestamp.localeCompare(x.timestamp))
        .slice(0, 400)
        .map(({ page, ...e }) => ({
          ...e,
          ...(page && exits.has(page) ? { stay: exits.get(page) } : {}),
          campaign: name.get("campaign" + e.campaign_id) || e.campaign_id || "",
          adset: name.get("adset" + e.adset_id) || e.adset_id || "",
          ad: name.get("ad" + e.ad_id) || e.ad_id || "",
        }));
    })(),
    recentSales: recent
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
      .slice(0, 8),
    quality: {
      unidentifiable,
      unattributedCheckouts,
      unattributedPurchases,
      knownVisitorCount,
      excludedDiagnostics: rawTracking.filter(isTest).length + rawSales.filter(isTest).length,
      sheetsOk: !sheet?.error,
      metaConnected: Boolean(report),
      metaSyncedAt: merged ? merged.synced_at : (catalog.report?.synced_at ?? null),
      sourceRows: rawTracking.length,
      salesRows: rawSales.length,
    },
    updatedAt: new Date().toISOString(),
    campaignIds: [...campaignIds],
  };
}


/**
 * Recuperação de Pix pelo WhatsApp: envios do período (aba whatsapp), status da Meta,
 * respostas e compras aprovadas do mesmo telefone depois do primeiro envio.
 * Roda num nó próprio do n8n, depois de buildDashboard; não devolve identificadores.
 */
export function whatsappRecovery(sheet, request) {
  const ranges = sheet?.valueRanges ?? [];
  const wa = sheetRows(ranges.find((r) => /^'?whatsapp'?\!/.test(r.range)));
  const sales = sheetRows(ranges.find((r) => /^'?vendas'?\!/.test(r.range)));
  const last8 = (s) => String(s ?? "").replace(/\D+/g, "").slice(-8);
  const inPeriod = (d) => d && d >= request.since && d <= request.until;
  // Só a recuperação de Pix: pós-compra e upsell usam a mesma aba, com outro template.
  const recovery = new Set(
    wa.filter((r) => r.event === "sent" && r.wamid && r.template === "cm_recuperacao_pix").map((r) => r.wamid),
  );
  const sent = new Map();
  for (const r of wa)
    if (r.event === "sent" && recovery.has(r.wamid) && r.template && inPeriod(dateKey(r.timestamp)) && !sent.has(r.wamid))
      sent.set(r.wamid, {
        phone: last8(r.fone8),
        at: Date.parse(r.timestamp) || 0,
        name: String(r.nome ?? "").trim(),
      });
  const withStatus = (status) =>
    new Set(wa.filter((r) => r.event === status && sent.has(r.wamid)).map((r) => r.wamid));
  const read = withStatus("read");
  const delivered = new Set([...withStatus("delivered"), ...read]);
  const firstSend = new Map();
  for (const s of sent.values())
    if (s.phone && (!firstSend.has(s.phone) || s.at < firstSend.get(s.phone)))
      firstSend.set(s.phone, s.at);
  const replies = new Set(
    wa
      .filter(
        (r) =>
          (r.event === "reply" || r.event === "button") &&
          firstSend.has(last8(r.fone8)) &&
          (Date.parse(r.timestamp) || 0) >= firstSend.get(last8(r.fone8)),
      )
      .map((r) => last8(r.fone8)),
  );
  let recovered = 0,
    revenue = 0;
  const buyers = new Set();
  const bought = new Map();
  for (const r of sales) {
    if (
      r.event !== "purchase" ||
      !/^(paid|approved|completed|)$/i.test(r.payment_status ?? "") ||
      !(number(r.value_gross) > 0)
    )
      continue;
    const phone = last8(r.phone);
    const sentAt = firstSend.get(phone);
    const paidAt = number(r.event_time_unix) * 1000 || Date.parse(r.timestamp) || 0;
    if (sentAt == null || buyers.has(phone) || paidAt < sentAt) continue;
    buyers.add(phone);
    bought.set(phone, number(r.value_gross));
    recovered++;
    revenue += number(r.value_gross);
  }
  const statusOf = (wamid) =>
    read.has(wamid) ? "read" : delivered.has(wamid) ? "delivered" : wa.some((r) => r.event === "failed" && r.wamid === wamid) ? "failed" : "sent";
  const messages = [...sent.entries()]
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 30)
    .map(([wamid, s]) => {
      const answers = wa
        .filter(
          (r) =>
            (r.event === "reply" || r.event === "button") &&
            last8(r.fone8) === s.phone &&
            (Date.parse(r.timestamp) || 0) >= s.at,
        )
        .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
      return {
        name: s.name || answers[0]?.nome || "Sem nome",
        at: new Date(s.at).toISOString(),
        status: statusOf(wamid),
        reply: String(answers[0]?.texto ?? ""),
        repliedAt: answers[0]?.timestamp || "",
        bought: bought.has(s.phone) ? bought.get(s.phone) : null,
      };
    });
  return {
    messages,
    sent: sent.size,
    delivered: delivered.size,
    read: read.size,
    failed: withStatus("failed").size,
    replies: replies.size,
    recovered,
    revenue,
  };
}

/**
 * Upsell sem oferta própria no cadastro: a venda passa a somar na oferta do produto principal.
 * Roda num nó próprio do n8n, antes de buildDashboard; não altera a planilha.
 */
export function mergeUpsells(sheet, offers) {
  const upsells = {
    "guias de cor": ["Corte Mapeado", "Corte Mapeado - 36 cortes em alta, passo a passo"],
    "app cliente": ["Corte Mapeado", "Corte Mapeado - 36 cortes em alta, passo a passo"],
  };
  const key = (s) => String(s ?? "").trim().toLowerCase();
  const own = new Set((offers ?? []).filter((o) => o.active).flatMap((o) => [o.name, ...(o.tracking_names ?? [])]).map(key));
  return {
    ...sheet,
    valueRanges: (sheet?.valueRanges ?? []).map((range) => {
      const headers = range.values?.[0] ?? [];
      const product = headers.indexOf("product_title");
      const checkout = headers.indexOf("checkout_title");
      if (!/^'?vendas'?!/.test(range.range) || product < 0 || checkout < 0) return range;
      return {
        ...range,
        values: range.values.map((row, i) => {
          const main = upsells[key(row[product])];
          if (!i || !main || own.has(key(row[product])) || own.has(key(row[checkout]))) return row;
          const copy = [...row];
          [copy[product], copy[checkout]] = main;
          return copy;
        }),
      };
    }),
  };
}

/**
 * Página híbrida (/app/, com PDF e aplicativo juntos desde 29/12/2026 17h12): identifica no nome
 * da oferta o que veio dela, no Ao vivo e em Últimas vendas. Só muda o texto mostrado.
 * Roda num nó próprio do n8n, depois de buildDashboard.
 */
export function markHybridPage(sheet, data) {
  const since = "2026-12-29 17:12";
  const label = "Híbrida · ";
  const ranges = sheet?.valueRanges ?? [];
  const rows = (name) => sheetRows(ranges.find((r) => r.range.replace(/'/g, "").startsWith(name + "!")));
  const at = (r) => String(r.timestamp || r.data || "").replace("T", " ");
  const isHybrid = (r) => at(r) >= since && /^https?:\/\/[^/]+\/app\/?(?:[?#]|$)/.test(r.page_url ?? "");
  const visits = new Map(); // click_id -> páginas vistas, para saber de qual delas saiu a venda
  const marked = new Set();
  for (const r of rows("tracking")) {
    if (!r.page_url) continue;
    const hybrid = isHybrid(r);
    if (r.click_id) {
      if (!visits.has(r.click_id)) visits.set(r.click_id, []);
      visits.get(r.click_id).push({ at: at(r), hybrid });
    }
    const event = r.event || String(r.event_id ?? "").match(/^(page_view|initiate_checkout)_/)?.[1];
    if (hybrid) marked.add(`${event}|${at(r)}`);
  }
  for (const r of rows("vendas")) {
    const last = (visits.get(r.click_id) ?? [])
      .filter((v) => v.at <= at(r))
      .reduce((a, b) => (a && a.at > b.at ? a : b), null);
    if (last?.hybrid) marked.add(`${r.event}|${at(r)}`);
  }
  const mark = (event) => (e) =>
    marked.has(`${event ?? e.event}|${at(e)}`) ? { ...e, offer: label + e.offer } : e;
  return {
    ...data,
    live: (data.live ?? []).map(mark()),
    recentSales: (data.recentSales ?? []).map(mark("purchase")),
  };
}

/**
 * Diz em qual checkout a pessoa entrou ("PDF R$ 37", "App R$ 67"), pelo nome e preço que a página
 * registra no clique. Só muda o texto do Ao vivo. Roda depois de addWhatsappClicks.
 */
export function labelCheckouts(sheet, data) {
  const names = { "corte mapeado": "PDF", "corte mapeado app": "App", "guias de cor": "Guias", "app cliente": "App", "tinta mapeada": "Tinta" };
  const range = (sheet?.valueRanges ?? []).find((r) => /^'?tracking'?!/.test(r.range));
  const labels = new Map();
  for (const r of sheetRows(range)) {
    if (!/^initiate_checkout(_|$)/.test(r.event || r.event_id || "")) continue;
    const price = Number(String(r.offer_value ?? "").replace(",", "."));
    const text = [
      names[String(r.offer_name ?? "").trim().toLowerCase()],
      price > 0 && `R$ ${Number.isInteger(price) ? price : price.toFixed(2).replace(".", ",")}`,
    ]
      .filter(Boolean)
      .join(" ");
    if (text) labels.set(`${String(r.timestamp || r.data || "")}|${/^(guias de cor|app cliente)$/i.test(String(r.offer_name ?? "").trim())}`, text);
  }
  return {
    ...data,
    live: (data.live ?? []).map((e) => {
      const text =
        e.event === "initiate_checkout" && labels.get(`${e.timestamp}|${/^Já é cliente · /.test(e.offer ?? "")}`);
      return text ? { ...e, checkout: text } : e;
    }),
  };
}

/**
 * Põe o primeiro nome de quem gerou Pix ou comprou em todos os eventos desse lead no Ao vivo,
 * inclusive nas visitas anteriores. Só o primeiro nome sai daqui. Roda por último, com os leads prontos.
 */
export function nameLeads(sheet, data) {
  const ranges = sheet?.valueRanges ?? [];
  const rows = (name) => sheetRows(ranges.find((r) => r.range.replace(/'/g, "").startsWith(name + "!")));
  const first = (s) => {
    const w = String(s ?? "").trim().split(/\s+/)[0].toLocaleLowerCase("pt-BR");
    return /^\p{L}[\p{L}'’-]+$/u.test(w) ? w[0].toLocaleUpperCase("pt-BR") + w.slice(1, 20) : "";
  };
  // Mesmo código de 6 letras do Ao vivo (leadCode em buildDashboard).
  const code = (id) => {
    let h = 2166136261;
    for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
  };
  const sales = rows("vendas").filter((r) => /^(pix_gerado|purchase)$/i.test(r.event) && first(r.customer_name));
  const clicks = new Set(sales.map((r) => r.click_id).filter((c) => c && c !== "unknown"));
  const browserOf = new Map();
  for (const r of rows("tracking")) {
    const browser = clicks.has(r.click_id) && String(r.event_id).match(/__vid_([A-Za-z0-9_-]{8,100})$/)?.[1];
    if (browser) browserOf.set(r.click_id, browser);
  }
  const exact = new Map(); // o próprio pagamento
  const byLead = new Map(); // as outras linhas da mesma pessoa; vale o nome mais recente
  for (const r of sales.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))) {
    const name = first(r.customer_name);
    const key = `${String(r.event).toLowerCase()}|${r.timestamp}`;
    exact.set(key, exact.has(key) && exact.get(key) !== name ? "" : name);
    if (clicks.has(r.click_id)) byLead.set(code(browserOf.get(r.click_id) || r.click_id), name);
  }
  for (const e of [...(data.live ?? [])].reverse()) {
    const name = exact.get(`${e.event}|${e.timestamp}`);
    if (name && e.lead) byLead.set(e.lead, name);
  }
  return {
    ...data,
    live: (data.live ?? []).map((e) => {
      const name = exact.get(`${e.event}|${e.timestamp}`) || (e.lead && byLead.get(e.lead));
      return name ? { ...e, name } : e;
    }),
  };
}

/**
 * Ofertas para quem já é cliente do Corte Mapeado, pelo WhatsApp (Guias de Cor por R$ 19,90 e
 * aplicativo por R$ 30, página /cliente): põe no Ao vivo
 * o clique no link, o checkout e troca o rótulo da venda. Não entra em totais nem em campanhas.
 * O link leva ?c=<código do payment_id>; com ele, o clique mostra o mesmo lead da primeira compra.
 * Roda no mesmo nó de markHybridPage, com a planilha original.
 */
export function addWhatsappClicks(sheet, data, request) {
  const main = (data.offers ?? []).find((o) =>
    [o.name, ...(o.tracking_names ?? [])].some((n) => /^corte mapeado( - 36 cortes.*)?$/i.test(String(n).trim())),
  );
  if (request.campaign_id || request.adset_id || (request.offer_id && request.offer_id !== main?.id)) return data;
  const ranges = sheet?.valueRanges ?? [];
  const rows = (name) => sheetRows(ranges.find((r) => r.range.replace(/'/g, "").startsWith(name + "!")));
  // Mesmo código de 6 letras do Ao vivo (leadCode em buildDashboard).
  const code = (id) => {
    let h = 2166136261;
    for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
  };
  const browserOf = (r) => String(r.event_id).match(/__vid_([A-Za-z0-9_-]{8,100})$/)?.[1];
  const tracking = rows("tracking");
  const sales = rows("vendas");
  const title = (r) => String(r.offer_name || r.product_title || "").trim();
  const guide = (r) => /^(guias de cor|app cliente)$/i.test(title(r));
  const visits = tracking.filter(
    (r) => guide(r) && r.utm_source === "whatsapp" && !/tracking_test=1/.test(r.page_url) && !/\[bot:/.test(r.user_agent),
  );
  const tokens = new Set(visits.map((r) => String(r.utm_content).match(/^cli_([0-9A-Z]{6})$/)?.[1]).filter(Boolean));
  const clickOf = new Map(); // código do link -> click_id da compra do Corte Mapeado
  if (tokens.size)
    for (const r of sales)
      if (r.event === "purchase" && !guide(r) && r.click_id && tokens.has(code(r.payment_id)))
        clickOf.set(code(r.payment_id), r.click_id);
  const wanted = new Set(clickOf.values());
  const browserByClick = new Map();
  for (const r of tracking) if (wanted.has(r.click_id) && browserOf(r)) browserByClick.set(r.click_id, browserOf(r));
  const leadByVisit = new Map();
  const base = (r) => ({
    campaign_id: "", adset_id: "", ad_id: "", adset: "", ad: "",
    campaign: `WhatsApp · oferta de R$ ${/^app/i.test(title(r)) ? "30" : "19,90"}`,
    offer_id: main?.id,
    offer: `Já é cliente · ${/^app/i.test(title(r)) ? "Aplicativo" : "Guias de Cor"}`,
    placement: "WhatsApp",
  });
  const added = [];
  for (const r of visits) {
    const click = clickOf.get(String(r.utm_content).slice(4));
    const lead = code((click && (browserByClick.get(click) || click)) || browserOf(r) || r.click_id);
    leadByVisit.set(r.click_id, lead);
    const event = { page_view: "whatsapp_click", initiate_checkout: "initiate_checkout" }[r.event];
    const date = String(r.timestamp).slice(0, 10);
    if (event && date >= request.since && date <= request.until)
      added.push({ ...base(r), timestamp: String(r.timestamp), event, lead });
  }
  const guideSales = new Map(
    sales.filter((r) => guide(r) && r.utm_source === "whatsapp").map((r) => [`${r.event}|${r.timestamp}`, r]),
  );
  const live = (data.live ?? []).map((e) => {
    const r = guideSales.get(`${e.event}|${e.timestamp}`);
    return r ? { ...e, ...base(r), lead: leadByVisit.get(r.click_id) ?? e.lead } : e;
  });
  return { ...data, live: [...live, ...added].sort((x, y) => y.timestamp.localeCompare(x.timestamp)) };
}
