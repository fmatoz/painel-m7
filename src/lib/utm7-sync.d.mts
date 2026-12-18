export interface SyncFailure {
  temporary: boolean;
  text: string;
  retryMs: number;
}
export const ALL_ACCOUNTS: "all";
export function staleAccounts<T extends { synced_at: string | null }>(accounts: T[], now: number): T[];
export function syncFailure(message: unknown): SyncFailure;
