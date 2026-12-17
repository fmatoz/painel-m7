import type { DashboardData } from "./utm7-types";
type LiveEvent = NonNullable<DashboardData["live"]>[number];
export function livePerPerson(events: LiveEvent[]): (LiveEvent & { times: number })[];
