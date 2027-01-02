import { test } from "node:test";
import assert from "node:assert/strict";
import { livePerPerson } from "../src/lib/utm7-live.mjs";
import { addWhatsappClicks, buildDashboard, labelCheckouts, markHybridPage, mergeUpsells, nameLeads, number, dateKey, META_TAX_FACTOR } from "../src/lib/utm7-engine.mjs";
const taxed = (n) => n * META_TAX_FACTOR;
const cid = "120255050101070580",
  sid = "120255050101080580",
  aid = "120255050101090580";
const offer = {
  id: "offer1",
  name: "Reconquiste — Plano",
  tracking_names: ["Reconquiste — Plano"],
  campaign_ids: [cid],
  active: true,
  cost_per_sale: 0,
};
const request = { since: "2026-11-26", until: "2026-11-26" };
const row = (event, n = 1, extra = {}) => ({
  event,
  event_id: `${event}_${n}__vid_browser_123456`,
  click_id: "click1",
  offer_name: offer.name,
  timestamp: "2026-11-26 12:00:00",
  utm_campaign: cid,
  utm_term: sid,
  utm_content: aid,
  ...extra,
});
const sale = (extra = {}) => ({
  event: "purchase",
  payment_id: "payment1",
  payment_status: "paid",
  value_gross: "14,97",
  fee_value: "1,25",
  product_title: offer.name,
  timestamp: "2026-11-26 12:05:00",
  click_id: "click1",
  ...extra,
});
const range = (name, rows) => {
  const keys = [...new Set(rows.flatMap(Object.keys))];
  return {
    range: `${name}!A1:AI100`,
    values: [keys, ...rows.map((r) => keys.map((k) => r[k] ?? ""))],
  };
};
const run = (tracking = [], sales = [], catalog = {}, params = {}) =>
  buildDashboard(
    { valueRanges: [range("tracking", tracking), range("vendas", sales)] },
    { offers: [offer], ...catalog },
    { ...request, ...params },
  );
const meta = {
  payload: {
    adsets: [
      {
        id: sid,
        name: "CTV 01",
        daily_budget: "1000",
        effective_status: "ACTIVE",
        campaign: { id: cid, name: "ABO 01", status: "ACTIVE" },
        ads: { data: [{ id: aid, name: "Vídeo 01", effective_status: "ACTIVE" }] },
      },
    ],
    daily: [
      {
        campaign_id: cid,
        adset_id: sid,
        ad_id: aid,
        date_start: "2026-11-26",
        spend: "10.00",
        impressions: "1000",
        inline_link_clicks: "20",
        actions: [{ action_type: "video_view", value: "200" }],
      },
    ],
    period: {
      campaign: [{ campaign_id: cid, campaign_name: "ABO 01", frequency: "1.25" }],
      adset: [{ adset_id: sid, adset_name: "CTV 01", frequency: "1.26" }],
      ad: [{ ad_id: aid, ad_name: "Vídeo 01", frequency: "1.27" }],
    },
  },
  synced_at: "2026-11-26T15:00:00Z",
};
test("parse monetary values and Brasília dates without timezone drift", () => {
  assert.equal(number("R$ 1.234,56"), 1234.56);
  assert.equal(number("14.97"), 14.97);
  assert.equal(dateKey("2026-11-27T01:00:00Z"), "2026-11-26");
  assert.equal(dateKey("26/11/2026"), "2026-11-26");
});
test("pageviews remain raw; visitors and IC are deduplicated per browser/day", () => {
  const d = run([
    row("page_view"),
    row("page_view", 2),
    row("initiate_checkout"),
    row("initiate_checkout", 2),
  ]);
  assert.equal(d.totals.pageViews, 2);
  assert.equal(d.totals.visitors, 1);
  assert.equal(d.totals.checkouts, 1);
  assert.equal(d.tables.ad[0].checkouts, 1);
});
test("the same visitor can count on a new day; missing persistent ID is reported", () => {
  const d = run(
    [
      row("page_view"),
      row("page_view", 2, { timestamp: "2026-11-27 12:00:00" }),
      row("page_view", 3, { event_id: "legacy_event", click_id: "legacy_click" }),
    ],
    [],
    {},
    { until: "2026-11-27" },
  );
  assert.equal(d.totals.pageViews, 3);
  assert.equal(d.totals.visitors, 2);
  assert.equal(d.quality.unidentifiable, 1);
});
test("diagnostics never count as visits, IC or purchases", () => {
  const d = run(
    [row("diagnostico_page_view"), row("page_view", 2, { utm_source: "diagnostico" })],
    [sale({ event: "diagnostico_purchase" })],
  );
  assert.equal(d.totals.pageViews, 0);
  assert.equal(d.totals.purchases, 0);
  assert.equal(d.quality.excludedDiagnostics, 3);
});
test("pending payments do not convert and repeated approved webhooks count once", () => {
  const s = sale();
  const d = run(
    [row("page_view")],
    [sale({ event: "pix_gerado", payment_status: "pending" }), s, s],
  );
  assert.equal(d.totals.purchases, 1);
  assert.equal(d.totals.paymentAttempts, 1);
  assert.equal(d.totals.revenue, 14.97);
  assert.equal(d.totals.fees, 1.25);
  assert.equal(d.tables.ad[0].purchases, 1);
});

