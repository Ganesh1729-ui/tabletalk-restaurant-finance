export type Cell = string | number | boolean | null;
export type ColumnType =
  "text" | "number" | "money" | "date" | "percent" | "fraction" | "boolean";
export type RawRow = { row: number; values: Record<string, Cell> };
export type Ref = { sheet: string; row: number };
export type Outlet = {
  code: string;
  name: string;
  swiggy: string;
  zomato: string;
  upi: string;
  card: string;
};
export type Sale = {
  ref: Ref;
  date: string;
  outlet: string;
  channel: string;
  orders: number;
  gross: number;
  discount: number;
  loyalty: number;
  net: number;
  gst: number;
  billed: number;
  cash: number;
  upi: number;
  card: number;
};
export type Payout = {
  ref: Ref;
  id: string;
  aggregator: string;
  outlet: string;
  from: string;
  to: string;
  date: string;
  net: number;
  commission: number;
  gst: number;
  penalties: number;
  ads: number;
  tds: number;
  expected: number;
  received: number;
  receivedBlank: boolean;
  utr: string;
  status: string;
};
export type Invoice = {
  ref: Ref;
  id: string;
  date: string;
  vendor: string;
  name: string;
  location: string;
  category: string;
  total: number;
  paid: number;
  balance: number;
  due: string;
};
export type Bank = {
  ref: Ref;
  date: string;
  narration: string;
  utr: string;
  debit: number;
  credit: number;
  balance: number;
};
export type Issue = {
  code: string;
  title: string;
  detail: string;
  severity: "info" | "warning";
  count: number;
  refs: Ref[];
};
export type Data = {
  generic?: boolean;
  columnTypes?: Record<string, Record<string, ColumnType>>;
  filename: string;
  hash: string;
  loadedAt: string;
  asOf: string;
  outlets: Outlet[];
  sales: Sale[];
  payouts: Payout[];
  invoices: Invoice[];
  vendors: Map<string, string>;
  bank: Bank[];
  sheets: Record<string, RawRow[]>;
  issues: Issue[];
  checks: {
    label: string;
    passed: boolean;
    expected: number;
    actual: number;
  }[];
};
export type Intent =
  | "chat"
  | "overview"
  | "analysis"
  | "aggregator"
  | "vendors"
  | "sales"
  | "cash"
  | "variance"
  | "purchases"
  | "catering"
  | "quality"
  | "help";
export type Plan = {
  analysis?: import("./query-schema.ts").AnalysisPlan;
  intent: Intent;
  month: string;
  aggregator: "Zomato" | "Swiggy";
  outlet?: string;
  channel?: "Dine-in" | "Takeaway" | "Catering" | "Swiggy" | "Zomato";
  vendorId?: string;
  overdue: boolean;
  cashImpact: boolean;
  compare: boolean;
  allTime: boolean;
  reserve?: number;
  unsupported?: string;
};
export type Column = {
  key: string;
  label: string;
  type?: "money" | "number" | "percent" | "text";
};
export type SourceGroup = {
  sheet: string;
  count: number;
  ranges: string;
  description: string;
};
export type ChatTurn = { question: string; summary: string; kind: Intent };
export type Answer = {
  ai?: { provider: string; model: string };
  commentary?: string;
  sourceHash?: string;
  sourceFilename?: string;
  sections?: {
    title: string;
    columns: Column[];
    rows: Record<string, string | number>[];
    notes: string[];
  }[];
  receipt?: string;
  id: string;
  question: string;
  title: string;
  summary: string;
  period: string;
  kind: Intent;
  metrics: {
    label: string;
    value: number;
    type: "money" | "number" | "percent";
    detail?: string;
  }[];
  columns: Column[];
  rows: Record<string, string | number>[];
  notes: string[];
  sources: SourceGroup[];
  refs: Ref[];
  followUps: string[];
  plan: Plan;
  createdAt: string;
  chart?: { label: string; value: number; previous?: number }[];
};
