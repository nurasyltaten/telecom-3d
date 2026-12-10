export type Subscriber = {
  id: number; full_name: string; phone_number: string; tariff_id: number;
  tariff_name: string; monthly_fee: number; reg_date: string; address: string; balance: number;
};
export type Tariff = { id: number; name: string; monthly_fee: number; description: string; subscribers_count?: number };
export type Payment = { id: number; subscriber_id: number; pay_date: string; amount: number; method: string; full_name: string; phone_number: string; balance?: number };
export type Call = { id: number; subscriber_id: number; call_date: string; duration_sec: number; destination: string; cost: number; full_name: string; phone_number: string };
export type PageData<T> = { items: T[]; total: number; page: number; page_size: number };
export type DashboardData = {
  kpis: { subscribers: number; active_subscribers: number; total_balance: number; payments_total: number; calls_total: number; low_balance: number };
  monthly_payments: { month: string; total: number }[];
  tariff_mix: { name: string; value: number }[];
  recent_payments: Payment[]; recent_calls: Call[];
};
export type Report = { key: string; title: string; sql: string };
export type ReportResult = { key: string; title: string; sql: string; columns: string[]; rows: Record<string, unknown>[]; count: number };
