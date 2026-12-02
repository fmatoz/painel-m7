import { crmApi } from "./crm-api";

type SyncLead = { id: string; updated_at?: string | null };

// Re-read a window before the newest change we know: a slow transaction can
// commit after a later one with an earlier updated_at.
const OVERLAP_MS = 2 * 60_000;
// Safety net: a full reload now and then fixes anything the delta missed.
const FULL_RELOAD_MS = 15 * 60_000;

let lastFullReload = 0;

function newestChange(leads: SyncLead[]): number {
  let newest = 0;
  for (const lead of leads) {
    const time = lead.updated_at ? Date.parse(lead.updated_at) : NaN;
    if (Number.isFinite(time) && time > newest) newest = time;
  }
  return newest;
}

export function mergeLeadChanges<T extends SyncLead>(current: T[], changed: T[]): T[] {
  if (!changed.length) return current;
  const byId = new Map(changed.map((lead) => [lead.id, lead]));
  const next = current.map((lead) => byId.get(lead.id) ?? lead);
  const known = new Set(current.map((lead) => lead.id));
  const added = changed.filter((lead) => !known.has(lead.id));
  return added.length ? [...added, ...next] : next;
}

/**
 * Loads the CRM leads downloading only what changed since the cached list.
 * Falls back to the full list on first load, when rows were removed or added
 * out of sight (count mismatch), and periodically.
 */
export async function loadCrmLeads<T extends SyncLead>(token: string, current: T[] | undefined): Promise<T[]> {
  const newest = current?.length ? newestChange(current) : 0;
  if (!current?.length || !newest || Date.now() - lastFullReload > FULL_RELOAD_MS) {
    const all = await crmApi<T[]>(token, { action: "list" });
    lastFullReload = Date.now();
    return all;
  }
  try {
    const delta = await crmApi<{ total: number; leads: T[] }>(token, {
      action: "list-changes",
      since: new Date(newest - OVERLAP_MS).toISOString(),
    });
    if (!delta || !Array.isArray(delta.leads) || typeof delta.total !== "number") throw new Error("delta");
    const merged = mergeLeadChanges(current, delta.leads);
    if (merged.length === delta.total) return merged;
  } catch {
    // Older API or unexpected answer: the full list is always correct.
  }
  const all = await crmApi<T[]>(token, { action: "list" });
  lastFullReload = Date.now();
  return all;
}
