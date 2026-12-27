import { test } from "node:test";
import assert from "node:assert/strict";
import { offerPayload } from "../src/lib/utm7-offer.mjs";
import { buildDashboard } from "../src/lib/utm7-engine.mjs";
import { utm7Proxy } from "../src/lib/utm7-proxy.server.mjs";
const id = "11111111-1111-4111-8111-111111111111";
const offer = {
  id,
  name: "Oferta antiga",
  product_id: "p1",
  tracking_names: ["Oferta antiga"],
  campaign_ids: ["120000000000000001"],
  active: true,
};
const other = { ...offer, id: "2", name: "Oferta nova", tracking_names: ["Oferta nova"], campaign_ids: [] };
const remove = (extra = {}) => {
  const raw = { ...offer, action: "delete_offer", confirmed: true, ...extra };
  return offerPayload(raw, raw);
};
test("apagar exige confirmação e um id válido", () => {
  assert.equal(remove({ confirmed: undefined }).action, "invalid");
  assert.equal(remove({ confirmed: "true" }).action, "invalid");
  assert.equal(remove({ id: "" }).action, "invalid");
  assert.equal(remove({ id: "x" }).action, "invalid");
});
test("apagar guarda o cadastro com a marca, sem perder nomes e campanhas", () => {
  const p = remove();
  assert.equal(p.action, "save_offer");
  assert.equal(p.active, false);
  assert.equal(p.product_id, "apagada:p1");
  assert.deepEqual(p.campaign_ids, offer.campaign_ids);
  assert.equal(offerPayload(p, { ...p, action: "delete_offer" }).product_id, "apagada:p1");
});
test("salvar respeita ativa/arquivada e outras ações não mudam", () => {
  assert.equal(offerPayload({ action: "save_offer" }, { active: false }).active, false);
  assert.ok(!("active" in offerPayload({ action: "save_offer" }, { active: "false" })));
  assert.deepEqual(offerPayload({ action: "dashboard" }, { active: true }), { action: "dashboard" });
});
test("a campanha da oferta apagada não passa para outra", () => {
  const adset = {
    id: "120000000000000002",
    name: "c",
    campaign: { id: offer.campaign_ids[0], name: "Campanha antiga", status: "PAUSED" },
  };
  const daily = [
    { date_start: "2026-12-26", campaign_id: offer.campaign_ids[0], adset_id: adset.id, ad_id: "3", spend: "10" },
  ];
  const run = (offers, offer_id) =>
    buildDashboard(
      { valueRanges: [] },
      { offers, report: { payload: { adsets: [adset], daily, period: {} }, synced_at: "2026-12-26T12:00:00Z" } },
      { since: "2026-12-26", until: "2026-12-26", offer_id },
    );
  assert.ok(run([offer, other], id).totals.spend > 0);
  const gone = { ...offer, ...remove() };
  assert.equal(run([gone, other]).totals.spend, 0);
  assert.equal(run([gone, other], "2").totals.spend, 0);
});
test("proxy esconde a oferta apagada", async () => {
  const r = await utm7Proxy(
    new Request("https://example.com/api/utm7/data", {
      method: "POST",
      headers: {
        Origin: "https://example.com",
        "Content-Type": "application/json",
        cookie: "__Host-utm7_session=" + "b".repeat(64),
      },
      body: JSON.stringify({ action: "dashboard" }),
    }),
    async () => Response.json({ ok: true, data: { offers: [{ ...offer, ...remove() }, other] } }),
  );
  assert.deepEqual((await r.json()).data.offers.map((o) => o.id), ["2"]);
});
test("proxy aceita apagar e repassa ativa só como booleano ao salvar", async () => {
  const send = async (p) => {
    let body;
    await utm7Proxy(
      new Request("https://example.com/api/utm7/data", {
        method: "POST",
        headers: {
          Origin: "https://example.com",
          "Content-Type": "application/json",
          cookie: "__Host-utm7_session=" + "b".repeat(64),
        },
        body: JSON.stringify(p),
      }),
      async (_, init) => {
        body = JSON.parse(init.body);
        return new Response('{"ok":true,"data":{}}');
      },
    );
    return body;
  };
  assert.equal((await send({ action: "delete_offer", id, confirmed: true })).action, "delete_offer");
  assert.equal((await send({ action: "save_offer", active: false })).active, false);
  assert.ok(!("active" in (await send({ action: "save_offer", active: "x" }))));
  assert.ok(!("active" in (await send({ action: "dashboard", active: true }))));
});
