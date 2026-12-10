import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Boxes, BriefcaseBusiness, ChartNoAxesCombined,
  Check, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, Clock3, Command,
  CreditCard, Database, Download, FileSpreadsheet, Filter, Globe2, Headphones, LayoutDashboard,
  LogOut, Menu, MoreHorizontal, Network, Phone, Plus, Search, ShieldCheck,
  Signal, Smartphone, Sparkles, Users, Wallet, X, Zap,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import Globe from './components/Globe';
import { ApiError, api, dateShort, duration, money } from './api';
import type { Call, DashboardData, PageData, Payment, Report, ReportResult, Subscriber, Tariff } from './types';

type PageKey = 'dashboard' | 'subscribers' | 'tariffs' | 'payments' | 'calls' | 'reports';
type ToastItem = { id: number; message: string; kind: 'success' | 'error' | 'info' };

const nav: { key: PageKey; label: string; icon: typeof LayoutDashboard; group?: string }[] = [
  { key: 'dashboard', label: 'Шолу', icon: LayoutDashboard, group: 'ЖҰМЫС ҮСТЕЛІ' },
  { key: 'subscribers', label: 'Абоненттер', icon: Users },
  { key: 'tariffs', label: 'Тарифтер', icon: Boxes },
  { key: 'payments', label: 'Төлемдер', icon: Wallet, group: 'ҚАРЖЫ ЖӘНЕ ЖЕЛІ' },
  { key: 'calls', label: 'Қоңыраулар', icon: Phone },
  { key: 'reports', label: 'Есептер', icon: ChartNoAxesCombined, group: 'АНАЛИТИКА' },
];
const pageTitles: Record<PageKey, { title: string; subtitle: string }> = {
  dashboard: { title: 'Басқару панелі', subtitle: 'Компанияңыздың көрсеткіштері бір кеңістікте' },
  subscribers: { title: 'Абоненттер', subtitle: 'Абоненттік базаны басқару және бақылау' },
  tariffs: { title: 'Тарифтік жоспарлар', subtitle: 'Қызмет пакеттері мен жазылым құнын басқару' },
  payments: { title: 'Төлемдер', subtitle: 'Төлем операциялары мен баланс қозғалысы' },
  calls: { title: 'Қоңыраулар', subtitle: 'Қоңырау тарихы мен байланыс статистикасы' },
  reports: { title: 'Есептер және аналитика', subtitle: 'SQL негізіндегі операциялық есептер' },
};

function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('telecom_token'));
  const [page, setPage] = useState<PageKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationData, setNotificationData] = useState<DashboardData['kpis'] | null>(null);
  const [toastItems, setToastItems] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, kind: ToastItem['kind'] = 'success') => {
    const id = Date.now() + Math.random();
    setToastItems((items) => [...items, { id, message, kind }]);
    window.setTimeout(() => setToastItems((items) => items.filter((item) => item.id !== id)), 3600);
  }, []);

  useEffect(() => {
    const handler = () => {
      localStorage.removeItem('telecom_token');
      setToken(null);
      notify('Сессия аяқталды. Қайта кіріңіз.', 'info');
    };
    window.addEventListener('telecom:unauthorized', handler);
    return () => window.removeEventListener('telecom:unauthorized', handler);
  }, [notify]);

  useEffect(() => {
    if (notificationsOpen && token) api<DashboardData>('/api/dashboard', {}, token).then((d) => setNotificationData(d.kpis)).catch(() => setNotificationData(null));
  }, [notificationsOpen, token]);

  const handleLogin = (accessToken: string) => {
    localStorage.setItem('telecom_token', accessToken);
    setToken(accessToken);
  };
  const logout = () => {
    localStorage.removeItem('telecom_token');
    setToken(null);
    setPage('dashboard');
  };

  if (!token) return <>
    <LoginPage onLogin={handleLogin} notify={notify} />
    <ToastStack items={toastItems} />
  </>;

  const handleSearch = (value: string) => {
    setGlobalSearch(value);
    if (value.trim()) setPage('subscribers');
  };

  return <div className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <div className="brand-lockup">
        <div className="brand-mark"><Signal size={20} strokeWidth={2.4} /></div>
        <div><div className="brand-name">TELECOM<span>3D</span></div><div className="brand-caption">SUBSCRIBER INTELLIGENCE</div></div>
        <button className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
      </div>
      <div className="workspace-switch">
        <div className="workspace-avatar">T</div>
        <div className="workspace-copy"><b>Telecom Operator</b><span>Басқару орталығы</span></div>
        <ChevronDown size={15} className="muted-icon" />
      </div>
      <nav className="side-nav">
        {nav.map((item) => <div key={item.key}>
          {item.group && <div className="nav-group-label">{item.group}</div>}
          <button className={`nav-link ${page === item.key ? 'active' : ''}`} onClick={() => { setPage(item.key); setGlobalSearch(''); setSidebarOpen(false); }}>
            <item.icon size={18} strokeWidth={1.9} /><span>{item.label}</span>{item.key === 'subscribers' ? <span className="nav-pulse" /> : null}
          </button>
        </div>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="system-card"><div className="system-card-top"><span className="live-dot" />Жүйе күйі</div><b>Барлық жүйе қалыпты</b><span>SQLite · API байланысы белсенді</span><div className="system-progress"><i /></div></div>
        <div className="profile-row"><div className="profile-avatar">AD</div><div className="profile-copy"><b>Administrator</b><span>Жүйе әкімшісі</span></div><button className="icon-btn" title="Шығу" onClick={logout}><LogOut size={17} /></button></div>
      </div>
    </aside>
    <div className="main-area">
      <header className="topbar">
        <button className="icon-btn mobile-menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
        <div className="breadcrumbs"><span>TELECOM 3D</span><span className="crumb-slash">/</span><b>{pageTitles[page].title}</b></div>
        <div className="topbar-actions">
          <label className="global-search"><Search size={16} /><input value={globalSearch} onChange={(e) => handleSearch(e.target.value)} placeholder="Іздеу..." /></label>
          <div className="topbar-divider" />
          <div className="notification-wrap"><button className="icon-btn notification-btn" title="Хабарландырулар" onClick={() => setNotificationsOpen((v) => !v)}><Bell size={18} /><i /></button>{notificationsOpen && <div className="notification-popover"><div className="notification-popover-head"><b>Хабарландырулар</b><span>LIVE</span></div><div className="notification-message"><span className="notification-alert-icon"><Wallet size={15} /></span><div><b>Төмен баланс</b><p>{notificationData ? `${notificationData.low_balance} абоненттің балансы 1000 ₸-ден төмен.` : 'Деректер жүктелуде...'}</p></div></div><button onClick={() => { setPage('subscribers'); setNotificationsOpen(false); }}>Абоненттерді ашу <ArrowUpRight size={13} /></button></div>}</div>
          <button className="topbar-profile" title="Жүйеден шығу" onClick={logout}><div className="profile-avatar small">AD</div><ChevronDown size={14} /></button>
        </div>
      </header>
      <main className="page-content">
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2 }}>
            <div className="page-heading"><div><div className="eyebrow">OPERATIONAL OVERVIEW <span /> LIVE DATA</div><h1>{pageTitles[page].title}</h1><p>{pageTitles[page].subtitle}</p></div><div className="heading-date"><div className="date-chip"><Clock3 size={15} />{new Date().toLocaleDateString('kk-KZ', { day: 'numeric', month: 'long', year: 'numeric' })}</div></div></div>
            {page === 'dashboard' && <Dashboard token={token} />}
            {page === 'subscribers' && <Subscribers token={token} notify={notify} initialSearch={globalSearch} clearSearch={() => setGlobalSearch('')} />}
            {page === 'tariffs' && <Tariffs token={token} notify={notify} />}
            {page === 'payments' && <Payments token={token} notify={notify} />}
            {page === 'calls' && <Calls token={token} notify={notify} />}
            {page === 'reports' && <Reports token={token} notify={notify} />}
          </motion.div>
        </AnimatePresence>
      </main>
      <footer className="app-footer"><span>© 2026 TELECOM 3D</span><span><span className="footer-status" />Деректер базасы синхрондалған</span><span>v1.0.0 · SQLite Engine</span></footer>
    </div>
    <ToastStack items={toastItems} />
  </div>;
}