test("LP IC and actual payment attempts are separate funnel stages", () => {
  const pix = sale({ event: "pix_gerado", payment_status: "pending", payment_id: "pix1" });
  const refused = sale({
    event: "payment_refused",
    payment_status: "refused",
    payment_method: "credit_card",
    payment_id: "card1",
  });
  const d = run(
    [row("initiate_checkout"), row("initiate_checkout", 2)],
    [pix, pix, refused, refused, sale()],
    { report: meta },
  );
  assert.equal(d.totals.checkouts, 1);
  assert.equal(d.totals.paymentAttempts, 3);
  assert.equal(d.totals.purchases, 1);
  assert.ok(Math.abs(d.totals.costPaymentAttempt - taxed(10) / 3) < 1e-9);
  assert.equal(d.totals.paymentAttemptRate, 300);
  assert.equal(d.tables.ad[0].paymentAttempts, 3);
  assert.equal(d.daily[0].paymentAttempts, 3);
});

test("payment status updates count once and direct approval proves a payment attempt", () => {
  const d = run(
    [],
    [sale({ event: "payment_declined", payment_status: "declined" }), sale(), sale()],
  );
  assert.equal(d.totals.checkouts, 0);
  assert.equal(d.totals.paymentAttempts, 1);
  assert.equal(d.totals.purchases, 1);
});

test("payment attempts use their first received timestamp across periods", () => {
  const pending = sale({
    event: "pix_gerado",
    payment_status: "pending",
    timestamp: "2026-11-25 12:00:00",
  });
  const d = run([], [sale(), pending]);
  assert.equal(d.totals.paymentAttempts, 0);
  assert.equal(d.totals.purchases, 1);
});

test("abandonment, refund-only, diagnostics, unknown states and invalid approvals do not invent attempts", () => {
  const sales = [
    sale({ event: "cart_abandoned", payment_status: "pending", payment_id: "abandoned" }),
    sale({ event: "payment_refunded", payment_status: "refunded", payment_id: "refund" }),
    sale({ event: "payment_chargeback", payment_status: "chargeback", payment_id: "chargeback" }),
    sale({ event: "payment_canceled", payment_status: "canceled", payment_id: "canceled" }),
    sale({ event: "diagnostico_pix_gerado", payment_status: "pending", payment_id: "diagnostic" }),
    sale({ event: "payment_unknown", payment_status: "unknown", payment_id: "unknown" }),
    sale({ payment_id: "invalid", value_gross: 0 }),
    sale({ event: "pix_gerado", payment_status: "pending", payment_id: "" }),
  ];
  const d = run([row("initiate_checkout")], sales);
  assert.equal(d.totals.checkouts, 1);
  assert.equal(d.totals.paymentAttempts, 0);
  assert.equal(d.totals.costPaymentAttempt, null);
});

