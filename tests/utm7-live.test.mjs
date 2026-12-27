import test from "node:test";
import assert from "node:assert/strict";
import { livePerPerson } from "../src/lib/utm7-live.mjs";

const ev = (event, lead, timestamp, stay) => ({ event, lead, timestamp, ...(stay ? { stay } : {}) });

test("mesma pessoa no checkout duas vezes conta uma, na primeira entrada", () => {
  const out = livePerPerson([
    ev("purchase", "A", "2026-12-12 09:18:35"),
    ev("initiate_checkout", "A", "2026-12-12 09:17:42"),
    ev("page_view", "A", "2026-12-12 09:17:24", { seconds: 5, scroll: 100, offer: true }),
    ev("initiate_checkout", "A", "2026-12-12 09:16:56"),
    ev("page_view", "A", "2026-12-12 09:16:07", { seconds: 40, scroll: 80, offer: false }),
    ev("initiate_checkout", "B", "2026-12-12 09:03:18"),
  ]);
  const ic = out.filter((e) => e.event === "initiate_checkout");
  assert.deepEqual(ic.map((e) => [e.lead, e.timestamp.slice(11), e.times]), [["A", "09:16:56", 2], ["B", "09:03:18", 1]]);
  const pv = out.filter((e) => e.event === "page_view");
  assert.equal(pv.length, 1);
  assert.deepEqual(pv[0].stay, { seconds: 40, scroll: 100, offer: true });
});

test("dias diferentes, vendas e eventos sem lead não são agrupados", () => {
  const rows = [
    ev("initiate_checkout", "A", "2026-12-12 09:00:00"),
    ev("initiate_checkout", "A", "2026-12-11 09:00:00"),
    ev("purchase", "A", "2026-12-12 09:01:00"),
    ev("purchase", "A", "2026-12-12 09:02:00"),
    ev("page_view", "", "2026-12-12 09:00:00"),
    ev("page_view", "", "2026-12-12 09:00:00"),
  ];
  assert.equal(livePerPerson(rows).length, 6);
});

test("a mesma pessoa em duas ofertas aparece uma vez em cada", () => {
  const rows = ["corte", "tinta", "tinta"].map((offer_id, i) => ({
    ...ev("page_view", "A", `2026-12-27 09:0${i}:00`),
    offer_id,
  }));
  assert.deepEqual(livePerPerson(rows).map((e) => [e.offer_id, e.times]), [["corte", 1], ["tinta", 2]]);
});