function LoginPage({ onLogin, notify }: { onLogin: (token: string) => void; notify: (message: string, kind?: ToastItem['kind']) => void }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setLoading(true);
    try {
      const result = await api<{ access_token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      onLogin(result.access_token);
    } catch (error) { notify(error instanceof Error ? error.message : 'Кіру мүмкін болмады', 'error'); }
    finally { setLoading(false); }
  };
  return <div className="login-screen">
    <div className="login-grid" />
    <div className="login-top-brand"><div className="brand-mark"><Signal size={20} /></div><div className="brand-name">TELECOM<span>3D</span></div><span className="login-product-tag">INTELLIGENCE PLATFORM</span></div>
    <div className="login-layout">
      <div className="login-copy"><div className="login-kicker"><span className="live-dot" />NEXT-GEN TELECOM OPERATIONS</div><h1>Байланыстың<br /><em>жаңа өлшемі.</em></h1><p>Абоненттік деректер, төлемдер және желілік аналитика — бір интеллектуалды кеңістікте.</p><div className="login-benefits"><div><Network size={17} /><span>Бірыңғай деректер экожүйесі</span></div><div><ShieldCheck size={17} /><span>Қауіпсіз әкімшілік қолжетімділік</span></div><div><ChartNoAxesCombined size={17} /><span>Нақты уақыттағы аналитика</span></div></div><div className="login-footnote">ENGINEERED FOR CONNECTIVITY <span>·</span> ASTANA, KZ</div></div>
      <div className="login-visual"><div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" /><div className="visual-halo" /><Globe compact /><div className="floating-label label-nodes"><span className="live-dot" /><b>NETWORK CORE</b><strong>ACTIVE</strong></div><div className="floating-label label-sync"><Activity size={13} /><b>API STATUS</b><strong>READY</strong></div><div className="visual-caption"><span>01 / 03</span><i /><b>GLOBAL CONNECTIVITY</b></div></div>
      <motion.form className="login-card" onSubmit={submit} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }}>
        <div className="login-card-icon"><ShieldCheck size={22} /></div><div className="login-card-eyebrow">ӘКІМШІЛІК ПОРТАЛ</div><h2>Қош келдіңіз</h2><p>Жалғастыру үшін жүйеге кіріңіз.</p>
        <label className="field-label">Пайдаланушы аты</label><div className="input-wrap"><Users size={16} /><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required /></div>
        <label className="field-label">Құпиясөз</label><div className="input-wrap"><ShieldCheck size={16} /><input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Жасыру' : 'Көрсету'}</button></div>
        <button className="primary-btn login-submit" disabled={loading}>{loading ? <span className="spinner" /> : <>Жүйеге кіру <ArrowUpRight size={17} /></>}</button>
        <div className="login-security"><ShieldCheck size={14} /> Қорғалған әкімшілік қосылым</div>
      </motion.form>
    </div>
    <div className="login-bottom"><span>© 2026 TELECOM 3D SYSTEMS</span><span>BUILT FOR SMARTER CONNECTIONS</span><span>SECURE ACCESS <i /></span></div>
  </div>;
}

