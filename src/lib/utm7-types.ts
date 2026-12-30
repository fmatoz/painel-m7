export type UtmOffer = {
  id: string;
  name: string;
  product_id: string;
  pixel_id: string;
  price: number;
  cost_per_sale: number;
  landing_url: string;
  checkout_url: string;
  tracking_names: string[];
  campaign_ids: string[];
  active: boolean;
};
export type UtmConnection = {
  id: string;
  name: string;
  account_id: string;
  currency: string;
  has_token: boolean;
};
export type Metrics = {
  spend: number;
  impressions: number;
  clicks: number;
  video3s: number;
  videoPlays: number;
  metaLpViews: number;
  metaPurchases: number;
  pageViews: number;
  visitors: number;
  checkouts: number;
  paymentAttempts: number;
  purchases: number;
  pendingSales: number;
  pendingValue: number;
  revenue: number;
  fees: number;
  refunds: number;
  refundValue: number;
  productCost: number;
  vslPlay: number;
  vsl25: number;
  vsl50: number;
  vsl75: number;
  vslComplete: number;
  read25?: number;
  read50?: number;
  read75?: number;
  read100?: number;
  readPlans?: number;
  netRevenue: number;
  profit: number;
  cpa: number | null;
  cpc: number | null;
  ctr: number | null;
  cpm: number | null;
  roas: number | null;
  roi: number | null;
  margin: number | null;
  arpu: number | null;
  hookRate: number | null;
  lpRate: number | null;
  costLp: number | null;
  metaCostLp: number | null;
  metaLpRate: number | null;
  checkoutRate: number | null;
  costCheckout: number | null;
  costPaymentAttempt: number | null;
  paymentAttemptRate: number | null;
  conversionRate: number | null;
  averageTicket: number | null;
};
export type Level = "campaign" | "adset" | "ad";
export type MetricRow = Metrics & {
  id: string;
  name: string;
  level: Level;
  status?: string;
  campaign_id: string;
  adset_id: string;
  /** Só em "Todas as contas". */
  connection_id?: string;
  account?: string;
  budgetMinor: number | null;
  frequency: number | null;
};
export type DashboardData = {
  offers: UtmOffer[];
  connections: UtmConnection[];
  since: string;
  until: string;
  totals: Metrics;
  daily: (Metrics & { date: string })[];
  tables: Record<Level, MetricRow[]>;
  placements?: {
    name: string;
    pageViews: number;
    checkouts: number;
    purchases: number;
    revenue: number;
  }[];
  whatsapp?: {
    messages?: {
      name: string;
      at: string;
      status: "sent" | "delivered" | "read" | "failed";
      reply: string;
      repliedAt: string;
      bought: number | null;
    }[];
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    replies: number;
    recovered: number;
    revenue: number;
  };
  campaignIds: string[];
  live?: {
    timestamp: string;
    /** whatsapp_click: cliente abriu o link da oferta enviada no WhatsApp; fica fora dos totais. */
    event: "page_view" | "initiate_checkout" | "pix_gerado" | "purchase" | "whatsapp_click";
    campaign_id: string;
    adset_id: string;
    ad_id: string;
    campaign: string;
    adset: string;
    ad: string;
    /** Ausentes enquanto a API não manda a oferta. */
    offer_id?: string;
    offer?: string;
    placement: string;
    lead: string;
    /** Primeiro nome; só existe depois que a pessoa gera Pix ou compra. */
    name?: string;
    value?: number;
    /** Só em initiate_checkout: qual checkout abriu, ex.: "PDF R$ 37" ou "App R$ 67". */
    checkout?: string;
    /** Só em page_view: tempo com a página visível (s), rolagem máxima (%) e se chegou na oferta. */
    stay?: { seconds: number; scroll: number; offer: boolean };
  }[];
  account?: {
    prepaid: boolean;
    available: number | null;
    pendingCharge: number | null;
    display: string;
  } | null;
  /** Só em "Todas as contas": synced_at nulo = conta ainda fora da soma deste período. */
  accounts?: {
    id: string;
    name: string;
    synced_at: string | null;
    balance: DashboardData["account"];
  }[];
  recentSales: {
    date: string;
    timestamp: string;
    offer: string;
    value: number;
    method: string;
    attributed: boolean;
  }[];
  audit: {
    id: string;
    adset_id: string;
    previous_budget: number;
    new_budget: number;
    status: string;
    created_at: string;
  }[];
  quality: {
    unidentifiable: number;
    unattributedCheckouts: number;
    unattributedPurchases: number;
    knownVisitorCount: number;
    excludedDiagnostics: number;
    sheetsOk: boolean;
    metaConnected: boolean;
    metaSyncedAt: string | null;
    sourceRows: number;
    salesRows: number;
  };
  updatedAt: string;
};

