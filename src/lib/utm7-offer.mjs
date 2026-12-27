/**
 * Apagar oferta: o banco só sabe gravar, então a oferta apagada fica guardada com uma marca no
 * product_id. O proxy a esconde do painel, e o motor ainda a usa para saber de quem é cada campanha.
 */
export function offerPayload(clean, raw) {
  if (clean.action === "save_offer")
    return typeof raw.active === "boolean" ? { ...clean, active: raw.active } : clean;
  if (clean.action !== "delete_offer") return clean;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (raw.confirmed !== true || !uuid.test(String(raw.id ?? "")))
    return { ...clean, action: "invalid" };
  return {
    ...clean,
    action: "save_offer",
    active: false,
    product_id: "apagada:" + String(raw.product_id ?? "").replace(/^apagada:/, ""),
  };
}