function Dashboard({ token }: { token: string }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<DashboardData>('/api/dashboard', {}, token).then(setData).catch((e) => setError(e.message)); }, [token]);
  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel />;
  const cards = [
    { label: 'Жалпы абоненттер', value: data.kpis.subscribers.toLocaleString('kk-KZ'), note: `${data.kpis.active_subscribers} қоңырау жасаған абонент`, icon: Users, tone: 'blue', trend: 'LIVE' },
    { label: 'Жалпы баланс', value: money(data.kpis.total_balance), note: 'Абоненттік шоттарда', icon: Wallet, tone: 'violet', trend: 'LIVE' },
    { label: 'Төлемдер сомасы', value: money(data.kpis.payments_total), note: 'Барлық тіркелген төлем', icon: CircleDollarSign, tone: 'mint', trend: '₸ KZT' },
    { label: 'Қоңыраулар', value: data.kpis.calls_total.toLocaleString('kk-KZ'), note: `${data.kpis.low_balance} төмен баланс`, icon: Phone, tone: 'orange', trend: data.kpis.low_balance ? 'НАЗАР' : 'OK' },
  ];
  const chartData = data.monthly_payments.map((item) => ({ ...item, month: new Date(`${item.month}-01T00:00:00`).toLocaleDateString('kk-KZ', { month: 'short' }) }));
  return <div className="dashboard-content">
    <div className="kpi-grid">{cards.map((card, i) => <motion.div className="kpi-card" key={card.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}><div className="kpi-top"><div className={`kpi-icon ${card.tone}`}><card.icon size={19} /></div><span className={`kpi-trend ${card.tone}`}>{card.trend}</span></div><div className="kpi-label">{card.label}</div><div className="kpi-value">{card.value}</div><div className="kpi-note">{card.note}</div><div className={`kpi-line ${card.tone}`} /></motion.div>)}</div>
    <div className="dashboard-feature-grid">
      <section className="panel network-panel"><div className="panel-heading"><div><div className="panel-kicker">NETWORK INTELLIGENCE</div><h3>Байланыс желісі</h3></div><span className="live-badge"><i /> LIVE NETWORK</span></div><div className="network-stage"><Globe /><div className="network-stat stat-top"><span>АБОНЕНТТЕР</span><b>{String(data.kpis.subscribers).padStart(2, '0')}</b></div><div className="network-stat stat-bottom"><span>DATABASE</span><b>ONLINE</b></div><div className="network-side-caption">GLOBAL<br />TELECOM<br />NETWORK</div></div><div className="network-footer"><div><span className="legend-dot cyan" />Белсенді түйіндер</div><div><span className="legend-dot blue" />Деректер ағыны</div><span className="network-footer-meta">ASTANA NODE · 51.17° N</span></div></section>
      <section className="panel revenue-panel"><div className="panel-heading"><div><div className="panel-kicker">FINANCIAL OVERVIEW</div><h3>Төлем динамикасы</h3></div><button className="select-chip">2026 <ChevronDown size={13} /></button></div><div className="revenue-total"><b>{money(data.kpis.payments_total)}</b><span className="positive-change"><ArrowUpRight size={14} />Деректер базасынан</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 4, left: -20, bottom: 0 }}><defs><linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#36b9ff" stopOpacity={0.32} /><stop offset="100%" stopColor="#36b9ff" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#202b3b" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#718097', fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#718097', fontSize: 10 }} tickFormatter={(v) => `${v / 1000}k`} /><Tooltip contentStyle={{ background: '#111c2c', border: '1px solid #26354b', borderRadius: 10, color: '#eef5ff' }} formatter={(value) => [money(Number(value)), 'Төлем']} /><Area type="monotone" dataKey="total" stroke="#38bcff" strokeWidth={2.5} fill="url(#revGradient)" activeDot={{ r: 5, fill: '#7be8ff', stroke: '#132b43', strokeWidth: 3 }} /></AreaChart></ResponsiveContainer></div><div className="chart-legend"><span><i className="legend-line" />Төлем көлемі</span><span>Айлық есеп, ₸</span></div></section>
    </div>
    <div className="dashboard-lower-grid">
      <section className="panel activity-panel"><div className="panel-heading"><div><div className="panel-kicker">RECENT ACTIVITY</div><h3>Соңғы төлемдер</h3></div><span className="panel-count">{data.recent_payments.length} жазба</span></div><div className="activity-list">{data.recent_payments.map((p) => <div className="activity-row" key={p.id}><div className="activity-avatar pay-avatar"><CreditCard size={16} /></div><div className="activity-main"><b>{p.full_name}</b><span>{p.method} · {dateShort(p.pay_date)}</span></div><div className="activity-amount">+{money(p.amount)}</div></div>)}</div></section>
      <section className="panel tariff-panel"><div className="panel-heading"><div><div className="panel-kicker">SUBSCRIBER MIX</div><h3>Тариф үлестірімі</h3></div><span className="panel-count">{data.kpis.subscribers} абонент</span></div><div className="tariff-chart-row"><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data.tariff_mix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={67} paddingAngle={5} stroke="none">{data.tariff_mix.map((_, i) => <Cell key={i} fill={['#38bdf8', '#7c83ff', '#28d6ad'][i % 3]} />)}</Pie><Tooltip contentStyle={{ background: '#111c2c', border: '1px solid #26354b', borderRadius: 8, color: '#fff' }} /></PieChart></ResponsiveContainer><div className="donut-center"><b>{data.kpis.subscribers}</b><span>БАРЛЫҒЫ</span></div></div><div className="tariff-legend">{data.tariff_mix.map((t, i) => <div key={t.name}><span className={`tariff-dot dot-${i}`} /><div><b>{t.name}</b><span>{t.value} абонент</span></div><strong>{data.kpis.subscribers ? Math.round(t.value / data.kpis.subscribers * 100) : 0}%</strong></div>)}</div></div></section>
    </div>
  </div>;
}

