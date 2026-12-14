export interface SyncFailure {
  temporary: boolean;
  text: string;
  retryMs: number;
}
export function syncFailure(message: unknown): SyncFailure;
