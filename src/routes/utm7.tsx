import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useRef, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  CircleHelp,
  Copy,
  Download,
  ExternalLink,
  Filter,
  FolderHeart,
  MessageCircle,
  GripVertical,
  Layers3,
  Loader2,
  LogOut,
  Menu,
  Eye,
  EyeOff,
  Wallet,
  PanelLeftClose,
  PanelLeftOpen,
  MousePointer2,
  Moon,
  Sun,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Target,
  Trash2,
  TrendingUp,
  X,
  Radio,
  Video,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { ALL_ACCOUNTS, staleAccounts, syncFailure, type SyncFailure } from "@/lib/utm7-sync.mjs";
import { useUtm7Auth, Utm7Login } from "@/hooks/use-utm7-auth";
import { utm7Api } from "@/lib/utm7-api";
import { isUpsell, liveKind, livePerPerson } from "@/lib/utm7-live.mjs";
import { bulkBudgetTargets, runBulkOperations, type BulkResult } from "@/lib/utm7-bulk.mjs";
import {
  funnelGeometry,
  columnPreferences,
  moveColumn,
  filterMetricRows,
  summarizeMetricRows,
  normalizeDashboard,
  type ColumnPreferences,
} from "@/lib/utm7-view.mjs";
import type {
  DashboardData,
  Level,
  MetricRow,
  Metrics,
  UtmConnection,
  UtmOffer,
} from "@/lib/utm7-types";
import "../utm7.css";