test("payment attempts inherit only matching click attribution and respect campaign filters", () => {
  const d = run(
    [row("page_view")],
    [sale({ event: "payment_rejected", payment_status: "rejected" })],
  );
  assert.equal(d.tables.ad.find((r) => r.id === aid).paymentAttempts, 1);
  const other = run(
    [row("page_view")],
    [sale({ event: "payment_rejected", payment_status: "rejected" })],
    {},
    { campaign_id: "999999999999" },
  );
  assert.equal(other.totals.paymentAttempts, 0);
});
test("sales without UTMs inherit the matching click session only", () => {
  const d = run([row("page_view")], [sale(), sale({ payment_id: "payment2", click_id: "other" })]);
  assert.equal(d.tables.ad.find((r) => r.id === aid).purchases, 1);
  assert.equal(d.tables.ad.find((r) => r.id === "unattributed").purchases, 1);
  assert.equal(d.quality.unattributedPurchases, 1);
});
test("zero denominators remain unavailable rather than fabricated zero costs", () => {
  const d = run();
  assert.equal(d.totals.cpa, null);
  assert.equal(d.totals.cpc, null);
  assert.equal(d.totals.roi, null);
  assert.equal(d.totals.roas, null);
});
// Débitos reais no Mercado Pago em 25/12/2026: a Meta mostra o gasto sem os 12,15% de impostos.
test("Meta spend includes the taxes debited on top of the reported amount", () => {
  assert.ok(Math.abs(taxed(200.52) - 228.26) < 0.02);
  assert.ok(Math.abs(taxed(200.25) - 227.94) < 0.02);
});
test("CPA, link CTR, CPC, ROAS and ROI use source totals and actual fees", () => {
  const d = run([row("page_view")], [sale()], { report: meta });
  assert.equal(d.totals.spend, taxed(10));
  assert.ok(Math.abs(d.totals.cpc - taxed(0.5)) < 1e-9);
  assert.equal(d.totals.ctr, 2);
  assert.ok(Math.abs(d.totals.cpm - taxed(10)) < 1e-9);
  assert.ok(Math.abs(d.totals.roas - 14.97 / taxed(10)) < 1e-9);
  assert.ok(Math.abs(d.totals.roi - 13.72 / taxed(10)) < 1e-9);
  assert.equal(d.totals.hookRate, 20);
});
test("frequency uses the matching period and level instead of summing ad/daily frequency", () => {
  const d = run([], [], { report: meta });
  assert.equal(d.tables.ad[0].frequency, 1.27);
  assert.equal(d.tables.adset[0].frequency, 1.26);
  assert.equal(d.tables.campaign[0].frequency, 1.25);
});
test("zero-delivery adsets remain listed with their real daily budget", () => {
  const report = { ...meta, payload: { ...meta.payload, daily: [] } };
  const d = run([], [], { report });
  assert.equal(d.tables.adset.length, 1);
  assert.equal(d.tables.adset[0].budgetMinor, 1000);
  assert.equal(d.tables.adset[0].spend, 0);
});
test("another offer and unrelated campaigns never inflate selected-offer totals", () => {
  const other = { ...offer, id: "other", name: "Outro produto", campaign_ids: ["999999999999999"] };
  const d = run(
    [
      row("page_view", 1, {
        offer_name: other.name,
        utm_campaign: "999999999999999",
        utm_term: "888888888888888",
        utm_content: "777777777777777",
      }),
    ],
    [sale({ product_title: other.name })],
    { offers: [offer, other], report: meta },
    { offer_id: "other" },
  );
  assert.equal(d.totals.spend, 0);
  assert.equal(d.totals.purchases, 1);
  assert.equal(
    d.tables.ad.some((r) => r.id === aid),
    false,
  );
});
test("refunds are deduplicated and reduce net revenue on their event date", () => {
  const refund = sale({ event: "payment_refunded", payment_status: "refunded" });
  const d = run([], [sale(), refund, refund]);
  assert.equal(d.totals.purchases, 1);
  assert.equal(d.totals.refunds, 1);
  assert.equal(d.totals.revenue, 14.97);
  assert.equal(d.totals.refundValue, 14.97);
  assert.ok(Math.abs(d.totals.netRevenue + 1.25) < 0.00001);
});
test("drilling into a different adset excludes all unmatched metrics", () => {
  const d = run([row("page_view")], [sale()], { report: meta }, { adset_id: "888888888888888" });
  assert.equal(d.totals.purchases, 0);
  assert.equal(d.totals.spend, 0);
  assert.equal(d.tables.adset.length, 0);
});
test("public dashboard contains neither buyer PII nor raw browser identifiers", () => {
  const d = run(
    [row("page_view")],
    [
      sale({
        email: "private@example.test",
        document: "12345678901",
        customer_name: "Private Buyer",
      }),
    ],
    { report: meta },
  );
  const json = JSON.stringify(d);
  assert.equal(
    /private@example|12345678901|Private Buyer|browser_123456|access_token/.test(json),
    false,
  );
});

test("refund with blank optional fields retains the original offer attribution", () => {
  const refund = sale({
    event: "payment_refunded",
    payment_status: "refunded",
    product_title: "",
    click_id: "",
    timestamp: "2026-11-26 13:00:00",
  });
  const d = run([], [sale(), refund]);
  assert.equal(d.totals.refunds, 1);
});


test("only ad traffic counts; blank event column falls back to the event_id prefix", () => {
  const organic = { utm_campaign: "", utm_term: "", utm_content: "", click_id: "organic1" };
  const d = run([
    row("page_view", 1),
    row("", 2, { event_id: "initiate_checkout_2__vid_browser_123456" }),
    row("page_view", 3, { ...organic, event_id: "page_view_3__vid_other_9999999" }),
    row("initiate_checkout", 4, { ...organic, event_id: "initiate_checkout_4__vid_other_9999999" }),
    row("vsl_play", 5, { utm_campaign: "", utm_term: "", utm_content: "" }),
  ]);
  assert.equal(d.totals.pageViews, 1);
  assert.equal(d.totals.checkouts, 1);
  assert.equal(d.totals.vslPlay, 1);
});

test("rows tagged as bots by the capture flow are ignored", () => {
  const d = run([
    row("page_view", 1),
    row("initiate_checkout", 2, { user_agent: "Mozilla/5.0 [bot:meta-ip]" }),
    row("page_view", 3, { user_agent: "Mozilla/5.0 [bot:headless]", event_id: "page_view_3__vid_bot_99999999" }),
  ]);
  assert.equal(d.totals.pageViews, 1);
  assert.equal(d.totals.checkouts, 0);
});