function Subscribers({ token, notify, initialSearch, clearSearch }: { token: string; notify: (message: string, kind?: ToastItem['kind']) => void; initialSearch: string; clearSearch: () => void }) {
  const [data, setData] = useState<PageData<Subscriber> | null>(null);
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [q, setQ] = useState(initialSearch);
  const [tariffId, setTariffId] = useState('');
  const [lowBalance, setLowBalance] = useState(false);
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<Subscriber | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), page_size: '10', q, low_balance: String(lowBalance) });
      if (tariffId) params.set('tariff_id', tariffId);
      setData(await api<PageData<Subscriber>>(`/api/subscribers?${params}`, {}, token));
    } catch (e) { notify(errMessage(e), 'error'); }
  }, [token, q, tariffId, lowBalance, page, notify]);
  useEffect(() => { api<Tariff[]>('/api/tariffs', {}, token).then(setTariffs).catch((e) => notify(errMessage(e), 'error')); }, [token, notify]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setQ(initialSearch); setPage(1); }, [initialSearch]);
  const save = async (payload: Omit<Subscriber, 'id' | 'tariff_name' | 'monthly_fee'>, id?: number) => {
    setBusy(true);
    try {
      await api(`/api/subscribers${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) }, token);
      notify(id ? 'Абонент деректері жаңартылды' : 'Жаңа абонент тіркелді'); setModal(null); await load(); clearSearch();
    } catch (e) { notify(errMessage(e), 'error'); }
    finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    if (!window.confirm('Осы абонентті жоюға сенімдісіз бе?')) return;
    try { await api(`/api/subscribers/${id}`, { method: 'DELETE' }, token); notify('Абонент жойылды'); load(); }
    catch (e) { notify(errMessage(e), 'error'); }
  };
  return <>
    <div className="toolbar panel"><div className="toolbar-search"><Search size={16} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Аты-жөні немесе телефон бойынша іздеу..." /></div><div className="toolbar-filters"><label className="filter-select"><Filter size={15} /><select value={tariffId} onChange={(e) => { setTariffId(e.target.value); setPage(1); }}><option value="">Барлық тарифтер</option>{tariffs.map((t) => <option value={t.id} key={t.id}>{t.name}</option>)}</select><ChevronDown size={13} /></label><label className="check-filter"><input type="checkbox" checked={lowBalance} onChange={(e) => { setLowBalance(e.target.checked); setPage(1); }} /><span>Баланс &lt; 1000 ₸</span></label><button className="primary-btn compact" onClick={() => setModal('new')}><Plus size={16} /> Абонент қосу</button></div></div>
    <section className="panel table-panel"><div className="table-topline"><div><div className="panel-kicker">SUBSCRIBER DIRECTORY</div><h3>Абоненттер тізімі <span className="tiny-count">{data?.total ?? '—'}</span></h3></div><span className="table-live"><i /> Деректер жаңартылған</span></div><div className="table-scroll"><table><thead><tr><th>ID</th><th>АБОНЕНТ</th><th>ТЕЛЕФОН</th><th>ТАРИФ</th><th>ТІРКЕЛГЕН КҮНІ</th><th>БАЛАНС</th><th></th></tr></thead><tbody>{data?.items.map((s) => <tr key={s.id}><td className="id-cell">#{String(s.id).padStart(4, '0')}</td><td><div className="person-cell"><div className="person-avatar">{initials(s.full_name)}</div><div><b>{s.full_name}</b><span>{s.address}</span></div></div></td><td className="phone-cell">{s.phone_number}</td><td><span className={`tariff-pill ${s.tariff_name === 'Премиум' ? 'premium' : s.tariff_name === 'Стандарт' ? 'standard' : 'mini'}`}>{s.tariff_name}</span></td><td className="date-cell">{dateShort(s.reg_date)}</td><td><span className={`balance-cell ${s.balance < 1000 ? 'low' : ''}`}>{money(s.balance)}{s.balance < 1000 && <span>Төмен</span>}</span></td><td><div className="row-actions"><button className="icon-btn" title="Өзгерту" onClick={() => setModal(s)}><MoreHorizontal size={18} /></button><button className="icon-btn danger-hover" title="Жою" onClick={() => remove(s.id)}><X size={16} /></button></div></td></tr>)}</tbody></table>{!data?.items.length && <EmptyState title="Абоненттер табылмады" description="Іздеу немесе сүзгі шарттарын өзгертіп көріңіз." />}</div><Pagination page={page} total={data?.total || 0} pageSize={10} setPage={setPage} /></section>
    <div className="info-strip"><ShieldCheck size={16} /><span>Деректер тұтастығы қорғалған: бірегей телефон нөмірі, сыртқы кілттер және байланысқан жазбаларды жою шектеуі белсенді.</span></div>
    <Modal open={!!modal} title={modal === 'new' ? 'Жаңа абонент' : 'Абонентті өзгерту'} onClose={() => setModal(null)}><SubscriberForm initial={modal === 'new' ? undefined : modal as Subscriber} tariffs={tariffs} onSave={save} busy={busy} /></Modal>
  </>;
}

function SubscriberForm({ initial, tariffs, onSave, busy }: { initial?: Subscriber; tariffs: Tariff[]; onSave: (payload: Omit<Subscriber, 'id' | 'tariff_name' | 'monthly_fee'>, id?: number) => void; busy: boolean }) {
  const [form, setForm] = useState({ full_name: initial?.full_name || '', phone_number: initial?.phone_number || '+7 ', tariff_id: initial?.tariff_id || tariffs[0]?.id || 1, reg_date: initial?.reg_date || new Date().toISOString().slice(0, 10), address: initial?.address || 'Астана, ', balance: initial?.balance ?? 0 });
  useEffect(() => { if (!initial && tariffs[0]) setForm((f) => ({ ...f, tariff_id: tariffs[0].id })); }, [tariffs, initial]);
  const set = (key: keyof typeof form, value: string | number) => setForm((f) => ({ ...f, [key]: value }));
  return <form className="form-grid" onSubmit={(e) => { e.preventDefault(); onSave(form, initial?.id); }}>
    <label className="form-field full"><span>Аты-жөні</span><input required minLength={3} value={form.full_name} onChange={(e) => set('full_name', e.target.value)} placeholder="Мысалы: Ахметова Динара" /></label>
    <label className="form-field"><span>Телефон нөмірі</span><input required value={form.phone_number} onChange={(e) => set('phone_number', e.target.value)} placeholder="+7 701 123 45 67" /></label>
    <label className="form-field"><span>Тариф</span><select value={form.tariff_id} onChange={(e) => set('tariff_id', Number(e.target.value))}>{tariffs.map((t) => <option key={t.id} value={t.id}>{t.name} · {money(t.monthly_fee)}</option>)}</select></label>
    <label className="form-field"><span>Тіркелген күні</span><input type="date" required value={form.reg_date} onChange={(e) => set('reg_date', e.target.value)} /></label>
    <label className="form-field"><span>Бастапқы баланс (₸)</span><input type="number" min="0" step="1" required value={form.balance} onChange={(e) => set('balance', Number(e.target.value))} /></label>
    <label className="form-field full"><span>Мекенжайы</span><input required value={form.address} onChange={(e) => set('address', e.target.value)} /></label>
    <div className="modal-actions full"><button type="button" className="secondary-btn" onClick={() => window.dispatchEvent(new Event('modal:close'))}>Болдырмау</button><button className="primary-btn" disabled={busy}>{busy ? <span className="spinner" /> : <><Check size={16} /> Сақтау</>}</button></div>
  </form>;
}

function Tariffs({ token, notify }: { token: string; notify: (message: string, kind?: ToastItem['kind']) => void }) {
  const [items, setItems] = useState<Tariff[]>([]);
  const [modal, setModal] = useState<Tariff | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Tariff[]>('/api/tariffs', {}, token).then(setItems).catch((e) => notify(errMessage(e), 'error')), [token, notify]);
  useEffect(() => { load(); }, [load]);
  const save = async (payload: Omit<Tariff, 'id' | 'subscribers_count'>, id?: number) => {
    setBusy(true);
    try { await api(`/api/tariffs${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) }, token); notify(id ? 'Тариф жаңартылды' : 'Тариф қосылды'); setModal(null); load(); }
    catch (e) { notify(errMessage(e), 'error'); } finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    if (!window.confirm('Тарифті жоюға сенімдісіз бе?')) return;
    try { await api(`/api/tariffs/${id}`, { method: 'DELETE' }, token); notify('Тариф жойылды'); load(); } catch (e) { notify(errMessage(e), 'error'); }
  };
  return <>
    <div className="section-intro-row"><div><h2>Қызмет пакеттері</h2><p>Тарифтердің бағасы мен шарттарын бір жерден басқарыңыз.</p></div><button className="primary-btn" onClick={() => setModal('new')}><Plus size={16} /> Тариф қосу</button></div>
    <div className="tariff-cards">{items.map((t, i) => <motion.div className={`tariff-card tariff-card-${i % 3}`} key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><div className="tariff-card-glow" /><div className="tariff-card-top"><div className="tariff-symbol"><Signal size={20} /></div><span className="tariff-id">PLAN / 0{t.id}</span><button className="icon-btn" onClick={() => setModal(t)}><MoreHorizontal size={18} /></button></div><div className="tariff-title">{t.name}</div><div className="tariff-price">{money(t.monthly_fee)}<span>/ ай</span></div><p>{t.description}</p><div className="tariff-card-meta"><span><Users size={14} />{t.subscribers_count || 0} абонент</span><span>Айлық төлем</span></div><div className="tariff-card-actions"><button className="secondary-btn" onClick={() => setModal(t)}>Өзгерту</button><button className="icon-btn danger-hover" title="Жою" onClick={() => remove(t.id)}><X size={16} /></button></div></motion.div>)}</div>
    <div className="info-strip"><Database size={16} /><span>Тариф атаулары UNIQUE шектеуімен қорғалған. Абоненттері бар тарифті сілтемелік тұтастық ережесіне байланысты жою мүмкін емес.</span></div>
    <Modal open={!!modal} title={modal === 'new' ? 'Жаңа тариф' : 'Тарифті өзгерту'} onClose={() => setModal(null)}><TariffForm initial={modal === 'new' ? undefined : modal as Tariff} onSave={save} busy={busy} /></Modal>
  </>;
}
function TariffForm({ initial, onSave, busy }: { initial?: Tariff; onSave: (payload: Omit<Tariff, 'id' | 'subscribers_count'>, id?: number) => void; busy: boolean }) {
  const [name, setName] = useState(initial?.name || ''); const [fee, setFee] = useState(initial?.monthly_fee ?? 0); const [description, setDescription] = useState(initial?.description || '');
  return <form className="form-grid" onSubmit={(e) => { e.preventDefault(); onSave({ name, monthly_fee: fee, description }, initial?.id); }}><label className="form-field full"><span>Тариф атауы</span><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></label><label className="form-field full"><span>Айлық төлем (₸)</span><input type="number" min="0" value={fee} onChange={(e) => setFee(Number(e.target.value))} required /></label><label className="form-field full"><span>Сипаттамасы</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} required rows={3} /></label><div className="modal-actions full"><button type="button" className="secondary-btn" onClick={() => window.dispatchEvent(new Event('modal:close'))}>Болдырмау</button><button className="primary-btn" disabled={busy}>{busy ? <span className="spinner" /> : <><Check size={16} /> Сақтау</>}</button></div></form>;
}