export const Route = createFileRoute("/utm7")({
  head: () => ({
    meta: [
      { title: "UTM7 · Atribuição e performance" },
      { name: "robots", content: "noindex,nofollow" },
    ],
    links: [
      { rel: "icon", href: "/utm7-icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/utm7-icon-192.png" },
    ],
  }),
  component: Utm7,
});
const money = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
const integer = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(n);
const pct = (n: number | null | undefined) =>
  n == null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const decimal = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const ratioFmt = (n: number | null | undefined) =>
  n == null
    ? "—"
    : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayLabel = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const shift = (date: string, days: number) => {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
type Tab = "overview" | "live" | "campaigns" | "funnel" | "whatsapp" | "offers" | "settings";
type BlockId =
  "chart" | "funnel" | "creatives" | "sales" | "reading" | "journey" | "vsl" | "quality";
type BlockPref = { id: BlockId; size: "half" | "full"; visible: boolean };
const blockLabels: Record<BlockId, { label: string; description: string }> = {
  chart: { label: "Receita × investimento", description: "Gráfico de evolução no período" },
  funnel: { label: "Funil de conversão", description: "Da visita ao pagamento aprovado" },
  creatives: { label: "Criativos em destaque", description: "Ranking por investimento" },
  sales: { label: "Últimas vendas", description: "Pagamentos confirmados" },
  reading: { label: "Leitura da página", description: "Até onde as visitas rolaram a LP" },
  journey: { label: "Jornada de compra", description: "Funil com custos por etapa" },
  vsl: { label: "Retenção da VSL", description: "Eventos do player da LP" },
  quality: { label: "Qualidade da atribuição", description: "O que os dados identificam" },
};
const defaultBlocks: BlockPref[] = [
  { id: "creatives", size: "half", visible: true },
  { id: "funnel", size: "half", visible: true },
  { id: "chart", size: "half", visible: true },
  { id: "sales", size: "half", visible: true },
  { id: "reading", size: "full", visible: true },
];
const BLOCKS_KEY = "utm7:overview-blocks:v1";
const defaultFunnelBlocks: BlockPref[] = [
  { id: "journey", size: "full", visible: true },
  { id: "vsl", size: "full", visible: true },
  { id: "reading", size: "full", visible: true },
  { id: "quality", size: "full", visible: true },
];
const FUNNEL_BLOCKS_KEY = "utm7:funnel-blocks:v1";
const VIEW_KEY = "utm7:view:v1";
type KpiId =
  | "revenue"
  | "netRevenue"
  | "spend"
  | "profit"
  | "refunds"
  | "roas"
  | "roi"
  | "margin"
  | "cpa"
  | "arpu"
  | "purchases"
  | "pendingSales"
  | "checkouts"
  | "cpc"
  | "ctr"
  | "cpm";
const kpiLabels: Record<KpiId, string> = {
  revenue: "Faturamento bruto",
  netRevenue: "Faturamento líquido",
  spend: "Gastos com anúncios (com imposto)",
  profit: "Lucro",
  refunds: "Reembolsos",
  roas: "ROAS",
  roi: "ROI",
  margin: "Margem",
  cpa: "CPA",
  arpu: "ARPU",
  purchases: "Vendas",
  pendingSales: "Vendas pendentes",
  checkouts: "Iniciações de checkout",
  cpc: "CPC",
  ctr: "CTR",
  cpm: "CPM",
};
const defaultKpis: { id: KpiId; visible: boolean }[] = (
  [
    "revenue",
    "spend",
    "profit",
    "refunds",
    "roas",
    "roi",
    "cpa",
    "netRevenue",
    "margin",
    "arpu",
    "purchases",
    "pendingSales",
    "checkouts",
    "cpc",
    "ctr",
    "cpm",
  ] as KpiId[]
).map((id, i) => ({ id, visible: i < 7 }));
const KPIS_KEY = "utm7:overview-kpis:v1";
function loadKpis(raw: unknown) {
  if (!Array.isArray(raw)) return defaultKpis;
  const out: { id: KpiId; visible: boolean }[] = [];
  for (const r of raw)
    if (r && r.id in kpiLabels && !out.some((o) => o.id === r.id))
      out.push({ id: r.id, visible: Boolean(r.visible) });
  // Card novo: entra visível logo após "Vendas" em layouts salvos antes dele existir.
  if (!out.some((o) => o.id === "pendingSales")) {
    const at = out.findIndex((o) => o.id === "purchases");
    out.splice(at < 0 ? out.length : at + 1, 0, { id: "pendingSales", visible: true });
  }
  if (!out.some((o) => o.id === "refunds")) {
    const at = out.findIndex((o) => o.id === "profit");
    out.splice(at < 0 ? out.length : at + 1, 0, { id: "refunds", visible: true });
  }
  for (const d of defaultKpis) if (!out.some((o) => o.id === d.id)) out.push(d);
  return out;
}
type BalanceView = { text: string; note: string; low: boolean } | null;
function kpiDefs(m: Metrics, hasMeta: boolean, balance: BalanceView = null) {
  const meta = (v: string) => (hasMeta ? v : "—");
  const r2 = (n: number | null) =>
    n == null
      ? "—"
      : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const defs: Record<
    KpiId,
    { value: string; note: string; icon: React.ReactNode; accent?: "green" | "red" | "neutral" }
  > = {
    revenue: {
      value: money(m.revenue),
      note: `${integer(m.purchases)} pagamentos aprovados`,
      icon: <ShoppingBag />,
      accent: "green",
    },
    netRevenue: {
      value: money(m.netRevenue),
      note: "Após taxa da plataforma e reembolsos",
      icon: <ShoppingBag />,
      accent: "green",
    },
    spend: { value: meta(money(m.spend)), note: "Meta Ads + 12,15% de impostos", icon: <MousePointer2 /> },
    profit: {
      value: meta(money(m.profit)),
      note: "Após anúncios com imposto, taxas, reembolsos e custo",
      icon: <TrendingUp />,
      accent: hasMeta && m.profit < 0 ? "red" : "green",
    },
    refunds: {
      value: money(m.refundValue),
      note: `${integer(m.refunds)} ${m.refunds === 1 ? "reembolso" : "reembolsos"} no período`,
      icon: <ShoppingBag />,
      accent: m.refunds > 0 ? "red" : "neutral",
    },
    roas: { value: meta(r2(m.roas)), note: "Faturamento bruto ÷ gastos", icon: <Target /> },
    roi: {
      value: meta(r2(m.roi)),
      note: "Faturamento líquido ÷ gastos",
      icon: <BarChart3 />,
      accent: hasMeta && m.roi != null ? (m.roi >= 1 ? "green" : "red") : "neutral",
    },
    margin: {
      value: meta(pct(m.margin)),
      note: "Lucro ÷ faturamento líquido",
      icon: <TrendingUp />,
    },
    cpa: { value: meta(money(m.cpa)), note: "Gastos ÷ vendas aprovadas", icon: <ShoppingBag /> },
    arpu: { value: money(m.arpu), note: "Faturamento líquido ÷ vendas", icon: <ShoppingBag /> },
    purchases: { value: integer(m.purchases), note: "Pagamentos aprovados", icon: <ShoppingBag /> },
    pendingSales: {
      value: money(m.pendingValue),
      note: `${integer(m.pendingSales)} ${m.pendingSales === 1 ? "venda" : "vendas"} em Pix/boleto aguardando pagamento`,
      icon: <ShoppingBag />,
    },
    checkouts: {
      value: integer(m.checkouts),
      note: "Cliques no botão da oferta",
      icon: <MousePointer2 />,
    },
    cpc: { value: meta(money(m.cpc)), note: "Gastos ÷ cliques no link", icon: <MousePointer2 /> },
    ctr: { value: meta(pct(m.ctr)), note: "Cliques no link ÷ impressões", icon: <Target /> },
    cpm: { value: meta(money(m.cpm)), note: "Custo por mil impressões", icon: <BarChart3 /> },
  };
  return defs;
}
function loadBlocks(raw: unknown, defaults: BlockPref[] = defaultBlocks): BlockPref[] {
  if (!Array.isArray(raw)) return defaults;
  const out: BlockPref[] = [];
  for (const r of raw)
    if (r && defaults.some((d) => d.id === r.id) && !out.some((o) => o.id === r.id))
      out.push({
        id: r.id,
        size: r.size === "full" ? "full" : "half",
        visible: r.visible !== false,
      });
  for (const d of defaults) if (!out.some((o) => o.id === d.id)) out.push(d);
  return out;
}
type Column = {
  key: keyof MetricRow;
  label: string;
  format: (n: any) => string;
  meta?: boolean;
  help?: string;
};
const columns: Column[] = [
  { key: "status", label: "Veiculação", format: statusLabel },
  {
    key: "budgetMinor",
    label: "Orçamento/dia",
    format: (n) => (n == null ? "—" : money(n / 100)),
    meta: true,
    help: "Disponível no nível de conjuntos de anúncios.",
  },
  {
    key: "spend",
    label: "Investimento",
    format: money,
    meta: true,
    help: "Gasto da Meta com os impostos cobrados no débito (12,15% por dentro). Fica cerca de 13,8% acima do Gerenciador.",
  },
  {
    key: "purchases",
    label: "Compras",
    format: integer,
    help: "Pagamentos aprovados e deduplicados do Sheets.",
  },
  {
    key: "cpa",
    label: "CPA",
    format: money,
    meta: true,
    help: "Investimento ÷ compras confirmadas.",
  },
  { key: "revenue", label: "Receita", format: money },
  {
    key: "roas",
    label: "ROAS",
    format: ratioFmt,
    meta: true,
    help: "Receita bruta ÷ investimento.",
  },
  {
    key: "roi",
    label: "ROI",
    format: ratioFmt,
    meta: true,
    help: "Receita líquida (após taxas, estornos e custo) ÷ investimento. Acima de 1 = lucro.",
  },
  {
    key: "margin",
    label: "Margem",
    format: pct,
    meta: true,
    help: "Lucro estimado ÷ receita líquida.",
  },
  {
    key: "arpu",
    label: "ARPU",
    format: money,
    help: "Receita líquida ÷ vendas aprovadas.",
  },
  { key: "impressions", label: "Impressões", format: integer, meta: true },
  { key: "cpm", label: "CPM", format: money, meta: true },
  { key: "clicks", label: "Cliques no link", format: integer, meta: true },
  { key: "cpc", label: "CPC", format: money, meta: true },
  { key: "ctr", label: "CTR", format: pct, meta: true },
  { key: "metaLpViews", label: "Visualizações LP (Meta)", format: integer, meta: true },
  { key: "metaCostLp", label: "Custo/vis. LP (Meta)", format: money, meta: true },
  {
    key: "metaLpRate",
    label: "Taxa vis. LP (Meta)",
    format: pct,
    meta: true,
    help: "Visualizações da página de destino informadas pela Meta ÷ cliques no link.",
  },
  {
    key: "visitors",
    label: "Visitas únicas/dia",
    format: integer,
    help: "Um navegador identificado por oferta e dia. Trocar de dispositivo ou limpar dados pode gerar nova identificação.",
  },
  { key: "costLp", label: "Custo por visita", format: money, meta: true },
  {
    key: "lpRate",
    label: "Taxa de chegada",
    format: pct,
    meta: true,
    help: "Visitas únicas/dia registradas na LP ÷ cliques no link. Fontes e critérios diferentes podem gerar taxas acima de 100%.",
  },
  {
    key: "checkouts",
    label: "IC",
    format: integer,
    help: "Cliques no botão da oferta, deduplicados por navegador/sessão e dia. Não são vendas aprovadas.",
  },
  { key: "costCheckout", label: "Custo por IC", format: money, meta: true },
  {
    key: "paymentAttempts",
    label: "Compras iniciadas",
    format: integer,
    help: "Tentativas de pagamento recebidas do checkout, como Pix gerado, cartão recusado ou pagamento aprovado. Uma vez por ID de pagamento, na primeira ocorrência recebida. Não inclui apenas visitar o checkout.",
  },
  { key: "costPaymentAttempt", label: "Custo por compra iniciada", format: money, meta: true },
  { key: "video3s", label: "Reproduções 3s", format: integer, meta: true },
  {
    key: "hookRate",
    label: "Taxa de gancho",
    format: pct,
    meta: true,
    help: "Reproduções de vídeo de 3 segundos ÷ impressões.",
  },
  {
    key: "frequency",
    label: "Frequência",
    format: decimal,
    meta: true,
    help: "Frequência do período fornecida pela Meta para este nível; não é soma das frequências diárias.",
  },
  { key: "profit", label: "Lucro estimado", format: money, meta: true },
  { key: "refunds", label: "Reembolsos", format: integer },
  {
    key: "metaPurchases",
    label: "Compras Meta",
    format: integer,
    meta: true,
    help: "Conversões atribuídas pela Meta. Podem diferir dos pagamentos aprovados no Sheets.",
  },
];
const defaultCols = [
  "status",
  "budgetMinor",
  "spend",
  "purchases",
  "cpa",
  "revenue",
  "roas",
  "clicks",
  "cpc",
  "ctr",
  "visitors",
  "checkouts",
  "paymentAttempts",
];
const nav = [
  { id: "overview", label: "Visão geral", icon: BarChart3 },
  { id: "live", label: "Ao vivo", icon: Radio },
  { id: "campaigns", label: "Campanhas", icon: Layers3 },
  { id: "funnel", label: "Funil e VSL", icon: Filter },
  { id: "whatsapp", label: "Recuperação WhatsApp", icon: MessageCircle },
  { id: "offers", label: "Minhas ofertas", icon: ShoppingBag },
  { id: "settings", label: "Integrações", icon: Settings2 },
] as const;

function Utm7() {
  const {
    session,
    user,
    profile,
    loading: authLoading,
    signOut,
    login,
    error: authError,
    refresh: refreshAuth,
  } = useUtm7Auth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("overview"),
    [menu, setMenu] = useState(false),
    [since, setSince] = useState(today),
    [until, setUntil] = useState(today),
    [preset, setPreset] = useState("today");
  const [offerId, setOfferId] = useState(""),
    [connectionId, setConnectionId] = useState(""),
    [level, setLevel] = useState<Level>("adset");
  const [campaignId, setCampaignId] = useState(""),
    [adsetId, setAdsetId] = useState(""),
    [search, setSearch] = useState("");
  const [sort, setSortState] = useState<{ key: keyof MetricRow; direction: number }>({
    key: "spend",
    direction: -1,
  });
  const setSort = (next: { key: keyof MetricRow; direction: number }) => {
    setSortState(next);
    try {
      localStorage.setItem("utm7:sort:v1", JSON.stringify(next));
    } catch {}
  };
  const [columnPrefs, setColumnPrefs] = useState<ColumnPreferences>(() =>
    columnPreferences(
      null,
      columns.map((c) => c.key),
      defaultCols,
    ),
  );
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [activeOnly, setActiveOnly] = useState(false);
  const [colDialog, setColDialog] = useState(false),
    [syncing, setSyncing] = useState(false),
    [syncError, setSyncError] = useState<(SyncFailure & { key: string }) | null>(null);
  const [offerDelete, setOfferDelete] = useState<UtmOffer | null>(null);
  const [offerEdit, setOfferEdit] = useState<Partial<UtmOffer> | null>(null),
    [connEdit, setConnEdit] = useState<Partial<UtmConnection> | null>(null);
  const [budget, setBudget] = useState<MetricRow | null>(null),
    [saving, setSaving] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const toggleBalance = () => {
    const next = !hideBalance;
    setHideBalance(next);
    try {
      localStorage.setItem("utm7:hide-balance", String(next));
    } catch {}
  };
  const [overviewBlocks, setOverviewBlocks] = useState<BlockPref[]>(defaultBlocks);
  const [funnelBlocks, setFunnelBlocks] = useState<BlockPref[]>(defaultFunnelBlocks);
  const funnelLayout = tab === "funnel";
  const blocks = funnelLayout ? funnelBlocks : overviewBlocks;
  const [dragId, setDragId] = useState<BlockId | null>(null);
  const [kpis, setKpisState] = useState(defaultKpis);
  const [dragKpi, setDragKpi] = useState<KpiId | null>(null);
  const setKpis = (next: typeof defaultKpis) => {
    setKpisState(next);
    try {
      localStorage.setItem(KPIS_KEY, JSON.stringify(next));
    } catch {}
  };
  const moveKpi = (id: KpiId, to: number) => {
    const from = kpis.findIndex((k) => k.id === id);
    if (from < 0 || to < 0 || to >= kpis.length || from === to) return;
    const next = [...kpis];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setKpis(next);
  };
  const setBlocks = (next: BlockPref[]) => {
    (funnelLayout ? setFunnelBlocks : setOverviewBlocks)(next);
    try {
      localStorage.setItem(funnelLayout ? FUNNEL_BLOCKS_KEY : BLOCKS_KEY, JSON.stringify(next));
    } catch {}
  };
  const moveBlock = (id: BlockId, to: number) => {
    const from = blocks.findIndex((b) => b.id === id);
    if (from < 0 || to < 0 || to >= blocks.length || from === to) return;
    const next = [...blocks];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setBlocks(next);
  };
  const blockStyle = (id: BlockId): React.CSSProperties => {
    const i = blocks.findIndex((b) => b.id === id);
    const b = blocks[i];
    return {
      order: i,
      gridColumn: b?.size === "full" ? "1 / -1" : undefined,
      display: b && !b.visible ? "none" : undefined,
    };
  };
  const [layoutDialog, setLayoutDialog] = useState(false);
  const [selections, setSelections] = useState<Record<Level, Set<string>>>({
    campaign: new Set(),
    adset: new Set(),
    ad: new Set(),
  });
  const selected = selections[level];
  const setSelected = (next: Set<string> | ((prev: Set<string>) => Set<string>)) =>
    setSelections((all) => ({
      ...all,
      [level]: typeof next === "function" ? next(all[level]) : next,
    }));
  const clearAllSelections = () =>
    setSelections({ campaign: new Set(), adset: new Set(), ad: new Set() });
  const [bulk, setBulk] = useState<{
    action: "budget" | "ACTIVE" | "PAUSED";
    rows: MetricRow[];
    level: Level;
    sourceCount: number;
  } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  useEffect(() => {
    clearAllSelections();
  }, [offerId, connectionId, campaignId, adsetId, since, until]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("utm7:columns:v2") || "null");
      const legacy = JSON.parse(localStorage.getItem("utm7:columns:v1") || "null");
      setColumnPrefs(
        columnPreferences(
          saved ||
            (Array.isArray(legacy)
              ? {
                  order: ["status", "budgetMinor", ...legacy],
                  visible: ["status", "budgetMinor", ...legacy],
                }
              : null),
          columns.map((c) => c.key),
          defaultCols,
        ),
      );
      setTheme(localStorage.getItem("utm7:theme") === "light" ? "light" : "dark");
      setActiveOnly(localStorage.getItem("utm7:active-only") === "true");
      setCollapsed(localStorage.getItem("utm7:sidebar-collapsed") === "true");
      setHideBalance(localStorage.getItem("utm7:hide-balance") === "true");
      const savedSort = JSON.parse(localStorage.getItem("utm7:sort:v1") || "null");
      if (
        savedSort &&
        typeof savedSort.key === "string" &&
        (savedSort.direction === 1 || savedSort.direction === -1)
      )
        setSortState(savedSort);
      setKpisState(loadKpis(JSON.parse(localStorage.getItem(KPIS_KEY) || "null")));
      setOverviewBlocks(loadBlocks(JSON.parse(localStorage.getItem(BLOCKS_KEY) || "null")));
      setFunnelBlocks(
        loadBlocks(
          JSON.parse(localStorage.getItem(FUNNEL_BLOCKS_KEY) || "null"),
          defaultFunnelBlocks,
        ),
      );
      // Escolhas da última visita
      const view = JSON.parse(localStorage.getItem(VIEW_KEY) || "null");
      if (view && typeof view === "object") {
        if (["overview", "live", "campaigns", "funnel", "whatsapp", "offers", "settings"].includes(view.tab))
          setTab(view.tab);
        if (["campaign", "adset", "ad"].includes(view.level)) setLevel(view.level);
        if (typeof view.offerId === "string") setOfferId(view.offerId);
        if (typeof view.connectionId === "string") setConnectionId(view.connectionId);
        if (
          view.preset === "custom" &&
          /^\d{4}-\d{2}-\d{2}$/.test(view.since) &&
          /^\d{4}-\d{2}-\d{2}$/.test(view.until)
        ) {
          setPreset("custom");
          setSince(view.since);
          setUntil(view.until);
        } else if (typeof view.preset === "string") setRange(view.preset);
        if (view.alt && typeof view.alt.preset === "string") altRange.current = view.alt;
      }
    } catch {}
    setViewLoaded(true);
  }, []);
  const [viewLoaded, setViewLoaded] = useState(false);
  // A aba WhatsApp guarda o próprio período; as demais abas compartilham outro.
  type SavedRange = { preset: string; since?: string; until?: string };
  const altRange = useRef<SavedRange | null>(null);
  const prevScope = useRef<string | null>(null);
  useEffect(() => {
    if (!viewLoaded) return;
    const scope = tab === "whatsapp" ? "wa" : "main";
    if (prevScope.current && prevScope.current !== scope) {
      const next = altRange.current ?? { preset: scope === "wa" ? "7" : "today" };
      altRange.current = { preset, since, until };
      if (
        next.preset === "custom" &&
        /^\d{4}-\d{2}-\d{2}$/.test(next.since ?? "") &&
        /^\d{4}-\d{2}-\d{2}$/.test(next.until ?? "")
      ) {
        setPreset("custom");
        setSince(next.since!);
        setUntil(next.until!);
      } else setRange(next.preset);
    }
    prevScope.current = scope;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, viewLoaded]);
  // Manifesto próprio: permite instalar o UTM7 como app separado do Painel M7.
  // O painel reescreve o <head> ao hidratar; troca manifest e ícones depois disso.
  useEffect(() => {
    // Safari guarda o manifest da primeira carga. Se a UTM7 foi aberta por navegação
    // interna (manifest do M7), recarrega uma vez para o servidor entregar o da UTM7.
    const first = document.querySelector('link[rel="manifest"]')?.getAttribute("href");
    if (first && !first.includes("utm7") && !sessionStorage.getItem("utm7-reloaded")) {
      sessionStorage.setItem("utm7-reloaded", "1");
      window.location.reload();
      return;
    }
    const metas: [string, string][] = [];
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="application-name"], meta[name="apple-mobile-web-app-title"]')
      .forEach((m) => {
        metas.push([m.name, m.content]);
        m.content = "UTM7";
      });
    const swaps: [string, string][] = [
      ['link[rel="manifest"]', "/utm7.webmanifest"],
      ['link[rel="icon"]', "/utm7-icon.svg"],
      ['link[rel="shortcut icon"]', "/utm7-icon.svg"],
      ['link[rel="apple-touch-icon"]', "/utm7-icon-192.png"],
    ];
    const restore: (() => void)[] = [];
    for (const [selector, href] of swaps)
      document.querySelectorAll<HTMLLinkElement>(selector).forEach((link) => {
        const previous = { href: link.href, type: link.type, sizes: link.getAttribute("sizes") };
        link.href = href;
        link.type = href.endsWith(".svg") ? "image/svg+xml" : "image/png";
        link.removeAttribute("sizes");
        restore.push(() => {
          link.href = previous.href;
          link.type = previous.type;
          if (previous.sizes) link.setAttribute("sizes", previous.sizes);
        });
      });
    for (const [name, content] of metas)
      restore.push(() => {
        const m = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
        if (m) m.content = content;
      });
    return () => restore.forEach((fn) => fn());
  }, []);
  useEffect(() => {
    if (!viewLoaded) return;
    try {
      localStorage.setItem(
        VIEW_KEY,
        JSON.stringify({
          tab,
          level,
          offerId,
          connectionId,
          preset,
          since,
          until,
          alt: altRange.current,
        }),
      );
    } catch {}
  }, [viewLoaded, tab, level, offerId, connectionId, preset, since, until]);
  const allowed = Boolean(profile?.active && profile.is_admin);
  const allAccounts = connectionId === ALL_ACCOUNTS;
  // Pausar e mudar orçamento só com uma conta escolhida, para nunca agir na conta errada.
  const canEdit = Boolean(connectionId) && !allAccounts;
  const params = {
    since,
    until,
    offer_id: offerId,
    connection_id: connectionId,
    campaign_id: campaignId,
    adset_id: adsetId,
  };
  const validDates = Boolean(
    since &&
    until &&
    since <= until &&
    new Date(until).getTime() - new Date(since).getTime() <= 92 * 86400000,
  );
  const query = useQuery({
    queryKey: ["utm7", user?.id, params],
    enabled: Boolean(session && allowed && validDates),
    queryFn: async () =>
      normalizeDashboard(
        await utm7Api<DashboardData>({ action: "dashboard", ...params }),
      ) as DashboardData,
    refetchInterval: tab === "live" ? 20000 : 60000,
    retry: 1,
  });
  const data = query.data,
    m = data?.totals,
    hasMeta = data?.quality.metaConnected ?? false;
  // Resumo do dia no topo: sempre hoje, mesmo com outro período ou campanha filtrada.
  const day = today();
  const dayParams = { ...params, since: day, until: day, campaign_id: "", adset_id: "" };
  const dayQuery = useQuery({
    queryKey: ["utm7", user?.id, dayParams],
    enabled: Boolean(session && allowed && connectionId),
    queryFn: async () =>
      normalizeDashboard(
        await utm7Api<DashboardData>({ action: "dashboard", ...dayParams }),
      ) as DashboardData,
    refetchInterval: 60000,
    retry: 1,
  });
  const dayTotals = dayQuery.data?.totals;
  const dayHasMeta = dayQuery.data?.quality.metaConnected ?? false;
  const dayMissing = (dayQuery.data?.accounts ?? [])
    .filter((a) => !a.synced_at)
    .map((a) => a.name);
  const daySpendNote = !dayHasMeta
    ? "Aguardando os gastos de hoje da Meta"
    : dayMissing.length
      ? `Parcial: falta o gasto de ${dayMissing.join(", ")}`
      : "";
  const missingAccounts = (data?.accounts ?? []).filter((a) => !a.synced_at).map((a) => a.name);
  const pickAccountHint = "Escolha uma conta para pausar, ativar ou mudar orçamento.";
  const available = data?.account?.available ?? null;
  const dailyBudget = (data?.tables.adset ?? [])
    .filter((r) => r.status === "ACTIVE" && r.budgetMinor)
    .reduce((n, r) => n + (r.budgetMinor || 0) / 100, 0);
  const daysLeft = available != null && dailyBudget > 0 ? available / dailyBudget : null;
  const balanceLow = daysLeft != null && daysLeft < 1;
  const balanceText = available == null ? "—" : hideBalance ? "R$ •••••" : money(available);
  const balanceView: BalanceView =
    available == null
      ? null
      : {
          text: balanceText,
          low: balanceLow,
          note:
            daysLeft == null
              ? "Saldo disponível (pré-pago)"
              : daysLeft < 1
                ? "Acaba hoje no ritmo dos orçamentos ativos"
                : `Dura ~${Math.floor(daysLeft)} ${Math.floor(daysLeft) === 1 ? "dia" : "dias"} no ritmo atual`,
        };
  useEffect(() => {
    if (
      data?.connections.length &&
      (!connectionId ||
        (!allAccounts && !data.connections.some((c) => c.id === connectionId)))
    )
      setConnectionId(data.connections[0].id);
  }, [connectionId, data?.connections]);
  // Oferta apagada em outro aparelho: volta para "Todas as ofertas ativas".
  useEffect(() => {
    if (data && offerId && !data.offers.some((o) => o.id === offerId)) setOfferId("");
  }, [offerId, data]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["utm7"] });
  const syncKey = `${connectionId}:${since}:${until}`;
  const syncAttempts = useRef(new Map<string, number>());
  const sync = async (auto = false) => {
    if (!session || !connectionId) return;
    setSyncing(true);
    try {
      if (allAccounts) {
        // Uma conta por vez; a falha de uma não impede as outras.
        const list = data?.accounts ?? [];
        const targets = auto ? staleAccounts(list, Date.now()) : list;
        const failures: { name: string; failure: SyncFailure }[] = [];
        for (const a of targets) {
          try {
            await utm7Api({ action: "sync_meta", ...params, connection_id: a.id });
          } catch (e) {
            failures.push({ name: a.name, failure: syncFailure((e as Error).message) });
          }
        }
        await refresh();
        if (failures.length) {
          const retryMs = Math.min(...failures.map((f) => f.failure.retryMs));
          const text = failures
            .map((f) => `${f.name}: ${f.failure.text.replace(/\.$/, "")}.`)
            .join(" ");
          syncAttempts.current.set(syncKey, Date.now() - 600000 + retryMs);
          setSyncError({
            temporary: failures.every((f) => f.failure.temporary),
            text,
            retryMs,
            key: syncKey,
          });
          if (!auto) toast.error(`Não sincronizou: ${failures.map((f) => f.name).join(", ")}.`);
        } else {
          setSyncError(null);
          if (!auto) toast.success("Todas as contas sincronizadas.");
        }
        return;
      }
      await utm7Api({ action: "sync_meta", ...params });
      setSyncError(null);
      await refresh();
      if (!auto) toast.success("Meta sincronizada.");
    } catch (e) {
      const failure = syncFailure((e as Error).message);
      // The notice in the page already tells automatic failures; a toast would repeat each time.
      syncAttempts.current.set(syncKey, Date.now() - 600000 + failure.retryMs);
      setSyncError({ ...failure, key: syncKey });
      if (!auto) toast.error(failure.temporary ? "A Meta ainda não respondeu." : failure.text);
    } finally {
      setSyncing(false);
    }
  };
  useEffect(() => {
    if (!data || !connectionId || syncing || !validDates || !query.isSuccess) return;
    const key = syncKey;
    const now = Date.now();
    if (allAccounts && !data.accounts) return;
    const lastSync = data.quality.metaSyncedAt ? new Date(data.quality.metaSyncedAt).getTime() : 0;
    const fresh = data.accounts
      ? !staleAccounts(data.accounts, now).length
      : now - lastSync < 600000;
    if (fresh || now - (syncAttempts.current.get(key) || 0) < 600000) return;
    syncAttempts.current.set(key, now);
    void sync(true);
  }, [data?.updatedAt, connectionId, since, until, syncing, validDates, query.isSuccess]);
  // Com outro período na tela, a sincronização acima não atualiza os gastos de hoje.
  const daySyncAt = useRef(new Map<string, number>());
  useEffect(() => {
    const d = dayQuery.data;
    if (!d || !connectionId || (since === day && until === day)) return;
    const now = Date.now();
    const stale = d.accounts
      ? staleAccounts(d.accounts, now).map((a) => a.id)
      : allAccounts || now - Date.parse(d.quality.metaSyncedAt ?? "1970-01-01") < 600000
        ? []
        : [connectionId];
    const key = `${connectionId}:${day}`;
    if (!stale.length || now - (daySyncAt.current.get(key) || 0) < 600000) return;
    daySyncAt.current.set(key, now);
    void (async () => {
      let updated = false;
      for (const id of stale) {
        try {
          await utm7Api({ action: "sync_meta", ...dayParams, connection_id: id });
          updated = true;
        } catch {
          // Silencioso: o resumo mostra que o gasto está pendente ou o horário da última leitura.
        }
      }
      if (updated) await dayQuery.refetch();
    })();
  }, [dayQuery.dataUpdatedAt, connectionId, since, until, day]);
  const setRange = (key: string) => {
    setPreset(key);
    const end = today();
    if (key === "today") {
      setSince(end);
      setUntil(end);
    }
    if (key === "yesterday-today") {
      setSince(shift(end, -1));
      setUntil(end);
    }
    if (key === "yesterday") {
      setSince(shift(end, -1));
      setUntil(shift(end, -1));
    }
    if (key === "7") {
      setSince(shift(end, -6));
      setUntil(end);
    }
    if (key === "30") {
      setSince(shift(end, -29));
      setUntil(end);
    }
  };
  const save = async (
    action: string,
    payload: Record<string, unknown>,
    message = "Configuração salva.",
  ) => {
    if (!session) return false;
    setSaving(true);
    try {
      await utm7Api({ action, ...payload });
      await refresh();
      toast.success(message);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const orderedColumns = columnPrefs.order
    .map((key) => columns.find((c) => c.key === key)!)
    .filter(
      (c) =>
        c && columnPrefs.visible.includes(c.key) && (c.key !== "budgetMinor" || level === "adset"),
    );
  // Como no Meta: campanhas selecionadas filtram conjuntos; conjuntos (ou campanhas) filtram anúncios
  const parentFilterFor = (
    l: Level,
  ): { key: "campaign_id" | "adset_id"; ids: Set<string>; from: Level } | null => {
    if (l === "ad" && selections.adset.size)
      return { key: "adset_id", ids: selections.adset, from: "adset" };
    if (l !== "campaign" && selections.campaign.size)
      return { key: "campaign_id", ids: selections.campaign, from: "campaign" };
    return null;
  };
  const parentFilter = parentFilterFor(level);
  const rowsFor = (l: Level) => {
    const pf = parentFilterFor(l);
    const rows = (data?.tables[l] ?? []).filter((r) => r.id !== "unattributed");
    return pf ? rows.filter((r) => pf.ids.has(String(r[pf.key] ?? ""))) : rows;
  };
  const statusRank = (v: unknown) => (v === "ACTIVE" ? 0 : v ? 1 : 2);
  const filtered = filterMetricRows(rowsFor(level), search, activeOnly).sort((a, b) => {
    const av = a[sort.key],
      bv = b[sort.key];
    if (sort.key === "status") return (statusRank(av) - statusRank(bv)) * -sort.direction;
    return (
      (typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av ?? "").localeCompare(String(bv ?? ""))) * sort.direction
    );
  });
  const filteredTotals = summarizeMetricRows(filtered);
  const selectable = filtered.filter((r) => /^\d{5,30}$/.test(r.id));
  const selectedRows = selectable.filter((r) => selected.has(r.id));
  const openBulk = (action: "budget" | "ACTIVE" | "PAUSED") => {
    if (!selectedRows.length || !canEdit) return;
    try {
      const rows =
        action === "budget"
          ? bulkBudgetTargets(selectedRows, level, data?.tables.adset || [])
          : selectedRows.map((r) => ({ ...r }));
      setBulk({
        action,
        rows,
        level: action === "budget" ? "adset" : level,
        sourceCount: selectedRows.length,
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const toggleOne = (r: MetricRow) => {
    if (!canEdit || !/^\d{5,30}$/.test(r.id)) return;
    setBulk({
      action: r.status === "ACTIVE" ? "PAUSED" : "ACTIVE",
      rows: [{ ...r }],
      level,
      sourceCount: 1,
    });
  };
  const changeLevel = (next: Level) => {
    setLevel(next);
    setTab("campaigns");
    if (next === "campaign") {
      setCampaignId("");
      setAdsetId("");
    }
    if (next === "adset") setAdsetId("");
  };
  const drill = (r: MetricRow) => {
    if (level === "campaign") {
      setCampaignId(r.id === "unattributed" ? "" : r.id);
      setAdsetId("");
      setLevel("adset");
    } else if (level === "adset") {
      setCampaignId(r.campaign_id || "");
      setAdsetId(r.id === "unattributed" ? "" : r.id);
      setLevel("ad");
    }
  };
  const resetFilters = () => {
    setCampaignId("");
    setAdsetId("");
  };
  const exportCsv = () => {
    const cs = orderedColumns;
    const cell = (v: unknown) => {
      let s = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const lines = [
      ["Nome", "ID", ...(allAccounts ? ["Conta"] : []), ...cs.map((c) => c.label)],
      ...filtered.map((r) => [
        r.name,
        r.id,
        ...(allAccounts ? [r.account ?? ""] : []),
        ...cs.map((c) => (c.meta && !hasMeta ? "" : c.format(r[c.key]))),
      ]),
    ];
    const blob = new Blob(["\uFEFF" + lines.map((r) => r.map(cell).join(";")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `utm7-${level}-${since}-${until}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (authLoading)
    return (
      <div className="utm7-loading">
        <Loader2 className="animate-spin" />
        <span>Carregando UTM7…</span>
      </div>
    );
  if (!session) return <Utm7Login login={login} error={authError} refresh={refreshAuth} />;
  if (!allowed)
    return (
      <div className="utm7-loading">
        <ShieldCheck />
        <h1>Acesso restrito</h1>
        <p>O UTM7 está disponível para administradores ativos do M7.</p>
        <a href="/inicio">Voltar ao M7</a>
      </div>
    );
  return (
    <div className={`utm7-app ${collapsed ? "u-collapsed" : ""}`} data-u-theme={theme}>
      {menu && (
        <button className="u-overlay" aria-label="Fechar menu" onClick={() => setMenu(false)} />
      )}
      <aside className={`u-sidebar ${menu ? "u-open" : ""}`}>
        <div className="u-brand-row">
          <a href="/utm7" className="u-brand">
            <span>
              utm<span>7</span>
            </span>
          </a>
          <button
            className="u-collapse-toggle"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            onClick={() => {
              const next = !collapsed;
              setCollapsed(next);
              try {
                localStorage.setItem("utm7:sidebar-collapsed", String(next));
              } catch {}
            }}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>
        <span className="u-nav-label">PRINCIPAL</span>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                setTab(n.id);
                setMenu(false);
              }}
              className={tab === n.id ? "active" : ""}
              title={collapsed ? n.label : undefined}
            >
              <n.icon size={19} />
              <span className="u-nav-text">{n.label}</span>
              {n.id === "offers" && <span className="u-count">{data?.offers.length ?? "—"}</span>}
            </button>
          ))}
        </nav>
        <div className="u-sidebar-note">
          <span className="u-live-dot" /> Dados conectados
          <p>
            Da primeira visita à venda.
            <br />
            Tudo no mesmo lugar.
          </p>
        </div>
        <div className="u-sidebar-bottom">
          <a href="/inicio" title={collapsed ? "Voltar ao Painel M7" : undefined}>
            <ArrowLeft size={17} />
            <span className="u-nav-text">Voltar ao Painel M7</span>
            <ArrowUpRight size={15} className="u-nav-text" />
          </a>
          <button
            title={collapsed ? (theme === "dark" ? "Tema claro" : "Tema escuro") : undefined}
            aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
            onClick={() => {
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              try {
                localStorage.setItem("utm7:theme", next);
              } catch {}
            }}
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            <span className="u-nav-text">{theme === "dark" ? "Tema claro" : "Tema escuro"}</span>
          </button>
          <button
            onClick={() => setShowHelp(true)}
            title={collapsed ? "Como ler os números" : undefined}
          >
            <CircleHelp size={17} />
            <span className="u-nav-text">Como ler os números</span>
          </button>
          <div className="u-user">
            <span>{(profile?.full_name || "Felipe").slice(0, 1)}</span>
            <div>
              {profile?.full_name || "Administrador"}
              <small>Administrador</small>
            </div>
            <button aria-label="Sair" onClick={signOut}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <main className="u-main">
        <header className="u-topbar">
          <div className="u-breadcrumb">
            <button className="u-menu" aria-label="Abrir menu" onClick={() => setMenu(true)}>
              <Menu size={21} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{nav.find((n) => n.id === tab)?.label}</strong>
          </div>
        </header>
        <div className="u-content">
          <section className="u-page-heading">
            <div>
              <div className="u-eyebrow">ATRIBUIÇÃO + PERFORMANCE</div>
              <h1>
                {tab === "live"
                  ? "Quem está chegando agora."
                  : tab === "overview"
                  ? "Cada clique conta."
                  : tab === "campaigns"
                    ? "Controle da operação."
                    : tab === "funnel"
                      ? "Do interesse à compra."
                      : tab === "whatsapp"
                      ? "Pix esquecido, venda de volta."
                      : tab === "offers"
                        ? "Uma central, várias ofertas."
                        : "Suas fontes de dados."}
              </h1>
              <p>
                {tab === "live"
                  ? "Cada visita, checkout, Pix e venda, com a origem no anúncio. Atualiza a cada 20 segundos."
                  : tab === "overview"
                  ? "Veja o que gera atenção, intenção e vendas de verdade."
                  : tab === "campaigns"
                    ? "Compare seus criativos e encontre onde o investimento faz sentido."
                    : tab === "funnel"
                      ? "Encontre onde a jornada avança — e onde ela perde força."
                      : tab === "whatsapp"
                      ? "Quem gerou Pix e não pagou recebe a mensagem. Veja quem leu, respondeu e comprou."
                      : tab === "offers"
                        ? "Cadastre produtos, pixels e campanhas para acompanhar cada projeto."
                        : "Conecte a Meta e acompanhe o rastreamento do Sheets."}
              </p>
            </div>
            <div className="u-heading-actions">
              {(tab === "overview" || tab === "funnel") && (
                <button className="u-button u-layout-trigger" onClick={() => setLayoutDialog(true)}>
                  <Settings2 size={16} />
                  Organizar painel
                </button>
              )}
              <button
                className="u-button"
                onClick={() => query.refetch()}
                disabled={query.isFetching}
              >
                <RefreshCw size={16} className={query.isFetching ? "animate-spin" : ""} />
                Atualizar
              </button>
              <button
                className="u-button u-primary"
                disabled={!connectionId || syncing || !validDates}
                onClick={() => void sync()}
              >
                {syncing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                Sincronizar Meta
              </button>
            </div>
          </section>
          <div className="u-filters">
            <label>
              <ShoppingBag size={15} />
              <select
                aria-label="Selecionar oferta"
                value={offerId}
                onChange={(e) => {
                  setOfferId(e.target.value);
                  resetFilters();
                }}
              >
                <option value="">Todas as ofertas ativas</option>
                {data?.offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <Layers3 size={15} />
              <select
                aria-label="Selecionar conta Meta"
                value={connectionId}
                onChange={(e) => {
                  setConnectionId(e.target.value);
                  resetFilters();
                }}
              >
                <option value="">Selecionar conta Meta</option>
                {(data?.connections.length ?? 0) > 1 && (
                  <option value={ALL_ACCOUNTS}>Todas as contas</option>
                )}
                {data?.connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {data?.accounts
              ?.filter((a) => a.balance?.available != null)
              .map((a) => (
                <span key={a.id} className="u-balance-chip" title={`Saldo disponível em ${a.name}`}>
                  <Wallet size={14} />
                  {a.name} <strong>{hideBalance ? "R$ •••••" : money(a.balance!.available!)}</strong>
                </span>
              ))}
            {available != null && (
              <span
                className={`u-balance-chip ${balanceLow ? "low" : ""}`}
                title={balanceView?.note}
              >
                <Wallet size={14} />
                Saldo <strong>{balanceText}</strong>
                <button
                  aria-label={hideBalance ? "Mostrar saldo" : "Ocultar saldo"}
                  title={hideBalance ? "Mostrar saldo" : "Ocultar saldo"}
                  onClick={toggleBalance}
                >
                  {hideBalance ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
              </span>
            )}
            {dayTotals && (
              <div className="u-day-chip" role="group" aria-label="Resumo de hoje">
                <em>Hoje</em>
                <span
                  title={
                    daySpendNote ||
                    `Meta Ads com imposto · atualizado às ${new Date(
                      dayQuery.data!.quality.metaSyncedAt!,
                    ).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "America/Sao_Paulo",
                    })}`
                  }
                >
                  Gasto{" "}
                  <strong>
                    {dayHasMeta ? money(dayTotals.spend) : "—"}
                    {dayMissing.length > 0 && dayHasMeta && "*"}
                  </strong>
                </span>
                <span
                  title={`Líquido, após taxas e reembolsos · ${integer(dayTotals.purchases)} ${dayTotals.purchases === 1 ? "venda" : "vendas"} · bruto ${money(dayTotals.revenue)}`}
                >
                  Vendas <strong>{money(dayTotals.netRevenue)}</strong>
                </span>
                <span
                  title={daySpendNote || "Vendas líquidas menos gasto com imposto e custo da oferta"}
                >
                  Lucro{" "}
                  <strong className={!dayHasMeta ? "" : dayTotals.profit < 0 ? "neg" : "pos"}>
                    {dayHasMeta ? money(dayTotals.profit) : "—"}
                    {dayMissing.length > 0 && dayHasMeta && "*"}
                  </strong>
                </span>
              </div>
            )}
            <div className="u-date-filter">
              <select
                aria-label="Período"
                value={preset}
                onChange={(e) => setRange(e.target.value)}
              >
                <option value="today">Hoje</option>
                <option value="yesterday">Ontem</option>
                <option value="yesterday-today">Ontem e hoje</option>
                <option value="7">Últimos 7 dias</option>
                <option value="30">Últimos 30 dias</option>
                <option value="custom">Personalizado</option>
              </select>
              <input
                aria-label="Data inicial"
                type="date"
                value={since}
                max={until}
                onChange={(e) => {
                  setPreset("custom");
                  setSince(e.target.value);
                }}
              />
              <span>—</span>
              <input
                aria-label="Data final"
                type="date"
                value={until}
                min={since}
                onChange={(e) => {
                  setPreset("custom");
                  setUntil(e.target.value);
                }}
              />
            </div>
          </div>
          {!validDates && (
            <div className="u-notice u-error">
              Selecione datas válidas, em um intervalo de até 93 dias.
            </div>
          )}
          {query.error && (
            <div className="u-notice u-error" role="alert">
              {(query.error as Error).message}
              <button onClick={() => query.refetch()}>Tentar novamente</button>
            </div>
          )}
          {query.isLoading && (
            <div className="u-skeleton-grid" aria-label="Carregando dados">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} />
              ))}
            </div>
          )}
          {data && (
            <>
              <div className="u-source-line">
                <span>
                  <i className="u-live-dot" />
                  Sheets conectado
                </span>
                <span className={hasMeta ? "" : "u-muted"}>
                  <i className={`u-live-dot ${hasMeta ? "" : "u-inactive"}`} />
                  {hasMeta
                    ? "Meta: " +
                      new Date(data.quality.metaSyncedAt!).toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "America/Sao_Paulo",
                      })
                    : "Meta: sincronize este período"}
                </span>
                <small>Horário de Brasília · atualização do funil a cada minuto</small>
              </div>
              {hasMeta && missingAccounts.length > 0 && syncError?.key !== syncKey && (
                <div className="u-notice" role="status">
                  <TrendingUp size={18} />
                  <span>
                    Soma incompleta: falta o gasto de {missingAccounts.join(", ")} neste período. O
                    lucro e o ROI ainda estão maiores do que o real.
                  </span>
                  <button onClick={() => void sync()} disabled={syncing}>
                    {syncing ? "Sincronizando…" : "Sincronizar"}
                  </button>
                </div>
              )}
              {(!hasMeta || syncError?.key === syncKey) && (
                <div className="u-notice" role="status">
                  <TrendingUp size={18} />
                  <span>
                    {syncError?.key === syncKey
                      ? syncError.text +
                        (missingAccounts.length && hasMeta
                          ? ` Falta na soma o gasto de ${missingAccounts.join(", ")}: o lucro e o ROI estão maiores do que o real.`
                          : hasMeta
                            ? " Os gastos na tela são da última sincronização."
                            : "")
                      : "O funil já está disponível. Sincronize a Meta para carregar investimento, cliques e métricas de anúncio deste período."}
                  </span>
                  <button onClick={() => void sync()} disabled={!connectionId || syncing}>
                    {syncing ? "Tentando…" : syncError?.key === syncKey ? "Tentar agora" : "Sincronizar"}
                  </button>
                </div>
              )}
              {tab === "overview" && (
                <>
                  <div className="u-kpis">
                    {kpis
                      .filter((k) => k.visible)
                      .map((k) => {
                        const def = kpiDefs(m!, hasMeta, balanceView)[k.id];
                        return <Kpi key={k.id} label={kpiLabels[k.id]} {...def} />;
                      })}
                  </div>
                  <div className="u-chart-grid u-overview-grid">
                    <section className="u-panel" style={blockStyle("creatives")}>
                      <PanelTitle
                        title="Criativos em destaque"
                        sub="Comparação por investimento"
                        action={
                          <button
                            className="u-text-button"
                            onClick={() => {
                              resetFilters();
                              setLevel("ad");
                              setTab("campaigns");
                            }}
                          >
                            Ver anúncios
                            <ArrowUpRight size={14} />
                          </button>
                        }
                      />
                      {data.tables.ad.filter((r) => r.id !== "unattributed").length ? (
                        <div className="u-top-ads">
                          {data.tables.ad
                            .filter((r) => r.id !== "unattributed")
                            .slice(0, 4)
                            .map((r, i) => (
                              <div key={r.id}>
                                <span className="u-rank">{String(i + 1).padStart(2, "0")}</span>
                                <div>
                                  <strong>{r.name}</strong>
                                  <small>
                                    {integer(r.purchases)} compras · {integer(r.checkouts)} IC
                                  </small>
                                </div>
                                <strong>{hasMeta ? money(r.spend) : "—"}</strong>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <Empty
                          title="Seus criativos aparecerão aqui"
                          text="Sincronize a Meta e vincule a campanha na oferta."
                        />
                      )}
                    </section>
                    <section className="u-panel" style={blockStyle("funnel")}>
                      <PanelTitle
                        title="Funil de conversão"
                        sub="Da visita ao pagamento aprovado"
                      />
                      <MiniFunnel metrics={m!} hasMeta={hasMeta} />
                      <button className="u-text-button" onClick={() => setTab("funnel")}>
                        Explorar funil completo
                        <ArrowUpRight size={15} />
                      </button>
                    </section>
                    <section className="u-panel" style={blockStyle("funnel")}>
                      <PanelTitle
                        title="Posicionamentos"
                        sub="De onde vêm as visitas (utm_medium={{placement}})"
                      />
                      {data.placements?.length ? (
                        <div className="u-top-ads">
                          {data.placements.slice(0, 8).map((p, i) => (
                            <div key={p.name}>
                              <span className="u-rank">{String(i + 1).padStart(2, "0")}</span>
                              <div>
                                <strong>{p.name}</strong>
                                <small>
                                  {integer(p.pageViews)} visitas · {integer(p.checkouts)} IC ·{" "}
                                  {integer(p.purchases)} compras
                                </small>
                              </div>
                              <strong>{money(p.revenue)}</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <Empty
                          title="Sem posicionamento ainda"
                          text="Use o novo código de Parâmetros de URL nos anúncios (Configurações)."
                        />
                      )}
                    </section>
                    <section className="u-panel" style={blockStyle("reading")}>
                      <PanelTitle
                        title="Leitura da página"
                        sub="Até onde as visitas rolaram a landing page"
                      />
                      <MiniFunnel metrics={m!} hasMeta={hasMeta} steps={readingSteps(m!)} />
                    </section>
                    <section className="u-panel u-chart-panel" style={blockStyle("chart")}>
                      <PanelTitle
                        title="Receita × investimento"
                        sub="Acompanhe a evolução no período"
                      />
                      <div className="u-chart-legend">
                        <span>
                          <i className="u-green" />
                          Receita confirmada
                        </span>
                        <span>
                          <i className="u-purple" />
                          Investimento Meta
                        </span>
                      </div>
                      <div className="u-chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={data.daily}
                            margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                          >
                            <defs>
                              <linearGradient id="uRevenue" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#37cfa0" stopOpacity={0.2} />
                                <stop offset="100%" stopColor="#37cfa0" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              stroke="var(--u-line)"
                              strokeDasharray="4 4"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="date"
                              tickFormatter={dayLabel}
                              tick={{ fill: "var(--u-muted)", fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              width={53}
                              tickFormatter={(v) => `R$ ${v}`}
                              tick={{ fill: "var(--u-muted)", fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              formatter={(v: any, name: any) => [
                                money(Number(v)),
                                name === "revenue" ? "Receita" : "Investimento",
                              ]}
                              labelFormatter={dayLabel}
                              contentStyle={{
                                borderRadius: 10,
                                border: "1px solid var(--u-line)",
                                background: "var(--u-card)",
                                color: "var(--u-ink)",
                                fontSize: 12,
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="revenue"
                              stroke="#37cfa0"
                              strokeWidth={2.5}
                              fill="url(#uRevenue)"
                              isAnimationActive={false}
                            />
                            {hasMeta && (
                              <Area
                                type="monotone"
                                dataKey="spend"
                                stroke="#a879ff"
                                strokeWidth={2}
                                fill="transparent"
                                isAnimationActive={false}
                              />
                            )}
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="u-chart-footer">
                        <span>
                          Receita líquida de taxas e estornos{" "}
                          <strong>{money(m!.netRevenue)}</strong>
                        </span>
                        <span>
                          Ticket médio <strong>{money(m!.averageTicket)}</strong>
                        </span>
                      </div>
                    </section>
                    <section className="u-panel" style={blockStyle("sales")}>
                      <PanelTitle title="Últimas vendas" sub="Pagamentos confirmados no período" />
                      {data.recentSales.length ? (
                        <div className="u-sales-list">
                          {data.recentSales.map((s, i) => (
                            <div key={i}>
                              <span className="u-sale-icon">
                                <ShoppingBag size={17} />
                              </span>
                              <div>
                                <strong>{s.offer}</strong>
                                <small>
                                  {dayLabel(s.date)} · {s.method.toUpperCase()} ·{" "}
                                  {s.attributed ? "Com atribuição" : "Sem atribuição"}
                                </small>
                              </div>
                              <strong>{money(s.value)}</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <Empty
                          title="Aguardando a primeira venda do período"
                          text="Pagamentos pendentes e eventos de teste não entram na receita."
                        />
                      )}
                    </section>
                  </div>
                </>
              )}
              {tab === "live" && data && <LiveFeed events={data.live ?? []} offers={data.offers} />}
              {tab === "campaigns" && (
                <section className="u-panel u-campaign-panel">
                  <div className="u-table-toolbar">
                    <div className="u-level-tabs">
                      {(["campaign", "adset", "ad"] as const).map((l) => (
                        <button
                          key={l}
                          className={level === l ? "selected" : ""}
                          onClick={() => changeLevel(l)}
                        >
                          {l === "campaign"
                            ? "Campanhas"
                            : l === "adset"
                              ? "Conjuntos"
                              : "Anúncios"}
                          <span>{filterMetricRows(rowsFor(l), "", activeOnly).length}</span>
                        </button>
                      ))}
                    </div>
                    {parentFilter && (
                      <span className="u-parent-filter">
                        {parentFilter.ids.size}{" "}
                        {parentFilter.from === "campaign"
                          ? parentFilter.ids.size === 1
                            ? "campanha selecionada"
                            : "campanhas selecionadas"
                          : parentFilter.ids.size === 1
                            ? "conjunto selecionado"
                            : "conjuntos selecionados"}
                        <button
                          aria-label="Limpar filtro"
                          onClick={() =>
                            setSelections((all) => ({
                              ...all,
                              [parentFilter.from]: new Set<string>(),
                              ...(parentFilter.from === "campaign"
                                ? { adset: new Set<string>() }
                                : {}),
                            }))
                          }
                        >
                          <X size={13} />
                        </button>
                      </span>
                    )}
                    <div className="u-table-actions">
                      <label className={`u-active-filter ${activeOnly ? "selected" : ""}`}>
                        <input
                          type="checkbox"
                          checked={activeOnly}
                          onChange={(e) => {
                            setActiveOnly(e.target.checked);
                            try {
                              localStorage.setItem("utm7:active-only", String(e.target.checked));
                            } catch {}
                          }}
                        />{" "}
                        Somente ativos
                      </label>
                      <label className="u-search">
                        <Search size={15} />
                        <input
                          placeholder="Buscar nome ou ID"
                          aria-label="Buscar campanhas"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </label>
                      <button className="u-button" onClick={() => setColDialog(true)}>
                        <SlidersHorizontal size={15} />
                        Colunas
                      </button>
                      <button className="u-button" onClick={exportCsv}>
                        <Download size={15} />
                        Exportar
                      </button>
                    </div>
                  </div>
                  {(campaignId || adsetId) && (
                    <div className="u-drill-filter">
                      <Filter size={14} />
                      Filtrado por {adsetId ? "conjunto" : "campanha"}: {adsetId || campaignId}
                      <button onClick={resetFilters}>
                        Limpar filtro
                        <X size={13} />
                      </button>
                    </div>
                  )}
                  {selectedRows.length > 0 && (
                    <div className="u-bulk-bar">
                      <strong>{selectedRows.length} selecionados</strong>
                      <button
                        className="u-button"
                        disabled={!canEdit}
                        title={allAccounts ? pickAccountHint : undefined}
                        onClick={() => openBulk("ACTIVE")}
                      >
                        Ativar selecionados
                      </button>
                      <button
                        className="u-button"
                        disabled={!canEdit}
                        title={allAccounts ? pickAccountHint : undefined}
                        onClick={() => openBulk("PAUSED")}
                      >
                        Pausar selecionados
                      </button>
                      <button
                        className="u-button"
                        disabled={!canEdit || level === "campaign"}
                        title={
                          allAccounts
                            ? pickAccountHint
                            :                           level === "campaign"
                            ? "O orçamento diário é editado nos conjuntos (ABO)."
                            : "Definir orçamento diário por conjunto"
                        }
                        onClick={() => openBulk("budget")}
                      >
                        Editar orçamento
                      </button>
                      <button className="u-text-button" onClick={() => setSelected(new Set())}>
                        Limpar seleção
                      </button>
                    </div>
                  )}
                  <div className="u-table-scroll">
                    <table className="u-table u-selectable">
                      <thead>
                        <tr>
                          <th className="u-selection-cell">
                            <input
                              type="checkbox"
                              aria-label="Selecionar até 50 itens visíveis"
                              disabled={!selectable.length}
                              checked={
                                selectable.length > 0 &&
                                selectedRows.length === Math.min(50, selectable.length)
                              }
                              ref={(el) => {
                                if (el)
                                  el.indeterminate =
                                    selectedRows.length > 0 &&
                                    selectedRows.length < Math.min(50, selectable.length);
                              }}
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? new Set(selectable.slice(0, 50).map((r) => r.id))
                                    : new Set(),
                                )
                              }
                            />
                          </th>
                          <th className="u-sticky">
                            <button
                              onClick={() =>
                                setSort({
                                  key: "name",
                                  direction: sort.key === "name" ? -sort.direction : 1,
                                })
                              }
                            >
                              {level === "campaign"
                                ? "Campanha"
                                : level === "adset"
                                  ? "Conjunto de anúncios"
                                  : "Anúncio"}
                              <ChevronsUpDown size={13} />
                            </button>
                          </th>
                          {orderedColumns.map((c) => (
                            <th key={c.key} title={c.help}>
                              <button
                                onClick={() =>
                                  setSort({
                                    key: c.key,
                                    direction: sort.key === c.key ? -sort.direction : -1,
                                  })
                                }
                              >
                                {c.label}
                                <ChevronsUpDown size={12} />
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((r) => (
                          <tr key={r.id}>
                            <td className="u-selection-cell">
                              <input
                                type="checkbox"
                                aria-label={`Selecionar ${r.name}`}
                                disabled={
                                  !/^\d{5,30}$/.test(r.id) ||
                                  (!selected.has(r.id) && selectedRows.length >= 50)
                                }
                                checked={selected.has(r.id)}
                                onChange={(e) =>
                                  setSelected((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(r.id);
                                    else next.delete(r.id);
                                    return next;
                                  })
                                }
                              />
                            </td>
                            <td className="u-sticky">
                              <button
                                className="u-entity-name"
                                onClick={() => drill(r)}
                                disabled={level === "ad" || r.id === "unattributed"}
                              >
                                {r.name}
                                {level !== "ad" && r.id !== "unattributed" && (
                                  <ChevronRight size={13} />
                                )}
                              </button>
                              <small>
                                {r.id === "unattributed" ? "Eventos sem IDs de anúncio" : r.id}
                                {r.account && ` · ${r.account}`}
                              </small>
                            </td>
                            {orderedColumns.map((c) => (
                              <td
                                key={c.key}
                                className={
                                  c.key === "roi" && typeof r.roi === "number"
                                    ? r.roi >= 1
                                      ? "u-positive"
                                      : "u-negative"
                                    : ""
                                }
                              >
                                {c.key === "status" ? (
                                  <span className="u-status-cell">
                                    {/^\d{5,30}$/.test(r.id) &&
                                      hasMeta &&
                                      canEdit && (
                                        <button
                                          role="switch"
                                          aria-checked={r.status === "ACTIVE"}
                                          aria-label={`${r.status === "ACTIVE" ? "Desativar" : "Ativar"} ${r.name}`}
                                          title={r.status === "ACTIVE" ? "Desativar" : "Ativar"}
                                          className={`u-switch ${r.status === "ACTIVE" ? "on" : ""}`}
                                          onClick={() => toggleOne(r)}
                                        >
                                          <i />
                                        </button>
                                      )}
                                    <span
                                      className={`u-status ${r.status === "ACTIVE" ? "active" : ""}`}
                                    >
                                      {statusLabel(r.status)}
                                    </span>
                                  </span>
                                ) : c.key === "budgetMinor" ? (
                                  <button
                                    className="u-budget"
                                    onClick={() => setBudget(r)}
                                    disabled={!hasMeta || !r.budgetMinor || !canEdit}
                                    title={allAccounts ? pickAccountHint : undefined}
                                  >
                                    {r.budgetMinor ? money(r.budgetMinor / 100) : "—"}
                                    {Boolean(r.budgetMinor) && canEdit && <Pencil size={12} />}
                                  </button>
                                ) : c.meta && !hasMeta ? (
                                  "—"
                                ) : (
                                  c.format(r[c.key])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                      {filtered.length > 0 && (
                        <tfoot>
                          <tr>
                            <td className="u-selection-cell" />
                            <td className="u-sticky">
                              {filtered.length}{" "}
                              {level === "ad"
                                ? "anúncios"
                                : level === "adset"
                                  ? "conjuntos"
                                  : "campanhas"}
                            </td>
                            {orderedColumns.map((c) => (
                              <td key={c.key}>
                                {c.key === "status"
                                  ? "Totais exibidos"
                                  : c.key === "frequency"
                                    ? "—"
                                    : c.meta && !hasMeta
                                      ? "—"
                                      : c.format(
                                          filteredTotals[c.key as keyof typeof filteredTotals],
                                        )}
                              </td>
                            ))}
                          </tr>
                        </tfoot>
                      )}
                    </table>
                    {!filtered.length && (
                      <Empty
                        title="Nenhum resultado neste filtro"
                        text="Confira o período, sincronize a Meta ou ajuste o vínculo de campanhas na oferta."
                      />
                    )}
                  </div>
                  <div className="u-table-footnote">
                    Totais das linhas exibidas · Compras e receita: Sheets · Mídia: Meta Ads.{" "}
                    {query.isFetching ? "Atualizando…" : ""}
                  </div>
                </section>
              )}
              {tab === "whatsapp" && (
                <>
                  {(() => {
                    const w = data.whatsapp ?? {
                      sent: 0,
                      delivered: 0,
                      read: 0,
                      failed: 0,
                      replies: 0,
                      recovered: 0,
                      revenue: 0,
                    };
                    const of = (n: number) => (w.sent ? `${pct((n / w.sent) * 100)} das enviadas` : "—");
                    return (
                      <>
                        <div className="u-kpis">
                          <Kpi
                            label="Recuperado"
                            value={money(w.revenue)}
                            note={`${integer(w.recovered)} compras depois da mensagem`}
                            icon={<Wallet size={16} />}
                            accent="green"
                          />
                          <Kpi
                            label="Enviadas"
                            value={integer(w.sent)}
                            note="Aceitas pela Meta"
                            icon={<MessageCircle size={16} />}
                          />
                          <Kpi
                            label="Entregues"
                            value={integer(w.delivered)}
                            note={of(w.delivered)}
                            icon={<ShieldCheck size={16} />}
                          />
                          <Kpi
                            label="Lidas"
                            value={integer(w.read)}
                            note={of(w.read)}
                            icon={<Eye size={16} />}
                          />
                          <Kpi
                            label="Responderam"
                            value={integer(w.replies)}
                            note="Mensagem ou botão"
                            icon={<MousePointer2 size={16} />}
                          />
                          <Kpi
                            label="Conversão"
                            value={w.sent ? pct((w.recovered / w.sent) * 100) : "—"}
                            note={`${integer(w.failed)} não chegaram ao número`}
                            icon={<Target size={16} />}
                          />
                        </div>
                        {w.sent > 0 && (
                          <section className="u-panel">
                            <PanelTitle
                              title="Últimas mensagens"
                              sub="Quem recebeu, até onde foi e o que respondeu"
                            />
                            <div className="u-top-ads">
                              {(w.messages ?? []).map((msg, i) => {
                                const when = new Date(msg.at).toLocaleString("pt-BR", {
                                  timeZone: "America/Sao_Paulo",
                                  day: "2-digit",
                                  month: "2-digit",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                });
                                const label =
                                  msg.bought != null
                                    ? "Comprou"
                                    : msg.reply
                                      ? "Respondeu"
                                      : {
                                          read: "Lida",
                                          delivered: "Entregue",
                                          failed: "Não chegou",
                                          sent: "Enviada",
                                        }[msg.status];
                                return (
                                  <div key={msg.at + i}>
                                    <span className="u-rank">{String(i + 1).padStart(2, "0")}</span>
                                    <div>
                                      <strong>{msg.name}</strong>
                                      <small>
                                        {when} · {label}
                                        {msg.reply ? ` · “${msg.reply}”` : ""}
                                      </small>
                                    </div>
                                    <strong>{msg.bought != null ? money(msg.bought) : label}</strong>
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        )}
                        {!w.sent && (
                          <section className="u-panel">
                            <Empty
                              title="Nenhuma mensagem no período"
                              text="Os envios da recuperação de Pix aparecem aqui assim que saírem."
                            />
                          </section>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
              {tab === "funnel" && (
                <>
                  <div className="u-funnel-grid u-overview-grid">
                    <section className="u-panel" style={blockStyle("journey")}>
                      <PanelTitle
                        title="Jornada de compra"
                        sub="Da primeira visita ao pagamento aprovado"
                      />
                      <MiniFunnel metrics={m!} hasMeta={hasMeta} />
                      <div className="u-funnel-costs">
                        <div>
                          Custo por visita<strong>{hasMeta ? money(m!.costLp) : "—"}</strong>
                        </div>
                        <div>
                          Custo por IC<strong>{hasMeta ? money(m!.costCheckout) : "—"}</strong>
                        </div>
                        <div>
                          Custo por compra iniciada
                          <strong>{hasMeta ? money(m!.costPaymentAttempt) : "—"}</strong>
                        </div>
                        <div>
                          Custo por compra<strong>{hasMeta ? money(m!.cpa) : "—"}</strong>
                        </div>
                      </div>
                    </section>
                    <section className="u-panel" style={blockStyle("vsl")}>
                      <PanelTitle
                        title="Retenção da VSL"
                        sub="Eventos registrados pelo player da landing page"
                      />
                      <div className="u-vsl-steps">
                        {(
                          [
                            ["Play", "vslPlay"],
                            ["25%", "vsl25"],
                            ["50%", "vsl50"],
                            ["75%", "vsl75"],
                            ["Concluído", "vslComplete"],
                          ] as const
                        ).map(([label, k]) => (
                          <div key={k}>
                            <span>{label}</span>
                            <div>
                              <i
                                style={{
                                  width: `${m!.vslPlay ? Math.min(100, (m![k] / m!.vslPlay) * 100) : 0}%`,
                                }}
                              />
                            </div>
                            <strong>{integer(m![k])}</strong>
                            <small>{m!.vslPlay ? pct((m![k] / m!.vslPlay) * 100) : "—"}</small>
                          </div>
                        ))}
                      </div>
                      <p className="u-note">
                        Os marcos são eventos independentes; bloqueios de rastreamento ou sessões
                        diferentes podem causar pequenas diferenças.
                      </p>
                    </section>
                    <section className="u-panel" style={blockStyle("reading")}>
                      <PanelTitle
                        title="Leitura da página"
                        sub="Até onde as visitas rolaram a landing page"
                      />
                      <MiniFunnel metrics={m!} hasMeta={hasMeta} steps={readingSteps(m!)} />
                      <p className="u-note">
                        Percentuais sobre as visitas únicas. Cada marco conta uma vez por navegador
                        e dia; só aparecem dados de LPs que enviam os eventos de leitura.
                      </p>
                    </section>
                    <section className="u-panel" style={blockStyle("quality")}>
                      <PanelTitle
                        title="Qualidade da atribuição"
                        sub="O que os dados conseguem identificar"
                      />
                      <div className="u-quality-grid">
                        <div>
                          <strong>{integer(data.quality.knownVisitorCount)}</strong>
                          <span>Visitas únicas/dia identificadas</span>
                        </div>
                        <div>
                          <strong>{integer(data.quality.unidentifiable)}</strong>
                          <span>PageViews sem ID persistente</span>
                        </div>
                        <div>
                          <strong>{integer(data.quality.unattributedPurchases)}</strong>
                          <span>Compras sem anúncio identificado</span>
                        </div>
                        <div>
                          <strong>{integer(data.quality.excludedDiagnostics)}</strong>
                          <span>Eventos de teste ignorados na fonte</span>
                        </div>
                      </div>
                      <p className="u-note">
                        PageViews brutos: {integer(m!.pageViews)}. Identificadores são do navegador;
                        não representam pessoas únicas entre dispositivos. Testes são excluídos pela
                        identificação técnica do evento.
                      </p>
                    </section>
                  </div>
                </>
              )}
              {tab === "offers" && (
                <>
                  <div className="u-section-top">
                    <span>{data.offers.length} ofertas cadastradas</span>
                    <button
                      className="u-button u-primary"
                      onClick={() =>
                        setOfferEdit({
                          active: true,
                          price: 0,
                          cost_per_sale: 0,
                          tracking_names: [],
                          campaign_ids: [],
                        })
                      }
                    >
                      <Plus size={16} />
                      Nova oferta
                    </button>
                  </div>
                  <div className="u-offers-grid">
                    {data.offers.map((o) => (
                      <article className="u-panel u-offer-card" key={o.id}>
                        <div className="u-offer-top">
                          <span className="u-offer-icon">
                            <FolderHeart size={25} />
                          </span>
                          <span className={`u-status ${o.active ? "active" : ""}`}>
                            {o.active ? "Ativa" : "Arquivada"}
                          </span>
                          <button
                            className="u-icon-button"
                            aria-label={`Editar ${o.name}`}
                            onClick={() => setOfferEdit(o)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            className="u-icon-button u-offer-delete"
                            aria-label={`Apagar ${o.name}`}
                            onClick={() => setOfferDelete(o)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                        <h2>{o.name}</h2>
                        <p className="u-offer-price">
                          {money(Number(o.price))}
                          <small>Preço de referência</small>
                        </p>
                        <dl>
                          <div>
                            <dt>Pixel Meta</dt>
                            <dd>{o.pixel_id || "Não informado"}</dd>
                          </div>
                          <div>
                            <dt>Campanhas vinculadas</dt>
                            <dd>{o.campaign_ids.length || "Por UTMs da LP"}</dd>
                          </div>
                          <div>
                            <dt>Identificação no Sheets</dt>
                            <dd>{o.tracking_names.length} nomes</dd>
                          </div>
                        </dl>
                        <div className="u-offer-links">
                          {o.landing_url && (
                            <a href={o.landing_url} target="_blank" rel="noreferrer">
                              Landing page
                              <ExternalLink size={13} />
                            </a>
                          )}
                          {o.checkout_url && (
                            <a href={o.checkout_url} target="_blank" rel="noreferrer">
                              Checkout
                              <ExternalLink size={13} />
                            </a>
                          )}
                        </div>
                        <button
                          className="u-button u-full"
                          onClick={() => {
                            setOfferId(o.id);
                            resetFilters();
                            setTab("overview");
                          }}
                        >
                          Ver resultados
                          <ArrowUpRight size={15} />
                        </button>
                      </article>
                    ))}
                  </div>
                  <div className="u-notice">
                    <CircleHelp size={18} />
                    <span>
                      O pixel cadastrado identifica a oferta no UTM7. A instalação do pixel e os
                      webhooks de cada nova LP precisam ser configurados na origem.
                    </span>
                  </div>
                </>
              )}
              {tab === "settings" && (
                <>
                  <div className="u-integration-grid">
                    <section className="u-panel">
                      <PanelTitle
                        title="Meta Ads"
                        sub="Marketing API · campanhas, mídia e orçamento"
                        action={
                          <button className="u-button" onClick={() => setConnEdit({})}>
                            <Plus size={15} />
                            Conectar conta
                          </button>
                        }
                      />
                      {data.connections.map((c) => (
                        <div className="u-connection" key={c.id}>
                          <span className="u-meta-symbol">∞</span>
                          <div>
                            <strong>{c.name}</strong>
                            <small>
                              Conta {c.account_id} · {c.currency}
                            </small>
                          </div>
                          <button className="u-button" onClick={() => setConnEdit(c)}>
                            <Pencil size={13} />
                            Editar
                          </button>
                        </div>
                      ))}
                      <p className="u-note">
                        Use um token da Marketing API com acesso à conta. Leitura exige ads_read;
                        editar orçamento exige ads_management. O token fica no servidor e nunca
                        retorna para o navegador.
                      </p>
                    </section>
                    <section className="u-panel">
                      <PanelTitle
                        title="Google Sheets"
                        sub="Fonte central de visitas e pagamentos"
                      />
                      <div className="u-connection">
                        <span className="u-sheet-icon">
                          <BarChart3 size={25} />
                        </span>
                        <div>
                          <strong>Trackeamento Meta Ads</strong>
                          <small>tracking + vendas · conexão n8n existente</small>
                        </div>
                        <span className="u-status active">Conectado</span>
                      </div>
                      <p className="u-note">
                        O UTM7 lê as abas existentes sem alterar os fluxos de captura. Valores
                        financeiros são os registrados pelo webhook de pagamentos.
                      </p>
                      <a
                        className="u-text-button"
                        href="https://docs.google.com/spreadsheets/d/1AlhIIhi8NXxImk5TB_GDLpRNvtpi96SpFN0lv8Cd8ww/edit"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Abrir planilha
                        <ExternalLink size={14} />
                      </a>
                    </section>
                  </div>
                  <section className="u-panel">
                    <PanelTitle
                      title="Parâmetros para os anúncios"
                      sub="Cole o mesmo código em Parâmetros de URL de todos os anúncios"
                    />
                    <div className="u-code">
                      <code>
                        utm_source={"{{site_source_name}}"}
                        &amp;utm_medium={"{{placement}}"}&amp;utm_campaign={"{{campaign.id}}"}
                        &amp;utm_term={"{{adset.id}}"}&amp;utm_content={"{{ad.id}}"}
                      </code>
                      <button
                        aria-label="Copiar UTMs"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              "utm_source={{site_source_name}}&utm_medium={{placement}}&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}",
                            );
                            toast.success("UTMs copiadas.");
                          } catch {
                            toast.error("Selecione e copie o código manualmente.");
                          }
                        }}
                      >
                        <Copy size={17} />
                      </button>
                    </div>
                    <p className="u-note">
                      A Meta substitui os parâmetros pelos IDs. O UTM7 cruza esses IDs com a conta
                      conectada para mostrar os nomes.
                    </p>
                  </section>
                  <section className="u-panel">
                    <PanelTitle
                      title="Histórico de orçamento"
                      sub="Alterações solicitadas pelo painel"
                    />
                    {data.audit.length ? (
                      <div className="u-audit-list">
                        {data.audit.map((a) => (
                          <div key={a.id}>
                            <span>Conjunto {a.adset_id}</span>
                            <strong>
                              {money(a.previous_budget / 100)} → {money(a.new_budget / 100)}
                            </strong>
                            <span
                              className={`u-status ${a.status === "confirmed" ? "active" : ""}`}
                            >
                              {a.status === "confirmed"
                                ? "Confirmado"
                                : a.status === "failed"
                                  ? "Falhou"
                                  : "Não concluído"}
                            </span>
                            <small>
                              {new Date(a.created_at).toLocaleString("pt-BR", {
                                timeZone: "America/Sao_Paulo",
                              })}
                            </small>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="u-note">Nenhum orçamento foi alterado pelo UTM7.</p>
                    )}
                  </section>
                </>
              )}
            </>
          )}
          <footer className="u-footer">
            <span>
              UTM7 <i /> Uma visão clara do próximo passo.
            </span>
            <span>Dados reais. Decisões melhores.</span>
          </footer>
        </div>
      </main>
      <Dialog open={layoutDialog} onOpenChange={setLayoutDialog}>
        <DialogContent data-u-theme={theme} className="u-dialog">
          <DialogTitle>Organizar painel</DialogTitle>
          <DialogDescription>
            Arraste para reordenar, escolha o tamanho e quais blocos aparecem. Fica salvo neste
            navegador. No celular, os blocos ficam um abaixo do outro.
          </DialogDescription>
          {!funnelLayout && <h3 className="u-editor-heading">Cards de métricas</h3>}
          {!funnelLayout && (
            <ol className="u-block-editor u-kpi-editor">
              {kpis.map((k, i) => (
                <li
                  key={k.id}
                  draggable
                  onDragStart={() => setDragKpi(k.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragKpi && dragKpi !== k.id) moveKpi(dragKpi, i);
                  }}
                  onDragEnd={() => setDragKpi(null)}
                  className={`${dragKpi === k.id ? "dragging" : ""} ${k.visible ? "" : "off"}`}
                >
                  <GripVertical size={16} className="u-block-grip" aria-hidden />
                  <span className="u-block-name">
                    <strong>{kpiLabels[k.id]}</strong>
                  </span>
                  <span className="u-block-controls">
                    <button
                      aria-label="Subir"
                      disabled={i === 0}
                      onClick={() => moveKpi(k.id, i - 1)}
                    >
                      <ChevronUp size={15} />
                    </button>
                    <button
                      aria-label="Descer"
                      disabled={i === kpis.length - 1}
                      onClick={() => moveKpi(k.id, i + 1)}
                    >
                      <ChevronDown size={15} />
                    </button>
                    <label className="u-block-toggle">
                      <input
                        type="checkbox"
                        checked={k.visible}
                        onChange={(e) =>
                          setKpis(
                            kpis.map((x) =>
                              x.id === k.id ? { ...x, visible: e.target.checked } : x,
                            ),
                          )
                        }
                      />
                      Exibir
                    </label>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <h3 className="u-editor-heading">Blocos</h3>
          <ol className="u-block-editor">
            {blocks.map((b, i) => (
              <li
                key={b.id}
                draggable
                onDragStart={() => setDragId(b.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragId && dragId !== b.id) moveBlock(dragId, i);
                }}
                onDragEnd={() => setDragId(null)}
                className={`${dragId === b.id ? "dragging" : ""} ${b.visible ? "" : "off"}`}
              >
                <GripVertical size={16} className="u-block-grip" aria-hidden />
                <span className="u-block-name">
                  <strong>{blockLabels[b.id].label}</strong>
                  <small>{blockLabels[b.id].description}</small>
                </span>
                <span className="u-block-controls">
                  <button
                    aria-label="Subir"
                    disabled={i === 0}
                    onClick={() => moveBlock(b.id, i - 1)}
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    aria-label="Descer"
                    disabled={i === blocks.length - 1}
                    onClick={() => moveBlock(b.id, i + 1)}
                  >
                    <ChevronDown size={15} />
                  </button>
                  <select
                    aria-label="Tamanho"
                    value={b.size}
                    onChange={(e) =>
                      setBlocks(
                        blocks.map((x) =>
                          x.id === b.id ? { ...x, size: e.target.value as BlockPref["size"] } : x,
                        ),
                      )
                    }
                  >
                    <option value="half">Metade</option>
                    <option value="full">Largura total</option>
                  </select>
                  <label className="u-block-toggle">
                    <input
                      type="checkbox"
                      checked={b.visible}
                      onChange={(e) =>
                        setBlocks(
                          blocks.map((x) =>
                            x.id === b.id ? { ...x, visible: e.target.checked } : x,
                          ),
                        )
                      }
                    />
                    Exibir
                  </label>
                </span>
              </li>
            ))}
          </ol>
          <button
            className="u-text-button"
            onClick={() => {
              if (funnelLayout) setBlocks(defaultFunnelBlocks);
              else {
                setBlocks(defaultBlocks);
                setKpis(defaultKpis);
              }
            }}
          >
            Restaurar padrão
          </button>
          <button className="u-button u-primary u-full" onClick={() => setLayoutDialog(false)}>
            Concluir organização
          </button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(bulk)}
        onOpenChange={(open) => {
          if (!open && !bulkBusy) setBulk(null);
        }}
      >
        <DialogContent
          data-u-theme={theme}
          className="u-dialog u-dialog-wide"
          onEscapeKeyDown={(e) => {
            if (bulkBusy) e.preventDefault();
          }}
          onPointerDownOutside={(e) => {
            if (bulkBusy) e.preventDefault();
          }}
        >
          <DialogTitle>
            {bulk?.action === "budget"
              ? "Editar orçamento em massa"
              : bulk?.action === "ACTIVE"
                ? "Ativar itens selecionados"
                : "Pausar itens selecionados"}
          </DialogTitle>
          <DialogDescription>
            Confira os itens antes de confirmar. As alterações serão enviadas à conta Meta
            selecionada.
          </DialogDescription>
          {bulk && session && (
            <BulkEditor
              key={bulk.action + bulk.rows.map((r) => r.id).join(",")}
              batch={bulk}
              connectionId={connectionId}
              onBusy={setBulkBusy}
              onSettled={async () => {
                if (bulk.sourceCount > 1) setSelected(new Set());
                await sync();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={colDialog} onOpenChange={setColDialog}>
        <DialogContent data-u-theme={theme} className="u-dialog">
          <DialogTitle>Suas colunas, do seu jeito</DialogTitle>
          <DialogDescription>
            Arraste para mudar a ordem ou use as setas. Marque as colunas que quer ver. O nome
            permanece fixo à esquerda.
          </DialogDescription>
          <ColumnEditor
            value={columnPrefs}
            onApply={(next) => {
              setColumnPrefs(next);
              try {
                localStorage.setItem("utm7:columns:v2", JSON.stringify(next));
              } catch {}
              setColDialog(false);
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(offerEdit)} onOpenChange={(open) => !open && setOfferEdit(null)}>
        <DialogContent data-u-theme={theme} className="u-dialog u-dialog-wide">
          <DialogTitle>{offerEdit?.id ? "Editar oferta" : "Nova oferta"}</DialogTitle>
          <DialogDescription>
            Associe o produto aos nomes recebidos no Sheets e aos IDs das campanhas.
          </DialogDescription>
          {offerEdit && (
            <OfferForm
              offer={offerEdit}
              saving={saving}
              onSave={async (p) => {
                if (await save("save_offer", p)) setOfferEdit(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(offerDelete)}
        onOpenChange={(open) => !open && !saving && setOfferDelete(null)}
      >
        <DialogContent data-u-theme={theme} className="u-dialog">
          <DialogTitle>Apagar {offerDelete?.name}?</DialogTitle>
          <DialogDescription>
            A oferta e os resultados dela saem do UTM7, e não dá para desfazer por aqui. As vendas
            continuam na planilha, e nada muda na página, no checkout nem nos anúncios.
          </DialogDescription>
          <div className="u-delete-actions">
            <button className="u-button" disabled={saving} onClick={() => setOfferDelete(null)}>
              Cancelar
            </button>
            <button
              className="u-button u-delete-confirm"
              disabled={saving}
              onClick={async () => {
                if (!offerDelete) return;
                const { active: _active, ...o } = offerDelete;
                const done = await save(
                  "delete_offer",
                  {
                    ...o,
                    price: Number(o.price),
                    cost_per_sale: Number(o.cost_per_sale),
                    confirmed: true,
                  },
                  "Oferta apagada.",
                );
                if (!done) return;
                if (offerId === offerDelete.id) setOfferId("");
                setOfferDelete(null);
              }}
            >
              <Trash2 size={15} />
              {saving ? "Apagando…" : "Apagar oferta"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(connEdit)} onOpenChange={(open) => !open && setConnEdit(null)}>
        <DialogContent data-u-theme={theme} className="u-dialog">
          <DialogTitle>{connEdit?.id ? "Editar conexão Meta" : "Conectar conta Meta"}</DialogTitle>
          <DialogDescription>
            Dados enviados pela sessão privada do M7. O token não é salvo no navegador.
          </DialogDescription>
          {connEdit && (
            <ConnectionForm
              connection={connEdit}
              saving={saving}
              onSave={async (p) => {
                if (await save("save_connection", p)) setConnEdit(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(budget)} onOpenChange={(open) => !open && !saving && setBudget(null)}>
        <DialogContent data-u-theme={theme} className="u-dialog">
          <DialogTitle>Alterar orçamento diário</DialogTitle>
          <DialogDescription>
            Esta ação altera o orçamento real na Meta. Confira o conjunto e o novo gasto diário
            antes de confirmar.
          </DialogDescription>
          {budget && (
            <BudgetForm
              row={budget}
              saving={saving}
              onSave={async (minor) => {
                const result = await save("prepare_budget", {
                  connection_id: connectionId,
                  adset_id: budget.id,
                  expected_budget_minor: budget.budgetMinor,
                  new_budget_minor: minor,
                  request_id: crypto.randomUUID(),
                  confirmed: true,
                });
                if (result) {
                  setBudget(null);
                  await sync();
                }
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={showHelp} onOpenChange={setShowHelp}>
        <DialogContent data-u-theme={theme} className="u-dialog">
          <DialogTitle>Os números por trás do painel</DialogTitle>
          <DialogDescription>Fontes e critérios para comparar os resultados.</DialogDescription>
          <div className="u-help">
            <p>
              <strong>Compras e receita:</strong> pagamentos aprovados no Sheets, uma vez por
              pagamento. Eventos de teste são excluídos.
            </p>
            <p>
              <strong>IC:</strong> clique no botão da oferta, deduplicado por navegador/sessão e
              dia. Não é confirmação de pagamento.
            </p>
            <p>
              <strong>Compras iniciadas:</strong> tentativa de pagamento recebida do checkout, como
              Pix gerado ou cartão recusado. Cada ID de pagamento conta uma vez, na primeira
              ocorrência. Pagamento aprovado também comprova uma tentativa, mesmo quando a
              notificação anterior não chegou. Carrinho abandonado sozinho não conta.
            </p>
            <p>
              <strong>Visitas únicas:</strong> navegador identificado por oferta e dia. Sem ID
              persistente, a visita aparece apenas em PageViews brutos.
            </p>
            <p>
              <strong>ROAS:</strong> receita bruta ÷ investimento. <strong>ROI:</strong> lucro
              estimado ÷ investimento × 100.
            </p>
            <p>
              <strong>Lucro estimado:</strong> receita menos mídia, taxas, reembolsos e custo por
              venda cadastrado. A mídia já inclui os impostos cobrados pela Meta; outros impostos e
              despesas não informadas ficam de fora.
            </p>
            <p>
              <strong>Datas:</strong> Brasília no Sheets; mídia segue o fuso da conta Meta. Reembolsos
              entram na data da notificação. A atribuição por clique pode diferir da janela da Meta.
            </p>
            <p>
              <strong>Pixel:</strong> cadastro não instala código nem ativa CAPI de novas ofertas
              automaticamente.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BulkEditor({
  batch,
  connectionId,
  onBusy,
  onSettled,
}: {
  batch: {
    action: "budget" | "ACTIVE" | "PAUSED";
    rows: MetricRow[];
    level: Level;
    sourceCount: number;
  };
  connectionId: string;
  onBusy: (busy: boolean) => void;
  onSettled: () => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<BulkResult[]>([]);
  const [phase, setPhase] = useState("");
  const validAmount = /^\d+(?:[.,]\d{1,2})?$/.test(amount);
  const minor = validAmount ? Math.round(Number(amount.replace(",", ".")) * 100) : 0;
  const valid = batch.action !== "budget" || (minor >= 100 && minor <= 1000000);
  const failures = results.filter((r) => !r.ok);
  const unit =
    batch.level === "ad" ? "anúncios" : batch.level === "adset" ? "conjuntos" : "campanhas";
  const execute = async (retry = false) => {
    if (!valid || busy) return;
    const items = retry
      ? batch.rows.filter((r) => failures.some((f) => f.id === r.id))
      : batch.rows;
    setBusy(true);
    onBusy(true);
    setPhase("Enviando alterações…");
    const previous = retry ? results.filter((r) => r.ok) : [];
    try {
      await runBulkOperations(
        items,
        (r) =>
          utm7Api(
            batch.action === "budget"
              ? {
                  action: "prepare_budget",
                  connection_id: connectionId,
                  adset_id: r.id,
                  expected_budget_minor: r.budgetMinor,
                  new_budget_minor: minor,
                  confirmed: true,
                  request_id: crypto.randomUUID(),
                }
              : {
                  action: "prepare_status",
                  connection_id: connectionId,
                  entity_id: r.id,
                  level: batch.level,
                  expected_status: r.status,
                  desired_status: batch.action,
                  confirmed: true,
                  request_id: crypto.randomUUID(),
                },
          ),
        (progress) => setResults([...previous, ...progress]),
      );
      setPhase("Atualizando os dados da Meta…");
      await onSettled();
      setPhase("Processamento concluído");
    } catch (e) {
      setPhase((e as Error).message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };
  return (
    <div className="u-bulk-editor">
      <p className="u-note">
        {batch.rows.length} {unit} afetados
        {batch.action === "budget" && batch.sourceCount !== batch.rows.length
          ? ` pelos ${batch.sourceCount} anúncios selecionados`
          : ""}
        .{" "}
        {batch.action === "budget"
          ? "O valor será aplicado a cada conjunto; outros anúncios desses conjuntos compartilham o orçamento."
          : batch.action === "ACTIVE"
            ? batch.level === "ad"
              ? "A ativação não altera o orçamento dos itens."
              : "Ativar campanhas ou conjuntos pode liberar a veiculação dos anúncios dependentes já ativos. O orçamento permanece igual."
            : batch.level === "ad"
              ? "A pausa será aplicada somente aos anúncios listados."
              : "Pausar campanhas ou conjuntos também interrompe a veiculação dos anúncios dependentes."}
      </p>
      {batch.action === "budget" && (
        <label className="u-bulk-amount">
          Novo orçamento diário por conjunto (R$)
          <input
            inputMode="decimal"
            value={amount}
            disabled={busy || results.length > 0}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Ex.: 20,00"
          />
          <small>
            Total diário selecionado:{" "}
            <strong>{valid ? money((minor / 100) * batch.rows.length) : "—"}</strong>
          </small>
        </label>
      )}
      <ul className="u-bulk-items">
        {batch.rows.map((r) => {
          const result = results.find((x) => x.id === r.id);
          return (
            <li key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <small>
                  {r.id}
                  {batch.action === "budget"
                    ? ` · ${money((r.budgetMinor || 0) / 100)} → ${valid ? money(minor / 100) : "—"} /dia`
                    : ` · ${statusLabel(r.status)} → ${batch.action === "ACTIVE" ? "Ativar" : "Pausar"}`}
                </small>
                {result?.error && <p>{result.error}</p>}
              </div>
              <span className={result?.ok ? "u-positive" : result ? "u-negative" : "u-muted"}>
                {result ? (result.ok ? "Confirmado" : "Não confirmado") : "Aguardando"}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="u-note" aria-live="polite">
        {phase || "Nenhuma alteração foi enviada."}
        {results.length > 0 &&
          ` · ${results.filter((r) => r.ok).length} confirmados · ${failures.length} não confirmados`}
      </p>
      {!results.length && (
        <button
          className="u-button u-primary u-full"
          disabled={!valid || busy}
          onClick={() => void execute()}
        >
          {busy
            ? "Enviando…"
            : `Confirmar ${batch.action === "budget" ? "orçamento" : batch.action === "ACTIVE" ? "ativação" : "pausa"} de ${batch.rows.length} ${unit}`}
        </button>
      )}
      {!busy && failures.length > 0 && (
        <button className="u-button u-full" onClick={() => void execute(true)}>
          Confirmar nova tentativa dos {failures.length} não confirmados
        </button>
      )}
    </div>
  );
}

function ColumnEditor({
  value,
  onApply,
}: {
  value: ColumnPreferences;
  onApply: (next: ColumnPreferences) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    order: [...value.order],
    visible: [...value.visible],
  }));
  const [dragged, setDragged] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const move = (key: string, target: string) => {
    setDraft((prev) => ({ ...prev, order: moveColumn(prev.order, key, target) }));
    setAnnouncement(`${columns.find((c) => c.key === key)?.label} movida.`);
  };
  return (
    <>
      <div className="u-column-summary">
        <span>{draft.visible.length} colunas selecionadas</span>
        <button
          className="u-text-button"
          onClick={() =>
            setDraft(
              columnPreferences(
                null,
                columns.map((c) => c.key),
                defaultCols,
              ),
            )
          }
        >
          Restaurar padrão
        </button>
      </div>
      <ol className="u-column-list" aria-label="Ordem das colunas">
        {draft.order.map((key, index) => {
          const column = columns.find((c) => c.key === key)!;
          return (
            <li
              key={key}
              data-column={key}
              className={dragged === key ? "u-dragging" : ""}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDrop={(e) => {
                e.preventDefault();
                move(e.dataTransfer.getData("text/utm7-column"), key);
                setDragged("");
              }}
            >
              <button
                className="u-drag-handle"
                draggable
                aria-label={`Arrastar ${column.label}`}
                title="Arraste para reordenar"
                onDragStart={(e) => {
                  setDragged(key);
                  e.dataTransfer.setData("text/utm7-column", key);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDragged("")}
              >
                <GripVertical size={17} />
              </button>
              <label>
                <input
                  type="checkbox"
                  checked={draft.visible.includes(key)}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      visible: e.target.checked
                        ? [...prev.visible, key]
                        : prev.visible.filter((k) => k !== key),
                    }))
                  }
                />
                <span>
                  {column.label}
                  {key === "budgetMinor" && <small>Somente em conjuntos</small>}
                </span>
              </label>
              <div className="u-column-arrows">
                <button
                  aria-label={`Mover ${column.label} para cima`}
                  disabled={index === 0}
                  onClick={() => move(key, draft.order[index - 1])}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  aria-label={`Mover ${column.label} para baixo`}
                  disabled={index === draft.order.length - 1}
                  onClick={() => move(key, draft.order[index + 1])}
                >
                  <ArrowDown size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
      <button className="u-button u-primary u-full" onClick={() => onApply(draft)}>
        Aplicar colunas
      </button>
    </>
  );
}

function statusLabel(status?: string) {
  return (
    (
      {
        ACTIVE: "Ativo",
        PAUSED: "Pausado",
        CAMPAIGN_PAUSED: "Campanha pausada",
        ADSET_PAUSED: "Conjunto pausado",
        PENDING_REVIEW: "Em análise",
        DISAPPROVED: "Reprovado",
        WITH_ISSUES: "Com problemas",
        ARCHIVED: "Arquivado",
        DELETED: "Excluído",
        IN_PROCESS: "Processando",
      } as Record<string, string>
    )[status || ""] || "Sem status"
  );
}
function Kpi({
  label,
  value,
  note,
  icon,
  accent = "neutral",
  action,
}: {
  label: string;
  value: string;
  note: string;
  icon: React.ReactNode;
  accent?: string;
  action?: React.ReactNode;
}) {
  return (
    <article className={`u-kpi u-kpi-${accent}`}>
      <div>
        <span>
          {label}
          {action}
        </span>
        <i>{icon}</i>
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}
function PanelTitle({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="u-panel-title">
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="u-empty">
      <BarChart3 size={24} />
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}
function readingSteps(m: Metrics) {
  return (
    [
      ["Visitas", "visitors"],
      ["25%", "read25"],
      ["50%", "read50"],
      ["Viu os planos", "readPlans"],
      ["75%", "read75"],
      ["Fim da página", "read100"],
    ] as const
  ).map(([label, k]) => ({
    label,
    value: Number(m[k] ?? 0),
    note:
      k === "readPlans"
        ? `${integer(m.checkouts)} IC · ${m.readPlans ? pct((m.checkouts / m.readPlans) * 100) : "—"}`
        : undefined,
  }));
}

function MiniFunnel({
  metrics: m,
  hasMeta,
  steps,
}: {
  metrics: Metrics;
  hasMeta: boolean;
  steps?: { label: string; value: number; note?: string }[];
}) {
  const gradientId = useId().replace(/:/g, "");
  const rows = steps
    ? steps
    : hasMeta
      ? [
          { label: "Cliques no link", value: m.clicks },
          { label: "Vis. página (Meta)", value: m.metaLpViews },
          { label: "IC", value: m.checkouts },
          { label: "Compras iniciadas", value: m.paymentAttempts },
          { label: "Compras aprovadas", value: m.purchases },
        ]
      : [
          { label: "Visitas únicas/dia", value: m.visitors },
          { label: "IC", value: m.checkouts },
          { label: "Compras iniciadas", value: m.paymentAttempts },
          { label: "Compras aprovadas", value: m.purchases },
        ];
  const graph = funnelGeometry(rows.map((r) => r.value));
  return (
    <figure className="u-graphic-funnel">
      <div
        className="u-horizontal-scroll"
        tabIndex={0}
        role="region"
        aria-label="Funil de conversão horizontal"
      >
        <div
          className="u-horizontal-funnel"
          style={{ "--u-stages": rows.length } as React.CSSProperties}
        >
          <div className="u-flow-plot">
            <svg
              viewBox={`0 0 ${graph.width} 240`}
              preserveAspectRatio="none"
              role="img"
              aria-label={rows
                .map((r, i) => `${r.label}: ${integer(r.value)}, ${pct(graph.percentages[i])}`)
                .join("; ")}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#185ee8" />
                  <stop offset=".35" stopColor="#6550dd" />
                  <stop offset=".7" stopColor="#8f3dd5" />
                  <stop offset=".82" stopColor="#167b70" />
                  <stop offset="1" stopColor="#167b70" />
                </linearGradient>
              </defs>
              <path d={graph.path} fill={`url(#${gradientId})`} />
            </svg>
            <div className="u-flow-rates" aria-hidden="true">
              {rows.map((r, i) => (
                <div key={r.label}>
                  <span className={graph.heights[i] < 20 ? "u-flow-small" : ""}>
                    {pct(graph.percentages[i])}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <ol className="u-flow-labels">
            {rows.map((r, i) => (
              <li key={r.label}>
                <strong>{integer(r.value)}</strong>
                <span>{r.label}</span>
                {"note" in r && r.note && <em className="u-flow-note">{r.note}</em>}
                <small className="sr-only">{pct(graph.percentages[i])} da primeira etapa</small>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {!steps && (
        <figcaption>
          Percentuais sobre {hasMeta ? "os cliques" : "as visitas"}.{" "}
          {hasMeta
            ? "Cliques e visitas: Meta Ads · IC e pagamentos: rastreamento no Sheets."
            : "Visitas, IC e pagamentos registrados no Sheets."}
        </figcaption>
      )}
    </figure>
  );
}

function OfferForm({
  offer,
  saving,
  onSave,
}: {
  offer: Partial<UtmOffer>;
  saving: boolean;
  onSave: (p: Record<string, unknown>) => void;
}) {
  return (
    <form
      className="u-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const list = (key: string) =>
          String(f.get(key) || "")
            .split(/[\n,]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        onSave({
          id: offer.id || "",
          name: f.get("name"),
          product_id: f.get("product_id"),
          pixel_id: f.get("pixel_id"),
          price: Number(f.get("price")),
          cost_per_sale: Number(f.get("cost_per_sale")),
          landing_url: f.get("landing_url"),
          checkout_url: f.get("checkout_url"),
          tracking_names: list("tracking_names"),
          campaign_ids: list("campaign_ids"),
          active: f.get("active") === "on",
        });
      }}
    >
      <label>
        Nome da oferta
        <input name="name" required maxLength={200} defaultValue={offer.name} />
      </label>
      <div className="u-form-row">
        <label>
          Preço de referência (R$)
          <input
            name="price"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={offer.price ?? 0}
          />
        </label>
        <label>
          Custo por venda (R$)
          <input
            name="cost_per_sale"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={offer.cost_per_sale ?? 0}
          />
        </label>
      </div>
      <div className="u-form-row">
        <label>
          ID do produto
          <input name="product_id" defaultValue={offer.product_id} />
        </label>
        <label>
          ID do pixel Meta
          <input
            name="pixel_id"
            inputMode="numeric"
            pattern="[0-9]*"
            defaultValue={offer.pixel_id}
          />
        </label>
      </div>
      <label>
        Landing page
        <input
          name="landing_url"
          type="url"
          pattern="https://.*"
          defaultValue={offer.landing_url}
        />
      </label>
      <label>
        Checkout
        <input
          name="checkout_url"
          type="url"
          pattern="https://.*"
          defaultValue={offer.checkout_url}
        />
      </label>
      <label>
        Nomes exatos recebidos no Sheets
        <textarea
          name="tracking_names"
          defaultValue={offer.tracking_names?.join("\n")}
          placeholder="Um nome por linha. Inclua o nome do produto nas vendas."
        />
      </label>
      <label>
        IDs das campanhas
        <textarea
          name="campaign_ids"
          defaultValue={offer.campaign_ids?.join("\n")}
          placeholder="Um ID por linha. Também identificamos campanhas pelas UTMs da LP."
        />
      </label>
      <label className="u-check-label">
        <input name="active" type="checkbox" defaultChecked={offer.active ?? true} />
        Oferta ativa
      </label>
      <button className="u-button u-primary" disabled={saving}>
        {saving ? "Salvando…" : "Salvar oferta"}
      </button>
    </form>
  );
}
function ConnectionForm({
  connection: c,
  saving,
  onSave,
}: {
  connection: Partial<UtmConnection>;
  saving: boolean;
  onSave: (p: Record<string, unknown>) => void;
}) {
  return (
    <form
      className="u-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSave({
          id: c.id || "",
          name: f.get("name"),
          account_id: String(f.get("account_id")).replace(/^act_/, ""),
          access_token: String(f.get("access_token") || "").trim(),
        });
      }}
    >
      <label>
        Nome da conexão
        <input name="name" defaultValue={c.name} required maxLength={150} />
      </label>
      <label>
        ID da conta de anúncios
        <input
          name="account_id"
          defaultValue={c.account_id}
          required
          placeholder="123456789 ou act_123456789"
          pattern="(act_)?[0-9]{5,30}"
        />
      </label>
      <label>
        Token da Marketing API
        <input
          type="password"
          name="access_token"
          autoComplete="new-password"
          required={!c.id}
          placeholder={c.id ? "Deixe vazio para manter o atual" : "Token com acesso à conta Meta"}
        />
      </label>
      <p className="u-note">
        Conta em BRL. O token de CAPI do pixel pode não ter permissão para consultar anúncios.
      </p>
      <button className="u-button u-primary" disabled={saving}>
        {saving ? "Salvando…" : "Salvar conexão"}
      </button>
    </form>
  );
}
function BudgetForm({
  row,
  saving,
  onSave,
}: {
  row: MetricRow;
  saving: boolean;
  onSave: (minor: number) => void;
}) {
  const [value, setValue] = useState(String(Number(row.budgetMinor) / 100));
  const minor = Math.round(Number(value) * 100);
  return (
    <form
      className="u-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (Number.isInteger(minor) && minor >= 100) onSave(minor);
      }}
    >
      <div className="u-budget-summary">
        <strong>{row.name}</strong>
        <small>ID {row.id}</small>
        <span>Atual: {money(Number(row.budgetMinor) / 100)}/dia</span>
      </div>
      <label>
        Novo orçamento por dia (R$)
        <input
          type="number"
          min="1"
          max="10000"
          step="0.01"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <p className="u-note">
        Novo limite do conjunto: <strong>{money(Number(value))}/dia</strong>. A API confere o valor
        atual antes de aplicar. O status da campanha não será alterado.
      </p>
      <button className="u-button u-primary" disabled={saving || minor === row.budgetMinor}>
        {saving ? "Confirmando na Meta…" : "Confirmar alteração na Meta"}
      </button>
    </form>
  );
}

const LIVE_EVENTS = {
  page_view: { label: "Page view", cls: "pv" },
  initiate_checkout: { label: "Checkout (IC)", cls: "ic" },
  upsell_checkout: { label: "Checkout upsell", cls: "up" },
  pix_gerado: { label: "Pix gerado", cls: "pix" },
  purchase: { label: "Venda", cls: "sale" },
  whatsapp_click: { label: "Clique WhatsApp", cls: "wa" },
} as const;
type LiveEvent = NonNullable<DashboardData["live"]>[number];
// Projeto do Clarity da página de vendas: cada sessão é identificada com o código de lead.
const CLARITY_PROJECT = "zo3xpji1sk";
// Cor fixa por lead: o mesmo código sempre gera o mesmo tom (ângulo áureo espalha bem os tons).
const leadHue = (lead: string) => {
  let h = 0;
  for (const c of lead) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Math.round((h * 137.508) % 360);
};
const leadStyle = (lead: string) =>
  ({ "--lead-hue": leadHue(lead) }) as React.CSSProperties;
const clarityLink = (lead: string) =>
  `https://clarity.microsoft.com/projects/view/${CLARITY_PROJECT}/impressions?date=Last%2030%20days&CustomUserId=is%3B${encodeURIComponent(lead)}`;

// Colunas do Ao vivo: largura (px) ajustável no cabeçalho e quais aparecem, salvas no navegador.
const LIVE_COLS = [
  { key: "offer", label: "Oferta", width: 140 },
  { key: "when", label: "Quando", width: 118 },
  { key: "event", label: "Evento", width: 190 },
  { key: "lead", label: "Lead", width: 110, help: "Primeiro nome de quem gerou Pix ou comprou; antes disso, um código" },
  { key: "time", label: "Tempo", width: 56, help: "Tempo com a página visível na tela (não conta app em segundo plano)" },
  { key: "scroll", label: "Rolou", width: 62, help: "Até onde rolou a página" },
  { key: "campaign", label: "Campanha", width: 200 },
  { key: "adset", label: "Conjunto", width: 230 },
  { key: "ad", label: "Criativo", width: 190 },
  { key: "placement", label: "Posic.", width: 78, help: "Posicionamento" },
  { key: "recording", label: "Gravação", width: 36 },
];
const LIVE_COL_MIN = 36;
const LIVE_COLS_KEY = "utm7:live-cols:v4";
type LiveCols = { widths: Record<string, number>; hidden: string[] };
const LIVE_COLS_DEFAULT: LiveCols = {
  widths: Object.fromEntries(LIVE_COLS.map((c) => [c.key, c.width])),
  hidden: [],
};
function loadLiveCols(): LiveCols {
  const read = (key: string) => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  };
  const saved = read(LIVE_COLS_KEY);
  // Versões antigas guardavam só uma lista de larguras (v1 sem Oferta; v1 e v2 com Evento estreito; Lead sem nome).
  const v1 = read("utm7:live-cols:v1");
  const old = [
    read("utm7:live-cols:v3"),
    read("utm7:live-cols:v2"),
    Array.isArray(v1) ? [LIVE_COLS[0].width, ...v1] : null,
  ].find((w) => Array.isArray(w) && w.length === LIVE_COLS.length);
  const widths = Object.fromEntries(
    LIVE_COLS.map((c, i) => {
      const w = Number(saved?.widths?.[c.key] ?? old?.[i]);
      if (!(w >= LIVE_COL_MIN)) return [c.key, c.width];
      return [c.key, !saved && (c.key === "event" || c.key === "lead") ? Math.max(w, c.width) : w];
    }),
  );
  const hidden = LIVE_COLS.map((c) => c.key).filter(
    (k) => Array.isArray(saved?.hidden) && saved.hidden.includes(k),
  );
  return { widths, hidden: hidden.length < LIVE_COLS.length ? hidden : [] };
}

// Uma cor por oferta, na ordem do cadastro. Sem laranja/amarelo, azul ou verde: são as cores de Pix, checkout e venda.
const OFFER_COLORS = ["#a78bfa", "#f472b6", "#22d3ee", "#f87171", "#cbd5e1", "#d946ef", "#c08a76"];

function LiveFeed({ events, offers }: { events: LiveEvent[]; offers: { id: string }[] }) {
  const offerStyle = (id?: string) => {
    const i = offers.findIndex((o) => o.id === id);
    return i < 0
      ? undefined
      : ({ "--offer-color": OFFER_COLORS[i % OFFER_COLORS.length] } as React.CSSProperties);
  };
  const [cols, setCols] = useState<LiveCols>(loadLiveCols);
  const saveCols = (next: LiveCols) => {
    setCols(next);
    try {
      localStorage.setItem(LIVE_COLS_KEY, JSON.stringify(next));
    } catch {}
  };
  const visible = LIVE_COLS.filter((c) => !cols.hidden.includes(c.key));
  const shows = (key: string) => !cols.hidden.includes(key);
  const toggleCol = (key: string) =>
    saveCols({
      ...cols,
      hidden: cols.hidden.includes(key) ? cols.hidden.filter((k) => k !== key) : [...cols.hidden, key],
    });
  const [colsOpen, setColsOpen] = useState(false);
  const colsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!colsOpen) return;
    const outside = (e: PointerEvent) => {
      if (!colsRef.current?.contains(e.target as Node)) setColsOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColsOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [colsOpen]);
  const startResize = (key: string, ev: React.PointerEvent) => {
    ev.preventDefault();
    const x0 = ev.clientX,
      w0 = cols.widths[key];
    let last = cols;
    const move = (e: PointerEvent) => {
      const width = Math.max(LIVE_COL_MIN, Math.round(w0 + e.clientX - x0));
      last = { ...cols, widths: { ...cols.widths, [key]: width } };
      setCols(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      saveCols(last);
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const [types, setTypes] = useState<string[]>(Object.keys(LIVE_EVENTS));
  const [lead, setLead] = useState("");
  // Uma linha por pessoa; ao filtrar um lead, mostra a jornada inteira, com as repetições.
  const people = livePerPerson(events);
  const shown = (lead ? events.filter((e) => e.lead === lead).map((e) => ({ ...e, times: 1 })) : people).filter((e) =>
    types.includes(liveKind(e)),
  );
  const counts = (k: string) => people.filter((e) => liveKind(e) === k && (!lead || e.lead === lead)).length;
  const leadName = lead && events.find((e) => e.lead === lead && e.name)?.name;
  const when = (t: string) => {
    const m = t.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}:${m[6] ?? "00"}` : t;
  };
  const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const shortPlacement = (p: string) =>
    p
      .replace(/Instagram/gi, "IG")
      .replace(/Facebook/gi, "FB")
      .replace(/Mobile_?/gi, "")
      .replace(/_/g, " ")
      .trim();
  return (
    <section className="u-panel u-live-panel">
      <div className="u-live-toolbar">
        {Object.entries(LIVE_EVENTS).map(([k, v]) => (
          <button
            key={k}
            className={`u-live-chip ${v.cls} ${types.includes(k) ? "on" : ""}`}
            onClick={() =>
              setTypes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]))
            }
          >
            {v.label} <strong>{counts(k)}</strong>
          </button>
        ))}
        {lead && (
          <button className="u-live-chip lead on" onClick={() => setLead("")}>
            Lead {leadName ? `${leadName} · ${lead}` : lead} <X size={13} />
          </button>
        )}
        <div className="u-live-cols" ref={colsRef}>
          <button className="u-button" aria-expanded={colsOpen} onClick={() => setColsOpen(!colsOpen)}>
            <SlidersHorizontal size={15} />
            Colunas
            {cols.hidden.length > 0 && ` (${visible.length} de ${LIVE_COLS.length})`}
          </button>
          {colsOpen && (
            <div className="u-live-cols-menu" role="group" aria-label="Colunas do Ao vivo">
              {LIVE_COLS.map((c) => {
                const on = !cols.hidden.includes(c.key);
                return (
                  <label key={c.key}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={on && visible.length === 1}
                      onChange={() => toggleCol(c.key)}
                    />
                    {c.key === "placement" ? "Posicionamento" : c.label}
                  </label>
                );
              })}
              <button className="u-text-button" onClick={() => saveCols(LIVE_COLS_DEFAULT)}>
                Voltar ao padrão
              </button>
            </div>
          )}
        </div>
      </div>
      {shown.length ? (
        <div className="u-table-wrap">
          <table className="u-live-table" style={{ width: visible.reduce((a, c) => a + cols.widths[c.key], 0) }}>
            <colgroup>
              {visible.map((c) => (
                <col key={c.key} style={{ width: cols.widths[c.key] }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {visible.map((c) => (
                  <th key={c.key} title={c.help} aria-label={c.label}>
                    {c.key !== "recording" && c.label}
                    <span
                      className="u-live-grip"
                      role="separator"
                      aria-orientation="vertical"
                      title="Arraste para ajustar a largura · duplo clique volta ao padrão"
                      onPointerDown={(e) => startResize(c.key, e)}
                      onDoubleClick={() => saveCols({ ...cols, widths: LIVE_COLS_DEFAULT.widths })}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((e, i) => (
                <tr key={i} className="u-live-row" style={offerStyle(e.offer_id)}>
                  {shows("offer") && (
                    <td className="u-live-offer-name" title={e.offer}>{e.offer || "—"}</td>
                  )}
                  {shows("when") && (
                    <td className="u-live-when">{when(e.timestamp)}</td>
                  )}
                  {shows("event") && (
                    <td>
                      <span
                        className={`u-live-tag ${LIVE_EVENTS[liveKind(e)]?.cls ?? ""} ${e.checkout?.includes("App") ? "app" : ""}`}
                        title={
                          isUpsell(e)
                            ? `Upsell: já é cliente e veio da oferta do WhatsApp${e.checkout ? ` · checkout ${e.checkout}` : ""}`
                            : e.checkout
                              ? `Entrou no checkout: ${e.checkout}`
                              : undefined
                        }
                      >
                        {e.checkout
                          ? `${liveKind(e) === "upsell_checkout" ? "Checkout upsell" : "Checkout"} · ${e.checkout}`
                          : (LIVE_EVENTS[liveKind(e)]?.label ?? e.event)}
                        {isUpsell(e) && (e.event === "pix_gerado" || e.event === "purchase") ? " upsell" : ""}
                        {e.value ? ` · ${money(e.value)}` : ""}
                      </span>
                      {e.times > 1 && (
                        <span className="u-live-times" title={`Esta pessoa entrou ${e.times} vezes; conta como 1. Clique no lead para ver todas.`}>
                          {e.times}×
                        </span>
                      )}
                    </td>
                  )}
                  {shows("lead") && (
                    <td>
                      {e.lead ? (
                        <button
                          className={`u-live-lead ${e.name ? "named" : ""}`}
                          style={leadStyle(e.lead)}
                          title={`${e.name ? `Lead ${e.lead} · ` : ""}Ver só a jornada deste lead`}
                          onClick={() => setLead(lead === e.lead ? "" : e.lead)}
                        >
                          {e.name || e.lead}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  {shows("time") && (
                    <td className="u-live-num" title={e.stay ? "Tempo com a página na tela" : e.event === "page_view" ? "Ainda na página ou saída não registrada" : undefined}>
                      {e.stay ? duration(e.stay.seconds) : e.event === "page_view" ? "—" : ""}
                    </td>
                  )}
                  {shows("scroll") && (
                    <td className="u-live-num">
                      {e.stay ? (
                        e.stay.offer ? (
                          <span className="u-live-offer" title={`Chegou na oferta · rolou ${e.stay.scroll}%`}>oferta</span>
                        ) : (
                          `${e.stay.scroll}%`
                        )
                      ) : e.event === "page_view" ? "—" : ""}
                    </td>
                  )}
                  {shows("campaign") && (
                    <td title={e.campaign}>{e.campaign || "—"}</td>
                  )}
                  {shows("adset") && (
                    <td title={e.adset}>{e.adset || "—"}</td>
                  )}
                  {shows("ad") && (
                    <td title={e.ad}>{e.ad || "—"}</td>
                  )}
                  {shows("placement") && (
                    <td title={e.placement ? e.placement.replace(/_/g, " ") : undefined}>
                      {e.placement ? shortPlacement(e.placement) : "—"}
                    </td>
                  )}
                  {shows("recording") && (
                    <td>
                      {e.lead ? (
                        <a
                          className="u-live-rec"
                          href={clarityLink(e.lead)}
                          target="_blank"
                          rel="noreferrer"
                          title="Abrir a gravação desta pessoa no Clarity"
                        >
                          <Video size={15} aria-label="Ver gravação" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          title="Nenhum evento no período"
          text="Testes, bots e acessos sem anúncio ficam de fora, como no resto da UTM7."
        />
      )}
    </section>
  );
}