test("placementOf reads utm_medium placement and ignores generic values", async () => {
  const { placementOf } = await import("../src/lib/utm7-engine.mjs");
  assert.equal(placementOf({ utm_medium: "Instagram_Reels" }), "Instagram Reels");
  assert.equal(placementOf({ utm_medium: "facebook_mobile_feed" }), "Facebook Mobile Feed");
  assert.equal(placementOf({ utm_medium: "paid_social" }), "");
  assert.equal(placementOf({ utm_medium: "{{placement}}" }), "");
  assert.equal(placementOf({}), "");
});

test("account balance reads prepaid available funds from funding source", async () => {
  const { accountBalance } = await import("../src/lib/utm7-engine.mjs");
  const b = accountBalance({
    is_prepay_account: true,
    balance: "2996",
    funding_source_details: { display_string: "Saldo disponível (R$14,08 BRL)" },
  });
  assert.equal(b.available, 14.08);
  assert.equal(b.prepaid, true);
  assert.equal(
    accountBalance({ funding_source_details: { display_string: "Saldo disponível (R$1.234,50 BRL)" } }).available,
    1234.5,
  );
  assert.equal(accountBalance(null), null);
});

test("pending sales count unpaid Pix only while the same payment_id is never paid", () => {
  const d = run(
    [row("page_view")],
    [
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "open", value_gross: "37,00" }),
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "open", value_gross: "37,00" }),
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "later-paid" }),
      sale({ payment_id: "later-paid" }),
    ],
  );
  assert.equal(d.totals.pendingSales, 1);
  assert.equal(d.totals.pendingValue, 37);
  assert.equal(d.totals.purchases, 1);
});

test("page reading milestones count once per browser and day, also from the event_id prefix", () => {
  const d = run([
    row("page_view", 1),
    row("leitura_25", 2, { event_id: "leitura_25_a__vid_browser_123456" }),
    row("leitura_25", 3, { event_id: "leitura_25_b__vid_browser_123456" }),
    row("leitura_planos", 4, { event_id: "leitura_planos_a__vid_browser_123456" }),
    row("", 5, { event_id: "leitura_100_a__vid_browser_123456" }),
  ]);
  assert.equal(d.totals.read25, 1);
  assert.equal(d.totals.readPlans, 1);
  assert.equal(d.totals.read100, 1);
  assert.equal(d.totals.read50, 0);
});

test("WhatsApp recovery counts sends, statuses, replies and purchases after the send", async () => {
  const wa = [
    { timestamp: "2026-11-26T13:00:00Z", event: "sent", wamid: "w1", template: "cm_recuperacao_pix", fone8: "11112222", nome: "Ana" },
    { timestamp: "2026-11-26T13:00:00Z", event: "sent", wamid: "w2", template: "cm_recuperacao_pix", fone8: "33334444", nome: "Bia" },
    { timestamp: "2026-11-26T13:00:00Z", event: "sent", wamid: "w3", template: "cm_recuperacao_pix", fone8: "55556666" },
    { timestamp: "2026-11-26T13:01:00Z", event: "delivered", wamid: "w1", fone8: "11112222" },
    { timestamp: "2026-11-26T13:02:00Z", event: "read", wamid: "w1", fone8: "11112222" },
    { timestamp: "2026-11-26T13:02:00Z", event: "read", wamid: "w2", fone8: "33334444" },
    { timestamp: "2026-11-26T13:01:00Z", event: "failed", wamid: "w3", fone8: "55556666" },
    { timestamp: "2026-11-26T13:05:00Z", event: "reply", wamid: "x", fone8: "11112222", texto: "quero sim" },
    { timestamp: "2026-11-26T13:05:00Z", event: "delivered", wamid: "other", fone8: "99998888" },
    // pós-compra e upsell gravam na mesma aba: não entram na recuperação
    { timestamp: "2026-11-26T13:00:00Z", event: "sent", wamid: "a1", fone8: "77778888", template: "cm_acesso_material_v2", nome: "Cris" },
    { timestamp: "2026-11-26T13:00:01Z", event: "sent", wamid: "a1", fone8: "77778888" },
    { timestamp: "2026-11-26T13:01:00Z", event: "read", wamid: "a1", fone8: "77778888" },
    { timestamp: "2026-11-26T13:03:00Z", event: "button", wamid: "y", fone8: "77778888" },
    // resposta antes da recuperação não conta
    { timestamp: "2026-11-26T12:00:00Z", event: "reply", wamid: "z", fone8: "33334444", texto: "oi" },
  ];
  const sales = [
    // pagou depois do envio: recuperada
    sale({ payment_id: "p1", phone: "+55 11 91111-2222", value_gross: "33,30", event_time_unix: String(Date.parse("2026-11-26T14:00:00Z") / 1000) }),
    // pagou antes do envio: não conta
    sale({ payment_id: "p2", phone: "5511933334444", event_time_unix: String(Date.parse("2026-11-26T12:00:00Z") / 1000) }),
  ];
  const { whatsappRecovery } = await import("../src/lib/utm7-engine.mjs");
  const w = whatsappRecovery(
    { valueRanges: [range("vendas", sales), range("whatsapp", wa)] },
    request,
  );
  assert.equal(w.messages.length, 3);
  const byPhone = Object.fromEntries(w.messages.map((x) => [x.name, x]));
  assert.equal(byPhone.Ana.status, "read");
  assert.equal(byPhone.Ana.reply, "quero sim");
  assert.equal(byPhone.Ana.bought, 33.3);
  assert.equal(byPhone.Bia.bought, null);
  assert.equal(byPhone["Sem nome"].status, "failed");
  delete w.messages;
  assert.deepEqual(w, {
    sent: 3,
    delivered: 2,
    read: 2,
    failed: 1,
    replies: 1,
    recovered: 1,
    revenue: 33.3,
  });
});

