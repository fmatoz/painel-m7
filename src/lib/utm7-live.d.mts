import type { DashboardData } from "./utm7-types";
type LiveEvent = NonNullable<DashboardData["live"]>[number];
export function livePerPerson(events: LiveEvent[]): (LiveEvent & { times: number })[];
export function isUpsell(e: Pick<LiveEvent, "offer">): boolean;
export function liveKind(e: Pick<LiveEvent, "event" | "offer">): LiveEvent["event"] | "upsell_checkout";