function Payments({ token, notify }: { token: string; notify: (message: string, kind?: ToastItem['kind']) => void }) {
  const [data, setData] = useState<PageData<Payment> | null>(null); const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [modal, setModal] = useState(false); const [busy, setBusy] = useState(false); const [q, setQ] = useState(''); const [method, setMethod] = useState(''); const [page, setPage] = useState(1);
  const load = useCallback(async () => { try { const p = new URLSearchParams({ page: String(page), page_size: '10', q }); if (method) p.set('method', method); setData(await api<PageData<Payment>>(`/api/payments?${p}`, {}, token)); } catch (e) { notify(errMessage(e), 'error'); } }, [token, page, q, method, notify]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api<PageData<Subscriber>>('/api/subscribers?page=1&page_size=100', {}, token).then((d) => setSubscribers(d.items)).catch((e) => notify(errMessage(e), 'error')); }, [token, notify]);
  const topUp = async (payload: { subscriber_id: number; amount: number; method: string }) => { setBusy(true); try { const r = await api<Payment>('/api/payments', { method: 'POST', body: JSON.stringify(payload) }, token); notify(`Шот ${money(r.amount)} сомасына толықтырылды`); setModal(false); load(); } catch (e) { notify(errMessage(e), 'error'); } finally { setBusy(false); } };
  const total = data?.items.reduce((s, p) => s + p.amount, 0) || 0;
  return <>
    <div className="summary-strip"><div className="summary-block"><span>Тіркелген транзакциялар</span><b>{data?.total ?? '—'}</b><small>Барлық төлем жазбалары</small></div><div className="summary-block"><span>Көрсетілген бет сомасы</span><b>{money(total)}</b><small>Ағымдағы тізім бойынша</small></div><div className="summary-action"><div><span>Жаңа операция</span><b>Абонент шотын толықтыру</b></div><button className="primary-btn" onClick={() => setModal(true)}><Plus size={16} /> Төлем тіркеу</button></div></div>
    <section className="panel table-panel"><div className="table-toolbar"><div className="toolbar-search"><Search size={16} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Абонентті немесе нөмірді іздеу..." /></div><label className="filter-select"><Filter size={15} /><select value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }}><option value="">Барлық тәсілдер</option><option>Kaspi</option><option>Карта</option><option>Қолма-қол</option></select><ChevronDown size={13} /></label></div><div className="table-topline"><div><div className="panel-kicker">TRANSACTION LEDGER</div><h3>Төлем тарихы</h3></div><span className="table-live"><i /> LIVE LEDGER</span></div><div className="table-scroll"><table><thead><tr><th>ТРАНЗАКЦИЯ</th><th>АБОНЕНТ</th><th>ТӘСІЛ</th><th>КҮНІ</th><th>СОМА</th><th>КҮЙІ</th></tr></thead><tbody>{data?.items.map((p) => <tr key={p.id}><td className="id-cell">PAY-{String(p.id).padStart(5, '0')}</td><td><div className="person-cell"><div className="person-avatar">{initials(p.full_name)}</div><div><b>{p.full_name}</b><span>{p.phone_number}</span></div></div></td><td><span className={`method-pill ${p.method === 'Kaspi' ? 'kaspi' : p.method === 'Карта' ? 'card' : 'cash'}`}>{p.method}</span></td><td className="date-cell">{dateShort(p.pay_date)}</td><td className="payment-amount">+{money(p.amount)}</td><td><span className="status-pill"><i />Сәтті</span></td></tr>)}</tbody></table>{!data?.items.length && <EmptyState title="Төлем жазбалары жоқ" description="Төлем тіркегенде операция осында көрінеді." />}</div><Pagination page={page} total={data?.total || 0} pageSize={10} setPage={setPage} /></section>
    <div className="info-strip"><ShieldCheck size={16} /><span>Баланс жаңарту және төлем жазбасын қосу бір SQLite транзакциясында орындалады. Қате болған жағдайда ROLLBACK орындалады.</span></div>
    <Modal open={modal} title="Шотты толықтыру" onClose={() => setModal(false)}><PaymentForm subscribers={subscribers} onSave={topUp} busy={busy} /></Modal>
  </>;
}
function PaymentForm({ subscribers, onSave, busy }: { subscribers: Subscriber[]; onSave: (p: { subscriber_id: number; amount: number; method: string }) => void; busy: boolean }) {
  const [subscriberId, setSubscriberId] = useState(subscribers[0]?.id || 1); const [amount, setAmount] = useState(2000); const [method, setMethod] = useState('Kaspi');
  useEffect(() => { if (subscribers[0]) setSubscriberId(subscribers[0].id); }, [subscribers]);
  const subscriber = subscribers.find((s) => s.id === subscriberId);
  return <form className="form-grid" onSubmit={(e) => { e.preventDefault(); onSave({ subscriber_id: subscriberId, amount, method }); }}><label className="form-field full"><span>Абонентті таңдау</span><select value={subscriberId} onChange={(e) => setSubscriberId(Number(e.target.value))}>{subscribers.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.phone_number}</option>)}</select></label>{subscriber && <div className="balance-preview full"><span>Ағымдағы баланс</span><b>{money(subscriber.balance)}</b><ArrowUpRight size={17} /></div>}<label className="form-field full"><span>Толықтыру сомасы (₸)</span><input type="number" min="1" max="10000000" step="1" value={amount} onChange={(e) => setAmount(Number(e.target.value))} required /></label><label className="form-field full"><span>Төлем тәсілі</span><select value={method} onChange={(e) => setMethod(e.target.value)}><option>Kaspi</option><option>Карта</option><option>Қолма-қол</option></select></label><div className="modal-actions full"><button type="button" className="secondary-btn" onClick={() => window.dispatchEvent(new Event('modal:close'))}>Болдырмау</button><button className="primary-btn" disabled={busy || !subscriberId || amount <= 0}>{busy ? <span className="spinner" /> : <><Wallet size={16} /> Толықтыру</>}</button></div></form>;
}