test("WhatsApp recovery is empty without the whatsapp tab", async () => {
  const { whatsappRecovery } = await import("../src/lib/utm7-engine.mjs");
  assert.equal(whatsappRecovery({ valueRanges: [range("vendas", [sale()])] }, request).sent, 0);
});

test("pending Pix counts once per customer and not when the customer already paid another one", () => {
  const d = run(
    [row("page_view")],
    [
      // Ingrid gera 2 Pix seguidos e não paga: conta 1.
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "i1", phone: "(21) 99999-8888", email: "i@x.com", timestamp: "2026-11-26 21:05:00", value_gross: "42,68" }),
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "i2", phone: "21999998888", email: "I@x.com", timestamp: "2026-11-26 21:06:00", value_gross: "42,68" }),
      // Ana gera 2 Pix e paga o segundo: o primeiro não conta como pendente.
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "a1", phone: "11977776666", timestamp: "2026-11-26 10:00:00" }),
      sale({ event: "pix_gerado", payment_status: "unpaid", payment_id: "a2", phone: "11977776666", timestamp: "2026-11-26 10:01:00" }),
      sale({ payment_id: "a2", phone: "11977776666" }),
    ],
  );
  assert.equal(d.totals.pendingSales, 1);
  assert.equal(d.totals.pendingValue, 42.68);
  assert.equal(d.totals.purchases, 1);
  // Pix gerado: Ingrid (2 Pix) e Ana (2 Pix, pagou 1) contam 1 cada.
  assert.equal(d.totals.paymentAttempts, 2);
});

test("live page views carry visible time and scroll from the LP exit event", () => {
  const pv = row("page_view", "pageA");
  const exit = (v) => row("saida", "pageA", { offer_value: String(v) });
  const out = run([pv, exit(120045), exit(420075), row("page_view", "pageB")]);
  const views = out.live.filter((e) => e.event === "page_view");
  const a = views.find((e) => e.stay);
  assert.deepEqual(a.stay, { seconds: 42, scroll: 75, offer: false });
  assert.equal(views.filter((e) => !e.stay).length, 1);
  assert.equal(out.totals.pageViews, 2);
  assert.ok(!out.live.some((e) => e.event === "saida"));
  assert.ok(!views.some((e) => "page" in e));
  const offerHit = run([pv, row("saida", "pageA", { offer_value: "91100" })]);
  assert.deepEqual(offerHit.live[0].stay, { seconds: 9, scroll: 100, offer: true });
});

const account2 = () => {
  const p = structuredClone(meta.payload);
  const swap = JSON.stringify(p)
    .replaceAll(cid, "220255050101070580")
    .replaceAll(sid, "220255050101080580")
    .replaceAll(aid, "220255050101090580");
  return JSON.parse(swap);
};
const open = { ...offer, campaign_ids: [] };
const both = (second = account2()) => [
  { connection_id: "c1", name: "CONTA 01", payload: meta.payload, synced_at: "2026-11-26T15:00:00+00:00" },
  { connection_id: "c2", name: "CONTA 02", payload: second, synced_at: second && "2026-11-26T14:00:00+00:00" },
];

test("todas as contas: soma o gasto das duas e conta cada venda uma vez", () => {
  const rows = [[row("page_view")], [sale()]];
  const one = run(...rows, { offers: [open], report: { payload: meta.payload, synced_at: "x" } });
  const all = run(...rows, { offers: [open], reports: both() });
  assert.equal(one.totals.spend, taxed(10));
  assert.equal(all.totals.spend, taxed(20));
  assert.equal(all.totals.impressions, 2000);
  assert.equal(all.totals.purchases, 1);
  assert.equal(all.totals.revenue, one.totals.revenue);
  assert.ok(Math.abs(all.totals.profit - (one.totals.profit - taxed(10))) < 1e-9);
  assert.equal(all.tables.ad.reduce((n, r) => n + r.spend, 0), taxed(20));
  assert.deepEqual(
    all.tables.campaign.map((r) => [r.id, r.account, r.connection_id]).sort(),
    [[cid, "CONTA 01", "c1"], ["220255050101070580", "CONTA 02", "c2"]],
  );
  // Vale o horário da conta mais atrasada.
  assert.equal(all.quality.metaSyncedAt, "2026-11-26T14:00:00+00:00");
  assert.equal(all.account, null);
  assert.equal(one.accounts, undefined);
});

test("todas as contas: conta sem relatório aparece como faltando na soma", () => {
  const all = run([], [], { offers: [open], reports: both(null) });
  assert.equal(all.totals.spend, taxed(10));
  assert.deepEqual(all.accounts.map((a) => [a.name, Boolean(a.synced_at)]), [["CONTA 01", true], ["CONTA 02", false]]);
  const none = run([], [], { offers: [open], reports: [] });
  assert.equal(none.quality.metaConnected, false);
});

test("todas as contas: campanha nova não entra numa oferta escolhida quando há outra ativa", () => {
  const other = { ...open, id: "offer2", name: "Outra", tracking_names: [] };
  const all = run([row("page_view")], [], { offers: [open, other], reports: both() }, { offer_id: open.id });
  assert.equal(all.totals.spend, taxed(10));
});
test("a refund on a later day lowers that day's profit and leaves the sale day alone", () => {
  const rows = [
    sale(),
    sale({ event: "payment_refunded", payment_status: "refunded", timestamp: "2026-11-27 10:28:59" }),
  ];
  const saleDay = run([], rows, {}, { since: "2026-11-26", until: "2026-11-26" });
  assert.equal(saleDay.totals.refunds, 0);
  assert.ok(Math.abs(saleDay.totals.profit - 13.72) < 1e-9);
  const refundDay = run([], rows, {}, { since: "2026-11-27", until: "2026-11-27" });
  assert.equal(refundDay.totals.purchases, 0);
  assert.equal(refundDay.totals.refunds, 1);
  assert.ok(Math.abs(refundDay.totals.profit + 14.97) < 1e-9);
});

test("venda dos Guias de Cor soma no Corte Mapeado, sem atribuição de campanha", () => {
  const corte = { ...offer, id: "corte", name: "CM", tracking_names: ["Corte Mapeado"] };
  const guias = sale({
    payment_id: "guias1",
    click_id: "click-wpp",
    product_title: "Guias de Cor",
    checkout_title: "Tinta Mapeada + Paleta Mapeada - os 2 guias de cor",
    value_gross: "19,9",
    fee_value: "1,8",
    utm_source: "whatsapp",
    utm_medium: "pos_compra",
    utm_campaign: "tintamapeada",
  });
  const run = (_, sales, { offers }) =>
    buildDashboard(
      mergeUpsells({ valueRanges: [range("tracking", []), range("vendas", sales)] }, offers),
      { offers },
      request,
    );
  const d = run([], [guias], { offers: [offer, corte] });
  assert.equal(d.totals.purchases, 1);
  assert.ok(Math.abs(d.totals.profit - 18.1) < 1e-9);
  assert.equal(d.live[0].offer, "CM");
  assert.equal(d.quality.unattributedPurchases, 1);
  // Com oferta própria cadastrada, ela tem prioridade.
  const propria = { ...offer, id: "guias", name: "Guias de Cor", tracking_names: [] };
  assert.equal(run([], [guias], { offers: [corte, propria] }).live[0].offer, "Guias de Cor");
  // Sem o produto principal cadastrado, continua fora.
  assert.equal(run([], [guias], { offers: [offer] }).totals.purchases, 0);
});

test("página híbrida aparece no nome da oferta sem mudar os totais", () => {
  const sheet = (tracking, vendas) => ({
    valueRanges: [
      { range: "tracking!A1:T9", values: [["event", "click_id", "page_url", "timestamp"], ...tracking] },
      { range: "vendas!A1:AI9", values: [["event", "click_id", "timestamp"], ...vendas] },
    ],
  });
  const app = "https://www.cortemapeado.site/app/?utm_source=ig";
  const home = "https://www.cortemapeado.site/?utm_source=ig";
  const s = sheet(
    [
      ["page_view", "a", app, "2026-12-30 07:53:47"],
      ["page_view", "b", home, "2026-12-30 08:00:00"],
      ["page_view", "c", app, "2026-12-30 09:00:00"],
      ["page_view", "c", home, "2026-12-30 09:10:00"],
      ["page_view", "d", app, "2026-12-29 10:00:00"],
    ],
    [
      ["purchase", "a", "2026-12-30 07:55:59"],
      ["purchase", "b", "2026-12-30 08:05:00"],
      ["purchase", "c", "2026-12-30 09:15:00"],
      ["purchase", "d", "2026-12-29 10:05:00"],
    ],
  );
  const ev = (event, timestamp) => ({ event, timestamp, offer: "CM", offer_id: "x" });
  const data = {
    totals: { purchases: 4 },
    live: [
      ev("page_view", "2026-12-30 07:53:47"),
      ev("purchase", "2026-12-30 07:55:59"),
      ev("purchase", "2026-12-30 08:05:00"),
      ev("purchase", "2026-12-30 09:15:00"),
      ev("purchase", "2026-12-29 10:05:00"),
    ],
    recentSales: [{ timestamp: "2026-12-30 07:55:59", offer: "CM" }],
  };
  const out = markHybridPage(s, data);
  assert.deepEqual(out.live.map((e) => e.offer), ["Híbrida · CM", "Híbrida · CM", "CM", "CM", "CM"]);
  assert.equal(out.live[1].offer_id, "x");
  assert.equal(out.recentSales[0].offer, "Híbrida · CM");
  assert.deepEqual(out.totals, data.totals);
});