function Calls({ token, notify }: { token: string; notify: (message: string, kind?: ToastItem['kind']) => void }) {
  const [data, setData] = useState<PageData<Call> | null>(null); const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [modal, setModal] = useState(false); const [busy, setBusy] = useState(false); const [q, setQ] = useState(''); const [page, setPage] = useState(1);
  const load = useCallback(async () => { try { const p = new URLSearchParams({ page: String(page), page_size: '10', q }); setData(await api<PageData<Call>>(`/api/calls?${p}`, {}, token)); } catch (e) { notify(errMessage(e), 'error'); } }, [token, page, q, notify]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api<PageData<Subscriber>>('/api/subscribers?page=1&page_size=100', {}, token).then((d) => setSubscribers(d.items)).catch((e) => notify(errMessage(e), 'error')); }, [token, notify]);
  const addCall = async (payload: { subscriber_id: number; duration_sec: number; destination: string }) => { setBusy(true); try { const c = await api<Call>('/api/calls', { method: 'POST', body: JSON.stringify(payload) }, token); notify(`Қоңырау тіркелді. Құны: ${money(c.cost)}`); setModal(false); load(); } catch (e) { notify(errMessage(e), 'error'); } finally { setBusy(false); } };
  const totalMinutes = Math.round((data?.items.reduce((s, c) => s + c.duration_sec, 0) || 0) / 60);
  return <>
    <div className="summary-strip calls-summary"><div className="summary-block"><span>Қоңырау жазбалары</span><b>{data?.total ?? '—'}</b><small>Базада сақталған жазбалар</small></div><div className="summary-block"><span>Көрсетілген ұзақтық</span><b>{totalMinutes} <em>мин</em></b><small>Ағымдағы беттегі жиынтық</small></div><div className="summary-action"><div><span>Операция</span><b>Жаңа қоңырауды тіркеу</b></div><button className="primary-btn" onClick={() => setModal(true)}><Plus size={16} /> Қоңырау тіркеу</button></div></div>
    <section className="panel table-panel"><div className="table-toolbar"><div className="toolbar-search"><Search size={16} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Абонент немесе бағыт нөмірі..." /></div><span className="table-live"><i /> CALL LOG</span></div><div className="table-topline"><div><div className="panel-kicker">VOICE ACTIVITY LOG</div><h3>Қоңыраулар тарихы</h3></div><span className="panel-count">{data?.total ?? 0} жазба</span></div><div className="table-scroll"><table><thead><tr><th>ҚОҢЫРАУ ID</th><th>АБОНЕНТ</th><th>БАҒЫТ НӨМІРІ</th><th>КҮНІ / УАҚЫТЫ</th><th>ҰЗАҚТЫҒЫ</th><th>ҚҰНЫ</th></tr></thead><tbody>{data?.items.map((c) => <tr key={c.id}><td className="id-cell">CALL-{String(c.id).padStart(4, '0')}</td><td><div className="person-cell"><div className="person-avatar"><Phone size={15} /></div><div><b>{c.full_name}</b><span>{c.phone_number}</span></div></div></td><td className="phone-cell">{c.destination}</td><td className="date-cell">{c.call_date}</td><td><span className="duration-pill"><Clock3 size={13} />{duration(c.duration_sec)}</span></td><td className="payment-amount">{money(c.cost)}</td></tr>)}</tbody></table>{!data?.items.length && <EmptyState title="Қоңыраулар табылмады" description="Жаңа қоңырау тіркегенде жазба осында пайда болады." />}</div><Pagination page={page} total={data?.total || 0} pageSize={10} setPage={setPage} /></section>
    <div className="info-strip"><Phone size={16} /><span>Курстық жұмыстағы ереже сақталған: «Мини» тарифі — 0,2 ₸/сек, басқа тарифтерде — 0 ₸/сек. Құн серверде автоматты есептеледі.</span></div>
    <Modal open={modal} title="Жаңа қоңырау" onClose={() => setModal(false)}><CallForm subscribers={subscribers} onSave={addCall} busy={busy} /></Modal>
  </>;
}
function CallForm({ subscribers, onSave, busy }: { subscribers: Subscriber[]; onSave: (p: { subscriber_id: number; duration_sec: number; destination: string }) => void; busy: boolean }) {
  const [subscriberId, setSubscriberId] = useState(subscribers[0]?.id || 1); const [durationValue, setDurationValue] = useState(150); const [destination, setDestination] = useState('+7 ');
  useEffect(() => { if (subscribers[0]) setSubscriberId(subscribers[0].id); }, [subscribers]);
  const tariff = subscribers.find((s) => s.id === subscriberId)?.tariff_name;
  const cost = tariff === 'Мини' ? Math.round(durationValue * 0.2) : 0;
  return <form className="form-grid" onSubmit={(e) => { e.preventDefault(); onSave({ subscriber_id: subscriberId, duration_sec: durationValue, destination }); }}><label className="form-field full"><span>Абонент</span><select value={subscriberId} onChange={(e) => setSubscriberId(Number(e.target.value))}>{subscribers.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.tariff_name}</option>)}</select></label><label className="form-field full"><span>Қоңырау шалынған нөмір</span><input value={destination} onChange={(e) => setDestination(e.target.value)} required minLength={5} placeholder="+7 701 123 45 67" /></label><label className="form-field full"><span>Ұзақтығы (секунд)</span><input type="number" min="1" max="86400" value={durationValue} onChange={(e) => setDurationValue(Number(e.target.value))} required /></label><div className="call-cost-preview full"><div><span>Есептелген құн</span><b>{money(cost)}</b></div><span>{tariff === 'Мини' ? '0,2 ₸ × секунд' : 'Тариф бойынша 0 ₸'}</span></div><div className="modal-actions full"><button type="button" className="secondary-btn" onClick={() => window.dispatchEvent(new Event('modal:close'))}>Болдырмау</button><button className="primary-btn" disabled={busy || !subscriberId || durationValue < 1}>{busy ? <span className="spinner" /> : <><Phone size={16} /> Тіркеу</>}</button></div></form>;
}