test("clique na oferta do WhatsApp entra no Ao vivo com o lead da primeira compra", () => {
  const T = ["event", "event_id", "click_id", "utm_source", "utm_content", "offer_name", "page_url", "user_agent", "timestamp"];
  const V = ["event", "payment_id", "click_id", "utm_source", "product_title", "timestamp"];
  const gc = (event, vid, click, content, at, ua = "x") => [event, `${event}_p__vid_${vid}`, click, "whatsapp", content, "Guias de Cor", "https://x/tintamapeada", ua, at];
  const code = (id) => {
    let h = 2166136261;
    for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
  };
  const sheet = {
    valueRanges: [
      { range: "tracking!A1:T9", values: [T,
        ["page_view", "page_view_a__vid_navegador1", "clique1", "ig", "", "Corte Mapeado", "https://x/", "x", "2026-12-30 08:00:00"],
        gc("page_view", "navegador2", "g1", `cli_${code("pay1")}`, "2026-12-30 09:00:00"),
        gc("initiate_checkout", "navegador2", "g1", `cli_${code("pay1")}`, "2026-12-30 09:01:00"),
        gc("page_view", "navegador3", "g2", "", "2026-12-30 09:30:00"),
        gc("page_view", "navegador4", "g3", "", "2026-12-29 09:30:00"),
        gc("page_view", "navegador5", "g4", "", "2026-12-30 09:40:00", "x [bot:meta-ip]"),
        gc("diagnostico_page_view", "navegador6", "g5", "", "2026-12-30 09:50:00"),
      ] },
      { range: "vendas!A1:AI9", values: [V,
        ["purchase", "pay1", "clique1", "ig", "Corte Mapeado", "2026-12-30 08:10:00"],
        ["purchase", "pay2", "g1", "whatsapp", "Guias de Cor", "2026-12-30 09:02:00"],
      ] },
    ],
  };
  const data = {
    totals: { purchases: 2 },
    offers: [{ id: "c", name: "Corte Mapeado" }],
    live: [
      { event: "purchase", timestamp: "2026-12-30 09:02:00", offer: "Corte Mapeado", offer_id: "c", lead: "ZZZ", value: 19.9 },
      { event: "purchase", timestamp: "2026-12-30 08:10:00", offer: "Corte Mapeado", offer_id: "c", lead: code("navegador1") },
    ],
  };
  const req = { since: "2026-12-30", until: "2026-12-30" };
  const out = addWhatsappClicks(sheet, data, req);
  assert.deepEqual(out.live.map((e) => [e.event, e.lead, e.offer]), [
    ["whatsapp_click", code("navegador3"), "Já é cliente · Guias de Cor"],
    ["purchase", code("navegador1"), "Já é cliente · Guias de Cor"],
    ["initiate_checkout", code("navegador1"), "Já é cliente · Guias de Cor"],
    ["whatsapp_click", code("navegador1"), "Já é cliente · Guias de Cor"],
    ["purchase", code("navegador1"), "Corte Mapeado"],
  ]);
  assert.equal(out.live[1].value, 19.9);
  assert.deepEqual(out.totals, data.totals);
  assert.equal(addWhatsappClicks(sheet, data, { ...req, campaign_id: "1" }), data);
  assert.equal(addWhatsappClicks(sheet, data, { ...req, offer_id: "outra" }), data);
});