function Reports({ token, notify }: { token: string; notify: (message: string, kind?: ToastItem['kind']) => void }) {
  const [reports, setReports] = useState<Report[]>([]); const [selected, setSelected] = useState('monthly_payments'); const [result, setResult] = useState<ReportResult | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api<Report[]>('/api/reports', {}, token).then((items) => { setReports(items); if (items.length) setSelected(items.find((r) => r.key === 'monthly_payments')?.key || items[0].key); }).catch((e) => notify(errMessage(e), 'error')); }, [token, notify]);
  const run = useCallback(async (key = selected) => { setBusy(true); try { setResult(await api<ReportResult>(`/api/reports/${key}`, {}, token)); } catch (e) { notify(errMessage(e), 'error'); } finally { setBusy(false); } }, [token, selected, notify]);
  useEffect(() => { if (reports.length) run(selected); }, [reports, selected]);
  const exportCsv = () => {
    if (!result) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [result.columns.map(esc).join(';'), ...result.rows.map((r) => result.columns.map((c) => esc(r[c])).join(';'))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `telecom-${result.key}.csv`; a.click(); URL.revokeObjectURL(url); notify('CSV файлы дайын');
  };
  const sqlQuery = reports.find((r) => r.key === selected)?.sql || '';
  return <>
    <div className="report-controls panel"><div className="report-control-copy"><div className="panel-kicker">SQL ANALYTICS ENGINE</div><h3>Есепті таңдау</h3><p>Дайын SQL сұратымдарын іске қосып, нәтижені экспорттаңыз.</p></div><div className="report-select-wrap"><select value={selected} onChange={(e) => setSelected(e.target.value)}>{reports.map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}</select><ChevronDown size={15} /></div><button className="primary-btn" onClick={() => run()} disabled={busy}><Zap size={15} /> {busy ? 'Орындалуда...' : 'Сұратымды орындау'}</button></div>
    <div className="report-grid"><section className="panel sql-panel"><div className="panel-heading"><div><div className="panel-kicker">QUERY PREVIEW</div><h3>SQL сұратым</h3></div><span className="sql-language">SQLITE / SQL</span></div><pre className="sql-code"><code>{sqlQuery.split(/\b(SELECT|FROM|WHERE|JOIN|LEFT JOIN|INNER JOIN|GROUP BY|ORDER BY|HAVING|AS|ON|AND|OR|NOT|COUNT|SUM|AVG|CASE|WHEN|THEN|ELSE|END|LIMIT|BETWEEN|IN|IS|NULL|COALESCE)\b/gi).map((part, i) => /^(SELECT|FROM|WHERE|JOIN|LEFT JOIN|INNER JOIN|GROUP BY|ORDER BY|HAVING|AS|ON|AND|OR|NOT|COUNT|SUM|AVG|CASE|WHEN|THEN|ELSE|END|LIMIT|BETWEEN|IN|IS|NULL|COALESCE)$/i.test(part) ? <span className="sql-key" key={i}>{part}</span> : part)}</code></pre><div className="sql-footer"><span><span className="footer-status" />Сұратым тек оқу режимінде орындалады</span><span>{sqlQuery.length} таңба</span></div></section>
      <section className="panel report-result-panel"><div className="panel-heading"><div><div className="panel-kicker">QUERY OUTPUT</div><h3>{result?.title || 'Нәтиже кестесі'}</h3></div><button className="secondary-btn export-btn" onClick={exportCsv} disabled={!result?.rows.length}><Download size={15} /> CSV жүктеу</button></div><div className="result-meta"><span><i />{result ? `${result.count} нәтиже` : 'Деректер күтілуде'}</span><span>Execution · SQLite</span></div><div className="report-result-scroll">{result?.rows.length ? <table className="result-table"><thead><tr>{result.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{result.rows.map((row, i) => <tr key={i}>{result.columns.map((c) => <td key={c}>{typeof row[c] === 'number' ? new Intl.NumberFormat('kk-KZ', { maximumFractionDigits: 2 }).format(row[c] as number) : String(row[c] ?? '—')}</td>)}</tr>)}</tbody></table> : <EmptyState title="Нәтиже жоқ" description="Бұл сұратым бойынша жазба табылмады." />}</div></section></div>
    <div className="info-strip"><Database size={16} /><span>Есептер WHERE, GROUP BY, HAVING, INNER JOIN, LEFT JOIN, ішкі сұратымдар, CASE, VIEW және EXPLAIN QUERY PLAN конструкцияларын нақты SQLite деректерімен орындайды.</span></div>
  </>;
}

function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => { if (!open) return; const close = () => onClose(); window.addEventListener('modal:close', close); const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => { window.removeEventListener('modal:close', close); window.removeEventListener('keydown', key); }; }, [open, onClose]);
  return <AnimatePresence>{open && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><motion.div className="modal-card" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }} transition={{ duration: 0.18 }}><div className="modal-header"><div><div className="panel-kicker">TELECOM 3D · FORM</div><h3>{title}</h3></div><button className="icon-btn" onClick={onClose}><X size={18} /></button></div>{children}</motion.div></motion.div>}</AnimatePresence>;
}
function Pagination({ page, total, pageSize, setPage }: { page: number; total: number; pageSize: number; setPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <div className="pagination"><span>Көрсетілгені: <b>{total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)}</b> / {total}</span><div><button className="icon-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></button><span className="page-number">{page} / {pages}</span><button className="icon-btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></button></div></div>;
}
function EmptyState({ title, description }: { title: string; description: string }) { return <div className="empty-state"><div><Database size={22} /></div><b>{title}</b><span>{description}</span></div>; }
function LoadingPanel() { return <div className="panel loading-panel"><span className="spinner" />Деректер жүктелуде...</div>; }
function ErrorPanel({ message }: { message: string }) { return <div className="panel error-panel"><X size={18} />{message}</div>; }
function ToastStack({ items }: { items: ToastItem[] }) { return <div className="toast-stack"><AnimatePresence>{items.map((item) => <motion.div className={`toast toast-${item.kind}`} key={item.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}><span>{item.kind === 'success' ? <Check size={16} /> : item.kind === 'error' ? <X size={16} /> : <Bell size={16} />}</span>{item.message}</motion.div>)}</AnimatePresence></div>; }
function initials(name: string) { return name.split(' ').slice(0, 2).map((part) => part[0] || '').join('').toUpperCase(); }
function errMessage(error: unknown) { return error instanceof ApiError || error instanceof Error ? error.message : 'Белгісіз қате пайда болды'; }

export default App;