test("aplicativo por R$ 30 para clientes soma no Corte Mapeado e aparece com nome próprio no Ao vivo", () => {
  const sheet = { valueRanges: [
    { range: "tracking!A1:T9", values: [
      ["event", "event_id", "click_id", "utm_source", "utm_content", "offer_name", "offer_value", "page_url", "user_agent", "timestamp"],
      ["page_view", "page_view_a__vid_navegador9", "k1", "whatsapp", "", "App Cliente", "30", "https://x/cliente", "x", "2027-01-02 11:00:00"],
      ["initiate_checkout", "initiate_checkout_b__vid_navegador9", "k1", "whatsapp", "", "App Cliente", "30", "https://x/cliente", "x", "2027-01-02 11:01:00"],
    ] },
    { range: "vendas!A1:AI9", values: [
      ["event", "payment_id", "click_id", "utm_source", "checkout_title", "product_title", "timestamp"],
      ["purchase", "pay9", "k1", "whatsapp", "App Cliente", "App Cliente", "2027-01-02 11:03:00"],
    ] },
  ] };
  const merged = mergeUpsells(sheet, [{ name: "Corte Mapeado", active: true }]).valueRanges[1].values[1];
  assert.deepEqual([merged[4], merged[5]], ["Corte Mapeado - 36 cortes em alta, passo a passo", "Corte Mapeado"]);
  const data = {
    totals: { purchases: 1 },
    offers: [{ id: "c", name: "Corte Mapeado" }],
    live: [{ event: "purchase", timestamp: "2027-01-02 11:03:00", offer: "Corte Mapeado", offer_id: "c", lead: "ZZZ", value: 30 }],
  };
  const out = labelCheckouts(sheet, addWhatsappClicks(sheet, data, { since: "2027-01-02", until: "2027-01-02" }));
  assert.deepEqual(out.live.map((e) => [e.event, e.offer, e.campaign, e.checkout]), [
    ["purchase", "Já é cliente · Aplicativo", "WhatsApp · oferta de R$ 30", undefined],
    ["initiate_checkout", "Já é cliente · Aplicativo", "WhatsApp · oferta de R$ 30", "App R$ 30"],
    ["whatsapp_click", "Já é cliente · Aplicativo", "WhatsApp · oferta de R$ 30", undefined],
  ]);
  assert.equal(new Set(out.live.map((e) => e.lead)).size, 1);
  assert.deepEqual(out.totals, data.totals);
});

test("Ao vivo mostra em qual checkout a pessoa entrou", () => {
  const T = ["event", "event_id", "offer_name", "offer_value", "timestamp"];
  const at = (n) => `2026-12-30 09:0${n}:00`;
  const sheet = { valueRanges: [{ range: "tracking!A1:T9", values: [T,
    ["initiate_checkout", "initiate_checkout_a-pdf", "Corte Mapeado", "37", at(1)],
    ["", "initiate_checkout_b-app", "Corte Mapeado App", "67", at(2)],
    ["initiate_checkout", "initiate_checkout_c", "Guias de Cor", "19,9", at(3)],
    ["initiate_checkout", "initiate_checkout_d", "Outra oferta", "27", at(4)],
    ["page_view", "page_view_e", "Corte Mapeado", "37", at(5)],
  ] }] };
  const e = (n, event, offer, lead) => ({ event, timestamp: at(n), offer, offer_id: "c", lead });
  const data = { totals: { checkouts: 4 }, live: [
    e(5, "page_view", "CM", "A"), e(4, "initiate_checkout", "Outra oferta", "C"),
    e(3, "initiate_checkout", "Já é cliente · Guias de Cor", "B"),
    e(2, "initiate_checkout", "CM", "A"), e(1, "initiate_checkout", "CM", "A"),
  ] };
  const out = labelCheckouts(sheet, data);
  assert.deepEqual(out.live.map((x) => x.checkout), [undefined, "R$ 27", "Guias R$ 19,90", "App R$ 67", "PDF R$ 37"]);
  assert.deepEqual(out.totals, data.totals);
  const mine = livePerPerson(out.live).filter((x) => x.lead === "A" && x.event === "initiate_checkout");
  assert.deepEqual(mine.map((x) => [x.checkout, x.times]), [["App R$ 67 + PDF R$ 37", 2]]);
});

test("live shows only the first name, on every event of the same lead", () => {
  const at = (n) => `2026-12-30 10:0${n}:00`;
  const sheet = { valueRanges: [
    { range: "tracking!A1:T9", values: [
      ["event", "event_id", "click_id", "timestamp"],
      ["page_view", "page_view_a__vid_browser-0001", "click-a", at(1)],
      ["page_view", "page_view_b__vid_browser-0002", "click-b", at(2)],
    ] },
    { range: "vendas!A1:AI9", values: [
      ["event", "click_id", "timestamp", "customer_name"],
      ["pix_gerado", "click-a", at(3), "MARIA DE SOUZA"],
      ["purchase", "click-a", at(4), "MARIA DE SOUZA"],
      ["pix_gerado", "unknown", at(5), "ângela lima"],
      ["pix_gerado", "unknown", at(6), "123"],
    ] },
  ] };
  // Códigos de lead calculados pelo próprio motor, para garantir que o nó usa o mesmo hash.
  const code = (id) => {
    let h = 2166136261;
    for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
  };
  const [a, b, u] = [code("browser-0001"), code("browser-0002"), code("unknown")];
  const e = (n, event, lead) => ({ event, timestamp: at(n), lead });
  const data = { totals: { purchases: 1 }, live: [
    e(6, "pix_gerado", u), e(5, "pix_gerado", ""), e(4, "purchase", a), e(3, "pix_gerado", a), e(2, "page_view", b), e(1, "page_view", a),
  ] };
  const out = nameLeads(sheet, data);
  assert.deepEqual(out.live.map((x) => x.name), [undefined, "Ângela", "Maria", "Maria", undefined, "Maria"]);
  assert.deepEqual(out.totals, data.totals);
  assert.ok(!JSON.stringify(out).toLowerCase().includes("souza"));
});
