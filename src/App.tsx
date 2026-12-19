import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Activity as ActivityIcon,
  Archive,
  BarChart3,
  Bell,
  Boxes,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  CircleAlert,
  Clock3,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Gauge,
  History,
  Inbox,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  UserRound,
  Users,
  Wrench,
  X,
  Truck,
} from "lucide-react";
import { api, date, money } from "./api";
import type { Activity, Lookups, User } from "./types";
import PosPage from "./PosPage";
import { SupplierReturnsPanel } from "./SupplierReturns";
import { CompanyMark, CompanyName, CompanySettings, CompanySlogan, LogisticsPage, SerialDuplicateWarning, TroubleshootingPanel, TroubleshootingSettings, BulletinBoard, BulletinSettings, VanKitPanel, SavedSearches, ChangePasswordDialog, companyNameSync } from "./Extensions";
import { PartnerPortalPage, PublicIntakePage, PublicPhotoUploadPage, PublicQuoteResponsePage } from "./ExternalPortals";

type Page =
  | "dashboard"
  | "overview"
  | "activities"
  | "new"
  | "history"
  | "customers"
  | "parts"
  | "warehouses"
  | "pos"
  | "logistics"
  | "part-history"
  | "invoices"
  | "ai-control"
  | "reports"
  | "settings";
const statusTone: Record<string, string> = {
  Ny: "blue",
  "Under diagnose": "violet",
  "Afventer reservedel": "amber",
  "Afventer kunde": "amber",
  "Afventer betaling": "red",
  "Klar til afhentning": "green",
  Afsluttet: "gray",
};
const allowed = (user: User, permission: string) =>
  user.role === "admin" ||
  (user.role === "auditor" &&
    [
      "finance.view",
      "finance.manage",
      "finance.reports",
      "reports.view",
    ].includes(permission)) ||
  !!user.permissions?.includes(permission);

function Button({
  children,
  kind = "primary",
  ...props
}: {
  children: ReactNode;
  kind?: "primary" | "secondary" | "ghost" | "danger";
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`button ${kind}`} {...props}>
      {children}
    </button>
  );
}
function Badge({
  children,
  tone = "gray",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={`badge ${tone}`}>
      <i />
      {children}
    </span>
  );
}
function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
function Empty({
  icon: Icon = Inbox,
  title,
  text,
}: {
  icon?: any;
  title: string;
  text: string;
}) {
  return (
    <div className="empty">
      <Icon />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function ImeiLookupField({
  value,
  onChange,
  onApply,
  disabled = false,
}: {
  value: string;
  onChange: (v: string) => void;
  onApply: (r: any) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [result, setResult] = useState<any>(),
    [error, setError] = useState("");
  async function lookup() {
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      setResult(await api(`/imei/${value}`));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <label className="field imei-field">
      <span>Serie-/IMEI-nummer</span>
      <div className="imei-control">
        <input
          disabled={disabled}
          value={value || ""}
          onChange={(e) => {
            onChange(e.target.value.trim());
            setResult(undefined);
            setError("");
          }}
          placeholder="15-cifret IMEI eller serienummer"
        />
        <Button
          type="button"
          kind="secondary"
          disabled={disabled || busy || !/^\d{15}$/.test(value || "")}
          onClick={lookup}
        >
          {busy ? "Slår op…" : "IMEI-opslag"}
        </Button>
      </div>
      {result && (
        <div className="imei-result">
          <div>
            <b>{[result.brand, result.model_name].filter(Boolean).join(" ")}</b>
            <small>
              {result.model}
              {result.cached ? " · cache" : " · nyt opslag"}
            </small>
          </div>
          <Button type="button" onClick={() => onApply(result)}>
            Brug mærke og model
          </Button>
        </div>
      )}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [login, setLogin] = useState("admin"),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(
        await api("/login", {
          method: "POST",
          body: JSON.stringify({ login, password }),
        }),
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <section className="login-brand">
        <div className="brand-mark">
          <Wrench />
        </div>
        <div>
          <div className="eyebrow">FIXPHONE CSM</div>
          <h1>
            Service, der
            <br />
            hænger sammen.
          </h1>
          <p>
            Ét moderne overblik over kunder, aktiviteter, reservedele og
            kommunikation.
          </p>
        </div>
        <div className="login-stats">
          <div>
            <b>24/7</b>
            <span>Driftssikkert</span>
          </div>
          <div>
            <b>100%</b>
            <span>Samlet historik</span>
          </div>
          <div>
            <b>1 sted</b>
            <span>Hele workflowet</span>
          </div>
        </div>
      </section>
      <section className="login-panel">
        <form onSubmit={submit} className="login-card">
          <div className="mobile-logo">
            <CompanyMark><Wrench /></CompanyMark> <CompanyName /> CSM
          </div>
          <span className="kicker">VELKOMMEN TILBAGE</span>
          <h2>Log ind på CSM</h2>
          <p>Brug din <CompanyName />-konto for at fortsætte.</p>
          <Field label="Brugernavn eller e-mail">
            <input
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </Field>
          <Field label="Adgangskode">
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              autoComplete="current-password"
            />
          </Field>
          {error && (
            <div className="error">
              <CircleAlert />
              {error}
            </div>
          )}
          <Button disabled={busy}>{busy ? "Logger ind…" : "Log ind"}</Button>
          <small>Kontakt en administrator, hvis du mangler adgang.</small>
        </form>
      </section>
    </main>
  );
}

function Sidebar({
  page,
  setPage,
  collapsed,
  setCollapsed,
  user,
  onLogout,
}: {
  page: Page;
  setPage: (p: Page) => void;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  user: User;
  onLogout: () => void;
}) {
  const items = (
    [
      ["dashboard", "Overblik", LayoutDashboard],
      ["overview", "Sagsoversigt", Gauge],
      ["activities", "Aktiviteter", BriefcaseBusiness],
      ["new", "Ny aktivitet", Plus],
      ["history", "Historik", History],
      ["parts", "Reservedele", Boxes],
      ["warehouses", "Lagre", Package],
      ["pos", "Kasse", ShoppingCart],
      ["logistics", "Logistik", Truck],
      ["part-history", "Reservedelshistorik", Archive],
      ["invoices", "Fakturering", FileText],
      ["ai-control", "Kontrolagent", Sparkles],
      ["reports", "Rapporter", BarChart3],
    ] as [Page, string, any][]
  ).filter(([id]) => id !== "invoices" || allowed(user, "finance.view"));
  const showSettings = true;
  const [changingPassword, setChangingPassword] = useState(false);
  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="logo">
        <span>
          <CompanyMark><Wrench /></CompanyMark>
        </span>
        <strong>
          <CompanyName /> CSM<small><CompanySlogan /></small>
        </strong>
      </div>
      <nav>
        {items.map(([id, label, Icon]) => (
          <button
            key={id}
            className={page === id ? "active" : ""}
            onClick={() => setPage(id)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
        {showSettings && (
          <>
            <div className="nav-label">INDSTILLINGER</div>
            <button
              className={page === "settings" ? "active" : ""}
              onClick={() => setPage("settings")}
            >
              <Settings />
              <span>System og printere</span>
            </button>
            <button
              className={page === "customers" ? "active" : ""}
              onClick={() => setPage("customers")}
            >
              <Users />
              <span>Kunder</span>
            </button>
          </>
        )}
      </nav>
      <div className="system-credit">
        <span>
          Rettigheder og udvikling af system - <b>Winther-IT</b>
        </span>
      </div>
      <div className="sidebar-foot">
        {changingPassword && <ChangePasswordDialog close={() => setChangingPassword(false)} />}
        <button className="profile" title="Skift adgangskode" onClick={() => setChangingPassword(true)}>
          <span className="avatar">
            {user.name
              .split(" ")
              .map((x) => x[0])
              .slice(0, 2)}
          </span>
          <span>
            <b>{user.name}</b>
            <small>{user.role}</small>
          </span>
          <ChevronDown />
        </button>
        <button onClick={onLogout} title="Log ud">
          <LogOut />
          <span>Log ud</span>
        </button>
      </div>
      <button className="collapse" onClick={() => setCollapsed(!collapsed)}>
        <PanelLeftClose />
      </button>
    </aside>
  );
}

function Topbar({
  page,
  onSearch,
  onNew,
  onOpen,
  onShowAll,
}: {
  page: Page;
  onSearch: (s: string) => void;
  onNew: () => void;
  onOpen: (id: number) => void;
  onShowAll: () => void;
}) {
  const [q, setQ] = useState(""),
    [directError, setDirectError] = useState(false),
    [notificationsOpen, setNotificationsOpen] = useState(false),
    [notifications, setNotifications] = useState<any[]>([]),
    [notificationsLoading, setNotificationsLoading] = useState(false),
    [notificationsError, setNotificationsError] = useState("");
  const names: any = {
    dashboard: "Overblik",
    overview: "Sagsoversigt",
    activities: "Aktiviteter",
    new: "Ny aktivitet",
    history: "Historik",
    customers: "Kunder",
    parts: "Reservedele",
    warehouses: "Lagre",
    pos: "Kasse",
    "part-history": "Reservedelshistorik",
    invoices: "Fakturering",
    "ai-control": "Kontrolagent",
    reports: "Rapporter",
    settings: "Indstillinger",
  };
  async function key(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || !/^(#)?\d+$/.test(q.trim())) return;
    e.preventDefault();
    const id = Number(q.replace("#", ""));
    try {
      await api(`/activities/${id}`);
      setDirectError(false);
      onOpen(id);
    } catch {
      setDirectError(true);
    }
  }
  async function loadNotifications() {
    setNotificationsLoading(true);
    setNotificationsError("");
    try {
      const rows = await api<any[]>(
        "/activities?closed_state=open&sort=updated&direction=desc&page_size=25",
      );
      setNotifications(rows);
    } catch (e: any) {
      setNotificationsError(e.message || "Notifikationerne kunne ikke hentes");
    } finally {
      setNotificationsLoading(false);
    }
  }
  useEffect(() => {
    void loadNotifications();
  }, [page]);
  function notificationText(activity: any) {
    if (activity.priority === "Høj") return "Høj prioritet";
    if (activity.status === "Klar til afhentning") return "Klar til afhentning";
    if (activity.status === "Afventer betaling") return "Afventer betaling";
    if (activity.status === "Afventer kunde") return "Afventer svar fra kunden";
    if (activity.status === "Afventer reservedel") return "Afventer reservedel";
    return activity.status || "Åben sag";
  }
  return (
    <header className="topbar">
      <div>
        <span className="breadcrumb">CSM /</span>
        <b>{names[page]}</b>
      </div>
      <div className="top-actions">
        <label
          className={`global-search ${directError ? "invalid" : ""}`}
          title={
            directError
              ? "Aktivitetsnummeret findes ikke"
              : "Tryk Enter for at åbne et aktivitetsnummer direkte"
          }
        >
          <Search />
          <input
            placeholder="Søg – eller skriv #nummer og tryk Enter…"
            value={q}
            onKeyDown={key}
            onChange={(e) => {
              setQ(e.target.value);
              setDirectError(false);
              onSearch(e.target.value);
            }}
          />
        </label>
        <button
          className={`icon-button notification-button ${notificationsOpen ? "active" : ""}`}
          onClick={() => {
            const next = !notificationsOpen;
            setNotificationsOpen(next);
            if (next) void loadNotifications();
          }}
          aria-label="Åbn notifikationer"
          aria-expanded={notificationsOpen}
        >
          <Bell />
          {!!notifications.length && (
            <span className="notification-count">
              {notifications.length > 9 ? "9+" : notifications.length}
            </span>
          )}
        </button>
        {notificationsOpen && (
          <>
            <button
              className="notification-scrim"
              aria-label="Luk notifikationer"
              onClick={() => setNotificationsOpen(false)}
            />
            <section className="notification-panel">
              <header>
                <div>
                  <span className="kicker">OPMÆRKSOMHED</span>
                  <h2>Notifikationer</h2>
                </div>
                <button
                  className="notification-close"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Luk"
                >
                  <X />
                </button>
              </header>
              <div className="notification-list">
                {notificationsLoading && !notifications.length ? (
                  <p className="notification-empty">Henter notifikationer…</p>
                ) : notificationsError ? (
                  <p className="notification-error">{notificationsError}</p>
                ) : !notifications.length ? (
                  <div className="notification-empty">
                    <Check />
                    <b>Alt er ajour</b>
                    <span>Der er ingen åbne sager, som kræver opmærksomhed.</span>
                  </div>
                ) : (
                  notifications.map((activity) => (
                    <button
                      key={activity.id}
                      onClick={() => {
                        setNotificationsOpen(false);
                        onOpen(Number(activity.id));
                      }}
                    >
                      <span className={`notification-mark ${statusTone[activity.status] || "gray"}`}>
                        <Bell />
                      </span>
                      <span>
                        <b>#{activity.id} · {activity.customer_name}</b>
                        <small>{activity.product || activity.task || "Ingen produktbeskrivelse"}</small>
                        <em>{notificationText(activity)} · opdateret {date(activity.updated_at)}</em>
                      </span>
                    </button>
                  ))
                )}
              </div>
              <footer>
                <button onClick={() => {
                  setNotificationsOpen(false);
                  onShowAll();
                }}>Se alle åbne sager</button>
              </footer>
            </section>
          </>
        )}
        <Button onClick={onNew}>
          <Plus />
          Ny aktivitet
        </Button>
      </div>
    </header>
  );
}

function StoreStatusOverview({ stores }: { stores: any[] }) {
  const total = stores.reduce((n, s) => n + Number(s.total || 0), 0);
  return (
    <section className="card store-status-card">
      <div className="card-head">
        <div>
          <h2>Butikker og sagsstatus</h2>
          <p>Åbne sager fordelt på de vigtigste arbejdstrin</p>
        </div>
        <Gauge />
      </div>
      <div className="store-status-head">
        <span>Butik</span>
        <span>Ny</span>
        <span>Venter på rep.</span>
        <span>Venter på dele</span>
      </div>
      <div className="store-status-list">
        {stores.map((store) => (
          <article key={store.id}>
            <div>
              <b>{store.name.replace(/^FixPhone\s+/i, "")}</b>
              <small>{store.total} åbne i alt</small>
            </div>
            <strong className="status-count new" title="Nye sager">
              {store.new_count}
            </strong>
            <strong
              className="status-count repair"
              title="Venter på reparation"
            >
              {store.repair_count}
            </strong>
            <strong
              className="status-count parts"
              title="Venter på reservedele"
            >
              {store.parts_count}
            </strong>
          </article>
        ))}
      </div>
      <footer>
        <span>Alle <CompanyName />-butikker</span>
        <b>{total} åbne sager</b>
      </footer>
    </section>
  );
}

function Dashboard({
  openActivity,
  newActivity,
  navigate,
}: {
  openActivity: (id: number) => void;
  newActivity: () => void;
  navigate: (page: Page) => void;
}) {
  const [data, setData] = useState<any>();
  useEffect(() => {
    api("/dashboard").then(setData);
  }, []);
  if (!data) return <div className="loading">Henter overblik…</div>;
  const cards = [
    {
      label: "Åbne aktiviteter",
      value: data.counts.open,
      delta: "Aktive lige nu",
      icon: BriefcaseBusiness,
      tone: "navy",
    },
    {
      label: "Nye i dag",
      value: data.counts.new,
      delta: "Kræver behandling",
      icon: Sparkles,
      tone: "blue",
    },
    {
      label: "Høj prioritet",
      value: data.counts.urgent,
      delta: "Følg op hurtigst muligt",
      icon: CircleAlert,
      tone: "red",
    },
    {
      label: "Afventer dele",
      value: data.counts.waiting,
      delta: "På tværs af køer",
      icon: Package,
      tone: "amber",
    },
  ];
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">{new Date().toLocaleDateString("da-DK", { weekday: "long" }).toUpperCase()} · DRIFTSOVERBLIK</span>
          <h1>God arbejdslyst 👋</h1>
          <p>Her er det vigtigste fra <CompanyName /> CSM lige nu.</p>
        </div>
        <Button onClick={newActivity}>
          <Plus />
          Opret aktivitet
        </Button>
      </div>
      <div className="metric-grid">
        {cards.map((c) => (
          <article className="metric" key={c.label}>
            <span className={`metric-icon ${c.tone}`}>
              <c.icon />
            </span>
            <div>
              <span>{c.label}</span>
              <strong>{c.value}</strong>
              <small>{c.delta}</small>
            </div>
          </article>
        ))}
      </div>
      <BulletinBoard />
      <div className="dashboard-grid">
        <section className="card recent">
          <div className="card-head">
            <div>
              <h2>Senest opdateret</h2>
              <p>Aktiviteter med nylige ændringer</p>
            </div>
            <button
              className="text-button"
              onClick={() => navigate("activities")}
            >
              Se alle <span>→</span>
            </button>
          </div>
          <ActivityTable items={data.recent} onOpen={openActivity} />
        </section>
        <StoreStatusOverview stores={data.stores || []} />
      </div>
      <section className="quick-actions">
        <h2>Hurtige handlinger</h2>
        <div>
          <button onClick={newActivity}>
            <span>
              <Plus />
            </span>
            <b>Ny aktivitet</b>
            <small>Registrér en ny sag</small>
          </button>
          <button onClick={() => navigate("history")}>
            <span>
              <Search />
            </span>
            <b>Serienummerhistorik</b>
            <small>Find tidligere reparationer</small>
          </button>
          <button
            onClick={() => window.open("/api/reports/activities.pdf", "_blank")}
          >
            <span>
              <Printer />
            </span>
            <b>Udskriv kø</b>
            <small>Arbejdsliste til teknikere</small>
          </button>
          <button onClick={() => navigate("part-history")}>
            <span>
              <Archive />
            </span>
            <b>Reservedelshistorik</b>
            <small>Se bestillinger og retur</small>
          </button>
        </div>
      </section>
    </>
  );
}

const overviewAgeClass = (item: any) =>
  item.closed
    ? "closed"
    : Number(item.working_days) <= 1
      ? "green"
      : Number(item.working_days) <= 4
        ? "yellow"
        : Number(item.working_days) === 5
          ? "red"
          : "black";
function TechnicianAgeMatrix({
  items,
  users,
  assignedFilter,
  onOpen,
}: {
  items: any[];
  users: any[];
  assignedFilter: string;
  onOpen: (id: number) => void;
}) {
  const days = Array.from({ length: 10 }, (_, i) => i),
    selected = users.find((u) => String(u.id) === String(assignedFilter)),
    names =
      assignedFilter && selected
        ? [selected.name]
        : [
            ...users.map((u) => u.name),
            ...(items.some((x) => !x.assigned_name) ? ["Ikke tildelt"] : []),
          ];
  return (
    <div className="age-matrix-wrap">
      <table className="age-matrix">
        <thead>
          <tr>
            <th>Tekniker</th>
            {days.map((day) => (
              <th key={day}>
                <b>
                  {day === 0
                    ? "I dag"
                    : day === 9
                      ? "9+ dage"
                      : `${day} ${day === 1 ? "dag" : "dage"}`}
                </b>
                <small>
                  {day <= 1
                    ? "Grøn"
                    : day <= 4
                      ? "Gul"
                      : day === 5
                        ? "Rød"
                        : "Sort"}
                </small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {names.map((name) => {
            const technicianCases = items.filter(
              (x) => (x.assigned_name || "Ikke tildelt") === name,
            );
            return (
              <tr key={name}>
                <th>
                  <span className="technician-avatar">
                    {name
                      .split(" ")
                      .map((x: string) => x[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div>
                    <b>{name}</b>
                    <small>
                      {technicianCases.length}{" "}
                      {technicianCases.length === 1 ? "sag" : "sager"}
                    </small>
                  </div>
                </th>
                {days.map((day) => {
                  const cases = technicianCases.filter(
                    (x) => Math.min(9, Number(x.working_days || 0)) === day,
                  );
                  return (
                    <td key={day} className={`matrix-day day-${day}`}>
                      <div>
                        {cases.map((item) => (
                          <button
                            key={item.id}
                            className={`case-bubble ${overviewAgeClass(item)}`}
                            onClick={() => onOpen(item.id)}
                            title={`#${item.id} · ${item.customer_name}\n${[item.vendor, item.product].filter(Boolean).join(" ")}\n${item.status} · ${item.working_days} arbejdsdage`}
                            aria-label={`Åbn aktivitet ${item.id}, ${item.customer_name}`}
                          >
                            <span>#{item.id}</span>
                          </button>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function OperationsOverview({
  openActivity,
}: {
  openActivity: (id: number) => void;
}) {
  const defaults = {
    search: "",
    assigned_to: "",
    store_id: "",
    customer_id: "",
    status: "",
    queue: "",
    closed_state: "open",
  };
  const [filters, setFilters] = useState<any>(defaults),
    [lookups, setLookups] = useState<Lookups>(),
    [data, setData] = useState<any>({ items: [], summary: {} }),
    [loading, setLoading] = useState(true),
    [view, setView] = useState<"matrix" | "list">("matrix");
  useEffect(() => {
    api<Lookups>("/lookups").then(setLookups);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams(
        Object.fromEntries(
          Object.entries(filters).map(([k, v]) => [k, String(v)]),
        ),
      );
      api<any>(`/overview?${params}`)
        .then(setData)
        .finally(() => setLoading(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [filters]);
  const set = (key: string, value: any) =>
    setFilters((current: any) => ({ ...current, [key]: value }));
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">DRIFT · ORIGINAL CSM-FLOW</span>
          <h1>Sagsoversigt</h1>
          <p>
            Teknikere på rækker, arbejdsdage i kolonner og klikbare sager som i
            det oprindelige CSM.
          </p>
        </div>
        <div className="overview-view-switch">
          <button
            className={view === "matrix" ? "active" : ""}
            onClick={() => setView("matrix")}
          >
            <LayoutDashboard />
            Matrix
          </button>
          <button
            className={view === "list" ? "active" : ""}
            onClick={() => setView("list")}
          >
            <FileText />
            Liste
          </button>
        </div>
      </div>
      <div className="overview-summary">
        <article>
          <span>Fundet</span>
          <b>{data.summary.total || 0}</b>
        </article>
        <article className="green">
          <span>0–1 arbejdsdag</span>
          <b>{data.summary.green || 0}</b>
        </article>
        <article className="yellow">
          <span>2–4 arbejdsdage</span>
          <b>{data.summary.yellow || 0}</b>
        </article>
        <article className="red">
          <span>5 arbejdsdage</span>
          <b>{data.summary.red || 0}</b>
        </article>
        <article className="black">
          <span>6+ arbejdsdage</span>
          <b>{data.summary.black || 0}</b>
        </article>
      </div>
      <section className="card overview-card">
        <div className="overview-filters">
          <label className="overview-search">
            <Search />
            <input
              value={filters.search}
              onChange={(e) => set("search", e.target.value)}
              placeholder="Søg aktivitet, kunde, serie eller opgave…"
            />
          </label>
          <select
            value={filters.assigned_to}
            onChange={(e) => set("assigned_to", e.target.value)}
          >
            <option value="">Alle medarbejdere</option>
            {lookups?.users.map((u) => (
              <option value={u.id} key={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select
            value={filters.store_id}
            onChange={(e) => set("store_id", e.target.value)}
          >
            <option value="">Alle butikker</option>
            {lookups?.stores.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={filters.customer_id}
            onChange={(e) => set("customer_id", e.target.value)}
          >
            <option value="">Alle kunder</option>
            {lookups?.customers.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={filters.status}
            onChange={(e) => set("status", e.target.value)}
          >
            <option value="">Alle statusser</option>
            {lookups?.statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            value={filters.queue}
            onChange={(e) => set("queue", e.target.value)}
          >
            <option value="">Alle køer</option>
            <optgroup label="Definerede køer">
              {lookups?.queues.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </optgroup>
            <optgroup label="Teknikernes køer">
              {lookups?.technicianQueues?.map((u) => (
                <option key={`tech-${u.id}`} value={`tech:${u.id}`}>
                  {u.name}
                </option>
              ))}
            </optgroup>
          </select>
          <select
            value={filters.closed_state}
            onChange={(e) => set("closed_state", e.target.value)}
          >
            <option value="open">Kun åbne</option>
            <option value="closed">Kun lukkede</option>
            <option value="all">Åbne og lukkede</option>
          </select>
          <Button kind="ghost" onClick={() => setFilters(defaults)}>
            <X />
            Nulstil
          </Button>
        </div>
        <div className="age-legend">
          <span>
            <i className="green" />
            0–1 arbejdsdag
          </span>
          <span>
            <i className="yellow" />
            2–4 arbejdsdage
          </span>
          <span>
            <i className="red" />5 arbejdsdage
          </span>
          <span>
            <i className="black" />
            6+ arbejdsdage
          </span>
          <small>Klik på en boble for at åbne sagen</small>
        </div>
        {loading ? (
          <div className="loading">Henter sagsoversigt…</div>
        ) : data.items.length ? (
          view === "matrix" ? (
            <TechnicianAgeMatrix
              items={data.items}
              users={lookups?.users || []}
              assignedFilter={filters.assigned_to}
              onOpen={openActivity}
            />
          ) : (
            <div className="table-wrap">
              <table className="overview-table">
                <thead>
                  <tr>
                    <th>Aktivitet</th>
                    <th>Kunde / produkt</th>
                    <th>Butik</th>
                    <th>Ansvarlig</th>
                    <th>Status / kø</th>
                    <th>Oprettet</th>
                    <th>Arbejdsdage</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item: any) => (
                    <tr key={item.id} onClick={() => openActivity(item.id)}>
                      <td>
                        <b className="activity-no">#{item.id}</b>
                        <small className="mono">
                          {item.serial_number || "Intet serienr."}
                        </small>
                      </td>
                      <td>
                        <b>{item.customer_name}</b>
                        <small>
                          {[item.vendor, item.product]
                            .filter(Boolean)
                            .join(" · ") || item.task}
                        </small>
                      </td>
                      <td>
                        <b>{item.store_name || "Ingen butik"}</b>
                        <small>{item.priority} prioritet</small>
                      </td>
                      <td>{item.assigned_name || "Ikke tildelt"}</td>
                      <td>
                        <Badge tone={statusTone[item.status] || "gray"}>
                          {item.status}
                        </Badge>
                        <small>{item.queue}</small>
                      </td>
                      <td>{date(item.created_at)}</td>
                      <td>
                        <span className={`age-pill ${overviewAgeClass(item)}`}>
                          {item.working_days}{" "}
                          {Number(item.working_days) === 1 ? "dag" : "dage"}
                          {item.closed ? " · lukket" : ""}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <Empty
            icon={Gauge}
            title="Ingen sager i oversigten"
            text="Prøv at ændre medarbejder, butik, kunde eller status."
          />
        )}
      </section>
    </>
  );
}

const activityColumns: [string, string, (a: any) => ReactNode][] = [
  ["id", "Aktivitet", (a) => (<><b className="activity-no">#{a.id}</b><small>{a.serial_number || "Intet serienr."}</small></>)],
  ["customer", "Kunde & produkt", (a) => (<><b>{a.customer_name || "Ingen kunde"}</b><small>{[a.vendor, a.product].filter(Boolean).join(" · ")}</small></>)],
  ["status", "Status", (a) => <Badge tone={statusTone[a.status] || "gray"}>{a.status}</Badge>],
  ["queue", "Kø", (a) => a.queue],
  ["assigned", "Ansvarlig", (a) => a.assigned_name || "Ikke tildelt"],
  ["updated", "Opdateret", (a) => date(a.updated_at)],
  ["created", "Oprettet", (a) => date(a.created_at)],
  ["priority", "Prioritet", (a) => a.priority || "—"],
  ["team", "Team", (a) => a.team || "—"],
  ["payment", "Afregning", (a) => a.payment_type || "—"],
  ["source", "Oprettet via", (a) => a.intake_source || "—"],
  ["eta", "Forventet færdig", (a) => (a.eta_at ? date(a.eta_at) : "—")],
  ["reference", "Kunde-/partnerref.", (a) => a.partner_reference || a.customer_reference || "—"],
  ["closed", "Afsluttet", (a) => (a.closed_at ? date(a.closed_at) : "—")],
];
const defaultActivityColumns = ["id", "customer", "status", "queue", "assigned", "updated"];
function ActivityTable({
  items,
  onOpen,
  columns = defaultActivityColumns,
}: {
  items: Activity[];
  onOpen: (id: number) => void;
  columns?: string[];
}) {
  const cols = activityColumns.filter(([k]) => columns.includes(k));
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {cols.map(([k, label]) => (
              <th key={k}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id} onClick={() => onOpen(a.id)}>
              {cols.map(([k, , render]) => (
                <td key={k}>{render(a)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function ColumnPicker({ columns, setColumns }: { columns: string[]; setColumns: (c: string[]) => void }) {
  return (
    <details className="column-picker">
      <summary>Kolonner ({columns.length})</summary>
      <div>
        {activityColumns.map(([k, label]) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={columns.includes(k)}
              disabled={k === "id"}
              onChange={(e) =>
                setColumns(
                  e.target.checked
                    ? activityColumns.map(([x]) => x).filter((x) => x === k || columns.includes(x))
                    : columns.filter((x) => x !== k),
                )
              }
            />
            {label}
          </label>
        ))}
        <button type="button" className="text-button" onClick={() => setColumns(defaultActivityColumns)}>
          Standardkolonner
        </button>
      </div>
    </details>
  );
}

function Activities({
  globalSearch,
  openActivity,
}: {
  globalSearch: string;
  openActivity: (id: number) => void;
}) {
  const empty = {
    status: "",
    queue: "",
    team: "",
    vendor: "",
    payment_type: "",
    partner: "",
    intake_source: "",
    priority: "",
    assigned_to: "",
    closed_state: "open",
    date_field: "created",
    from: "",
    to: "",
    include_old: false,
    sort: "updated",
    direction: "desc",
  };
  const [items, setItems] = useState<Activity[]>([]),
    [search, setSearch] = useState(globalSearch),
    [filters, setFilters] = useState<any>(empty),
    [advanced, setAdvanced] = useState(false),
    [columns, setColumnsState] = useState<string[]>(() => {
      try {
        const c = JSON.parse(localStorage.getItem("csm.activity.columns") || "null");
        return Array.isArray(c) && c.length ? c : defaultActivityColumns;
      } catch {
        return defaultActivityColumns;
      }
    }),
    [lookups, setLookups] = useState<Lookups>();
  const setColumns = (c: string[]) => {
    setColumnsState(c);
    try {
      localStorage.setItem("csm.activity.columns", JSON.stringify(c));
    } catch {}
  };
  const set = (k: string, v: any) => setFilters((f: any) => ({ ...f, [k]: v }));
  useEffect(() => {
    api("/lookups").then(setLookups);
  }, []);
  useEffect(() => {
    setSearch(globalSearch);
  }, [globalSearch]);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({
        search,
        ...Object.fromEntries(
          Object.entries(filters).map(([k, v]) => [k, String(v)]),
        ),
      });
      api<Activity[]>(`/activities?${p}`).then(setItems);
    }, 180);
    return () => clearTimeout(t);
  }, [search, filters]);
  const total = Number(items[0]?.total_count || 0);
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">SAGSSTYRING</span>
          <h1>Aktiviteter</h1>
          <p>{total} aktiviteter matcher dit aktuelle udvalg.</p>
        </div>
        <Button kind="secondary" onClick={() => setAdvanced(!advanced)}>
          <Search />
          {advanced ? "Skjul avanceret søgning" : "Avanceret søgning"}
        </Button>
      </div>
      <section className="card activity-card">
        <SavedSearches
          current={{ search, filters, columns }}
          apply={(p) => {
            if (Array.isArray(p.columns) && p.columns.length) setColumns(p.columns);
            setSearch(p.search || "");
            setFilters({ ...empty, ...(p.filters || {}) });
            if (p.filters && Object.entries(p.filters).some(([k, v]) => !["closed_state", "sort", "direction", "date_field"].includes(k) && v)) setAdvanced(true);
          }}
        />
        <div className="filters">
          <label>
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nr., kunde, adresse, kontakt, serie/IMEI, skade- eller leverandørref."
            />
          </label>
          <select
            value={filters.closed_state}
            onChange={(e) => set("closed_state", e.target.value)}
          >
            <option value="open">Åbne aktiviteter</option>
            <option value="closed">Lukkede aktiviteter</option>
            <option value="all">Åbne og lukkede</option>
          </select>
          <select
            value={filters.status}
            onChange={(e) => set("status", e.target.value)}
          >
            <option value="">Alle statusser</option>
            {lookups?.statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select
            value={filters.queue}
            onChange={(e) => set("queue", e.target.value)}
          >
            <option value="">Alle køer</option>
            <optgroup label="Definerede køer">
              {lookups?.queues.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </optgroup>
            <optgroup label="Teknikernes køer">
              {lookups?.technicianQueues?.map((u) => (
                <option key={`tech-${u.id}`} value={`tech:${u.id}`}>
                  {u.name}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        {advanced && (
          <div className="advanced-filters">
            <Field label="Team">
              <select
                value={filters.team}
                onChange={(e) => set("team", e.target.value)}
              >
                <option value="">Alle teams</option>
                {lookups?.teams.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Leverandør">
              <select
                value={filters.vendor}
                onChange={(e) => set("vendor", e.target.value)}
              >
                <option value="">Alle leverandører</option>
                {lookups?.vendors.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Afregning">
              <select
                value={filters.payment_type}
                onChange={(e) => set("payment_type", e.target.value)}
              >
                <option value="">Alle typer</option>
                {lookups?.paymentTypes.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Partner">
              <select
                value={filters.partner}
                onChange={(e) => set("partner", e.target.value)}
              >
                <option value="">Alle partnere</option>
                {lookups?.partners.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Oprettet via">
              <select
                value={filters.intake_source}
                onChange={(e) => set("intake_source", e.target.value)}
              >
                <option value="">Alle kilder</option>
                {lookups?.intakeSources.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Prioritet">
              <select
                value={filters.priority}
                onChange={(e) => set("priority", e.target.value)}
              >
                <option value="">Alle prioriteter</option>
                {lookups?.priorities.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Ansvarlig">
              <select
                value={filters.assigned_to}
                onChange={(e) => set("assigned_to", e.target.value)}
              >
                <option value="">Alle medarbejdere</option>
                {lookups?.users.map((u) => (
                  <option value={u.id} key={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Datofelt">
              <select
                value={filters.date_field}
                onChange={(e) => set("date_field", e.target.value)}
              >
                <option value="created">Oprettet</option>
                <option value="updated">Opdateret</option>
                <option value="eta">Forventet færdig</option>
                <option value="partner_received">Modtaget hos partner</option>
              </select>
            </Field>
            <Field label="Fra dato">
              <input
                type="date"
                value={filters.from}
                onChange={(e) => set("from", e.target.value)}
              />
            </Field>
            <Field label="Til dato">
              <input
                type="date"
                value={filters.to}
                onChange={(e) => set("to", e.target.value)}
              />
            </Field>
            <Field label="Sortér efter">
              <select
                value={filters.sort}
                onChange={(e) => set("sort", e.target.value)}
              >
                <option value="updated">Senest opdateret</option>
                <option value="created">Oprettet</option>
                <option value="id">Aktivitetsnummer</option>
                <option value="status">Status</option>
                <option value="priority">Prioritet</option>
                <option value="customer">Kunde</option>
                <option value="vendor">Leverandør</option>
                <option value="serial">Serie/IMEI</option>
                <option value="eta">Forventet færdig</option>
              </select>
            </Field>
            <Field label="Rækkefølge">
              <select
                value={filters.direction}
                onChange={(e) => set("direction", e.target.value)}
              >
                <option value="desc">Nyeste / faldende</option>
                <option value="asc">Ældste / stigende</option>
              </select>
            </Field>
            <label className="check-filter">
              <input
                type="checkbox"
                checked={filters.include_old}
                onChange={(e) => set("include_old", e.target.checked)}
              />
              Medtag aktiviteter ældre end ét år
            </label>
          </div>
        )}
        <div className="filter-actions">
          <Button
            kind="ghost"
            onClick={() => {
              setSearch("");
              setFilters(empty);
            }}
          >
            <X />
            Nulstil alle filtre
          </Button>
          <ColumnPicker columns={columns} setColumns={setColumns} />
          <span>
            {total > items.length
              ? `Viser ${items.length} af ${total}`
              : `${total} fundet`}
          </span>
        </div>
        {items.length ? (
          <ActivityTable items={items} onOpen={openActivity} columns={columns} />
        ) : (
          <Empty
            title="Ingen aktiviteter fundet"
            text="Prøv at justere din søgning eller dine filtre."
          />
        )}
      </section>
    </>
  );
}

function NewActivity({
  onCreated,
  onCancel,
}: {
  onCreated: (id: number) => void;
  onCancel: () => void;
}) {
  const [lookups, setLookups] = useState<Lookups>(),
    [step, setStep] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [form, setForm] = useState<any>({
      intake_source: "Andet",
      payment_type: "Garanti",
      queue: "Indskrivning",
      status: "Ny",
      priority: "Normal",
    });
  useEffect(() => {
    api("/lookups").then(setLookups);
  }, []);
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const a = await api<Activity>("/activities", {
        method: "POST",
        body: JSON.stringify(form),
      });
      onCreated(a.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">NY SAG</span>
          <h1>Opret aktivitet</h1>
          <p>Registrér kunde, produkt og opgave i tre enkle trin.</p>
        </div>
        <Button kind="ghost" onClick={onCancel}>
          <X />
          Annuller
        </Button>
      </div>
      <div className="wizard-layout">
        <aside className="steps">
          {[
            [1, "Kunde & kilde", "Hvem kommer sagen fra?"],
            [2, "Produkt & fejl", "Hvad skal serviceres?"],
            [3, "Workflow", "Hvor skal sagen hen?"],
          ].map(([n, t, s]: any) => (
            <button
              className={step === n ? "active" : step > n ? "done" : ""}
              onClick={() => Number(n) < step && setStep(n)}
              key={n}
            >
              <span>{step > n ? <Check /> : n}</span>
              <div>
                <b>{t}</b>
                <small>{s}</small>
              </div>
            </button>
          ))}
        </aside>
        <section className="card wizard">
          <div className="wizard-head">
            <span>TRIN {step} AF 3</span>
            <h2>
              {step === 1
                ? "Kunde og indgang"
                : step === 2
                  ? "Produkt og opgave"
                  : "Fordeling og prioritet"}
            </h2>
          </div>
          {step === 1 && (
            <div className="form-grid">
              <Field label="Oprettet via">
                <select
                  value={form.intake_source}
                  onChange={(e) => set("intake_source", e.target.value)}
                >
                  {["Andet", "Kunde", "Partner", "AON", "KF"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Kunde">
                <select
                  value={form.customer_id || ""}
                  onChange={(e) =>
                    set("customer_id", Number(e.target.value) || null)
                  }
                >
                  <option value="">Vælg kunde…</option>
                  {lookups?.customers.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kundens reference">
                <input
                  value={form.customer_reference || ""}
                  onChange={(e) => set("customer_reference", e.target.value)}
                  placeholder="Fx PO-10492"
                />
              </Field>
              <Field label="Forsikrings-/policenr.">
                <input
                  value={form.policy_no || ""}
                  onChange={(e) => set("policy_no", e.target.value)}
                />
              </Field>
            </div>
          )}
          {step === 2 && (
            <div className="form-grid">
              <Field label="Leverandør">
                <input
                  value={form.vendor || ""}
                  onChange={(e) => set("vendor", e.target.value)}
                  placeholder="Fx Xerox, Apple eller HP"
                />
              </Field>
              <Field label="Produkt">
                <input
                  value={form.product || ""}
                  onChange={(e) => set("product", e.target.value)}
                  placeholder="Model eller produktnavn"
                />
              </Field>
              <Field label="Serienummer">
                <input
                  value={form.serial_number || ""}
                  onChange={(e) => set("serial_number", e.target.value)}
                  placeholder="Scan eller indtast"
                />
              </Field>
              <Field label="Garantidato">
                <input
                  type="date"
                  value={form.warranty_until || ""}
                  onChange={(e) => set("warranty_until", e.target.value)}
                />
              </Field>
              <Field label="Opgave / fejlbeskrivelse" wide>
                <textarea
                  rows={6}
                  value={form.task || ""}
                  onChange={(e) => set("task", e.target.value)}
                  placeholder="Beskriv fejlen, symptomerne og kundens forventning…"
                />
              </Field>
            </div>
          )}
          {step === 3 && (
            <div className="form-grid">
              <Field label="Kø">
                <select
                  value={form.queue}
                  onChange={(e) => set("queue", e.target.value)}
                >
                  {lookups?.queues.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Ansvarlig">
                <select
                  value={form.assigned_to || ""}
                  onChange={(e) =>
                    set("assigned_to", Number(e.target.value) || null)
                  }
                >
                  <option value="">Mig / automatisk</option>
                  {lookups?.users.map((u) => (
                    <option value={u.id} key={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Prioritet">
                <select
                  value={form.priority}
                  onChange={(e) => set("priority", e.target.value)}
                >
                  {lookups?.priorities.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Afregning">
                <select
                  value={form.payment_type}
                  onChange={(e) => set("payment_type", e.target.value)}
                >
                  {lookups?.paymentTypes.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Leveringskontakt">
                <input
                  value={form.delivery_contact || ""}
                  onChange={(e) => set("delivery_contact", e.target.value)}
                />
              </Field>
              <Field label="Leveringsadresse">
                <input
                  value={form.delivery_address || ""}
                  onChange={(e) => set("delivery_address", e.target.value)}
                />
              </Field>
            </div>
          )}
          {error && (
            <div className="error">
              <CircleAlert />
              {error}
            </div>
          )}
          <div className="wizard-actions">
            {step > 1 ? (
              <Button kind="secondary" onClick={() => setStep(step - 1)}>
                Tilbage
              </Button>
            ) : (
              <span />
            )}
            {step < 3 ? (
              <Button
                onClick={() => setStep(step + 1)}
                disabled={step === 2 && !form.task?.trim()}
              >
                Fortsæt <span>→</span>
              </Button>
            ) : (
              <Button onClick={submit} disabled={busy || !form.task?.trim()}>
                {busy ? "Opretter…" : "Opret aktivitet"}
              </Button>
            )}
          </div>
        </section>
        <aside className="summary-card">
          <span className="kicker">FORHÅNDSVISNING</span>
          <h3>{form.product || "Nyt produkt"}</h3>
          <p>
            {form.task || "Opgavebeskrivelsen vises her, når du udfylder den."}
          </p>
          <dl>
            <div>
              <dt>Kunde</dt>
              <dd>
                {lookups?.customers.find((c) => c.id === form.customer_id)
                  ?.name || "Ikke valgt"}
              </dd>
            </div>
            <div>
              <dt>Serienr.</dt>
              <dd>{form.serial_number || "—"}</dd>
            </div>
            <div>
              <dt>Kø</dt>
              <dd>{form.queue}</dd>
            </div>
            <div>
              <dt>Prioritet</dt>
              <dd>
                <Badge
                  tone={
                    form.priority === "Høj" || form.priority === "Kritisk"
                      ? "red"
                      : "gray"
                  }
                >
                  {form.priority}
                </Badge>
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}

function NewActivityModern({
  onCreated,
  onCancel,
}: {
  onCreated: (id: number) => void;
  onCancel: () => void;
}) {
  const defaults = {
    intake_source: "Walk-in",
    intake_delivery_method: "Indleveres i butik",
    team: "Service",
    payment_type: "Kundebetalt",
    payment_method: "Betal ved afhentning",
    queue: "Indskrivning",
    status: "Ny",
    priority: "Normal",
    self_pickup: false,
    goodwill: false,
    vip: false,
    activity_verified: false,
    activity_invoiced: false,
  };
  const [lookups, setLookups] = useState<Lookups>(),
    [step, setStep] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [form, setForm] = useState<any>(defaults);
  useEffect(() => {
    api("/lookups").then(setLookups);
  }, []);
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  function source(value: string) {
    const rules =
      value === "Partner"
        ? {
            team: "Partner",
            queue: "Partner",
            status: "Ny",
            payment_type: "Faktura",
            payment_method: "",
          }
        : value === "Online kunde"
          ? {
              team: "Service",
              queue: "Online indskrivning",
              status: "Ny",
              payment_type: "Kundebetalt",
              payment_method: "Online betaling",
            }
          : {
              team: "Service",
              queue: "Indskrivning",
              status: "Ny",
              payment_type: "Kundebetalt",
              payment_method: "Betal ved afhentning",
            };
    setForm((f: any) => ({
      ...f,
      intake_source: value,
      ...rules,
    }));
  }
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const a = await api<Activity>("/activities", {
        method: "POST",
        body: JSON.stringify(form),
      });
      onCreated(a.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const customer = lookups?.customers.find((c) => c.id === form.customer_id);
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">NY SAG</span>
          <h1>Opret aktivitet</h1>
          <p>
            Online kunde, walk-in og partner med en samlet indskrivnings- og
            fragtproces.
          </p>
        </div>
        <Button kind="ghost" onClick={onCancel}>
          <X />
          Annuller
        </Button>
      </div>
      <div className="wizard-layout">
        <aside className="steps">
          {[
            [1, "Kunde & kilde", "Online, walk-in eller partner"],
            [2, "Produkt & opgave", "Enhed, fejl og service"],
            [3, "Workflow", "Fordeling og afregning"],
            [4, "Indlevering & retur", "Butik, fragt og faktura"],
          ].map(([n, t, s]: any) => (
            <button
              className={step === n ? "active" : step > n ? "done" : ""}
              onClick={() => Number(n) < step && setStep(n)}
              key={n}
            >
              <span>{step > n ? <Check /> : n}</span>
              <div>
                <b>{t}</b>
                <small>{s}</small>
              </div>
            </button>
          ))}
        </aside>
        <section className="card wizard">
          <div className="wizard-head">
            <span>TRIN {step} AF 4</span>
            <h2>
              {
                [
                  "",
                  "Kunde og indgang",
                  "Produkt og opgave",
                  "Workflow og afregning",
                  "Indlevering, retur og faktura",
                ][step]
              }
            </h2>
          </div>
          {step === 1 && (
            <div className="form-grid">
              <Field label="Oprettet via">
                <select
                  value={form.intake_source}
                  onChange={(e) => source(e.target.value)}
                >
                  <option>Online kunde</option>
                  <option>Walk-in</option>
                  <option>Partner</option>
                </select>
              </Field>
              <Field label="Kunde">
                <select
                  value={form.customer_id || ""}
                  onChange={(e) =>
                    set("customer_id", Number(e.target.value) || null)
                  }
                >
                  <option value="">Vælg kunde…</option>
                  {lookups?.customers.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kundenavn på sagen">
                <input
                  value={form.customer_name_snapshot || ""}
                  onChange={(e) =>
                    set("customer_name_snapshot", e.target.value)
                  }
                  placeholder={customer?.name || "Privatkunde eller modtager"}
                />
              </Field>
              <Field label="Kundens reference">
                <input
                  value={form.customer_reference || ""}
                  onChange={(e) => set("customer_reference", e.target.value)}
                />
              </Field>
              <Field label="Police-/forsikringsnr.">
                <input
                  value={form.policy_no || ""}
                  onChange={(e) => set("policy_no", e.target.value)}
                />
              </Field>
              <Field label="Kontaktperson">
                <input
                  value={form.contact_name || ""}
                  onChange={(e) => set("contact_name", e.target.value)}
                />
              </Field>
              <Field label="Telefon">
                <input
                  value={form.customer_phone || ""}
                  onChange={(e) => set("customer_phone", e.target.value)}
                />
              </Field>
              <Field label="E-mail">
                <input
                  type="email"
                  value={form.customer_email || ""}
                  onChange={(e) => set("customer_email", e.target.value)}
                />
              </Field>
              <Field label="Adresse">
                <input
                  value={form.street || ""}
                  onChange={(e) => set("street", e.target.value)}
                />
              </Field>
              <Field label="Adresse 2">
                <input
                  value={form.customer_street2 || ""}
                  onChange={(e) => set("customer_street2", e.target.value)}
                />
              </Field>
              <Field label="Postnummer">
                <input
                  value={form.postal_code || ""}
                  onChange={(e) => set("postal_code", e.target.value)}
                />
              </Field>
              <Field label="By">
                <input
                  value={form.city || ""}
                  onChange={(e) => set("city", e.target.value)}
                />
              </Field>
              {form.intake_source === "AON" && (
                <>
                  <Field label="Skadenummer">
                    <input
                      value={form.damage_number || ""}
                      onChange={(e) => set("damage_number", e.target.value)}
                    />
                  </Field>
                  <Field label="Skadebehandler">
                    <input
                      value={form.claim_handler_name || ""}
                      onChange={(e) =>
                        set("claim_handler_name", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Skadebehandler telefon">
                    <input
                      value={form.claim_handler_phone || ""}
                      onChange={(e) =>
                        set("claim_handler_phone", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Skadebehandler e-mail">
                    <input
                      type="email"
                      value={form.claim_handler_email || ""}
                      onChange={(e) =>
                        set("claim_handler_email", e.target.value)
                      }
                    />
                  </Field>
                </>
              )}
              {form.intake_source === "Partner" && (
                <>
                  <Field label="Partner">
                    <input
                      list="partner-list"
                      value={form.partner_name || ""}
                      onChange={(e) => set("partner_name", e.target.value)}
                    />
                    <datalist id="partner-list">
                      {lookups?.partners.map((x) => (
                        <option key={x} value={x} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label="Partnerreference">
                    <input
                      value={form.partner_reference || ""}
                      onChange={(e) => set("partner_reference", e.target.value)}
                    />
                  </Field>
                  <Field label="Modtaget hos partner">
                    <input
                      type="date"
                      value={form.partner_received_at || ""}
                      onChange={(e) =>
                        set("partner_received_at", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Fax">
                    <input
                      value={form.customer_fax || ""}
                      onChange={(e) => set("customer_fax", e.target.value)}
                    />
                  </Field>
                </>
              )}
              {form.intake_source === "Online kunde" && (
                <>
                  <Field label="Sagstype">
                    <select
                      value={form.customer_case_type || ""}
                      onChange={(e) =>
                        set("customer_case_type", e.target.value)
                      }
                    >
                      <option value="">Vælg…</option>
                      <option>Privatkunde</option>
                      <option>Erhvervskunde</option>
                      <option>Forsikringssag</option>
                      <option>Reklamation</option>
                    </select>
                  </Field>
                  <Field label="Købsdato">
                    <input
                      type="date"
                      value={form.purchase_date || ""}
                      onChange={(e) => set("purchase_date", e.target.value)}
                    />
                  </Field>
                  <Field label="Enhedens alder (måneder)">
                    <input
                      type="number"
                      min="0"
                      value={form.device_age_months || ""}
                      onChange={(e) =>
                        set("device_age_months", Number(e.target.value))
                      }
                    />
                  </Field>
                  <Field label="Afskrivning %">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={form.depreciation_percent || ""}
                      onChange={(e) =>
                        set("depreciation_percent", Number(e.target.value))
                      }
                    />
                  </Field>
                  <Field label="Afregningsvalg">
                    <select
                      value={form.settlement_choice || ""}
                      onChange={(e) => set("settlement_choice", e.target.value)}
                    >
                      <option value="">Ikke valgt</option>
                      <option>Reparation</option>
                      <option>Ombytning</option>
                      <option>Kontantafregning</option>
                      <option>6000</option>
                      <option>5823</option>
                    </select>
                  </Field>
                </>
              )}
              <Field label="Kundenote" wide>
                <textarea
                  rows={3}
                  value={form.customer_note || ""}
                  onChange={(e) => set("customer_note", e.target.value)}
                />
              </Field>
            </div>
          )}
          {step === 2 && (
            <div className="form-grid">
              <Field label="Leverandør">
                <input
                  list="vendor-list"
                  value={form.vendor || ""}
                  onChange={(e) => set("vendor", e.target.value)}
                />
                <datalist id="vendor-list">
                  {lookups?.vendors.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              </Field>
              <Field label="Produkt / model">
                <input
                  value={form.product || ""}
                  onChange={(e) => set("product", e.target.value)}
                />
              </Field>
              <ImeiLookupField
                value={form.serial_number || ""}
                onChange={(v) => set("serial_number", v)}
                onApply={(r) =>
                  setForm((f: any) => ({
                    ...f,
                    vendor: r.brand || f.vendor,
                    product: r.model_name || r.model || f.product,
                  }))
                }
              />
              <SerialDuplicateWarning serial={form.serial_number || ""} />
              <Field label="Konfiguration">
                <input
                  value={form.configuration || ""}
                  onChange={(e) => set("configuration", e.target.value)}
                />
              </Field>
              <Field label="Installationsdato">
                <input
                  type="date"
                  value={form.install_date || ""}
                  onChange={(e) => set("install_date", e.target.value)}
                />
              </Field>
              <Field label="Garanti til">
                <input
                  type="date"
                  value={form.warranty_until || ""}
                  onChange={(e) => set("warranty_until", e.target.value)}
                />
              </Field>
              <Field label="Fejlkode">
                <select
                  value={form.error_code || ""}
                  onChange={(e) => set("error_code", e.target.value)}
                >
                  <option value="">Vælg…</option>
                  {lookups?.errorCodes?.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Servicetype">
                <select
                  value={form.service_type || ""}
                  onChange={(e) => set("service_type", e.target.value)}
                >
                  <option value="">Vælg…</option>
                  {lookups?.serviceTypes?.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Synlige skader" wide>
                <textarea
                  rows={2}
                  value={form.visible_damage || ""}
                  onChange={(e) => set("visible_damage", e.target.value)}
                />
              </Field>
              <Field label="Andre skader" wide>
                <textarea
                  rows={2}
                  value={form.other_damage || ""}
                  onChange={(e) => set("other_damage", e.target.value)}
                />
              </Field>
              <Field label="Medfølgende tilbehør" wide>
                <textarea
                  rows={2}
                  value={form.accessories || ""}
                  onChange={(e) => set("accessories", e.target.value)}
                />
              </Field>
              <Field label="Opgave / fejlbeskrivelse" wide>
                <textarea
                  required
                  rows={5}
                  value={form.task || ""}
                  onChange={(e) => set("task", e.target.value)}
                />
              </Field>
            </div>
          )}
          {step === 3 && (
            <div className="form-grid">
              <Field label="Butik">
                <select
                  value={form.store_id || ""}
                  onChange={(e) =>
                    set("store_id", Number(e.target.value) || null)
                  }
                >
                  <option value="">Brugerens egen butik</option>
                  {lookups?.stores.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Team">
                <select
                  value={form.team}
                  onChange={(e) => set("team", e.target.value)}
                >
                  {lookups?.teams.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Kø">
                <select
                  value={form.queue}
                  onChange={(e) => set("queue", e.target.value)}
                >
                  {lookups?.queues.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select
                  value={form.status}
                  onChange={(e) => set("status", e.target.value)}
                >
                  {lookups?.statuses.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Prioritet">
                <select
                  value={form.priority}
                  onChange={(e) => set("priority", e.target.value)}
                >
                  {lookups?.priorities.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Ansvarlig">
                <select
                  value={form.assigned_to || ""}
                  onChange={(e) =>
                    set("assigned_to", Number(e.target.value) || null)
                  }
                >
                  <option value="">Ikke tildelt</option>
                  {lookups?.users.map((u) => (
                    <option value={u.id} key={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Afregning">
                <select
                  value={form.payment_type}
                  onChange={(e) => {
                    set("payment_type", e.target.value);
                    if (e.target.value !== "Kundebetalt")
                      set("payment_method", "");
                  }}
                >
                  {lookups?.paymentTypes.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              {form.payment_type === "Kundebetalt" && (
                <Field label="Betalingsmåde">
                  <select
                    required
                    value={form.payment_method || ""}
                    onChange={(e) => set("payment_method", e.target.value)}
                  >
                    <option value="">Vælg…</option>
                    <option>Online betaling</option>
                    <option>Betal ved afhentning</option>
                  </select>
                </Field>
              )}
            </div>
          )}
          {step === 4 && (
            <div className="form-grid">
              <Field label="Hvordan kommer enheden ind?">
                <select
                  value={form.intake_delivery_method || "Indleveres i butik"}
                  onChange={(e) =>
                    set("intake_delivery_method", e.target.value)
                  }
                >
                  <option>Indleveres i butik</option>
                  <option>Sender selv</option>
                  <option>Køb selvbetalt label</option>
                </select>
              </Field>
              {form.intake_delivery_method === "Indleveres i butik" && (
                <Field label="Indleveringsbutik">
                  <select
                    value={form.intake_store_id || form.store_id || ""}
                    onChange={(e) =>
                      set("intake_store_id", Number(e.target.value) || null)
                    }
                  >
                    <option value="">Vælg butik…</option>
                    {lookups?.stores.map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {form.intake_delivery_method === "Sender selv" && (
                <div className="integration-note">
                  <Package />
                  <div>
                    <b>Kunden sørger selv for fragten</b>
                    <span>
                      Der oprettes en indgående forsendelse, som afventer
                      tracking og modtagelse.
                    </span>
                  </div>
                </div>
              )}
              {form.intake_delivery_method === "Køb selvbetalt label" && (
                <div className="integration-note">
                  <Package />
                  <div>
                    <b>Selvbetalt fragtlabel</b>
                    <span>
                      Der oprettes en indgående GLS-label, som afventer betaling
                      og udstedelse via den valgte fragtintegration.
                    </span>
                  </div>
                </div>
              )}
              <label className="check-filter">
                <input
                  type="checkbox"
                  checked={!!form.self_pickup}
                  onChange={(e) => set("self_pickup", e.target.checked)}
                />
                Kunden afhenter selv
              </label>
              <Field label="Transportør">
                <input
                  value={form.carrier || ""}
                  onChange={(e) => set("carrier", e.target.value)}
                />
              </Field>
              <Field label="Forsendelsesreference">
                <input
                  value={form.carrier_reference || ""}
                  onChange={(e) => set("carrier_reference", e.target.value)}
                />
              </Field>
              <Field label="Leveringsnavn">
                <input
                  value={form.delivery_customer_name || ""}
                  onChange={(e) =>
                    set("delivery_customer_name", e.target.value)
                  }
                />
              </Field>
              <Field label="Leveringsadresse">
                <input
                  value={form.delivery_address || ""}
                  onChange={(e) => set("delivery_address", e.target.value)}
                />
              </Field>
              <Field label="Leveringspostnr.">
                <input
                  value={form.delivery_postal_code || ""}
                  onChange={(e) => set("delivery_postal_code", e.target.value)}
                />
              </Field>
              <Field label="Leveringsby">
                <input
                  value={form.delivery_city || ""}
                  onChange={(e) => set("delivery_city", e.target.value)}
                />
              </Field>
              <Field label="Leveringskontakt">
                <input
                  value={form.delivery_contact || ""}
                  onChange={(e) => set("delivery_contact", e.target.value)}
                />
              </Field>
              <Field label="Leveringsnote" wide>
                <textarea
                  rows={2}
                  value={form.delivery_note || ""}
                  onChange={(e) => set("delivery_note", e.target.value)}
                />
              </Field>
              <Field label="Fakturanavn">
                <input
                  value={form.invoice_customer_name || ""}
                  onChange={(e) => set("invoice_customer_name", e.target.value)}
                />
              </Field>
              <Field label="Fakturaadresse">
                <input
                  value={form.invoice_street || ""}
                  onChange={(e) => set("invoice_street", e.target.value)}
                />
              </Field>
              <Field label="Fakturapostnr.">
                <input
                  value={form.invoice_postal_code || ""}
                  onChange={(e) => set("invoice_postal_code", e.target.value)}
                />
              </Field>
              <Field label="Fakturaby">
                <input
                  value={form.invoice_city || ""}
                  onChange={(e) => set("invoice_city", e.target.value)}
                />
              </Field>
              <Field label="Debitor nr.">
                <input
                  value={form.debtor_number || ""}
                  onChange={(e) => set("debtor_number", e.target.value)}
                />
              </Field>
              <Field label="Leverandørfakturaref.">
                <input
                  value={form.vendor_invoice_reference || ""}
                  onChange={(e) =>
                    set("vendor_invoice_reference", e.target.value)
                  }
                />
              </Field>
              <Field label="Fakturanote" wide>
                <textarea
                  rows={2}
                  value={form.invoice_note || ""}
                  onChange={(e) => set("invoice_note", e.target.value)}
                />
              </Field>
            </div>
          )}
          {error && (
            <div className="error">
              <CircleAlert />
              {error}
            </div>
          )}
          <div className="wizard-actions">
            {step > 1 ? (
              <Button kind="secondary" onClick={() => setStep(step - 1)}>
                Tilbage
              </Button>
            ) : (
              <span />
            )}
            {step < 4 ? (
              <Button
                onClick={() => setStep(step + 1)}
                disabled={step === 2 && !form.task?.trim()}
              >
                Fortsæt <span>→</span>
              </Button>
            ) : (
              <Button onClick={submit} disabled={busy || !form.task?.trim()}>
                {busy ? "Opretter…" : "Opret aktivitet"}
              </Button>
            )}
          </div>
        </section>
        <aside className="summary-card">
          <span className="kicker">FORHÅNDSVISNING</span>
          <Badge tone="blue">{form.intake_source}</Badge>
          <h3>{form.product || "Nyt produkt"}</h3>
          <p>{form.task || "Opgavebeskrivelsen vises her."}</p>
          <dl>
            <div>
              <dt>Kunde</dt>
              <dd>
                {form.customer_name_snapshot || customer?.name || "Ikke valgt"}
              </dd>
            </div>
            <div>
              <dt>Serie/IMEI</dt>
              <dd>{form.serial_number || "—"}</dd>
            </div>
            <div>
              <dt>Team / kø</dt>
              <dd>
                {form.team} · {form.queue}
              </dd>
            </div>
            <div>
              <dt>Afregning</dt>
              <dd>{form.payment_type}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}

type ActivityField = {
  key: string;
  label: string;
  type?:
    | "text"
    | "textarea"
    | "number"
    | "date"
    | "datetime-local"
    | "checkbox"
    | "customer"
    | "store"
    | "select";
  options?: string[];
  wide?: boolean;
};
const activitySections: Record<
  string,
  { title: string; description: string; fields: ActivityField[] }
> = {
  Kunde: {
    title: "Kundeoplysninger",
    description: "Kunde, kontakt, adresse og aftaler på denne aktivitet.",
    fields: [
      { key: "customer_id", label: "Kunde", type: "customer" },
      { key: "customer_name_snapshot", label: "Kundenavn på sagen" },
      { key: "company_name", label: "Firmanavn" },
      { key: "customer_vat_number", label: "CVR-nr." },
      { key: "customer_ean_number", label: "EAN-nr. (offentlig fakturering)" },
      { key: "customer_reference", label: "Kundereference" },
      { key: "policy_no", label: "Police-/forsikringsnr." },
      { key: "contact_name", label: "Kontaktperson" },
      { key: "customer_phone", label: "Telefon" },
      { key: "customer_email", label: "E-mail" },
      { key: "customer_fax", label: "Fax" },
      { key: "street", label: "Adresse" },
      { key: "customer_street2", label: "Adresse 2" },
      { key: "postal_code", label: "Postnummer" },
      { key: "city", label: "By" },
      { key: "sp_contact_name", label: "SP-kontakt" },
      { key: "sp_contact_phone", label: "SP-kontakt telefon" },
      { key: "preferred_contact_time", label: "Bedste kontakttid" },
      { key: "appointment_at", label: "Aftaletid", type: "datetime-local" },
      { key: "eta_at", label: "Forventet færdig", type: "datetime-local" },
      {
        key: "customer_note",
        label: "Kundenote",
        type: "textarea",
        wide: true,
      },
    ],
  },
  Produkt: {
    title: "Produktoplysninger",
    description: "Enhed, identifikation, tilstand og værdier.",
    fields: [
      { key: "vendor", label: "Leverandør" },
      { key: "product", label: "Produkt / model" },
      { key: "serial_number", label: "Serie-/IMEI-nummer" },
      { key: "configuration", label: "Konfiguration" },
      { key: "install_date", label: "Installationsdato", type: "date" },
      { key: "warranty_until", label: "Garanti til", type: "date" },
      {
        key: "visible_damage",
        label: "Synlige skader",
        type: "textarea",
        wide: true,
      },
      {
        key: "other_damage",
        label: "Andre skader",
        type: "textarea",
        wide: true,
      },
      {
        key: "accessories",
        label: "Medfølgende tilbehør",
        type: "textarea",
        wide: true,
      },
    ],
  },
  Opgave: {
    title: "Opgave og indgang",
    description:
      "Opgave, serviceform og oplysninger fra online kunde, walk-in eller partner.",
    fields: [
      {
        key: "intake_source",
        label: "Oprettet via",
        type: "select",
        options: ["Online kunde", "Walk-in", "Partner"],
      },
      { key: "team", label: "Team" },
      {
        key: "task",
        label: "Opgave / fejlbeskrivelse",
        type: "textarea",
        wide: true,
      },
      {
        key: "payment_type",
        label: "Afregning",
        type: "select",
        options: ["Kundebetalt", "Garanti/Reklamation", "Faktura", "Kulance"],
      },
      {
        key: "payment_method",
        label: "Betalingsmåde",
        type: "select",
        options: ["", "Online betaling", "Betal ved afhentning"],
      },
      { key: "vendor_reference", label: "Leverandørreference" },
      { key: "vendor_email", label: "Leverandør e-mail" },
      { key: "partner_name", label: "Partner" },
      { key: "partner_reference", label: "Partnerreference" },
      {
        key: "partner_received_at",
        label: "Modtaget hos partner",
        type: "date",
      },
      { key: "damage_number", label: "Skadenummer" },
      { key: "claim_handler_name", label: "Skadebehandler" },
      { key: "claim_handler_phone", label: "Skadebehandler telefon" },
      { key: "claim_handler_email", label: "Skadebehandler e-mail" },
      { key: "error_code", label: "Fejlkode" },
      { key: "service_type", label: "Servicetype" },
      {
        key: "service_description",
        label: "Servicebeskrivelse",
        type: "textarea",
        wide: true,
      },
      { key: "warranty_type", label: "Garantiform" },
      { key: "goodwill", label: "Goodwill", type: "checkbox" },
      { key: "vip", label: "VIP", type: "checkbox" },
      { key: "vip_note", label: "VIP-note", type: "textarea", wide: true },
    ],
  },
  Reparation: {
    title: "Reparation",
    description: "Udført arbejde, tidsforbrug og prisoverslag.",
    fields: [
      {
        key: "repair_description",
        label: "Reparationsbeskrivelse",
        type: "textarea",
        wide: true,
      },
      { key: "labor_hours", label: "Teknikertimer", type: "number" },
      { key: "labor_rate", label: "Timepris", type: "number" },
      { key: "calculated_price", label: "Beregnet pris", type: "number" },
      { key: "offer_price", label: "Prisoverslag", type: "number" },
      { key: "rejection_fee", label: "Afvisningsgebyr", type: "number" },
    ],
  },
  Levering: {
    title: "Levering",
    description: "Afhentning, transportør og alternativ leveringsadresse.",
    fields: [
      { key: "self_pickup", label: "Kunden afhenter selv", type: "checkbox" },
      { key: "carrier", label: "Transportør" },
      { key: "carrier_reference", label: "Forsendelsesreference" },
      { key: "delivery_customer_name", label: "Leveringsnavn" },
      { key: "delivery_address", label: "Leveringsadresse" },
      { key: "delivery_postal_code", label: "Postnummer" },
      { key: "delivery_city", label: "By" },
      { key: "delivery_contact", label: "Leveringskontakt" },
      {
        key: "delivery_note",
        label: "Leveringsnote",
        type: "textarea",
        wide: true,
      },
    ],
  },
  Faktura: {
    title: "Faktura",
    description: "Fakturamodtager, debitor og økonomisk kontrol.",
    fields: [
      { key: "invoice_customer_name", label: "Fakturanavn" },
      { key: "invoice_street", label: "Fakturaadresse" },
      { key: "invoice_postal_code", label: "Postnummer" },
      { key: "invoice_city", label: "By" },
      { key: "invoice_contact_name", label: "Fakturakontakt" },
      { key: "debtor_number", label: "Debitornummer" },
      { key: "flat_rate_price", label: "Fast pris", type: "number" },
      { key: "bonus_price", label: "Bonuspris", type: "number" },
      { key: "vendor_invoice_reference", label: "Leverandørfakturaref." },
      {
        key: "invoice_note",
        label: "Fakturanote",
        type: "textarea",
        wide: true,
      },
      {
        key: "activity_verified",
        label: "Aktivitet kontrolleret",
        type: "checkbox",
      },
      {
        key: "activity_invoiced",
        label: "Aktivitet faktureret",
        type: "checkbox",
      },
    ],
  },
};
activitySections.Opgave.fields.unshift({
  key: "store_id",
  label: "Håndterende afdeling",
  type: "store",
});
const tabs = [
  "Overblik",
  "Kunde",
  "Produkt",
  "Opgave",
  "Fejlsøgning",
  "Reparation",
  "Levering",
  "Faktura",
  "Status",
  "Dokumenter",
  "Reservedele",
  "Prisoverslag",
  "Beskeder",
  "Links",
  "Historik",
];
const financialActivityKeys = new Set([
  "labor_rate",
  "calculated_price",
  "offer_price",
  "rejection_fee",
  "new_price",
  "used_price",
  "acquisition_price",
  "max_indemnity_price",
  "flat_rate_price",
  "bonus_price",
  "invoice_customer_name",
  "invoice_street",
  "invoice_postal_code",
  "invoice_city",
  "invoice_contact_name",
  "debtor_number",
  "vendor_invoice_reference",
  "activity_verified",
  "activity_invoiced",
]);
function ActivityDetail({
  id,
  onClose,
  canFinance,
}: {
  id: number;
  onClose: () => void;
  canFinance: boolean;
}) {
  const [a, setA] = useState<Activity>(),
    [lookups, setLookups] = useState<Lookups>(),
    [tab, setTab] = useState("Overblik"),
    [editing, setEditing] = useState(false),
    [form, setForm] = useState<any>({}),
    [saveError, setSaveError] = useState(""),
    [showStatus, setShowStatus] = useState(false);
  const load = () =>
    api<Activity>(`/activities/${id}`).then((x) => {
      setA(x);
      setForm(x);
    });
  useEffect(() => {
    load();
    api("/lookups").then(setLookups);
  }, [id]);
  useEffect(() => {
    if (!a) return;
    const previousTitle = document.title;
    const customer = a.customer_name_snapshot || a.customer_name || "Ukendt kunde";
    document.title = `Sag #${a.id} · ${customer} · ${companyNameSync()} CSM`;
    return () => {
      document.title = previousTitle;
    };
  }, [a?.id, a?.customer_name_snapshot, a?.customer_name]);
  if (!a)
    return (
      <div className="drawer-backdrop">
        <aside className="drawer">
          <div className="loading">Henter aktivitet…</div>
        </aside>
      </div>
    );
  async function save(keys?: string[]) {
    const payload = keys
      ? Object.fromEntries(keys.map((key) => [key, form[key]]))
      : form;
    setSaveError("");
    try {
      await api(`/activities/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...payload, expected_updated_at: a?.updated_at }),
      });
      setEditing(false);
      load();
    } catch (e: any) {
      setSaveError(e.message);
    }
  }
  const section = activitySections[tab],
    visibleSection =
      section && !canFinance
        ? {
            ...section,
            fields: section.fields.filter(
              (f) => !financialActivityKeys.has(f.key),
            ),
          }
        : section;
  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="drawer">
        <header className="drawer-head">
          <div>
            <button onClick={onClose}>
              <X />
            </button>
            <span className="kicker">AKTIVITET</span>
            <h2>
              #{a.id} ·{" "}
              {a.customer_name_snapshot || a.customer_name || "Ukendt kunde"}
            </h2>
          </div>
          <div>
            <Badge tone={statusTone[a.status] || "gray"}>{a.status}</Badge>
            <Button
              kind="secondary"
              onClick={() =>
                window.open(
                  "/api/activities/" + a.id + "/report.pdf?type=service",
                  "_blank",
                )
              }
            >
              <Printer />
              Udskriv
            </Button>
            <Button
              kind="ghost"
              title="Udskriv på din labelprinter"
              onClick={() =>
                window.open(
                  "/api/activities/" + a.id + "/label.print",
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              <Printer />
              Label
            </Button>
            <Button onClick={() => setShowStatus(true)}>
              <Clock3 />
              Ny status
            </Button>
            <Button kind="ghost" onClick={onClose}>
              <X />
              Luk
            </Button>
          </div>
        </header>
        <nav className="tabs">
          {tabs
            .filter((t) => canFinance || t !== "Prisoverslag")
            .map((t) => (
              <button
                className={tab === t ? "active" : ""}
                onClick={() => {
                  setTab(t);
                  setEditing(false);
                  setForm(a);
                }}
                key={t}
              >
                {t}
              </button>
            ))}
        </nav>
        <div className="drawer-body">
          {saveError && (
            <div className="error">
              <CircleAlert />
              {saveError}
              {/ændret af en anden/.test(saveError) && (
                <Button kind="ghost" onClick={() => { setSaveError(""); setEditing(false); load(); }}>
                  Genindlæs sagen
                </Button>
              )}
            </div>
          )}
          {tab === "Overblik" && <Overview a={a} />}{" "}
          {visibleSection && (
            <ActivitySection
              section={visibleSection}
              a={a}
              form={form}
              setForm={setForm}
              editing={editing}
              setEditing={setEditing}
              save={() =>
                save(visibleSection.fields.map((field) => field.key))
              }
              lookups={lookups}
            />
          )}{" "}
          {tab === "Levering" && <ShipmentsWorkflow a={a} reload={load} />}{" "}
          {tab === "Status" && (
            <StatusTimeline a={a} onChange={() => setShowStatus(true)} />
          )}{" "}
          {tab === "Dokumenter" && <Documents a={a} reload={load} />}{" "}
          {tab === "Reservedele" && <PartsWorkflow a={a} reload={load} />}{" "}
          {canFinance && tab === "Prisoverslag" && (
            <QuotesWorkflow a={a} reload={load} />
          )}{" "}
          {tab === "Beskeder" && <MessagesEmail a={a} reload={load} />}{" "}
          {tab === "Links" && <ActivityLinks a={a} />}{" "}
          {tab === "Fejlsøgning" && (
            <>
              {a.vendor && <BulletinBoard vendor={a.vendor} product={a.product || undefined} onlyService title={`Servicebulletiner for ${a.vendor}`} />}
              <TroubleshootingPanel activityId={a.id} onSaved={load} />
            </>
          )}{" "}
          {tab === "Historik" && <HistoryPanel a={a} reload={load} />}
        </div>
        {showStatus && (
          <StatusModalWorkflow
            a={a}
            lookups={lookups}
            close={() => setShowStatus(false)}
            done={() => {
              setShowStatus(false);
              load();
            }}
          />
        )}
      </aside>
    </div>
  );
}
function ActivityLinks({ a }: { a: Activity }) {
  const [shipments, setShipments] = useState<any[]>([]),
    [showCopy, setShowCopy] = useState(false),
    [error, setError] = useState(""),
    [copying, setCopying] = useState(false),
    [form, setForm] = useState<any>({ copy_customer: true, copy_device: true, task: "", visible_damage: "", other_damage: "" });
  useEffect(() => {
    api<any[]>(`/activities/${a.id}/shipments`).then(setShipments).catch((e) => setError(e.message));
  }, [a.id]);
  const outgoing = shipments.filter((shipment) =>
    shipment.direction === "Udgående" && shipment.tracking_number &&
    (shipment.shipped_at || ["Afsendt", "Leveret", "Returneret"].includes(shipment.status)),
  );
  const carrierUrl = (carrier: string) => {
    const name = String(carrier || "").toLowerCase();
    if (name.includes("gls")) return "https://gls-group.com/DK/da/pakkesporing/";
    if (name.includes("postnord")) return "https://www.postnord.dk/varktojer/track-trace/";
    if (name.includes("dao")) return "https://dao.as/find-din-pakke";
    return "https://www.google.com/search?q=" + encodeURIComponent(`${carrier || "pakke"} tracking`);
  };
  async function copyCase(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCopying(true);
    try {
      const created = await api<any>(`/activities/${a.id}/copy`, { method: "POST", body: JSON.stringify(form) });
      setShowCopy(false);
      window.open(`/sag/${created.id}`, `csm-sag-${created.id}-${Date.now()}`, "popup=yes,width=1100,height=760,resizable=yes,scrollbars=yes,status=no,toolbar=no,menubar=no,location=no")?.focus();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCopying(false);
    }
  }
  return <section className="case-links-grid">
    <article className="info-card">
      <div className="card-head"><div><h2>Pakkesporing</h2><p>Udgående pakker, som er registreret afsendt fra <CompanyName />.</p></div><Package /></div>
      {outgoing.length ? <div className="tracking-links">{outgoing.map((shipment) => <div key={shipment.id}><span><b>{shipment.carrier || "Transportør"}</b><small>{shipment.shipment_number} · {shipment.status}</small></span><code>{shipment.tracking_number}</code><a className="button secondary" href={carrierUrl(shipment.carrier)} target="_blank" rel="noreferrer"><ExternalLink /> Spor pakke</a></div>)}</div> : <Empty icon={Package} title="Ingen udgående tracking" text="Tracking vises her, når en udgående forsendelse er markeret som afsendt." />}
    </article>
    <article className="info-card copy-case-card">
      <div className="card-head"><div><h2>Kopiér sag</h2><p>Start en ny sag for samme kunde eller enhed uden gammel historik og økonomi.</p></div><Copy /></div>
      {!showCopy ? <div className="copy-case-intro"><p>Kunde- og enhedsoplysninger kan genbruges. Fejlbeskrivelse og enhedens aktuelle tilstand skal udfyldes på ny.</p><Button onClick={() => setShowCopy(true)}><Copy /> Kopiér til ny sag</Button></div> : <form className="copy-case-form" onSubmit={copyCase}><div className="copy-options"><label><input type="checkbox" checked={form.copy_customer} onChange={(e) => setForm({ ...form, copy_customer: e.target.checked })} /> Kopiér kundeoplysninger</label><label><input type="checkbox" checked={form.copy_device} onChange={(e) => setForm({ ...form, copy_device: e.target.checked })} /> Kopiér produkt og serienummer</label></div><Field label="Ny fejlbeskrivelse" wide><textarea required rows={3} value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} /></Field><Field label="Aktuel tilstand / synlige skader" wide><textarea required rows={3} value={form.visible_damage} onChange={(e) => setForm({ ...form, visible_damage: e.target.value })} /></Field><Field label="Andre skader eller bemærkninger" wide><textarea rows={2} value={form.other_damage} onChange={(e) => setForm({ ...form, other_damage: e.target.value })} /></Field><div className="modal-actions"><Button type="button" kind="ghost" onClick={() => setShowCopy(false)}>Annuller</Button><Button disabled={copying}>{copying ? "Opretter…" : "Opret ny sag"}</Button></div></form>}
      {error && <div className="error"><CircleAlert />{error}</div>}
    </article>
  </section>;
}
function Overview({ a }: { a: Activity }) {
  return (
    <div className="detail-grid">
      <section className="detail-main">
        <article className="info-card hero-info">
          <div>
            <span className="kicker">PRODUKT</span>
            <h3>
              {[a.vendor, a.product].filter(Boolean).join(" ") ||
                "Produkt ikke angivet"}
            </h3>
            <p>{a.task}</p>
          </div>
          <Wrench />
        </article>
        <div className="info-columns">
          <article className="info-card">
            <h3>
              <UserRound /> Kunde
            </h3>
            <dl>
              <div>
                <dt>Virksomhed</dt>
                <dd>{a.customer_name || "—"}</dd>
              </div>
              <div>
                <dt>Kontakt</dt>
                <dd>{a.contact_name || "—"}</dd>
              </div>
              <div>
                <dt>Telefon</dt>
                <dd>{a.customer_phone || "—"}</dd>
              </div>
              <div>
                <dt>E-mail</dt>
                <dd>{a.customer_email || "—"}</dd>
              </div>
              <div>
                <dt>Adresse</dt>
                <dd>
                  {[a.street, a.postal_code, a.city]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </dd>
              </div>
            </dl>
          </article>
          <article className="info-card">
            <h3>
              <ShieldCheck /> Serviceoplysninger
            </h3>
            <dl>
              <div>
                <dt>Serienummer</dt>
                <dd className="mono">{a.serial_number || "—"}</dd>
              </div>
              <div>
                <dt>Kundereference</dt>
                <dd>{a.customer_reference || "—"}</dd>
              </div>
              <div>
                <dt>Afregning</dt>
                <dd>
                  {a.payment_type}
                  {a.payment_method ? ` · ${a.payment_method}` : ""}
                </dd>
              </div>
              <div>
                <dt>Garanti til</dt>
                <dd>{date(a.warranty_until)}</dd>
              </div>
              <div>
                <dt>Oprettet</dt>
                <dd>{date(a.created_at)}</dd>
              </div>
            </dl>
          </article>
        </div>
      </section>
      <aside className="detail-side">
        <article className="info-card">
          <h3>Workflow</h3>
          <dl>
            <div>
              <dt>Status</dt>
              <dd>
                <Badge tone={statusTone[a.status] || "gray"}>{a.status}</Badge>
              </dd>
            </div>
            <div>
              <dt>Kø</dt>
              <dd>{a.queue}</dd>
            </div>
            <div>
              <dt>Prioritet</dt>
              <dd>{a.priority}</dd>
            </div>
            <div>
              <dt>Ansvarlig</dt>
              <dd>{a.assigned_name || "Ikke tildelt"}</dd>
            </div>
          </dl>
        </article>
        <article className="info-card totals">
          <h3>Sagsindhold</h3>
          <div>
            <span>
              <Package /> Reservedele
            </span>
            <b>{a.parts?.length || 0}</b>
          </div>
          <div>
            <span>
              <FileText /> Dokumenter
            </span>
            <b>{a.documents?.length || 0}</b>
          </div>
          <div>
            <span>
              <MessageSquare /> Beskeder
            </span>
            <b>{a.messages?.length || 0}</b>
          </div>
          <div>
            <span>
              <BriefcaseBusiness /> Prisoverslag
            </span>
            <b>{a.quotes?.length || 0}</b>
          </div>
        </article>
      </aside>
    </div>
  );
}
function ActivitySection({
  section,
  a,
  form,
  setForm,
  editing,
  setEditing,
  save,
  lookups,
}: {
  section: { title: string; description: string; fields: ActivityField[] };
  a: Activity;
  form: any;
  setForm: any;
  editing: boolean;
  setEditing: any;
  save: any;
  lookups?: Lookups;
}) {
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const displayValue = (f: ActivityField) => {
    const v = form[f.key];
    if (!v) return "";
    if (f.type === "date") return String(v).slice(0, 10);
    if (f.type === "datetime-local") return String(v).slice(0, 16);
    return v;
  };
  const control = (f: ActivityField) => {
    if (f.type === "checkbox")
      return (
        <label className="section-check">
          <input
            disabled={!editing}
            type="checkbox"
            checked={!!form[f.key]}
            onChange={(e) => set(f.key, e.target.checked)}
          />
          <span>{form[f.key] ? "Ja" : "Nej"}</span>
        </label>
      );
    if (f.type === "customer")
      return (
        <select
          disabled={!editing}
          value={form[f.key] || ""}
          onChange={(e) => set(f.key, Number(e.target.value) || null)}
        >
          <option value="">Ingen valgt kunde</option>
          {lookups?.customers.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      );
    if (f.type === "store")
      return (
        <select
          disabled={!editing}
          value={form[f.key] || ""}
          onChange={(e) => set(f.key, Number(e.target.value) || null)}
        >
          <option value="">Ingen afdeling valgt</option>
          {lookups?.stores.map((store) => (
            <option value={store.id} key={store.id}>
              {store.name}
            </option>
          ))}
        </select>
      );
    if (f.type === "select")
      return (
        <select
          disabled={!editing}
          value={form[f.key] || ""}
          onChange={(e) => set(f.key, e.target.value)}
        >
          {f.options?.map((x) => (
            <option key={x} value={x}>
              {x || "Ikke valgt"}
            </option>
          ))}
        </select>
      );
    if (f.type === "textarea")
      return (
        <textarea
          disabled={!editing}
          rows={4}
          value={form[f.key] || ""}
          onChange={(e) => set(f.key, e.target.value)}
        />
      );
    return (
      <input
        disabled={!editing}
        type={f.type || "text"}
        step={f.type === "number" ? "0.01" : undefined}
        value={displayValue(f)}
        onChange={(e) => set(f.key, e.target.value)}
      />
    );
  };
  const copyCustomerToDelivery = () => {
    setForm((current: any) => ({
      ...current,
      delivery_customer_name:
        current.customer_name_snapshot || current.customer_name || "",
      delivery_address: current.street || "",
      delivery_postal_code: current.postal_code || "",
      delivery_city: current.city || "",
      delivery_contact: current.contact_name || "",
    }));
    setEditing(true);
  };
  return (
    <section className="info-card edit-panel">
      <div className="card-head">
        <div>
          <h2>{section.title}</h2>
          <p>{section.description}</p>
        </div>
        <div>
          {section.title === "Levering" && (
            <Button kind="secondary" onClick={copyCustomerToDelivery}>
              <UserRound /> Kopiér fra kunde
            </Button>
          )}
          {editing ? (
            <>
            <Button
              kind="ghost"
              onClick={() => {
                setForm(a);
                setEditing(false);
              }}
            >
              Annuller
            </Button>
            <Button onClick={save}>Gem ændringer</Button>
            </>
          ) : (
            <Button kind="secondary" onClick={() => setEditing(true)}>
              Rediger
            </Button>
          )}
        </div>
      </div>
      <div className="form-grid">
        {section.fields.map((f) => (
          <Field key={f.key} label={f.label} wide={f.wide}>
            {control(f)}
          </Field>
        ))}
      </div>
    </section>
  );
}
function EditActivity({
  a,
  form,
  setForm,
  editing,
  setEditing,
  save,
  lookups,
}: {
  a: Activity;
  form: any;
  setForm: any;
  editing: boolean;
  setEditing: any;
  save: any;
  lookups?: Lookups;
}) {
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  return (
    <section className="info-card edit-panel">
      <div className="card-head">
        <div>
          <h2>Aktivitetsdata</h2>
          <p>Stamdata, produkt og levering.</p>
        </div>
        {editing ? (
          <div>
            <Button
              kind="ghost"
              onClick={() => {
                setForm(a);
                setEditing(false);
              }}
            >
              Annuller
            </Button>
            <Button onClick={save}>Gem ændringer</Button>
          </div>
        ) : (
          <Button kind="secondary" onClick={() => setEditing(true)}>
            Rediger
          </Button>
        )}
      </div>
      <div className="form-grid">
        <Field label="Kunde">
          <select
            disabled={!editing}
            value={form.customer_id || ""}
            onChange={(e) => set("customer_id", Number(e.target.value))}
          >
            {lookups?.customers.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <ImeiLookupField
          disabled={!editing}
          value={form.serial_number || ""}
          onChange={(v) => set("serial_number", v)}
          onApply={(r) =>
            setForm((f: any) => ({
              ...f,
              vendor: r.brand || f.vendor,
              product: r.model_name || r.model || f.product,
            }))
          }
        />
        <Field label="Leverandør">
          <input
            disabled={!editing}
            value={form.vendor || ""}
            onChange={(e) => set("vendor", e.target.value)}
          />
        </Field>
        <Field label="Produkt">
          <input
            disabled={!editing}
            value={form.product || ""}
            onChange={(e) => set("product", e.target.value)}
          />
        </Field>
        <Field label="Kundereference">
          <input
            disabled={!editing}
            value={form.customer_reference || ""}
            onChange={(e) => set("customer_reference", e.target.value)}
          />
        </Field>
        <Field label="Afregning">
          <select
            disabled={!editing}
            value={form.payment_type}
            onChange={(e) => set("payment_type", e.target.value)}
          >
            {lookups?.paymentTypes.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="Opgavebeskrivelse" wide>
          <textarea
            disabled={!editing}
            rows={5}
            value={form.task || ""}
            onChange={(e) => set("task", e.target.value)}
          />
        </Field>
        <Field label="Leveringskontakt">
          <input
            disabled={!editing}
            value={form.delivery_contact || ""}
            onChange={(e) => set("delivery_contact", e.target.value)}
          />
        </Field>
        <Field label="Leveringsadresse">
          <input
            disabled={!editing}
            value={form.delivery_address || ""}
            onChange={(e) => set("delivery_address", e.target.value)}
          />
        </Field>
      </div>
    </section>
  );
}
function StatusTimeline({
  a,
  onChange,
}: {
  a: Activity;
  onChange: () => void;
}) {
  return (
    <section className="info-card">
      <div className="card-head">
        <div>
          <h2>Statusforløb</h2>
          <p>Alle statusskift og noter på sagen.</p>
        </div>
        <Button onClick={onChange}>
          <Clock3 />
          Ny status
        </Button>
      </div>
      <div className="timeline">
        {a.events
          ?.filter((e) => e.type === "status" || e.type === "created")
          .map((e) => (
            <div key={e.id}>
              <span>
                <Check />
              </span>
              <article>
                <b>{e.title}</b>
                <p>{e.body || "Ingen note"}</p>
                <small>
                  {date(e.created_at)} · {e.created_by_name || "System"}
                </small>
              </article>
            </div>
          ))}
      </div>
    </section>
  );
}

function TimeTracking({ a, reload }: { a: Activity; reload: () => void }) {
  const [items, setItems] = useState<any[]>([]),
    [f, setF] = useState<any>({
      minutes: 30,
      hourly_rate: a.labor_rate || 895,
    }),
    [error, setError] = useState("");
  const load = () => api<any[]>(`/activities/${a.id}/time`).then(setItems);
  useEffect(() => {
    void load();
  }, [a.id]);
  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/activities/${a.id}/time`, {
        method: "POST",
        body: JSON.stringify(f),
      });
      setF({ ...f, description: "" });
      load();
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const minutes = items.reduce((n, x) => n + Number(x.minutes), 0);
  return (
    <section className="info-card workflow-extra">
      <div className="card-head">
        <div>
          <h2>Tidsregistrering</h2>
          <p>Faktisk værkstedstid og automatisk prisberegning.</p>
        </div>
        <Badge tone="blue">{(minutes / 60).toFixed(2)} timer</Badge>
      </div>
      <form className="time-form" onSubmit={add}>
        <input
          type="number"
          min="1"
          required
          value={f.minutes}
          onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })}
        />
        <input
          value={f.description || ""}
          onChange={(e) => setF({ ...f, description: e.target.value })}
          placeholder="Udført arbejde"
        />
        <input
          type="number"
          min="0"
          value={f.hourly_rate}
          onChange={(e) => setF({ ...f, hourly_rate: Number(e.target.value) })}
        />
        <Button>Registrér tid</Button>
      </form>
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="time-list">
        {items.map((t) => (
          <div key={t.id}>
            <b>{t.minutes} min.</b>
            <span>{t.description || "Teknikerarbejde"}</span>
            <small>
              {t.user_name} · {date(t.work_date)}
            </small>
          </div>
        ))}
      </div>
    </section>
  );
}

function ShipmentsWorkflow({ a, reload }: { a: Activity; reload: () => void }) {
  const [items, setItems] = useState<any[]>([]),
    [lookups, setLookups] = useState<Lookups>(),
    [show, setShow] = useState(false),
    [f, setF] = useState<any>({
      direction: "Udgående",
      package_count: 1,
      recipient_name:
        a.delivery_customer_name || a.customer_name_snapshot || a.customer_name,
      address: a.delivery_street || a.delivery_address,
      postal_code: a.delivery_postal_code,
      city: a.delivery_city,
    }),
    [error, setError] = useState("");
  const load = () => api<any[]>(`/activities/${a.id}/shipments`).then(setItems);
  useEffect(() => {
    void load();
    api("/lookups").then(setLookups);
  }, [a.id]);
  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/activities/${a.id}/shipments`, {
        method: "POST",
        body: JSON.stringify(f),
      });
      setShow(false);
      load();
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function action(id: number, status: string) {
    try {
      await api(`/shipments/${id}/action`, {
        method: "POST",
        body: JSON.stringify({ status }),
      });
      load();
      reload();
    } catch (e: any) {
      setError(e.message);
      load();
    }
  }
  async function generateLabel(id: number) {
    setError("");
    try {
      await api(`/shipments/${id}/generate-label`, { method: "POST", body: "{}" });
      load();
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="info-card workflow-extra">
      <div className="card-head">
        <div>
          <h2>Forsendelser og tracking</h2>
          <p>Fragtmand, kolli, trackingnummer og leveringsstatus.</p>
        </div>
        <Button onClick={() => setShow(!show)}>
          <Plus />
          Ny forsendelse
        </Button>
      </div>
      {show && (
        <form className="shipment-form" onSubmit={add}>
          <select
            value={f.direction}
            onChange={(e) => setF({ ...f, direction: e.target.value })}
          >
            <option>Udgående</option>
            <option>Indgående</option>
            <option>Retur</option>
          </select>
          <select
            value={f.carrier || ""}
            onChange={(e) => setF({ ...f, carrier: e.target.value })}
          >
            <option value="">Vælg fragtmand…</option>
            {lookups?.carriers?.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <input
            placeholder="Service"
            value={f.service || ""}
            onChange={(e) => setF({ ...f, service: e.target.value })}
          />
          <input
            placeholder="Trackingnummer"
            value={f.tracking_number || ""}
            onChange={(e) => setF({ ...f, tracking_number: e.target.value })}
          />
          <input
            placeholder="Modtager"
            value={f.recipient_name || ""}
            onChange={(e) => setF({ ...f, recipient_name: e.target.value })}
          />
          <input
            placeholder="Adresse"
            value={f.address || ""}
            onChange={(e) => setF({ ...f, address: e.target.value })}
          />
          <input
            placeholder="Postnr."
            value={f.postal_code || ""}
            onChange={(e) => setF({ ...f, postal_code: e.target.value })}
          />
          <input
            placeholder="By"
            value={f.city || ""}
            onChange={(e) => setF({ ...f, city: e.target.value })}
          />
          <input
            type="number"
            min="1"
            value={f.package_count}
            onChange={(e) =>
              setF({ ...f, package_count: Number(e.target.value) })
            }
          />
          <Button>Opret forsendelse</Button>
        </form>
      )}
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="shipment-list">
        {items.map((s) => (
          <article key={s.id}>
            <div>
              <b>
                {s.shipment_number} · {s.carrier || "Ingen fragtmand"}
              </b>
              <small>
                {s.direction} · {s.package_count} kolli ·{" "}
                {s.tracking_number || "Intet trackingnummer"}
              </small>
            </div>
            <Badge
              tone={
                s.status === "Leveret"
                  ? "green"
                  : s.status === "Afsendt"
                    ? "blue"
                    : "gray"
              }
            >
              {s.status}
            </Badge>
            <div className="row-actions">
              {s.label_url && (
                <Button kind="secondary" onClick={() => window.open(s.label_url, "_blank", "noopener") }>
                  <Printer /> Hent GLS-label
                </Button>
              )}
              {s.status === "Afventer betaling" && (
                <Button onClick={() => action(s.id, "Betalt")}>
                  Registrér betaling
                </Button>
              )}
              {s.status === "Betalt" && (
                <Button
                  kind="secondary"
                  onClick={() => generateLabel(s.id)}
                >
                  Generér GLS-label
                </Button>
              )}
              {s.status === "Afventer modtagelse" && (
                <Button kind="secondary" onClick={() => action(s.id, "Klar")}>
                  Pakke modtaget
                </Button>
              )}
              {s.status === "Kladde" && (
                <>
                  <Button kind="secondary" onClick={() => generateLabel(s.id)}>
                    Generér GLS-label
                  </Button>
                  <Button kind="ghost" onClick={() => action(s.id, "Klar")}>
                    Klargør manuelt
                  </Button>
                </>
              )}
              {s.status === "Klar" && (
                <Button onClick={() => action(s.id, "Afsendt")}>
                  Markér afsendt
                </Button>
              )}
              {s.status === "Afsendt" && (
                <Button onClick={() => action(s.id, "Leveret")}>
                  Markér leveret
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
function StatusModal({
  a,
  lookups,
  close,
  done,
}: {
  a: Activity;
  lookups?: Lookups;
  close: () => void;
  done: () => void;
}) {
  const [f, setF] = useState<any>({
    status: a.status,
    queue: a.queue,
    priority: a.priority,
    channel: "Ingen",
    recipient: a.customer_email || "",
    note: "",
  });
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (e) => {
          e.preventDefault();
          await api(`/activities/${a.id}/status`, {
            method: "POST",
            body: JSON.stringify(f),
          });
          done();
        }}
      >
        <div className="modal-head">
          <div>
            <span className="kicker">WORKFLOW</span>
            <h2>Skift status</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Ny status">
            <select
              value={f.status}
              onChange={(e) => set("status", e.target.value)}
            >
              {lookups?.statuses.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Kø">
            <select
              value={f.queue}
              onChange={(e) => set("queue", e.target.value)}
            >
              {lookups?.queues.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Prioritet">
            <select
              value={f.priority}
              onChange={(e) => set("priority", e.target.value)}
            >
              {lookups?.priorities.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Kundemail">
            <select
              value={f.channel}
              onChange={(e) => set("channel", e.target.value)}
            >
              <option>Ingen</option>
              <option>E-mail</option>
            </select>
          </Field>
          {f.channel !== "Ingen" && (
            <Field label="E-mailmodtager">
              <input
                type="email"
                value={f.recipient}
                onChange={(e) => set("recipient", e.target.value)}
              />
            </Field>
          )}
          <Field label="Intern note / e-mailtekst" wide>
            <textarea
              rows={4}
              value={f.note}
              onChange={(e) => set("note", e.target.value)}
            />
          </Field>
        </div>
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Gem status</Button>
        </div>
      </form>
    </div>
  );
}
function StatusModalWorkflow({
  a,
  lookups,
  close,
  done,
}: {
  a: Activity;
  lookups?: Lookups;
  close: () => void;
  done: () => void;
}) {
  const [f, setF] = useState<any>({
      status: a.status,
      queue: a.queue,
      priority: a.priority,
      substatus: a.substatus || "",
      eta_at: a.eta_at?.slice(0, 16) || "",
      eta_comment: a.eta_comment || "",
      close_code: a.close_code || "",
      channel: "Ingen",
      recipient: a.customer_email || "",
      note: "",
    }),
    [check, setCheck] = useState<any>(),
    [error, setError] = useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  useEffect(() => {
    if (f.status === "Afsluttet")
      api(`/activities/${a.id}/closure-check`).then(setCheck);
    else setCheck(undefined);
  }, [f.status]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(`/activities/${a.id}/status`, {
        method: "POST",
        body: JSON.stringify(f),
      });
      done();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">STATUSWORKFLOW</span>
            <h2>
              {a.closed
                ? "Genåbn eller kontrollér aktivitet"
                : "Opdatér status og workflow"}
            </h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Ny status">
            <select
              value={f.status}
              onChange={(e) => set("status", e.target.value)}
            >
              {lookups?.statuses.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Understatus">
            <input
              value={f.substatus}
              onChange={(e) => set("substatus", e.target.value)}
              placeholder="Fx afventer kundesvar"
            />
          </Field>
          <Field label="Kø">
            <select
              value={f.queue}
              onChange={(e) => set("queue", e.target.value)}
            >
              {lookups?.queues.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Prioritet">
            <select
              value={f.priority}
              onChange={(e) => set("priority", e.target.value)}
            >
              {lookups?.priorities.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Forventet færdig">
            <input
              type="datetime-local"
              value={f.eta_at}
              onChange={(e) => set("eta_at", e.target.value)}
            />
          </Field>
          <Field label="ETA-kommentar">
            <input
              value={f.eta_comment}
              onChange={(e) => set("eta_comment", e.target.value)}
            />
          </Field>
          {f.status === "Afsluttet" && (
            <Field label="Lukkekode" wide>
              <select
                required
                value={f.close_code}
                onChange={(e) => set("close_code", e.target.value)}
              >
                <option value="">Vælg lukkekode…</option>
                {[
                  "Repareret",
                  "Ombyttet",
                  "Krediteret",
                  "Ingen fejl fundet",
                  "Afvist af kunde",
                  "Kan ikke repareres",
                  "Annulleret",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          )}
          {f.status === "Afsluttet" && check && (
            <div
              className={`closure-check ${check.can_close ? "ok" : "blocked"}`}
            >
              <span>{check.can_close ? <Check /> : <CircleAlert />}</span>
              <div>
                <b>
                  {check.can_close
                    ? "Aktiviteten kan lukkes"
                    : "Aktiviteten kan ikke lukkes endnu"}
                </b>
                <p>
                  {check.parts?.length
                    ? `${check.parts.length} reservedelsbestilling(er) er stadig aktive. `
                    : ""}
                  {check.quotes?.length
                    ? `${check.quotes.length} prisoverslag afventer kundesvar.`
                    : ""}
                </p>
              </div>
            </div>
          )}
          <Field label="Kundemail">
            <select
              value={f.channel}
              onChange={(e) => set("channel", e.target.value)}
            >
              <option>Ingen</option>
              <option>E-mail</option>
            </select>
          </Field>
          {f.channel === "E-mail" && (
            <Field label="E-mailmodtager">
              <input
                type="email"
                required
                value={f.recipient}
                onChange={(e) => set("recipient", e.target.value)}
              />
            </Field>
          )}
          <Field label="Intern note / e-mailtekst" wide>
            <textarea
              rows={4}
              value={f.note}
              onChange={(e) => set("note", e.target.value)}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button
            disabled={f.status === "Afsluttet" && check && !check.can_close}
          >
            Gem workflow
          </Button>
        </div>
      </form>
    </div>
  );
}

function Documents({ a, reload }: { a: Activity; reload: () => void }) {
  const maxBytes = 200 * 1024 * 1024,
    acceptedExtensions =
      /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|pdf|txt|rtf|csv|docx?|xlsx?|pptx?|odt|ods|odp|zip|mp4|mov|avi|mkv|webm|m4v|mpe?g)$/i,
    usedBytes = (a.documents || []).reduce(
      (total: number, document: any) => total + Number(document.size_bytes || 0),
      0,
    );
  const [files, setFiles] = useState<File[]>([]),
    [dragging, setDragging] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [photoLink, setPhotoLink] = useState<any>(),
    [creatingPhotoLink, setCreatingPhotoLink] = useState(false);
  function chooseFiles(selected: File[]) {
    setError("");
    if (selected.length > 20) {
      setFiles([]);
      return setError("Vælg højst 20 filer ad gangen.");
    }
    const unsupported = selected.find(
      (file) => !acceptedExtensions.test(file.name),
    );
    if (unsupported) {
      setFiles([]);
      return setError(`Filtypen for ${unsupported.name} er ikke tilladt.`);
    }
    const selectedBytes = selected.reduce((total, file) => total + file.size, 0);
    if (usedBytes + selectedBytes > maxBytes) {
      setFiles([]);
      return setError(
        `Sagen må højst have 200 MB filer. Der er ${Math.max(0, ((maxBytes - usedBytes) / 1024 / 1024)).toFixed(1)} MB ledig plads.`,
      );
    }
    setFiles(selected);
  }
  async function send(selected = files) {
    if (!selected.length) return;
    setError("");
    setBusy(true);
    try {
      const fd = new FormData();
      selected.forEach((f) => fd.append("files", f));
      await api(`/activities/${a.id}/documents`, { method: "POST", body: fd });
      setFiles([]);
      reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function createPhotoLink() {
    setError("");
    setCreatingPhotoLink(true);
    try {
      setPhotoLink(
        await api(`/activities/${a.id}/photo-upload-link`, { method: "POST" }),
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCreatingPhotoLink(false);
    }
  }
  function copyPhotoLink() {
    const input = document.querySelector<HTMLInputElement>("#case-photo-link");
    if (!input) return;
    input.select();
    navigator.clipboard?.writeText(input.value).catch(() => document.execCommand("copy"));
    if (!navigator.clipboard) document.execCommand("copy");
  }
  return (
    <section className="info-card">
      <div className="card-head">
        <div>
          <h2>Dokumenter</h2>
          <p>Fotos, PDF, dokumenter, ZIP-arkiver og videofiler.</p>
        </div>
        <div className="document-head-actions">
          <Button kind="secondary" disabled={creatingPhotoLink} onClick={createPhotoLink}>
            <QrCode />
            {creatingPhotoLink ? "Opretter…" : "QR til mobilkamera"}
          </Button>
          <label className="button primary upload">
            <Upload />
            Vælg filer
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.gif,.webp,.heic,.heif,.bmp,.tif,.tiff,.pdf,.txt,.rtf,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.zip,.mp4,.mov,.avi,.mkv,.webm,.m4v,.mpeg,.mpg"
              onChange={(e) => chooseFiles(Array.from(e.target.files || []))}
            />
          </label>
        </div>
      </div>
      {photoLink && (
        <div className="case-photo-qr">
          <img src={photoLink.photo_upload_qr} alt={`QR-kode til sag ${a.id}`} />
          <div>
            <span className="kicker">MOBILFOTO · SAG #{a.id}</span>
            <h3>Scan og tag billeder direkte på sagen</h3>
            <p>
              Fotoportalen viser ingen følsomme sagsdata. Linket udløber efter
              24 timer, og en ny QR-kode deaktiverer den gamle.
            </p>
            <div>
              <input id="case-photo-link" readOnly value={photoLink.photo_upload_url} />
              <Button kind="secondary" onClick={copyPhotoLink}>Kopiér link</Button>
              <a className="button primary" href={photoLink.photo_upload_url} target="_blank" rel="noreferrer">Åbn</a>
            </div>
          </div>
          <button aria-label="Skjul QR-kode" onClick={() => setPhotoLink(undefined)}><X /></button>
        </div>
      )}
      <div
        className={`document-dropzone ${dragging ? "dragging" : ""}`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          chooseFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <Upload />
        <b>Træk og slip filer her</b>
        <span>
          eller brug “Vælg filer” · op til 20 filer ad gangen · maks. 200 MB
          pr. sag
        </span>
      </div>
      <div className="filter-actions document-usage">
        <span>
          Brugt: {(usedBytes / 1024 / 1024).toFixed(1)} MB af 200 MB
        </span>
        <span>
          {`Ledig: ${Math.max(0, (maxBytes - usedBytes) / 1024 / 1024).toFixed(1)} MB`}
        </span>
      </div>
      {error && (
        <div className="error">
          <CircleAlert /> {error}
        </div>
      )}
      {files.length ? (
        <div className="upload-bar">
          <span>
            {files.length} fil(er) klar: {files.map((f) => f.name).join(", ")}
          </span>
          <Button disabled={busy} onClick={() => send()}>
            {busy ? "Uploader…" : "Upload nu"}
          </Button>
        </div>
      ) : null}
      {a.documents?.length ? (
        <div className="file-list">
          {a.documents.map((d) => (
            <div key={d.id}>
              <span>
                <FileText />
              </span>
              <div>
                <a href={`/api/documents/${d.id}/download`}>
                  {d.original_name}
                </a>
                <small>
                  {Math.round(d.size_bytes / 1024)} KB · {date(d.created_at)} · {d.source || "Medarbejder"}
                </small>
              </div>
              <Button
                kind="ghost"
                onClick={async () => {
                  const name = window.prompt("Nyt filnavn", d.original_name);
                  if (!name || name.trim() === d.original_name) return;
                  try {
                    await api(`/documents/${d.id}`, { method: "PATCH", body: JSON.stringify({ original_name: name }) });
                    reload();
                  } catch (e: any) {
                    window.alert(e.message);
                  }
                }}
              >
                Omdøb
              </Button>
              <Button
                kind="ghost"
                onClick={async () => {
                  if (!window.confirm(`Slet "${d.original_name}"? Filen kan ikke gendannes.`)) return;
                  await api(`/documents/${d.id}`, { method: "DELETE" });
                  reload();
                }}
              >
                Slet
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          icon={FileText}
          title="Ingen dokumenter endnu"
          text="Træk filer ind i feltet ovenfor eller vælg dem fra computeren."
        />
      )}
    </section>
  );
}
function Parts({ a, reload }: { a: Activity; reload: () => void }) {
  const [show, setShow] = useState(false),
    [f, setF] = useState<any>({
      type: "order",
      status: "Bestilt",
      quantity: 1,
      unit_price: 0,
    });
  async function add(e: FormEvent) {
    e.preventDefault();
    await api(`/activities/${a.id}/parts`, {
      method: "POST",
      body: JSON.stringify(f),
    });
    setShow(false);
    reload();
  }
  return (
    <section className="info-card">
      <div className="card-head">
        <div>
          <h2>Reservedele og ydelser</h2>
          <p>Bestilling, udlevering, retur, DOA og WPIB.</p>
        </div>
        <Button onClick={() => setShow(!show)}>
          <Plus />
          Tilføj
        </Button>
      </div>
      {show && (
        <form className="inline-form" onSubmit={add}>
          <input
            required
            placeholder="Varenummer"
            onChange={(e) => setF({ ...f, part_number: e.target.value })}
          />
          <input
            required
            placeholder="Beskrivelse"
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
          <input
            type="number"
            min="1"
            value={f.quantity}
            onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={f.unit_price}
            onChange={(e) => setF({ ...f, unit_price: Number(e.target.value) })}
          />
          <select
            value={f.type}
            onChange={(e) => setF({ ...f, type: e.target.value })}
          >
            <option value="order">Bestilling</option>
            <option value="supply">Udlevering</option>
            <option value="return">Retur</option>
            <option value="DOA">DOA</option>
            <option value="WPIB">WPIB</option>
          </select>
          <Button>Gem</Button>
        </form>
      )}
      {a.parts?.length ? (
        <table>
          <thead>
            <tr>
              <th>Varenr.</th>
              <th>Beskrivelse</th>
              <th>Type</th>
              <th>Antal</th>
              <th>Pris</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {a.parts.map((p) => (
              <tr key={p.id}>
                <td className="mono">{p.part_number}</td>
                <td>{p.description}</td>
                <td>{p.type}</td>
                <td>{p.quantity}</td>
                <td>{money.format(p.unit_price)}</td>
                <td>
                  <Badge>{p.status}</Badge>
                </td>
                <td>
                  <button
                    className="text-button"
                    onClick={async () => {
                      await api(`/parts/${p.id}`, { method: "DELETE" });
                      reload();
                    }}
                  >
                    Slet
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty
          icon={Boxes}
          title="Ingen reservedele"
          text="Tilføj en bestilling, serviceydelse eller retur til aktiviteten."
        />
      )}
    </section>
  );
}
function Quotes({ a, reload }: { a: Activity; reload: () => void }) {
  const [show, setShow] = useState(false),
    [f, setF] = useState<any>({
      title: "Prisoverslag på reparation",
      text: "",
      repair_days: 5,
      status: "Kladde",
      lines: [{ description: "", quantity: 1, unit_price: 0 }],
    });
  async function add(e: FormEvent) {
    e.preventDefault();
    await api(`/activities/${a.id}/quotes`, {
      method: "POST",
      body: JSON.stringify(f),
    });
    setShow(false);
    reload();
  }
  return (
    <section className="info-card">
      <div className="card-head">
        <div>
          <h2>Prisoverslag</h2>
          <p>Opret, beregn og følg kundens prisoverslag.</p>
        </div>
        <Button onClick={() => setShow(!show)}>
          <Plus />
          Nyt prisoverslag
        </Button>
      </div>
      {show && (
        <form className="quote-form" onSubmit={add}>
          <div className="form-grid">
            <Field label="Titel">
              <input
                required
                value={f.title}
                onChange={(e) => setF({ ...f, title: e.target.value })}
              />
            </Field>
            <Field label="Forventede reparationsdage">
              <input
                type="number"
                value={f.repair_days}
                onChange={(e) =>
                  setF({ ...f, repair_days: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Tekst" wide>
              <textarea
                rows={3}
                value={f.text}
                onChange={(e) => setF({ ...f, text: e.target.value })}
              />
            </Field>
          </div>
          <h4>Linje i prisoverslag</h4>
          <div className="inline-form">
            <input
              required
              placeholder="Beskrivelse"
              value={f.lines[0].description}
              onChange={(e) =>
                setF({
                  ...f,
                  lines: [{ ...f.lines[0], description: e.target.value }],
                })
              }
            />
            <input
              type="number"
              value={f.lines[0].quantity}
              onChange={(e) =>
                setF({
                  ...f,
                  lines: [{ ...f.lines[0], quantity: Number(e.target.value) }],
                })
              }
            />
            <input
              type="number"
              step=".01"
              value={f.lines[0].unit_price}
              onChange={(e) =>
                setF({
                  ...f,
                  lines: [
                    { ...f.lines[0], unit_price: Number(e.target.value) },
                  ],
                })
              }
            />
            <Button>Opret prisoverslag</Button>
          </div>
        </form>
      )}
      {a.quotes?.length ? (
        <div className="quote-list">
          {a.quotes.map((q) => (
            <article key={q.id}>
              <span>
                <FileText />
              </span>
              <div>
                <b>{q.title}</b>
                <small>
                  {q.status} · {q.repair_days || "—"} dage ·{" "}
                  {date(q.created_at)}
                </small>
              </div>
              <strong>{money.format(q.total)}</strong>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          icon={FileText}
          title="Ingen prisoverslag"
          text="Opret et prisoverslag med dele, ydelser og forventet reparationstid."
        />
      )}
    </section>
  );
}
function HistoryPanel({ a,reload }: { a: Activity;reload:()=>void }) {
  const [trigger,setTrigger]=useState("STORE_RECEIVED"),[notice,setNotice]=useState(""),[error,setError]=useState("");
  async function preference(key:string,value:boolean){setError("");try{await api(`/activities/${a.id}/communication-preferences`,{method:"PATCH",body:JSON.stringify({[key]:value})});reload()}catch(e:any){setError(e.message)}}
  async function sendTrigger(){setError("");setNotice("");try{const r=await api<any>(`/activities/${a.id}/communication-trigger`,{method:"POST",body:JSON.stringify({trigger_event:trigger})});setNotice(r.duplicate?"Beskeden er allerede behandlet for denne sag og blev ikke sendt igen.":`${r.sent} automatisk besked blev behandlet.`);reload()}catch(e:any){setError(e.message)}}
  return (
    <div className="history-stack"><section className="info-card communication-case-card">
      <div className="card-head"><div><h2>Kundebeskeder på denne sag</h2><p>Teknikeren styrer, om automatiske skabeloner må bruges. Samme skabelon og hændelse sendes kun én gang.</p></div><MessageSquare/></div>
      <div className="case-notification-controls"><label><input type="checkbox" checked={a.notifications_enabled!==false} onChange={e=>preference("notifications_enabled",e.target.checked)}/><span><b>Automatiske beskeder</b><small>Hovedafbryder for denne sag</small></span></label><label><input type="checkbox" disabled={a.notifications_enabled===false} checked={a.email_notifications_enabled!==false} onChange={e=>preference("email_notifications_enabled",e.target.checked)}/><span><b>E-mail</b><small>Brug kundens e-mailadresse</small></span></label><label><input type="checkbox" disabled checked={!!a.sms_notifications_enabled}/><span><b>SMS</b><small>Aktiveres, når SMS-gateway er tilsluttet</small></span></label></div>
      <div className="manual-message-trigger"><select value={trigger} onChange={e=>setTrigger(e.target.value)}><option value="STORE_RECEIVED">Enhed modtaget/indskrevet</option><option value="PART_ORDERED">Reservedel bestilt</option><option value="CUSTOMER_CONTACT_REQUIRED">Kunden skal kontakte butikken</option><option value="READY_FOR_PICKUP">Klar til afhentning</option><option value="READY_FOR_PAYMENT">Klar til betaling</option><option value="CLOSED">Sag afsluttet</option></select><Button kind="secondary" disabled={a.notifications_enabled===false} onClick={sendTrigger}>Udløs beskedregel</Button><small>Bruges kun, hvis hændelsen ikke allerede kommer fra et statusskift.</small></div>
      {error&&<div className="error"><CircleAlert/>{error}</div>}{notice&&<div className="success-note"><Check/>{notice}</div>}
      {!!a.automatic_deliveries?.length&&<div className="automatic-deliveries"><h3>Automatisk beskedjournal</h3>{a.automatic_deliveries.map((d:any)=><article key={d.id}><span><Mail/></span><div><b>{d.template_name}</b><small>{d.channel} · {d.recipient} · {date(d.created_at)}</small></div><Badge tone={d.status==="Afsendt"?"green":d.status==="Kunne ikke sendes"?"red":"amber"}>{d.status}</Badge></article>)}</div>}
    </section><section className="info-card">
      <div className="card-head">
        <div>
          <h2>Komplet historik</h2>
          <p>Revisionsspor for alle handlinger på aktiviteten.</p>
        </div>
        <History />
      </div>
      <div className="timeline full">
        {a.events?.map((e) => (
          <div key={e.id}>
            <span>
              {e.type === "document" ? (
                <FileText />
              ) : e.type === "message" ? (
                <Mail />
              ) : e.type === "part" ? (
                <Package />
              ) : (
                <Check />
              )}
            </span>
            <article>
              <Badge>{e.type}</Badge>
              <b>{e.title}</b>
              <p>{e.body || "—"}</p>
              <small>
                {date(e.created_at)} · {e.created_by_name || "System"}
              </small>
            </article>
          </div>
        ))}
      </div>
    </section></div>
  );
}

function MessagesEmail({ a, reload }: { a: Activity; reload: () => void }) {
  const [f, setF] = useState<any>({
      channel: "E-mail",
      recipient: a.customer_email || "",
      subject: `Vedrørende aktivitet ${a.id}`,
      body: "",
    }),
    [error, setError] = useState("");
  async function add(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(`/activities/${a.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ ...f, send: true }),
      });
      setF({ ...f, body: "" });
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="messages-grid">
      <form className="info-card" onSubmit={add}>
        <div className="card-head">
          <div>
            <h2>Ny e-mail</h2>
            <p>Send kundekommunikation via den konfigurerede mailserver.</p>
          </div>
          <Mail />
        </div>
        <div className="form-grid single">
          <Field label="Kanal">
            <input disabled value="E-mail" />
          </Field>
          <Field label="Modtager">
            <input
              type="email"
              required
              value={f.recipient}
              onChange={(e) => setF({ ...f, recipient: e.target.value })}
            />
          </Field>
          <Field label="Emne">
            <input
              value={f.subject}
              onChange={(e) => setF({ ...f, subject: e.target.value })}
            />
          </Field>
          <Field label="Besked">
            <textarea
              required
              rows={6}
              value={f.body}
              onChange={(e) => setF({ ...f, body: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <Button>
          <Mail />
          Send e-mail
        </Button>
      </form>
      <section className="info-card">
        <h2>E-mailhistorik</h2>
        {a.messages?.length ? (
          <div className="message-list">
            {a.messages.map((m) => (
              <article key={m.id}>
                <span>
                  <Mail />
                </span>
                <div>
                  <b>{m.subject || m.channel}</b>
                  <p>{m.body}</p>
                  <small>
                    {m.recipient} · {m.status} · {date(m.created_at)}
                  </small>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            icon={Mail}
            title="Ingen e-mails"
            text="Kundens e-mailkommunikation samles her."
          />
        )}
      </section>
    </div>
  );
}

function PartsWorkflow({ a, reload }: { a: Activity; reload: () => void }) {
  const [catalog, setCatalog] = useState<any[]>([]),
    [warehouses, setWarehouses] = useState<any[]>([]),
    [suppliers, setSuppliers] = useState<any[]>([]),
    [inventory, setInventory] = useState<any[]>([]),
    [show, setShow] = useState(false),
    [f, setF] = useState<any>({
      part_catalog_id: "",
      quantity: 1,
      source_type: "Automatisk",
    }),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      api<any[]>("/part-catalog"),
      api<any[]>("/warehouses"),
      api<any[]>("/suppliers"),
      api<any[]>("/inventory"),
    ])
      .then(([c, w, s, i]) => {
        setCatalog(c);
        setWarehouses(w);
        setSuppliers(s);
        setInventory(i);
        const own = w.find((x) => x.is_own) || w.find((x) => x.can_operate);
        if (own) setF((v: any) => ({ ...v, warehouse_id: own.id }));
      })
      .catch((e) => setError(e.message));
  }, []);
  const selected = catalog.find((x) => x.id === Number(f.part_catalog_id)),
    isService = selected?.part_type === "Ydelse",
    operable = warehouses.filter((w) => w.can_operate),
    destination = warehouses.find((w) => w.id === Number(f.warehouse_id));
  const availability = warehouses
    .map((w) => ({
      ...w,
      available: Number(
        inventory.find(
          (i) =>
            i.warehouse_id === w.id &&
            i.part_catalog_id === Number(f.part_catalog_id),
        )?.available || 0,
      ),
    }))
    .filter((w) => w.available > 0);
  async function add(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(`/activities/${a.id}/parts`, {
        method: "POST",
        body: JSON.stringify({ ...f, unit_price: Number(f.unit_price ?? selected?.sales_price ?? 0) }),
      });
      setShow(false);
      setF({
        part_catalog_id: "",
        quantity: 1,
        source_type: "Automatisk",
        warehouse_id: operable.find((x) => x.is_own)?.id || operable[0]?.id,
      });
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function act(part: any, action: string) {
    setError("");
    try {
      await api(`/parts/${part.id}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="info-card">
      <div className="card-head">
        <div>
          <h2>Varer og ydelser</h2>
          <p>
            Varer følger lagerflowet. Ydelser er ikke lagerførte. Alle priser vises ekskl. moms.
          </p>
        </div>
        <Button onClick={() => setShow(!show)}>
          <Plus />
          Tilføj vare eller ydelse
        </Button>
      </div>
      {show && (
        <form className="part-order-form" onSubmit={add}>
          <Field label="Vare eller ydelse">
            <select
              required
              value={f.part_catalog_id}
              onChange={(e) =>
                setF({
                  ...f,
                  part_catalog_id: e.target.value,
                  source_warehouse_id: "",
                  unit_price: Number(catalog.find((x) => x.id === Number(e.target.value))?.sales_price || 0),
                })
              }
            >
              <option value="">Vælg fra katalog…</option>
              {catalog
                .filter((x) => x.active)
                .map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.part_number} · {x.description} · {x.part_type === "Ydelse" ? "ydelse" : `total ${x.stock_quantity}`}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Pris ekskl. moms">
            <input type="number" min="0" step="0.01" required value={f.unit_price ?? selected?.sales_price ?? 0} onChange={(e)=>setF({...f,unit_price:Number(e.target.value)})}/>
          </Field>
          {!isService && <>
          <Field label="Skal bruges i">
            <select
              required
              value={f.warehouse_id || ""}
              onChange={(e) =>
                setF({ ...f, warehouse_id: Number(e.target.value) })
              }
            >
              <option value="">Vælg eget lager…</option>
              {operable.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.store_name} · {w.name}
                  {w.is_own ? " (eget)" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Antal">
            <input
              type="number"
              min="1"
              required
              value={f.quantity}
              onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
            />
          </Field>
          <Field label="Hent delen fra">
            <select
              value={f.source_type}
              onChange={(e) =>
                setF({
                  ...f,
                  source_type: e.target.value,
                  source_warehouse_id: "",
                })
              }
            >
              <option>Automatisk</option>
              <option>Eget lager</option>
              <option>Anden butik</option>
              <option>Leverandør</option>
            </select>
          </Field>
          {f.source_type === "Anden butik" && (
            <Field label="Afgivende butik">
              <select
                required
                value={f.source_warehouse_id || ""}
                onChange={(e) =>
                  setF({ ...f, source_warehouse_id: Number(e.target.value) })
                }
              >
                <option value="">Vælg lager…</option>
                {availability
                  .filter(
                    (w) =>
                      w.id !== Number(f.warehouse_id) &&
                      w.available >= Number(f.quantity),
                  )
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.store_name} · {w.name} ({w.available} fri)
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {f.source_type === "Leverandør" && (
            <>
              <Field label="Leverandør">
                <select
                  value={f.supplier_id || ""}
                  onChange={(e) =>
                    setF({ ...f, supplier_id: Number(e.target.value) || null })
                  }
                >
                  <option value="">Vælg senere…</option>
                  {suppliers
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Ordre-/bestillingsnr.">
                <input
                  value={f.supplier_order_number || ""}
                  onChange={(e) =>
                    setF({ ...f, supplier_order_number: e.target.value })
                  }
                  placeholder="Kan tilføjes senere i Lagre"
                />
              </Field>
              <Field label="Tracking (valgfrit)">
                <input
                  value={f.tracking_number || ""}
                  onChange={(e) =>
                    setF({ ...f, tracking_number: e.target.value })
                  }
                />
              </Field>
            </>
          )}
          </>}
          <Field label="Teknikerens sidste linje / note" wide>
            <input
              value={f.note || ""}
              onChange={(e) => setF({ ...f, note: e.target.value })}
              placeholder="Fx Skærm bestilt via ASWO, DCS eller anden butik"
            />
          </Field>
          {selected && (
            <div className="stock-source-hint">
              <Package />
              <div>
                <b>{selected.description}</b>
                <span>
                  {isService ? "Ydelse · ikke lagerført" : availability.length
                    ? availability
                        .map(
                          (w) =>
                            `${w.store_name || w.name}: ${w.available} tilgængelig`,
                        )
                        .join(" · ")
                    : "Ikke på lager – skal bestilles hos leverandør"}
                  {!isService && destination ? ` · Modtages i ${destination.name}` : ""}
                </span>
              </div>
            </div>
          )}
          <Button disabled={!selected || (!isService && !f.warehouse_id)}>
            Tilføj til sagen
          </Button>
        </form>
      )}
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      {a.parts?.length ? (
        <div className="part-workflow-list">
          {a.parts.map((p) => (
            <article key={p.id}>
              <div className="part-main">
                <span className="part-icon">
                  <Package />
                </span>
                <div>
                  <b>
                    {p.order_number || p.part_number} · {p.description}
                  </b>
                  <p>
                    {p.part_number} · {p.quantity} {p.status === "Ydelse" ? "ydelse" : "stk."} ·{" "}
                    {money.format(p.unit_price)} ekskl. moms
                  </p>
                  <small>
                    {p.source_type || "Kilde ikke valgt"}
                    {p.source_store_name ? ` · ${p.source_store_name}` : ""}
                    {p.supplier_name ? ` · ${p.supplier_name}` : ""}
                    {p.supplier_order_number
                      ? ` · Ordre ${p.supplier_order_number}`
                      : ""}
                    {p.tracking_number
                      ? ` · Tracking ${p.tracking_number}`
                      : ""}
                  </small>
                  <small>
                    {p.note || p.supplier_reference || "Ingen teknikernote"}
                  </small>
                </div>
              </div>
              <Badge
                tone={
                  [
                    "Reserveret",
                    "Del modtaget",
                    "Klar til montering",
                    "Forbrugt",
                  ].includes(p.status)
                    ? "green"
                    : [
                          "Afventer bestilling",
                          "Afventer udlevering",
                          "Del bestilt",
                        ].includes(p.status)
                      ? "amber"
                      : p.status === "På vej"
                        ? "blue"
                        : p.status === "DOA" || p.status === "WPIB"
                          ? "red"
                          : "gray"
                }
              >
                {p.status}
              </Badge>
              {p.status !== "Ydelse" && <div className="part-actions">
                {["Reserveret", "Del modtaget"].includes(p.status) && (
                  <Button kind="secondary" onClick={() => act(p, "ready")}>
                    Klar til tekniker
                  </Button>
                )}
                {["Reserveret", "Del modtaget", "Klar til montering"].includes(
                  p.status,
                ) && (
                  <Button
                    kind="ghost"
                    onClick={() =>
                      window.open(
                        `/api/parts/${p.id}/label.print`,
                        "_blank",
                        "noopener",
                      )
                    }
                  >
                    Label
                  </Button>
                )}
                {![
                  "Forbrugt",
                  "På vej",
                  "Annulleret",
                  "Returneret",
                  "DOA",
                  "WPIB",
                ].includes(p.status) && (
                  <Button kind="ghost" onClick={() => act(p, "cancel")}>
                    Annuller
                  </Button>
                )}
                {p.status === "Forbrugt" && (
                  <>
                    <Button kind="secondary" onClick={() => act(p, "return")}>
                      Returnér
                    </Button>
                    <Button kind="danger" onClick={() => act(p, "doa")}>
                      DOA
                    </Button>
                    <Button kind="ghost" onClick={() => act(p, "wpib")}>
                      WPIB
                    </Button>
                  </>
                )}
                {["Annulleret", "Returneret", "DOA", "WPIB"].includes(
                  p.status,
                ) && (
                  <Button kind="secondary" onClick={() => act(p, "reorder")}>
                    Genbestil
                  </Button>
                )}
              </div>}
            </article>
          ))}
        </div>
      ) : (
        <Empty
          icon={Boxes}
          title="Ingen reservedelsforløb"
          text="Tilføj første reservedel og lad systemet finde eget lager, en anden butik eller en leverandør."
        />
      )}
      {!!a.parts?.length && (()=>{const subtotal=a.parts.filter((p:any)=>!["Annulleret","Returneret","DOA","WPIB"].includes(p.status)).reduce((n:number,p:any)=>n+Number(p.quantity||0)*Number(p.unit_price||0),0);return <div className="quote-total"><span>Total ekskl. moms <b>{money.format(subtotal)}</b></span><span>Moms <b>{money.format(subtotal*.25)}</b></span><span>Total inkl. moms <strong>{money.format(subtotal*1.25)}</strong></span></div>})()}
    </section>
  );
}

function LegacyQuotesWorkflow({ a, reload }: { a: Activity; reload: () => void }) {
  const blank = {
    title: "Prisoverslag på reparation",
    text: "",
    recipient: a.customer_email || "",
    repair_days: 5,
    vat_rate: 25,
    valid_until: "",
    lines: [
      { line_type: "Arbejde", description: "", quantity: 1, unit_price: 0 },
    ],
  };
  const [form, setForm] = useState<any>(blank),
    [show, setShow] = useState(false),
    [editingId, setEditingId] = useState<number>(),
    [catalog, setCatalog] = useState<any[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    api<any[]>("/part-catalog").then(setCatalog);
  }, []);
  const total = form.lines.reduce(
    (n: number, l: any) =>
      n + Number(l.quantity || 0) * Number(l.unit_price || 0),
    0,
  );
  function line(i: number, k: string, v: any) {
    setForm((f: any) => ({
      ...f,
      lines: f.lines.map((x: any, j: number) =>
        j === i ? { ...x, [k]: v } : x,
      ),
    }));
  }
  function choosePart(i: number, id: string) {
    const p = catalog.find((x) => x.id === Number(id));
    setForm((f: any) => ({
      ...f,
      lines: f.lines.map((x: any, j: number) =>
        j === i
          ? {
              ...x,
              part_catalog_id: Number(id) || null,
              line_type: "Reservedel",
              description: p?.description || x.description,
              unit_price: Number(p?.sales_price || 0),
            }
          : x,
      ),
    }));
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(
        editingId ? `/quotes/${editingId}` : `/activities/${a.id}/quotes`,
        { method: editingId ? "PATCH" : "POST", body: JSON.stringify(form) },
      );
      setShow(false);
      setEditingId(undefined);
      setForm(blank);
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  }
  function edit(q: any) {
    setEditingId(q.id);
    setForm({
      ...q,
      valid_until: q.valid_until?.slice(0, 10) || "",
      lines: q.lines?.length ? q.lines : blank.lines,
    });
    setShow(true);
  }
  async function action(q: any, action: string) {
    setError("");
    setNotice("");
    try {
      if (action === "invoice") {
        const inv = await api("/invoices", {
          method: "POST",
          body: JSON.stringify({
            activity_id: a.id,
            quote_id: q.id,
            vat_rate: q.vat_rate,
          }),
        });
        setNotice(`Fakturagrundlag ${inv.invoice_number} er oprettet.`);
      } else {
        await api(`/quotes/${q.id}/action`, {
          method: "POST",
          body: JSON.stringify({
            action,
            recipient: q.recipient || a.customer_email,
            reason: action === "reject" ? "Afvist af kunde" : undefined,
          }),
        });
        reload();
      }
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="info-card">
      <div className="card-head">
        <div>
          <h2>Prisoverslag</h2>
          <p>
            Kladde, e-mail, accept/afvisning, reservedelsbestilling og
            fakturagrundlag.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingId(undefined);
            setForm(blank);
            setShow(!show);
          }}
        >
          <Plus />
          Nyt prisoverslag
        </Button>
      </div>
      {show && (
        <form className="quote-workflow-form" onSubmit={save}>
          <div className="form-grid">
            <Field label="Titel">
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <Field label="Modtager">
              <input
                type="email"
                value={form.recipient || ""}
                onChange={(e) =>
                  setForm({ ...form, recipient: e.target.value })
                }
              />
            </Field>
            <Field label="Gyldigt til">
              <input
                type="date"
                value={form.valid_until || ""}
                onChange={(e) =>
                  setForm({ ...form, valid_until: e.target.value })
                }
              />
            </Field>
            <Field label="Reparationsdage">
              <input
                type="number"
                min="0"
                value={form.repair_days || 0}
                onChange={(e) =>
                  setForm({ ...form, repair_days: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Indledning" wide>
              <textarea
                rows={3}
                value={form.text || ""}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
              />
            </Field>
          </div>
          <div className="quote-lines">
            <div className="quote-lines-head">
              <h4>Linjer i prisoverslag</h4>
              <Button
                type="button"
                kind="secondary"
                onClick={() =>
                  setForm({
                    ...form,
                    lines: [
                      ...form.lines,
                      {
                        line_type: "Andet",
                        description: "",
                        quantity: 1,
                        unit_price: 0,
                      },
                    ],
                  })
                }
              >
                <Plus />
                Tilføj linje
              </Button>
            </div>
            {form.lines.map((l: any, i: number) => (
              <div className="quote-line" key={i}>
                <select
                  value={l.line_type}
                  onChange={(e) => line(i, "line_type", e.target.value)}
                >
                  <option>Arbejde</option>
                  <option>Reservedel</option>
                  <option>Gebyr</option>
                  <option>Andet</option>
                </select>
                {l.line_type === "Reservedel" ? (
                  <select
                    value={l.part_catalog_id || ""}
                    onChange={(e) => choosePart(i, e.target.value)}
                  >
                    <option value="">Vælg katalogdel…</option>
                    {catalog
                      .filter((x) => x.active && x.part_type !== "Ydelse")
                      .map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.part_number} · {p.description}
                        </option>
                      ))}
                  </select>
                ) : (
                  <input
                    placeholder="Beskrivelse"
                    required
                    value={l.description}
                    onChange={(e) => line(i, "description", e.target.value)}
                  />
                )}
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={l.quantity}
                  onChange={(e) => line(i, "quantity", Number(e.target.value))}
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={l.unit_price}
                  onChange={(e) =>
                    line(i, "unit_price", Number(e.target.value))
                  }
                />
                <b>{money.format(Number(l.quantity) * Number(l.unit_price))}</b>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      lines: form.lines.filter((_: any, j: number) => j !== i),
                    })
                  }
                >
                  <X />
                </button>
              </div>
            ))}
            <div className="quote-total">
              Ekskl. moms <b>{money.format(total)}</b>
              <span>
                Inkl. {form.vat_rate}% moms{" "}
                <strong>
                  {money.format(total * (1 + Number(form.vat_rate) / 100))}
                </strong>
              </span>
            </div>
          </div>
          <div className="modal-actions">
            <Button type="button" kind="ghost" onClick={() => setShow(false)}>
              Annuller
            </Button>
            <Button>{editingId ? "Gem prisoverslag" : "Opret prisoverslag"}</Button>
          </div>
        </form>
      )}
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      {notice && (
        <div className="success-note">
          <Check />
          {notice}
        </div>
      )}
      <div className="quote-workflow-list">
        {a.quotes?.map((q) => (
          <article key={q.id}>
            <div className="quote-summary">
              <span>
                <FileText />
              </span>
              <div>
                <b>
                  #{q.id} · {q.title}
                </b>
                <p>
                  {q.lines?.length || 0} linjer · {money.format(q.total)} ekskl.
                  moms
                </p>
                <small>
                  {q.recipient || "Ingen modtager"} · gyldig til{" "}
                  {date(q.valid_until)}
                </small>
              </div>
            </div>
            <Badge
              tone={
                q.status === "Accepteret"
                  ? "green"
                  : q.status === "Afvist"
                    ? "red"
                    : q.status === "Sendt"
                      ? "blue"
                      : "gray"
              }
            >
              {q.status}
            </Badge>
            <div className="quote-actions">
              {q.status === "Kladde" && (
                <>
                  <Button kind="ghost" onClick={() => edit(q)}>
                    Rediger
                  </Button>
                  <Button kind="secondary" onClick={() => action(q, "send")}>
                    Send e-mail
                  </Button>
                  <Button kind="ghost" onClick={() => action(q, "cancel")}>
                    Annuller
                  </Button>
                </>
              )}
              {q.status === "Sendt" && (
                <>
                  <Button onClick={() => action(q, "accept")}>Acceptér</Button>
                  <Button kind="danger" onClick={() => action(q, "reject")}>
                    Afvis
                  </Button>
                </>
              )}
              {q.status === "Accepteret" && (
                <Button kind="secondary" onClick={() => action(q, "invoice")}>
                  Opret faktura
                </Button>
              )}
              <Button
                kind="ghost"
                onClick={() =>
                  window.open("/api/quotes/" + q.id + "/pdf", "_blank")
                }
              >
                <Printer />
                PDF
              </Button>
            </div>
          </article>
        ))}
      </div>
      {!a.quotes?.length && !show && (
        <Empty
          icon={FileText}
          title="Ingen prisoverslag"
          text="Opret et prisoverslag med flere linjer, priser og gyldighed."
        />
      )}
    </section>
  );
}

function QuotesWorkflow({ a, reload }: { a: Activity; reload: () => void }) {
  const makeBlank=()=>({title:"Prisoverslag på reparation",text:"",recipient:a.customer_email||"",repair_days:5,vat_rate:25,valid_until:"",revision_mode:"Nyt",parent_quote_id:"",repair_template_id:null,accepted_repair_text:"",rejected_repair_text:"",lines:[
    {outcome_section:"accepted",line_type:"Ydelse",description:"",quantity:1,unit_price:0},
    {outcome_section:"rejected",line_type:"Gebyr",description:"Prisoverslag afvist · diagnosegebyr",quantity:1,unit_price:160},
  ]});
  const [form,setForm]=useState<any>(makeBlank()),[show,setShow]=useState(false),[editingId,setEditingId]=useState<number>(),[catalog,setCatalog]=useState<any[]>([]),[templates,setTemplates]=useState<any[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [manualResponse,setManualResponse]=useState<any>(null),[savingResponse,setSavingResponse]=useState(false);
  useEffect(()=>{Promise.all([api<any[]>("/part-catalog"),api<any[]>("/repair-templates")]).then(([c,t])=>{setCatalog(c);setTemplates(t)}).catch(e=>setError(e.message))},[]);
  const total=(section:string,lines=form.lines)=>lines.filter((x:any)=>x.outcome_section===section).reduce((n:number,x:any)=>n+Number(x.quantity||0)*Number(x.unit_price||0),0);
  const changeLine=(index:number,key:string,value:any)=>setForm((f:any)=>({...f,lines:f.lines.map((x:any,i:number)=>i===index?{...x,[key]:value}:x)}));
  const catalogText=(p:any)=>[p.part_number,p.ean?`EAN ${p.ean}`:"",p.manufacturer,p.description].filter(Boolean).join(" · ");
  const chooseCatalog=(index:number,value:string)=>{const p=catalog.find(x=>catalogText(x)===value);setForm((f:any)=>({...f,lines:f.lines.map((x:any,i:number)=>i===index?{...x,catalog_search:value,part_catalog_id:p?.id||null,line_type:p?.part_type==="Ydelse"?"Ydelse":x.line_type,description:p?.description||value,unit_price:p?Number(p.sales_price||0):x.unit_price}:x)}))};
  const addLine=(section:string)=>setForm({...form,lines:[...form.lines,{outcome_section:section,line_type:section==="rejected"?"Gebyr":"Ydelse",description:"",quantity:1,unit_price:0}]});
  function applyTemplate(id:string){const t=templates.find(x=>x.id===Number(id));if(!t){setForm({...form,repair_template_id:null});return}setForm({...form,repair_template_id:t.id,title:t.name,text:t.description,accepted_repair_text:t.accepted_repair_text||"",rejected_repair_text:t.rejected_repair_text||"",lines:t.lines?.length?t.lines.map((x:any)=>({...x,part_catalog_id:x.part_catalog_id||null,quantity:Number(x.quantity),unit_price:Number(x.unit_price)})):form.lines})}
  async function save(e:FormEvent){e.preventDefault();setError("");try{await api(editingId?`/quotes/${editingId}`:`/activities/${a.id}/quotes`,{method:editingId?"PATCH":"POST",body:JSON.stringify(form)});setShow(false);setEditingId(undefined);setForm(makeBlank());reload()}catch(e:any){setError(e.message)}}
  function edit(q:any){setEditingId(q.id);setForm({...q,valid_until:q.valid_until?.slice(0,10)||"",parent_quote_id:q.parent_quote_id||"",lines:q.lines?.map((x:any)=>({...x,quantity:Number(x.quantity),unit_price:Number(x.unit_price)}))||[]});setShow(true)}
  async function action(q:any,kind:string,details:any={}){setError("");setNotice("");try{if(kind==="invoice"){const inv=await api<any>("/invoices",{method:"POST",body:JSON.stringify({activity_id:a.id,quote_id:q.id,vat_rate:q.vat_rate})});setNotice(`Fakturagrundlag ${inv.invoice_number} er oprettet.`)}else{await api(`/quotes/${q.id}/action`,{method:"POST",body:JSON.stringify({action:kind,recipient:q.recipient||a.customer_email,...details})});if(kind==="send")setNotice("Prisoverslaget er sendt og låst. Kunden kan svare via det sikre link i e-mailen.");reload()}return true}catch(e:any){setError(e.message);return false}}
  async function saveManualResponse(e:FormEvent){e.preventDefault();if(!manualResponse)return;setSavingResponse(true);const saved=await action(manualResponse.quote,manualResponse.decision,{response_method:manualResponse.method,reason:manualResponse.note||null});if(saved){setNotice(`Kundens ${manualResponse.decision==="accept"?"accept":"afvisning"} er registreret via ${manualResponse.method.toLowerCase()}. Prisoverslaget er låst.`);setManualResponse(null)}setSavingResponse(false)}
  function section(key:"accepted"|"rejected",title:string,help:string){const sum=total(key);return <section className={`quote-outcome ${key}`}><div className="quote-lines-head"><div><h4>{title}</h4><small>{help}</small></div><Button type="button" kind="secondary" onClick={()=>addLine(key)}><Plus/>Tilføj vare/ydelse</Button></div>{form.lines.map((l:any,i:number)=>{const choices=catalog.filter(x=>x.active&&(l.line_type==="Ydelse"?x.part_type==="Ydelse":x.part_type!=="Ydelse"));const selected=catalog.find(x=>x.id===Number(l.part_catalog_id));return l.outcome_section===key&&<div className="quote-line" key={i}><select value={l.line_type} onChange={e=>changeLine(i,"line_type",e.target.value)}><option>Ydelse</option><option>Reservedel</option><option>Arbejde</option><option>Fragt</option><option>Gebyr</option><option>Andet</option></select>{["Reservedel","Ydelse"].includes(l.line_type)?<><input required list={`quote-catalog-${key}-${i}`} placeholder="Søg varenr., EAN, producent eller skriv manuelt…" value={l.catalog_search??(selected?catalogText(selected):l.description||"")} onChange={e=>chooseCatalog(i,e.target.value)}/><datalist id={`quote-catalog-${key}-${i}`}>{choices.map(p=><option key={p.id} value={catalogText(p)}/>)}</datalist></>:<input required placeholder="Beskrivelse" value={l.description||""} onChange={e=>changeLine(i,"description",e.target.value)}/>}<input aria-label="Antal" type="number" min="0.01" step="0.01" value={l.quantity} onChange={e=>changeLine(i,"quantity",Number(e.target.value))}/><input aria-label="Pris ekskl. moms" type="number" min="0" step="0.01" value={l.unit_price} onChange={e=>changeLine(i,"unit_price",Number(e.target.value))}/><b>{money.format(Number(l.quantity)*Number(l.unit_price))}</b><button type="button" aria-label="Fjern linje" onClick={()=>setForm({...form,lines:form.lines.filter((_:any,j:number)=>j!==i)})}><X/></button></div>})}<div className="quote-total"><span>Ekskl. moms <b>{money.format(sum)}</b></span><span>Moms <b>{money.format(sum*Number(form.vat_rate)/100)}</b></span><span>Inkl. moms <strong>{money.format(sum*(1+Number(form.vat_rate)/100))}</strong></span></div></section>}
  return <section className="info-card"><div className="card-head"><div><h2>Prisoverslag</h2><p>Varer og ydelser, særskilt accept/afvisning, låste revisioner og kundesvar.</p></div><Button onClick={()=>{setEditingId(undefined);setForm(makeBlank());setShow(!show)}}><Plus/>Nyt prisoverslag</Button></div>
    {show&&<form className="quote-workflow-form" onSubmit={save}><div className="form-grid"><Field label="Reparationsskabelon"><select value={form.repair_template_id||""} onChange={e=>applyTemplate(e.target.value)}><option value="">Start uden skabelon…</option>{templates.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field><Field label="Titel"><input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></Field><Field label="Modtager"><input required type="email" value={form.recipient||""} onChange={e=>setForm({...form,recipient:e.target.value})}/></Field><Field label="Gyldigt til"><input type="date" value={form.valid_until||""} onChange={e=>setForm({...form,valid_until:e.target.value})}/></Field><Field label="Type prisoverslag"><select value={form.revision_mode} onChange={e=>setForm({...form,revision_mode:e.target.value,parent_quote_id:e.target.value==="Nyt"?"":form.parent_quote_id})}><option>Nyt</option><option>Erstatter</option><option>Supplerer</option></select></Field>{form.revision_mode!=="Nyt"&&<Field label="Tidligere prisoverslag"><select required value={form.parent_quote_id||""} onChange={e=>setForm({...form,parent_quote_id:Number(e.target.value)})}><option value="">Vælg prisoverslag…</option>{a.quotes?.filter((q:any)=>q.id!==editingId).map((q:any)=><option key={q.id} value={q.id}>#{q.id} · {q.title} · {q.status}</option>)}</select></Field>}<Field label="Reparationsdage"><input type="number" min="0" value={form.repair_days||0} onChange={e=>setForm({...form,repair_days:Number(e.target.value)})}/></Field><Field label="Indledning" wide><textarea rows={3} value={form.text||""} onChange={e=>setForm({...form,text:e.target.value})}/></Field><Field label="Reparationstekst ved accept" wide><textarea rows={3} value={form.accepted_repair_text||""} onChange={e=>setForm({...form,accepted_repair_text:e.target.value})} placeholder="Kopieres til Reparationsfanen, når prisoverslaget accepteres."/></Field><Field label="Reparationstekst ved afvisning" wide><textarea rows={3} value={form.rejected_repair_text||""} onChange={e=>setForm({...form,rejected_repair_text:e.target.value})} placeholder="Kopieres til Reparationsfanen, når prisoverslaget afvises."/></Field></div>{section("accepted","PRISOVERSLAG ACCEPTERET","Disse vare- og ydelseslinjer gælder, hvis kunden svarer ja.")}{section("rejected","PRISOVERSLAG AFVIST","Disse linjer gælder kun ved et nej, fx diagnosegebyr og returfragt.")}<div className="modal-actions"><Button type="button" kind="ghost" onClick={()=>setShow(false)}>Annuller</Button><Button>{editingId?"Gem kladde":"Opret kladde"}</Button></div></form>}
    {error&&<div className="error"><CircleAlert/>{error}</div>}{notice&&<div className="success-note"><Check/>{notice}</div>}
    <div className="quote-workflow-list">{a.quotes?.map((q:any)=><article key={q.id}><div className="quote-summary"><span><FileText/></span><div><b>#{q.id} · {q.title}</b><p>Accept {money.format(q.accepted_total||0)} · Afvisning {money.format(q.rejected_total||0)} ekskl. moms</p><small>{q.revision_mode}{q.parent_quote_id?` prisoverslag #${q.parent_quote_id}`:""} · {q.recipient||"Ingen modtager"} · {q.locked_at?"låst":"kladde"}{q.response_method?` · Svar: ${q.response_method}${q.responded_by_name?` (${q.responded_by_name})`:""}`:""}</small></div></div><Badge tone={q.status==="Accepteret"?"green":q.status==="Afvist"?"red":q.status==="Sendt"?"blue":"gray"}>{q.status}</Badge><div className="quote-actions">{["Kladde","Sendt"].includes(q.status)&&<><Button kind="secondary" title="Registrér kundens accept i butik eller pr. telefon" aria-label="Registrér mundtlig accept" onClick={()=>setManualResponse({quote:q,decision:"accept",method:"I butik",note:""})}><ThumbsUp/>Acceptér</Button><Button kind="danger" title="Registrér kundens afvisning i butik eller pr. telefon" aria-label="Registrér mundtlig afvisning" onClick={()=>setManualResponse({quote:q,decision:"reject",method:"I butik",note:""})}><ThumbsDown/>Afvis</Button></>}{q.status==="Kladde"&&<><Button kind="ghost" onClick={()=>edit(q)}>Rediger</Button><Button kind="secondary" onClick={()=>action(q,"send")}>Send med svarlink</Button><Button kind="ghost" onClick={()=>action(q,"cancel")}>Annuller</Button></>}{["Accepteret","Afvist"].includes(q.status)&&q.active_for_billing&&<Button kind="secondary" onClick={()=>action(q,"invoice")}>Opret faktura</Button>}<Button kind="ghost" onClick={()=>window.open(`/api/quotes/${q.id}/pdf`,"_blank")}><Printer/>PDF</Button></div></article>)}</div>
    {manualResponse&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!savingResponse)setManualResponse(null)}}><form className="modal" onSubmit={saveManualResponse}><div className="modal-head"><div><span className="kicker">KUNDESVAR</span><h2>{manualResponse.decision==="accept"?"Registrér accept":"Registrér afvisning"}</h2></div><button type="button" aria-label="Luk" onClick={()=>setManualResponse(null)} disabled={savingResponse}><X/></button></div><div className="form-grid"><Field label="Prisoverslag" wide><input disabled value={`#${manualResponse.quote.id} · ${manualResponse.quote.title}`}/></Field><Field label="Kunden svarede"><select value={manualResponse.method} onChange={e=>setManualResponse({...manualResponse,method:e.target.value})}><option>I butik</option><option>Telefon</option><option>Andet mundtligt</option></select></Field><Field label="Bemærkning (valgfri)" wide><textarea rows={3} value={manualResponse.note} onChange={e=>setManualResponse({...manualResponse,note:e.target.value})} placeholder={manualResponse.decision==="accept"?"Fx kunden accepterede ved disken":"Fx kunden ønsker enheden retur uden reparation"}/></Field></div><div className="manual-response-warning">{manualResponse.decision==="accept"?<ThumbsUp/>:<ThumbsDown/>}<span>Svaret registreres med medarbejder og tidspunkt. Prisoverslaget låses og kan ikke redigeres bagefter.</span></div><div className="modal-actions"><Button type="button" kind="ghost" onClick={()=>setManualResponse(null)} disabled={savingResponse}>Annuller</Button><Button kind={manualResponse.decision==="accept"?"primary":"danger"} disabled={savingResponse}>{manualResponse.decision==="accept"?<ThumbsUp/>:<ThumbsDown/>}{savingResponse?"Registrerer…":manualResponse.decision==="accept"?"Registrér accept":"Registrér afvisning"}</Button></div></form></div>}
    {!a.quotes?.length&&!show&&<Empty icon={FileText} title="Ingen prisoverslag" text="Opret et prisoverslag med varer, ydelser og kundens svarmuligheder."/>}
  </section>
}

function ServiceHistory({
  openActivity,
}: {
  openActivity: (id: number) => void;
}) {
  const [data, setData] = useState<any>({ items: [], summary: {} }),
    [lookups, setLookups] = useState<Lookups>(),
    [search, setSearch] = useState(""),
    [customerId, setCustomerId] = useState(0);
  useEffect(() => {
    api("/lookups").then(setLookups);
  }, []);
  useEffect(() => {
    const t = setTimeout(
      () =>
        api(
          `/history?search=${encodeURIComponent(search)}&customer_id=${customerId}`,
        ).then(setData),
      180,
    );
    return () => clearTimeout(t);
  }, [search, customerId]);
  const s = data.summary || {};
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">SERVICEHISTORIK</span>
          <h1>Kunde- og enhedshistorik</h1>
          <p>
            Se alt en kunde har indsendt, og hvor mange gange et serie- eller
            IMEI-nummer har været inde.
          </p>
        </div>
      </div>
      <div className="catalog-metrics history-metrics">
        <article>
          <BriefcaseBusiness />
          <div>
            <b>{s.total_visits || 0}</b>
            <span>Indsendelser</span>
          </div>
        </article>
        <article>
          <ActivityIcon />
          <div>
            <b>{s.devices || 0}</b>
            <span>Unikke enheder</span>
          </div>
        </article>
        <article>
          <Clock3 />
          <div>
            <b>{s.open || 0}</b>
            <span>Stadig åbne</span>
          </div>
        </article>
        <article>
          <Users />
          <div>
            <b>{s.customers || 0}</b>
            <span>Kunder</span>
          </div>
        </article>
      </div>
      <section className="card activity-card">
        <div className="filters history-filters">
          <label>
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Søg serienummer, IMEI, kunde eller reference…"
              autoFocus
            />
          </label>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(Number(e.target.value))}
          >
            <option value="0">Alle kunder</option>
            {lookups?.customers.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Button
            kind="ghost"
            onClick={() => {
              setSearch("");
              setCustomerId(0);
            }}
          >
            <X />
            Nulstil
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sag</th>
                <th>Serie / IMEI</th>
                <th>Tidligere besøg</th>
                <th>Kunde</th>
                <th>Produkt & fejl</th>
                <th>Status</th>
                <th>Indsendt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((a: any) => (
                <tr key={a.id} onClick={() => openActivity(a.id)}>
                  <td>
                    <b className="activity-no">#{a.id}</b>
                    <small>{a.customer_reference || "Ingen reference"}</small>
                  </td>
                  <td className="mono">
                    <b>{a.serial_number || "Ikke registreret"}</b>
                  </td>
                  <td>
                    {a.serial_number ? (
                      <span
                        className={`visit-count ${Number(a.serial_visit_count) > 1 ? "repeat" : ""}`}
                      >
                        <b>{a.serial_visit_count} gange</b>
                        <small>Første: {date(a.serial_first_seen)}</small>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <b>{a.customer_name || "Ingen kunde"}</b>
                    <small>{a.contact_name || a.customer_email || "—"}</small>
                  </td>
                  <td>
                    <b>
                      {[a.vendor, a.product].filter(Boolean).join(" · ") || "—"}
                    </b>
                    <small>{a.task}</small>
                  </td>
                  <td>
                    <Badge tone={statusTone[a.status] || "gray"}>
                      {a.status}
                    </Badge>
                  </td>
                  <td>{date(a.created_at)}</td>
                  <td>
                    <Button
                      kind="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        openActivity(a.id);
                      }}
                    >
                      Åbn sag
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.items.length && (
          <Empty
            icon={History}
            title="Ingen historik fundet"
            text="Prøv et andet serienummer, IMEI, kundenavn eller kundereference."
          />
        )}
      </section>
    </>
  );
}

function InventoryForecast({
  warehouseId,
  onChanged,
}: {
  warehouseId: number;
  onChanged: () => void;
}) {
  const [data, setData] = useState<any>({ summary: {}, items: [] }),
    [showAll, setShowAll] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const load = async () => {
    if (!warehouseId) return;
    setLoading(true);
    setError("");
    try {
      setData(await api(`/inventory/forecast?warehouse_id=${warehouseId}`));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, [warehouseId]);
  const items = showAll
    ? data.items
    : data.items.filter((x: any) => x.action !== "Balanceret");
  async function request(item: any) {
    if (!item.transfer_suggestion) return;
    setError("");
    try {
      await api("/stock-requests", {
        method: "POST",
        body: JSON.stringify({
          part_catalog_id: item.part_catalog_id,
          from_warehouse_id: item.transfer_suggestion.warehouse_id,
          to_warehouse_id: warehouseId,
          quantity: item.transfer_suggestion.quantity,
          note: `Lagerprognose: ${item.explanation}`,
        }),
      });
      await load();
      onChanged();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const s = data.summary || {};
  return (
    <section className="card activity-card forecast-card">
      <div className="card-head">
        <div>
          <h2>
            <Sparkles /> Intelligent lagerprognose
          </h2>
          <p>
            Statistisk forslag baseret på 30/60/90 dages salg og forbrug,
            leveringstid, sikkerhedslager og varer på vej.
          </p>
        </div>
        <div className="row-actions">
          <Badge tone="blue">Forklarlig model</Badge>
          <Button kind="secondary" onClick={load} disabled={loading}>
            {loading ? "Beregner…" : "Genberegn"}
          </Button>
        </div>
      </div>
      <div className="catalog-metrics forecast-metrics">
        <article className="warning">
          <CircleAlert />
          <div>
            <b>{s.missing || 0}</b>
            <span>Mangler nu</span>
          </div>
        </article>
        <article>
          <Package />
          <div>
            <b>{s.order || 0}</b>
            <span>Bør bestilles</span>
          </div>
        </article>
        <article>
          <Archive />
          <div>
            <b>{s.overstock || 0}</b>
            <span>Overbeholdning</span>
          </div>
        </article>
        <article>
          <Boxes />
          <div>
            <b>{s.suggested_units || 0}</b>
            <span>Foreslåede enheder</span>
          </div>
        </article>
      </div>
      {error && (
        <div className="error page-error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="forecast-safety">
        <ShieldCheck />
        <span>
          Systemet foreslår kun. Det kan ikke selv bestille, sælge, afskrive
          eller flytte varer. En medarbejder skal godkende hver handling.
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Prioritet</th>
              <th>Vare</th>
              <th>Tilgængelig</th>
              <th>Forbrug 30 dage</th>
              <th>Forventet næste 30</th>
              <th>Mål</th>
              <th>Forslag</th>
              <th>Forklaring / intern mulighed</th>
            </tr>
          </thead>
          <tbody>
            {items.map((x: any) => (
              <tr key={x.part_catalog_id}>
                <td>
                  <Badge
                    tone={
                      x.priority === "Kritisk"
                        ? "red"
                        : x.priority === "Høj"
                          ? "amber"
                          : x.priority === "Mellem"
                            ? "blue"
                            : "gray"
                    }
                  >
                    {x.action}
                  </Badge>
                </td>
                <td>
                  <b>{x.part_number}</b>
                  <small>{x.description}</small>
                </td>
                <td>
                  <b>{x.available}</b>
                  <small>{x.incoming} på vej</small>
                </td>
                <td>{x.recent_demand}</td>
                <td>{x.expected_30_days}</td>
                <td>{x.target_stock}</td>
                <td>
                  <b>
                    {x.suggested_order
                      ? `Bestil ${x.suggested_order}`
                      : x.action === "Overbeholdning"
                        ? "Sælg/flyt snart"
                        : "Ingen handling"}
                  </b>
                  <small>
                    Trend{" "}
                    {x.trend > 1.15
                      ? "stigende"
                      : x.trend < 0.85
                        ? "faldende"
                        : "stabil"}
                  </small>
                </td>
                <td>
                  <span>{x.explanation}</span>
                  {x.transfer_suggestion && (
                    <div className="row-actions">
                      <small>
                        {x.transfer_suggestion.store_name} har overskud
                      </small>
                      <Button kind="secondary" onClick={() => request(x)}>
                        Anmod om {x.transfer_suggestion.quantity}
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!items.length && (
        <Empty
          icon={Sparkles}
          title="Ingen aktuelle lagerforslag"
          text="Lageret ligger inden for den beregnede målbeholdning."
        />
      )}
      <div className="filter-actions">
        <Button kind="ghost" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Vis kun forslag" : "Vis også varer i balance"}
        </Button>
        <span>{data.method || ""}</span>
      </div>
    </section>
  );
}

function WarehousesPage({
  user,
  openActivity,
}: {
  user: User;
  openActivity: (id: number) => void;
}) {
  const canFinance = allowed(user, "finance.view");
  const [warehouses, setWarehouses] = useState<any[]>([]),
    [stores, setStores] = useState<any[]>([]),
    [stock, setStock] = useState<any[]>([]),
    [movements, setMovements] = useState<any[]>([]),
    [allStock, setAllStock] = useState<any[]>([]),
    [parts, setParts] = useState<any[]>([]),
    [requests, setRequests] = useState<any[]>([]),
    [context, setContext] = useState<any>({});
  const [selected, setSelected] = useState(0),
    [creating, setCreating] = useState(false),
    [creatingStore, setCreatingStore] = useState(false),
    [moving, setMoving] = useState(false),
    [requesting, setRequesting] = useState<false | "request" | "send">(false),
    [error, setError] = useState("");
  const load = async () => {
    try {
      const [w, s, p, r, c, inventory] = await Promise.all([
        api<any[]>("/warehouses"),
        api<any[]>("/stores"),
        api<any[]>("/part-catalog?all=false"),
        api<any[]>("/stock-requests"),
        api<any>("/warehouse-context"),
        api<any[]>("/inventory"),
      ]);
      setWarehouses(w);
      setStores(s);
      setParts(p);
      setRequests(r);
      setContext(c);
      setAllStock(inventory);
      setSelected((current) =>
        current && w.some((x) => x.id === current)
          ? current
          : (w.find((x) => x.is_own) || w[0])?.id || 0,
      );
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (selected)
      Promise.all([
        api<any[]>(`/inventory?warehouse_id=${selected}`),
        api<any[]>(`/inventory/transactions?warehouse_id=${selected}`),
      ])
        .then(([s, m]) => {
          setStock(s);
          setMovements(m);
        })
        .catch((e) => setError(e.message));
    else {
      setStock([]);
      setMovements([]);
    }
  }, [selected]);
  const active = warehouses.find((w) => w.id === selected),
    canMove = warehouses.some((w) => w.can_operate),
    grouped = stores
      .map((s) => ({
        ...s,
        warehouses: warehouses.filter((w) => w.store_id === s.id),
      }))
      .filter((s) => s.warehouses.length);
  async function decide(id: number, action: "approve" | "reject" | "receive" | "cancel", extra: any = {}) {
    setError("");
    try {
      await api(`/stock-requests/${id}/action`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      await load();
      if (selected) {
        const [s, m] = await Promise.all([
          api<any[]>(`/inventory?warehouse_id=${selected}`),
          api<any[]>(`/inventory/transactions?warehouse_id=${selected}`),
        ]);
        setStock(s);
        setMovements(m);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">MULTILAGER</span>
          <h1>Butikker og lagre</h1>
          <p>
            Medarbejdere kan låses til eget lager, se andre butikkers beholdning
            og anmode om interne overførsler.
          </p>
        </div>
        <div className="row-actions">
          <Button kind="secondary" onClick={() => setRequesting("request")}>
            Anmod om del
          </Button>
          <Button
            kind="secondary"
            disabled={!canMove}
            onClick={() => setRequesting("send")}
          >
            <Truck />
            Send varer
          </Button>
          <Button
            kind="secondary"
            disabled={!canMove}
            onClick={() => setMoving(true)}
          >
            Lagerbevægelse
          </Button>
          <Button kind="secondary" onClick={() => setCreatingStore(true)}>
            Ny butik
          </Button>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Nyt lager
          </Button>
        </div>
      </div>
      {context.warehouse_locked && (
        <div className="warehouse-lock-note">
          <ShieldCheck />
          <div>
            <b>Du er låst til dit eget lager</b>
            <span>
              Du kan se beholdningen i andre butikker, men kun udlevere og
              regulere fra dit standardlager. Brug “Anmod om del” for at hente
              varer fra en anden butik.
            </span>
          </div>
        </div>
      )}
      {selected > 0 && (
        <PartOrdersPanel
          warehouseId={selected}
          openActivity={openActivity}
          onChanged={load}
        />
      )}
      {grouped.map((store) => (
        <section className="store-section" key={store.id}>
          <div className="store-heading">
            <div>
              <b>{store.name}</b>
              <span>
                {[
                  store.address,
                  [store.postal_code, store.city].filter(Boolean).join(" "),
                ]
                  .filter(Boolean)
                  .join(" · ") || store.code}
              </span>
            </div>
            <Badge tone="blue">{store.warehouses.length} lagre</Badge>
          </div>
          <div className="warehouse-grid">
            {store.warehouses.map((w: any) => (
              <button
                key={w.id}
                className={`warehouse-card ${selected === w.id ? "active" : ""} ${!w.can_operate ? "read-only" : ""}`}
                onClick={() => setSelected(w.id)}
              >
                <span>
                  <Package />
                </span>
                <div>
                  <b>
                    {w.name}
                    {w.is_own && <em className="own-label">Eget lager</em>}
                  </b>
                  <small>
                    {w.code} · {w.warehouse_type}
                    {!w.can_operate ? " · Kun visning" : ""}
                  </small>
                </div>
                <strong>{w.quantity} stk.</strong>
                {canFinance && <em>{money.format(w.stock_value)}</em>}
              </button>
            ))}
          </div>
        </section>
      ))}
      {error && (
        <div className="error page-error">
          <CircleAlert />
          {error}
        </div>
      )}
      <section className="card activity-card">
        <div className="card-head">
          <div>
            <h2>{active?.name || "Lagerbeholdning"}</h2>
            <p>
              {active?.store_name ? `${active.store_name} · ` : ""}
              {active?.can_operate
                ? "Du kan arbejde på dette lager"
                : "Beholdningen er kun til visning"}
            </p>
          </div>
          <Badge tone={active?.can_operate ? "green" : "gray"}>
            {stock.length} varenumre
          </Badge>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Varenr.</th>
                <th>Vare</th>
                <th>Placering</th>
                <th>Beholdning</th>
                <th>Reserveret</th>
                <th>Tilgængelig</th>
                {canFinance && <th>Lagerværdi</th>}
              </tr>
            </thead>
            <tbody>
              {stock.map((s) => (
                <tr key={`${s.warehouse_id}-${s.part_catalog_id}`}>
                  <td className="mono">{s.part_number}</td>
                  <td>
                    <b>{s.description}</b>
                    <small>{s.manufacturer || "—"}</small>
                  </td>
                  <td>{s.location || "—"}</td>
                  <td>
                    <b>{s.quantity}</b>
                  </td>
                  <td>{s.reserved_quantity}</td>
                  <td>
                    <Badge
                      tone={s.available <= s.reorder_level ? "amber" : "green"}
                    >
                      {s.available}
                    </Badge>
                  </td>
                  {canFinance && (
                    <td>
                      {money.format(Number(s.quantity) * Number(s.cost_price))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!stock.length && (
          <Empty
            icon={Package}
            title="Tomt lager"
            text="Modtag eller overfør varer til denne lokation."
          />
        )}
      </section>
      {selected > 0 && (
        <>
          <InventoryForecast warehouseId={selected} onChanged={load} />
          <InventoryOperations
            warehouseId={selected}
            warehouses={warehouses}
            user={user}
          />
          <SupplierReturnsPanel
            warehouseId={selected}
            canOperate={!!active?.can_operate}
            canAdjust={allowed(user, "inventory.adjust")}
            openActivity={openActivity}
          />
        </>
      )}
      <section className="card activity-card inventory-history">
        <div className="card-head">
          <div>
            <h2>Lagerkladde og historik</h2>
            <p>
              {active?.can_operate
                ? "Alle modtagelser, salg, reguleringer, afskrivninger og overførsler på det valgte lager."
                : "Bevægelseshistorikken er kun synlig for medarbejdere i den pågældende butik."}
            </p>
          </div>
          <Badge tone={active?.can_operate ? "blue" : "gray"}>
            {movements.length} bevægelser
          </Badge>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tidspunkt</th>
                <th>Handling</th>
                <th>Vare</th>
                <th>Fra / til</th>
                <th>Antal</th>
                <th>Reference</th>
                <th>Medarbejder</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td>{date(m.created_at)}</td>
                  <td>
                    <Badge
                      tone={
                        m.transaction_type === "salg"
                          ? "green"
                          : m.transaction_type === "afskrivning"
                            ? "red"
                            : m.transaction_type === "overførsel"
                              ? "blue"
                              : "gray"
                      }
                    >
                      {m.transaction_type}
                    </Badge>
                  </td>
                  <td>
                    <b>{m.part_number}</b>
                    <small>{m.description}</small>
                  </td>
                  <td>
                    <b>{m.from_warehouse_name || "Ekstern"}</b>
                    <small>til {m.to_warehouse_name || "Ud af lager"}</small>
                  </td>
                  <td>{m.quantity}</td>
                  <td>
                    <b>{m.reference || "—"}</b>
                    <small>
                      {m.activity_id
                        ? `Aktivitet #${m.activity_id}`
                        : m.reason_code || m.note || ""}
                    </small>
                  </td>
                  <td>{m.created_by_name || "System"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!movements.length && (
          <Empty
            icon={History}
            title={
              active?.can_operate ? "Ingen lagerbevægelser" : "Historik skjult"
            }
            text={
              active?.can_operate
                ? "Den første bevægelse vises her, når lageret bruges."
                : "Du kan stadig se beholdningen og anmode om varer fra dette lager."
            }
          />
        )}
      </section>
      <section className="card activity-card stock-requests">
        <div className="card-head">
          <div>
            <h2>Overførsler og lageranmodninger</h2>
            <p>Anmodninger godkendes af den butik, som afgiver varen. Afsendte varer står som undervejs, til den modtagende butik kvitterer.</p>
          </div>
          <span className="row-actions">
            <Badge tone="amber">
              {requests.filter((r) => r.status === "Afventer").length} afventer
            </Badge>
            <Badge tone="blue">
              {requests.filter((r) => r.status === "Afsendt").length} undervejs
            </Badge>
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nr.</th>
                <th>Reservedel</th>
                <th>Fra / til</th>
                <th>Antal</th>
                <th>Anmodet af</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.request_number}</td>
                  <td>
                    <b>{r.part_number}</b>
                    <small>{r.description}</small>
                  </td>
                  <td>
                    <b>
                      {r.from_store_name} · {r.from_warehouse_name}
                    </b>
                    <small>
                      til {r.to_store_name} · {r.to_warehouse_name}
                    </small>
                  </td>
                  <td>{r.quantity}</td>
                  <td>{r.requested_by_name}</td>
                  <td>
                    <Badge
                      tone={
                        r.status === "Overført" || r.status === "Modtaget"
                          ? "green"
                          : r.status === "Afvist"
                            ? "red"
                            : r.status === "Afsendt"
                              ? "blue"
                              : r.status === "Annulleret"
                                ? "gray"
                                : "amber"
                      }
                    >
                      {r.status === "Afsendt" ? "Undervejs" : r.status}
                    </Badge>
                    {r.shipped_at && <small>Afsendt {date(r.shipped_at)}{r.carrier_reference ? ` · ${r.carrier_reference}` : ""}</small>}
                    {r.received_at && <small>Modtaget {date(r.received_at)}{r.quantity_received !== null && r.quantity_received !== r.quantity ? ` · ${r.quantity_received} af ${r.quantity}` : ""}</small>}
                    {r.receive_note && <small>{r.receive_note}</small>}
                  </td>
                  <td className="row-actions">
                    {r.can_decide && (
                      <>
                        <Button
                          kind="secondary"
                          onClick={() => decide(r.id, "approve")}
                        >
                          Godkend og send
                        </Button>
                        <Button
                          kind="ghost"
                          onClick={() => decide(r.id, "reject")}
                        >
                          Afvis
                        </Button>
                      </>
                    )}
                    {r.can_receive && (
                      <Button
                        kind="secondary"
                        onClick={() => {
                          const v = window.prompt(`Antal modtaget af ${r.quantity} stk. ${r.part_number}`, String(r.quantity));
                          if (v !== null) decide(r.id, "receive", { quantity_received: Number(v) });
                        }}
                      >
                        Modtag
                      </Button>
                    )}
                    {r.can_cancel && (
                      <Button
                        kind="ghost"
                        onClick={() => {
                          if (window.confirm(r.status === "Afsendt" ? "Annullér overførslen? Varerne lægges tilbage på det afgivende lager." : "Annullér anmodningen?"))
                            decide(r.id, "cancel");
                        }}
                      >
                        Annullér
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!requests.length && (
          <Empty
            icon={Inbox}
            title="Ingen lageranmodninger"
            text="Anmodninger mellem butikker vises her."
          />
        )}
      </section>
      <VanKitPanel canManage={allowed(user, "inventory.manage")} />
      {creating && (
        <WarehouseDialog
          stores={stores}
          close={() => setCreating(false)}
          saved={() => {
            setCreating(false);
            load();
          }}
        />
      )}
      {creatingStore && (
        <StoreDialog
          close={() => setCreatingStore(false)}
          saved={() => {
            setCreatingStore(false);
            load();
          }}
        />
      )}
      {moving && (
        <InventoryDialog
          warehouses={warehouses}
          parts={parts}
          close={() => setMoving(false)}
          saved={() => {
            setMoving(false);
            load();
            if (selected)
              Promise.all([
                api<any[]>(`/inventory?warehouse_id=${selected}`),
                api<any[]>(`/inventory/transactions?warehouse_id=${selected}`),
              ]).then(([s, m]) => {
                setStock(s);
                setMovements(m);
              });
          }}
        />
      )}
      {requesting && (
        <StockRequestDialog
          mode={requesting}
          warehouses={warehouses}
          parts={parts}
          inventory={allStock}
          context={context}
          close={() => setRequesting(false)}
          saved={() => {
            setRequesting(false);
            load();
          }}
        />
      )}
    </>
  );
}

function PartOrdersPanel({
  warehouseId,
  openActivity,
  onChanged,
}: {
  warehouseId: number;
  openActivity: (id: number) => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(0);
  const load = () =>
    api<any[]>(`/part-orders?warehouse_id=${warehouseId}`)
      .then(setItems)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, [warehouseId]);
  async function act(part: any, action: string) {
    setError("");
    const body: any = { action };
    if (action === "confirm_order") {
      const order = window.prompt(
        "Leverandørens ordre-/bestillingsnummer",
        part.supplier_order_number || "",
      );
      if (order === null) return;
      body.supplier_order_number = order;
      const tracking = window.prompt(
        "Trackingnummer (valgfrit)",
        part.tracking_number || "",
      );
      if (tracking === null) return;
      body.tracking_number = tracking || null;
    }
    if (action === "dispatch") {
      const tracking = window.prompt(
        "Trackingnummer eller intern reference (valgfrit)",
        part.tracking_number || "",
      );
      if (tracking === null) return;
      body.tracking_number = tracking || null;
    }
    if (action === "receive" && part.tracking_mode !== "Ingen") {
      const raw = window.prompt(
        `Indtast ${part.quantity} ${part.tracking_mode === "IMEI" ? "IMEI-numre" : "serienumre"}, adskilt med komma`,
        "",
      );
      if (raw === null) return;
      body.identifiers = raw
        .split(/[,;\n]+/)
        .map((x: string) => x.trim())
        .filter(Boolean);
    }
    try {
      setBusy(part.id);
      await api(`/parts/${part.id}/action`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      await load();
      onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(0);
    }
  }
  const active = items.filter(
    (x) => !["Annulleret", "Forbrugt", "Returneret"].includes(x.status),
  );
  return (
    <section className="card activity-card part-orders-panel">
      <div className="card-head">
        <div>
          <h2>Bestilte dele til sager</h2>
          <p>
            Se kilde og beholdning, bekræft bestilling eller afsendelse, modtag
            delen og udskriv sagslabel.
          </p>
        </div>
        <Badge tone={active.length ? "amber" : "green"}>
          {active.length} aktive
        </Badge>
      </div>
      {error && (
        <div className="error page-error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sag</th>
              <th>Reservedel</th>
              <th>Kilde / beholdning</th>
              <th>Ordre / tracking</th>
              <th>Status</th>
              <th>Handling</th>
            </tr>
          </thead>
          <tbody>
            {active.map((p) => (
              <tr key={p.id}>
                <td>
                  <button
                    className="table-link"
                    onClick={() => openActivity(p.activity_id)}
                  >
                    <b>#{p.activity_id}</b>
                    <small>
                      {p.customer_name} ·{" "}
                      {[p.vendor, p.product].filter(Boolean).join(" ")}
                    </small>
                  </button>
                </td>
                <td>
                  <b>
                    {p.quantity} × {p.part_number}
                  </b>
                  <small>
                    {p.description} · {p.order_number}
                  </small>
                </td>
                <td>
                  <b>{p.source_type}</b>
                  <small>
                    {p.source_store_name ||
                      p.supplier_name ||
                      p.source_warehouse_name ||
                      "Kilde skal vælges"}
                  </small>
                  <small>
                    {(p.availability || [])
                      .filter((x: any) => Number(x.available) > 0)
                      .map(
                        (x: any) =>
                          `${x.store_name || x.warehouse_name}: ${x.available}`,
                      )
                      .join(" · ") || "Ingen fri beholdning"}
                  </small>
                </td>
                <td>
                  <b>{p.supplier_order_number || "Intet ordrenr."}</b>
                  <small>
                    {p.tracking_number
                      ? `Tracking: ${p.tracking_number}`
                      : p.expected_at
                        ? `Forventet ${p.expected_at}`
                        : "Ingen tracking"}
                  </small>
                </td>
                <td>
                  <Badge
                    tone={
                      p.status === "Del modtaget" || p.status === "Reserveret"
                        ? "green"
                        : p.status === "På vej"
                          ? "blue"
                          : "amber"
                    }
                  >
                    {p.status}
                  </Badge>
                </td>
                <td>
                  <div className="row-actions">
                    {p.can_order &&
                      p.source_type === "Leverandør" &&
                      ["Afventer bestilling", "Del bestilt"].includes(
                        p.status,
                      ) && (
                        <Button
                          kind="secondary"
                          disabled={busy === p.id}
                          onClick={() => act(p, "confirm_order")}
                        >
                          Bekræft bestilling
                        </Button>
                      )}
                    {p.can_dispatch && p.status === "Afventer udlevering" && (
                      <Button
                        disabled={busy === p.id}
                        onClick={() => act(p, "dispatch")}
                      >
                        Markér på vej
                      </Button>
                    )}
                    {p.can_receive &&
                      ["Del bestilt", "På vej", "Afventer bestilling"].includes(
                        p.status,
                      ) && (
                        <Button
                          disabled={busy === p.id}
                          onClick={() => act(p, "receive")}
                        >
                          Modtag del
                        </Button>
                      )}
                    {p.can_receive &&
                      ["Reserveret", "Del modtaget"].includes(p.status) && (
                        <Button
                          kind="secondary"
                          disabled={busy === p.id}
                          onClick={() => act(p, "ready")}
                        >
                          Klar til tekniker
                        </Button>
                      )}
                    {p.can_receive &&
                      [
                        "Reserveret",
                        "Del modtaget",
                        "Klar til montering",
                      ].includes(p.status) && (
                        <Button
                          kind="ghost"
                          onClick={() =>
                            window.open(
                              `/api/parts/${p.id}/label.print`,
                              "_blank",
                              "noopener",
                            )
                          }
                        >
                          Udskriv label
                        </Button>
                      )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!active.length && (
        <Empty
          icon={Package}
          title="Ingen aktive sagsdele"
          text="Når en tekniker bestiller eller reserverer en del, vises den her."
        />
      )}
    </section>
  );
}

function WarehouseDialog({
  stores,
  close,
  saved,
}: {
  stores: any[];
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({
      warehouse_type: "Lager",
      store_id: stores[0]?.id || "",
    }),
    [techUsers, setTechUsers] = useState<any[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    api<any>("/lookups").then((l) => setTechUsers(l.users || [])).catch(() => {});
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/warehouses", { method: "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">LAGERSTED</span>
            <h2>Opret lager eller VanKit</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Butik">
            <select
              required
              value={f.store_id}
              onChange={(e) => setF({ ...f, store_id: Number(e.target.value) })}
            >
              <option value="">Vælg butik…</option>
              {stores
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Kode">
            <input
              required
              value={f.code || ""}
              onChange={(e) => setF({ ...f, code: e.target.value })}
            />
          </Field>
          <Field label="Navn">
            <input
              required
              value={f.name || ""}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Type">
            <select
              value={f.warehouse_type}
              onChange={(e) => setF({ ...f, warehouse_type: e.target.value })}
            >
              <option>Lager</option>
              <option>Butik</option>
              <option>VanKit</option>
            </select>
          </Field>
          {f.warehouse_type === "VanKit" && (
            <Field label="Tekniker (servicebil)">
              <select
                value={f.assigned_user_id || ""}
                onChange={(e) => setF({ ...f, assigned_user_id: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">Ingen tekniker endnu</option>
                {techUsers.map((u: any) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Adresse" wide>
            <input
              value={f.address || ""}
              onChange={(e) => setF({ ...f, address: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret lager</Button>
        </div>
      </form>
    </div>
  );
}

function StoreDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({}),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/stores", { method: "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">BUTIK</span>
            <h2>Opret butik</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Butikskode">
            <input
              required
              value={f.code || ""}
              onChange={(e) => setF({ ...f, code: e.target.value })}
            />
          </Field>
          <Field label="Navn">
            <input
              required
              value={f.name || ""}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Adresse" wide>
            <input
              value={f.address || ""}
              onChange={(e) => setF({ ...f, address: e.target.value })}
            />
          </Field>
          <Field label="Postnr.">
            <input
              value={f.postal_code || ""}
              onChange={(e) => setF({ ...f, postal_code: e.target.value })}
            />
          </Field>
          <Field label="By">
            <input
              value={f.city || ""}
              onChange={(e) => setF({ ...f, city: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret butik</Button>
        </div>
      </form>
    </div>
  );
}

function StockRequestDialog({
  mode = "request",
  warehouses,
  parts,
  inventory,
  context,
  close,
  saved,
}: {
  mode?: "request" | "send";
  warehouses: any[];
  parts: any[];
  inventory: any[];
  context: any;
  close: () => void;
  saved: () => void;
}) {
  const own =
      warehouses.find((w) => w.id === context.default_warehouse_id) ||
      warehouses.find((w) => w.is_own),
    sending = mode === "send",
    [f, setF] = useState<any>(
      sending
        ? { quantity: 1, from_warehouse_id: own?.can_operate ? own.id : "", to_warehouse_id: "", direct_send: true }
        : { quantity: 1, to_warehouse_id: own?.id || "" },
    ),
    [error, setError] = useState("");
  const sources = warehouses
    .filter((w) => !sending || w.can_operate)
    .map((w) => ({
      ...w,
      available: Number(
        inventory.find(
          (s) =>
            s.warehouse_id === w.id &&
            s.part_catalog_id === Number(f.part_catalog_id),
        )?.available || 0,
      ),
    }))
    .filter((w) => w.id !== Number(f.to_warehouse_id) && w.available > 0);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/stock-requests", { method: "POST", body: JSON.stringify({ ...f, direct_send: sending }) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">INTERN OVERFØRSEL</span>
            <h2>{sending ? "Send varer til en anden butik" : "Anmod en anden butik om en del"}</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Reservedel">
            <select
              required
              value={f.part_catalog_id || ""}
              onChange={(e) =>
                setF({
                  ...f,
                  part_catalog_id: Number(e.target.value),
                  from_warehouse_id: sending ? f.from_warehouse_id : "",
                })
              }
            >
              <option value="">Vælg vare…</option>
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.part_number} · {p.description}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fra lager">
            <select
              required
              disabled={!f.part_catalog_id}
              value={f.from_warehouse_id || ""}
              onChange={(e) =>
                setF({ ...f, from_warehouse_id: Number(e.target.value) })
              }
            >
              <option value="">
                {f.part_catalog_id && sources.length
                  ? "Vælg afgivende lager…"
                  : "Ingen lagerbeholdning fundet"}
              </option>
              {sources.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.store_name} · {w.name} ({w.available} tilgængelig)
                </option>
              ))}
            </select>
          </Field>
          <Field label="Til lager">
            <select
              required
              disabled={context.warehouse_locked && !sending}
              value={f.to_warehouse_id || ""}
              onChange={(e) =>
                setF({ ...f, to_warehouse_id: Number(e.target.value) })
              }
            >
              <option value="">Vælg modtagende lager…</option>
              {warehouses
                .filter((w) => (sending ? w.id !== Number(f.from_warehouse_id) : !context.warehouse_locked || w.is_own))
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.store_name} · {w.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Antal">
            <input
              type="number"
              min="1"
              max={
                sources.find((w) => w.id === Number(f.from_warehouse_id))
                  ?.available
              }
              required
              value={f.quantity}
              onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
            />
          </Field>
          {sending && (
            <Field label="Fragt-/kollireference (valgfri)" wide>
              <input
                value={f.carrier_reference || ""}
                onChange={(e) => setF({ ...f, carrier_reference: e.target.value })}
                placeholder="Fx trackingnummer eller intern kurer"
              />
            </Field>
          )}
          <Field label="Note" wide>
            <textarea
              value={f.note || ""}
              onChange={(e) => setF({ ...f, note: e.target.value })}
              placeholder={sending ? "Fx årsag til overførslen" : "Fx hvilken aktivitet delen skal bruges til"}
            />
          </Field>
          {sending && (
            <p className="transfer-hint">
              Varerne trækkes fra dit lager nu og står som <b>undervejs</b>, indtil den modtagende butik kvitterer for modtagelsen.
            </p>
          )}
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>{sending ? "Send varer" : "Send anmodning"}</Button>
        </div>
      </form>
    </div>
  );
}

function InventoryDialog({
  warehouses,
  parts,
  close,
  saved,
}: {
  warehouses: any[];
  parts: any[];
  close: () => void;
  saved: () => void;
}) {
  const operable = warehouses.filter((w) => w.can_operate),
    [f, setF] = useState<any>({ transaction_type: "modtagelse", quantity: 1 }),
    [error, setError] = useState("");
  const outbound = ["afskrivning", "fjernelse", "overførsel", "salg"].includes(
      f.transaction_type,
    ),
    inbound = ["modtagelse", "tilføjelse", "overførsel"].includes(
      f.transaction_type,
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/inventory/transaction", {
        method: "POST",
        body: JSON.stringify(f),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">LAGERKLADDE</span>
            <h2>Registrér lagerbevægelse</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Handling">
            <select
              value={f.transaction_type}
              onChange={(e) =>
                setF({
                  ...f,
                  transaction_type: e.target.value,
                  from_warehouse_id: "",
                  to_warehouse_id: "",
                })
              }
            >
              <option value="modtagelse">Varemodtagelse</option>
              <option value="tilføjelse">Tilføjelse/regulering</option>
              <option value="fjernelse">Fjernelse</option>
              <option value="afskrivning">Afskrivning</option>
              <option value="overførsel">Overfør mellem lagre</option>
              <option value="salg">Salg / udlevering</option>
            </select>
          </Field>
          <Field label="Vare">
            <select
              required
              value={f.part_catalog_id || ""}
              onChange={(e) =>
                setF({ ...f, part_catalog_id: Number(e.target.value) })
              }
            >
              <option value="">Vælg vare…</option>
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.part_number} · {p.description}
                </option>
              ))}
            </select>
          </Field>
          {outbound && (
            <Field label="Fra lager">
              <select
                required
                value={f.from_warehouse_id || ""}
                onChange={(e) =>
                  setF({ ...f, from_warehouse_id: Number(e.target.value) })
                }
              >
                <option value="">Vælg…</option>
                {operable.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.store_name} · {w.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {inbound && (
            <Field label="Til lager">
              <select
                required
                value={f.to_warehouse_id || ""}
                onChange={(e) =>
                  setF({ ...f, to_warehouse_id: Number(e.target.value) })
                }
              >
                <option value="">Vælg…</option>
                {(f.transaction_type === "overførsel"
                  ? warehouses
                  : operable
                ).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.store_name} · {w.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {f.transaction_type === "salg" && (
            <>
              <Field label="Kvittering / kundereference">
                <input
                  required
                  value={f.reference || ""}
                  onChange={(e) => setF({ ...f, reference: e.target.value })}
                />
              </Field>
              <Field label="Aktivitetsnr. (valgfrit)">
                <input
                  type="number"
                  min="1"
                  value={f.activity_id || ""}
                  onChange={(e) =>
                    setF({ ...f, activity_id: Number(e.target.value) || null })
                  }
                />
              </Field>
            </>
          )}
          <Field label="Antal">
            <input
              required
              type="number"
              min="1"
              value={f.quantity}
              onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
            />
          </Field>
          <Field label="Årsagskode">
            <select
              value={f.reason_code || ""}
              onChange={(e) => setF({ ...f, reason_code: e.target.value })}
            >
              <option value="">Ikke angivet</option>
              <option>Defekt</option>
              <option>Svind</option>
              <option>Eget forbrug</option>
              <option>Lageroptælling</option>
              <option>Varemodtagelse</option>
            </select>
          </Field>
          {f.transaction_type !== "salg" && (
            <Field label="Reference">
              <input
                value={f.reference || ""}
                onChange={(e) => setF({ ...f, reference: e.target.value })}
              />
            </Field>
          )}
          <Field label="Note" wide>
            <textarea
              value={f.note || ""}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Registrér bevægelse</Button>
        </div>
      </form>
    </div>
  );
}

function SupplierDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({}),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/suppliers", { method: "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">INDKØB</span>
            <h2>Opret leverandør</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Kode">
            <input
              value={f.code || ""}
              onChange={(e) => setF({ ...f, code: e.target.value })}
              placeholder="Oprettes fra navnet"
            />
          </Field>
          <Field label="Navn">
            <input
              required
              autoFocus
              value={f.name || ""}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Kontaktperson">
            <input
              value={f.contact_name || ""}
              onChange={(e) => setF({ ...f, contact_name: e.target.value })}
            />
          </Field>
          <Field label="E-mail">
            <input
              type="email"
              value={f.email || ""}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Field>
          <Field label="Telefon">
            <input
              value={f.phone || ""}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </Field>
          <Field label="Bestillingsside" wide>
            <input
              type="url"
              value={f.order_url || ""}
              onChange={(e) => setF({ ...f, order_url: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret leverandør</Button>
        </div>
      </form>
    </div>
  );
}

function PurchaseOrderDialog({
  warehouses,
  parts,
  suppliers,
  warehouseId,
  close,
  saved,
}: {
  warehouses: any[];
  parts: any[];
  suppliers: any[];
  warehouseId: number;
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({ warehouse_id: warehouseId, quantity: 1 }),
    [error, setError] = useState("");
  const selected = parts.find((p) => p.id === Number(f.part_catalog_id));
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          ...f,
          lines: [
            {
              part_catalog_id: f.part_catalog_id,
              quantity: f.quantity,
              unit_cost: f.unit_cost,
              activity_id: f.activity_id || null,
            },
          ],
        }),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">LEVERANDØRBESTILLING</span>
            <h2>Bestil reservedel</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Leverandør">
            <select
              required
              value={f.supplier_id || ""}
              onChange={(e) =>
                setF({ ...f, supplier_id: Number(e.target.value) })
              }
            >
              <option value="">Vælg leverandør…</option>
              {suppliers
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Modtagende lager">
            <select
              required
              value={f.warehouse_id || ""}
              onChange={(e) =>
                setF({ ...f, warehouse_id: Number(e.target.value) })
              }
            >
              <option value="">Vælg lager…</option>
              {warehouses
                .filter((w) => w.can_operate)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.store_name} · {w.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Reservedel">
            <select
              required
              value={f.part_catalog_id || ""}
              onChange={(e) =>
                setF({
                  ...f,
                  part_catalog_id: Number(e.target.value),
                  unit_cost:
                    parts.find((p) => p.id === Number(e.target.value))
                      ?.cost_price || 0,
                })
              }
            >
              <option value="">Vælg vare…</option>
              {parts
                .filter((p) => p.active && p.part_type !== "Ydelse")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.part_number} · {p.description}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Antal">
            <input
              required
              type="number"
              min="1"
              value={f.quantity}
              onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
            />
          </Field>
          <Field label="Til aktivitet (valgfrit)">
            <input
              type="number"
              min="1"
              value={f.activity_id || ""}
              onChange={(e) =>
                setF({ ...f, activity_id: Number(e.target.value) || null })
              }
            />
          </Field>
          <Field label="Leverandørens ordrenr.">
            <input
              value={f.supplier_order_number || ""}
              onChange={(e) =>
                setF({ ...f, supplier_order_number: e.target.value })
              }
            />
          </Field>
          <Field label="Fragtmand">
            <input
              value={f.carrier || ""}
              onChange={(e) => setF({ ...f, carrier: e.target.value })}
              placeholder="Fx GLS"
            />
          </Field>
          <Field label="Trackingnummer">
            <input
              value={f.tracking_number || ""}
              onChange={(e) => setF({ ...f, tracking_number: e.target.value })}
            />
          </Field>
          <Field label="Trackinglink" wide>
            <input
              type="url"
              value={f.tracking_url || ""}
              onChange={(e) => setF({ ...f, tracking_url: e.target.value })}
            />
          </Field>
          <Field label="Forventet levering">
            <input
              type="date"
              value={f.expected_at || ""}
              onChange={(e) => setF({ ...f, expected_at: e.target.value })}
            />
          </Field>
          <Field label="Kostpris pr. stk.">
            <input
              type="number"
              min="0"
              step="0.01"
              value={f.unit_cost ?? selected?.cost_price ?? 0}
              onChange={(e) =>
                setF({ ...f, unit_cost: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Note" wide>
            <textarea
              value={f.note || ""}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </Field>
        </div>
        {selected?.tracking_mode !== "Ingen" && (
          <div className="warehouse-lock-note">
            <ShieldCheck />
            <div>
              <b>{selected.tracking_mode}-sporing er aktiv</b>
              <span>
                Numrene registreres ved varemodtagelsen, ét nummer pr. fysisk
                enhed.
              </span>
            </div>
          </div>
        )}
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret bestilling</Button>
        </div>
      </form>
    </div>
  );
}

function ReceiveOrderDialog({
  order,
  close,
  saved,
}: {
  order: any;
  close: () => void;
  saved: () => void;
}) {
  const openLines = order.lines.filter(
      (l: any) => Number(l.received_quantity) < Number(l.quantity),
    ),
    [rows, setRows] = useState<any[]>(
      openLines.map((l: any) => ({
        line_id: l.id,
        quantity: Number(l.quantity) - Number(l.received_quantity),
        identifiers: "",
      })),
    ),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/purchase-orders/${order.id}/receive`, {
        method: "POST",
        body: JSON.stringify({
          lines: rows.map((r, i) => ({
            ...r,
            quantity: Number(r.quantity),
            identifiers: String(r.identifiers || "")
              .split(/[\n,;]+/)
              .map((x) => x.trim())
              .filter(Boolean),
            tracking_mode: openLines[i].tracking_mode,
          })),
        }),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">VAREMODTAGELSE</span>
            <h2>{order.purchase_order_number}</h2>
            <p>
              {order.supplier_name} · {order.warehouse_name}
            </p>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="count-lines">
          {openLines.map((l: any, i: number) => (
            <div className="card" key={l.id}>
              <b>
                {l.part_number} · {l.description}
              </b>
              <small>
                Bestilt {l.quantity} · tidligere modtaget {l.received_quantity}{" "}
                · sporing: {l.tracking_mode}
              </small>
              <div className="form-grid">
                <Field label="Modtages nu">
                  <input
                    type="number"
                    min="0"
                    max={Number(l.quantity) - Number(l.received_quantity)}
                    value={rows[i].quantity}
                    onChange={(e) =>
                      setRows(
                        rows.map((r, n) =>
                          n === i
                            ? { ...r, quantity: Number(e.target.value) }
                            : r,
                        ),
                      )
                    }
                  />
                </Field>
                {l.tracking_mode !== "Ingen" && (
                  <Field label={`${l.tracking_mode} · ét pr. linje`} wide>
                    <textarea
                      rows={3}
                      value={rows[i].identifiers}
                      onChange={(e) =>
                        setRows(
                          rows.map((r, n) =>
                            n === i ? { ...r, identifiers: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder={
                        l.tracking_mode === "IMEI"
                          ? "15 cifre pr. linje"
                          : "Ét serienummer pr. linje"
                      }
                    />
                  </Field>
                )}
              </div>
            </div>
          ))}
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Registrér modtagelse</Button>
        </div>
      </form>
    </div>
  );
}

function PurchaseTrackingDialog({
  order,
  close,
  saved,
}: {
  order: any;
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({
      supplier_order_number: order.supplier_order_number || "",
      carrier: order.carrier || "",
      tracking_number: order.tracking_number || "",
      tracking_url: order.tracking_url || "",
      expected_at: order.expected_at?.slice?.(0, 10) || "",
      note: order.note || "",
    }),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/purchase-orders/${order.id}`, {
        method: "PATCH",
        body: JSON.stringify(f),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">PAKKESPORING</span>
            <h2>{order.purchase_order_number}</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Leverandørens ordrenr.">
            <input
              value={f.supplier_order_number}
              onChange={(e) =>
                setF({ ...f, supplier_order_number: e.target.value })
              }
            />
          </Field>
          <Field label="Fragtmand">
            <input
              value={f.carrier}
              onChange={(e) => setF({ ...f, carrier: e.target.value })}
            />
          </Field>
          <Field label="Trackingnummer">
            <input
              value={f.tracking_number}
              onChange={(e) => setF({ ...f, tracking_number: e.target.value })}
            />
          </Field>
          <Field label="Forventet levering">
            <input
              type="date"
              value={f.expected_at}
              onChange={(e) => setF({ ...f, expected_at: e.target.value })}
            />
          </Field>
          <Field label="Trackinglink" wide>
            <input
              type="url"
              value={f.tracking_url}
              onChange={(e) => setF({ ...f, tracking_url: e.target.value })}
            />
          </Field>
          <Field label="Note" wide>
            <textarea
              value={f.note}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Gem tracking</Button>
        </div>
      </form>
    </div>
  );
}

function StockCountDialog({
  id,
  close,
  saved,
}: {
  id: number;
  close: () => void;
  saved: () => void;
}) {
  const [count, setCount] = useState<any>(),
    [values, setValues] = useState<Record<number, string>>({}),
    [error, setError] = useState("");
  const load = () =>
    api<any>(`/stock-counts/${id}`)
      .then((c) => {
        setCount(c);
        setValues(
          Object.fromEntries(
            c.lines.map((l: any) => [
              l.part_catalog_id,
              l.counted_quantity ?? "",
            ]),
          ),
        );
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, [id]);
  async function saveLine(line: any) {
    const value = values[line.part_catalog_id];
    if (value === "") return;
    await api(`/stock-counts/${id}/lines/${line.part_catalog_id}`, {
      method: "PATCH",
      body: JSON.stringify({ counted_quantity: Number(value) }),
    });
  }
  async function complete() {
    setError("");
    try {
      for (const line of count.lines) await saveLine(line);
      await api(`/stock-counts/${id}/complete`, { method: "POST", body: "{}" });
      saved();
    } catch (e: any) {
      setError(e.message);
      await load();
    }
  }
  async function cancelCount() {
    if (!window.confirm(`Annuller ${count.count_number}? Alle indtastede optællingstal slettes. Der ændres ikke noget på lageret.`)) return;
    setError("");
    try {
      await api(`/stock-counts/${id}`, { method: "DELETE" });
      saved();
    } catch (e: any) {
      setError(e.message);
      await load();
    }
  }
  if (!count)
    return (
      <div className="modal-backdrop">
        <section className="modal">Indlæser optælling…</section>
      </div>
    );
  return (
    <div className="modal-backdrop">
      <section className="modal wide-modal stock-count-modal">
        <div className="modal-head">
          <div>
            <span className="kicker">LAGEROPTÆLLING</span>
            <h2>{count.count_number}</h2>
            <p>
              {count.warehouse_name} · systemantallet er låst fra
              starttidspunktet
            </p>
          </div>
          <button onClick={close}>
            <X />
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Vare</th>
                <th>System</th>
                <th>Optalt</th>
                <th>Difference</th>
              </tr>
            </thead>
            <tbody>
              {count.lines.map((l: any) => {
                const value = values[l.part_catalog_id],
                  diff =
                    value === ""
                      ? null
                      : Number(value) - Number(l.system_quantity);
                return (
                  <tr key={l.part_catalog_id}>
                    <td>
                      <b>{l.part_number}</b>
                      <small>
                        {l.description}
                        {l.tracking_mode !== "Ingen"
                          ? ` · ${l.tracking_mode}`
                          : ""}
                      </small>
                    </td>
                    <td>{l.system_quantity}</td>
                    <td>
                      <input
                        className="count-input"
                        type="number"
                        min="0"
                        disabled={count.status !== "Kladde"}
                        value={value}
                        onChange={(e) =>
                          setValues({
                            ...values,
                            [l.part_catalog_id]: e.target.value,
                          })
                        }
                        onBlur={() =>
                          saveLine(l).catch((e) => setError(e.message))
                        }
                      />
                    </td>
                    <td>
                      <Badge
                        tone={
                          diff === null ? "gray" : diff === 0 ? "green" : "red"
                        }
                      >
                        {diff === null
                          ? "Ikke talt"
                          : diff > 0
                            ? `+${diff}`
                            : String(diff)}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          {count.status === "Kladde" && (
            <Button kind="danger" onClick={cancelCount}>
              Annuller optælling
            </Button>
          )}
          <Button kind="ghost" onClick={close}>
            Gem og luk
          </Button>
          {count.status === "Kladde" && (
            <Button onClick={complete}>Afslut og bogfør forskelle</Button>
          )}
        </div>
      </section>
    </div>
  );
}

function InventoryOperations({
  warehouseId,
  warehouses,
  user,
}: {
  warehouseId: number;
  warehouses: any[];
  user: User;
}) {
  const [parts, setParts] = useState<any[]>([]),
    [suppliers, setSuppliers] = useState<any[]>([]),
    [orders, setOrders] = useState<any[]>([]),
    [counts, setCounts] = useState<any[]>([]),
    [tracked, setTracked] = useState<any[]>([]),
    [search, setSearch] = useState(""),
    [newSupplier, setNewSupplier] = useState(false),
    [newOrder, setNewOrder] = useState(false),
    [receiving, setReceiving] = useState<any>(),
    [editingOrder, setEditingOrder] = useState<any>(),
    [counting, setCounting] = useState<any>(),
    [error, setError] = useState("");
  const canAdjust = allowed(user, "inventory.adjust"),
    canManage = allowed(user, "inventory.manage");
  const load = async () => {
    try {
      const [p, s, o, c, t] = await Promise.all([
        api<any[]>("/part-catalog"),
        api<any[]>("/suppliers"),
        api<any[]>(`/purchase-orders?warehouse_id=${warehouseId}`),
        api<any[]>(`/stock-counts?warehouse_id=${warehouseId}`),
        api<any[]>(
          `/tracked-stock?warehouse_id=${warehouseId}&search=${encodeURIComponent(search)}`,
        ),
      ]);
      setParts(p);
      setSuppliers(s);
      setOrders(o);
      setCounts(c);
      setTracked(t);
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    void load();
  }, [warehouseId, search]);
  async function startCount() {
    try {
      const c = await api<any>("/stock-counts", {
        method: "POST",
        body: JSON.stringify({ warehouse_id: warehouseId }),
      });
      setCounting(c.id);
      await load();
    } catch (e: any) {
      if (e.message.includes("åben optælling")) {
        const open = counts.find((c) => c.status === "Kladde");
        if (open) setCounting(open.id);
      } else setError(e.message);
    }
  }
  async function cancelCount(count: any) {
    if (!window.confirm(`Annuller ${count.count_number}? Alle indtastede optællingstal slettes. Der ændres ikke noget på lageret.`)) return;
    setError("");
    try {
      await api(`/stock-counts/${count.id}`, { method: "DELETE" });
      if (counting === count.id) setCounting(undefined);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <>
      <section className="card activity-card">
        <div className="card-head">
          <div>
            <h2>Leverandørbestillinger og varemodtagelse</h2>
            <p>
              Bestillingsnummer, fragt, tracking, delmodtagelse og forbindelse
              til aktivitet.
            </p>
          </div>
          {canAdjust && (
            <div className="row-actions">
              {canManage && (
                <Button kind="secondary" onClick={() => setNewSupplier(true)}>
                  Ny leverandør
                </Button>
              )}
              <Button onClick={() => setNewOrder(true)}>
                <Plus />
                Ny bestilling
              </Button>
            </div>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Indkøbsnr.</th>
                <th>Leverandør</th>
                <th>Dele</th>
                <th>Tracking</th>
                <th>Forventet</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <b className="activity-no">{o.purchase_order_number}</b>
                    <small>
                      {o.supplier_order_number || "Intet leverandørnr."}
                    </small>
                  </td>
                  <td>{o.supplier_name}</td>
                  <td>
                    {o.lines.map((l: any) => (
                      <small key={l.id}>
                        {l.part_number}: {l.received_quantity}/{l.quantity}
                      </small>
                    ))}
                  </td>
                  <td>
                    {o.tracking_url ? (
                      <a href={o.tracking_url} target="_blank" rel="noreferrer">
                        {o.carrier || "Spor pakke"} ·{" "}
                        {o.tracking_number || "link"}
                      </a>
                    ) : (
                      o.tracking_number || "—"
                    )}
                  </td>
                  <td>{date(o.expected_at)}</td>
                  <td>
                    <Badge
                      tone={
                        o.status === "Modtaget"
                          ? "green"
                          : o.status === "Delvist modtaget"
                            ? "blue"
                            : "amber"
                      }
                    >
                      {o.status}
                    </Badge>
                  </td>
                  <td>
                    {canAdjust && (
                      <div className="row-actions">
                        <Button kind="ghost" onClick={() => setEditingOrder(o)}>
                          Tracking
                        </Button>
                        {!["Modtaget", "Annulleret"].includes(o.status) && (
                          <Button
                            kind="secondary"
                            onClick={() => setReceiving(o)}
                          >
                            Modtag dele
                          </Button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!orders.length && (
          <Empty
            icon={Package}
            title="Ingen leverandørbestillinger"
            text="Opret en ordre til lager eller direkte til en aktivitet."
          />
        )}
      </section>
      <section className="card activity-card">
        <div className="card-head">
          <div>
            <h2>Lageroptælling</h2>
            <p>
              Systembeholdningen fryses i en kladde. Forskelle bogføres først,
              når optællingen afsluttes.
            </p>
          </div>
          {canAdjust && <Button onClick={startCount}>Start optælling</Button>}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Optælling</th>
                <th>Startet</th>
                <th>Fremdrift</th>
                <th>Nettoforskel</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {counts.map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{c.count_number}</b>
                    <small>{c.warehouse_name}</small>
                  </td>
                  <td>
                    {date(c.started_at)} · {c.started_by_name}
                  </td>
                  <td>
                    {c.counted_count}/{c.line_count}
                  </td>
                  <td>
                    <Badge
                      tone={Number(c.net_variance) === 0 ? "green" : "red"}
                    >
                      {Number(c.net_variance) > 0 ? "+" : ""}
                      {c.net_variance}
                    </Badge>
                  </td>
                  <td>{c.status}</td>
                  <td>
                    <div className="row-actions">
                      <Button kind="secondary" onClick={() => setCounting(c.id)}>
                        {c.status === "Kladde" ? "Fortsæt" : "Se optælling"}
                      </Button>
                      {canAdjust && c.status === "Kladde" && (
                        <Button kind="danger" onClick={() => void cancelCount(c)}>
                          Annuller
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card activity-card">
        <div className="card-head">
          <div>
            <h2>IMEI- og serienummersporing</h2>
            <p>
              Find den konkrete enhed, dens lager, leverandørordre og aktuelle
              status.
            </p>
          </div>
          <label className="search-box">
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Søg IMEI, serienr. eller varenr.…"
            />
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>IMEI / serienummer</th>
                <th>Vare</th>
                <th>Lager</th>
                <th>Indkøbsordre</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tracked.map((t) => (
                <tr key={t.id}>
                  <td className="mono">{t.identifier}</td>
                  <td>
                    <b>{t.part_number}</b>
                    <small>{t.description}</small>
                  </td>
                  <td>{t.warehouse_name}</td>
                  <td>
                    {t.purchase_order_number || "—"}
                    <small>{t.supplier_order_number || ""}</small>
                  </td>
                  <td>
                    <Badge tone={t.status === "På lager" ? "green" : "blue"}>
                      {t.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {error && (
        <div className="error page-error">
          <CircleAlert />
          {error}
        </div>
      )}
      {newSupplier && (
        <SupplierDialog
          close={() => setNewSupplier(false)}
          saved={() => {
            setNewSupplier(false);
            load();
          }}
        />
      )}
      {newOrder && (
        <PurchaseOrderDialog
          warehouses={warehouses}
          parts={parts}
          suppliers={suppliers}
          warehouseId={warehouseId}
          close={() => setNewOrder(false)}
          saved={() => {
            setNewOrder(false);
            load();
          }}
        />
      )}
      {receiving && (
        <ReceiveOrderDialog
          order={receiving}
          close={() => setReceiving(undefined)}
          saved={() => {
            setReceiving(undefined);
            load();
          }}
        />
      )}
      {editingOrder && (
        <PurchaseTrackingDialog
          order={editingOrder}
          close={() => setEditingOrder(undefined)}
          saved={() => {
            setEditingOrder(undefined);
            load();
          }}
        />
      )}
      {counting && (
        <StockCountDialog
          id={counting}
          close={() => setCounting(undefined)}
          saved={() => {
            setCounting(undefined);
            load();
          }}
        />
      )}
    </>
  );
}

function PartsHistoryPage({
  openActivity,
}: {
  openActivity: (id: number) => void;
}) {
  const [data, setData] = useState<any>({ items: [], summary: {} }),
    [search, setSearch] = useState(""),
    [action, setAction] = useState("");
  useEffect(() => {
    const t = setTimeout(
      () =>
        api(
          `/parts-history?search=${encodeURIComponent(search)}&action=${encodeURIComponent(action)}`,
        ).then(setData),
      180,
    );
    return () => clearTimeout(t);
  }, [search, action]);
  const s = data.summary || {};
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">RESERVEDELSHISTORIK</span>
          <h1>Alle reservedelsforløb</h1>
          <p>
            Bestillinger, udleveringer, retur, DOA, WPIB og erstatningsordrer
            med link til aktiviteten.
          </p>
        </div>
      </div>
      <div className="catalog-metrics history-metrics">
        <article>
          <Boxes />
          <div>
            <b>{s.total || 0}</b>
            <span>Forløb i alt</span>
          </div>
        </article>
        <article>
          <Clock3 />
          <div>
            <b>{s.ordered || 0}</b>
            <span>Aktive bestillinger</span>
          </div>
        </article>
        <article>
          <Check />
          <div>
            <b>{s.supplied || 0}</b>
            <span>Udleveret</span>
          </div>
        </article>
        <article>
          <CircleAlert />
          <div>
            <b>{s.exceptions || 0}</b>
            <span>DOA / WPIB</span>
          </div>
        </article>
      </div>
      <section className="card activity-card">
        <div className="filters">
          <label>
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Søg ordre, varenr., serienr., kunde eller returnummer…"
            />
          </label>
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Alle handlinger</option>
            {[
              "Bestilt",
              "Modtaget",
              "Udleveret",
              "Returneret",
              "DOA",
              "WPIB",
              "Annulleret",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Button
            kind="ghost"
            onClick={() => {
              setSearch("");
              setAction("");
            }}
          >
            <X />
            Nulstil
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ordre</th>
                <th>Reservedel</th>
                <th>Status</th>
                <th>Aktivitet / enhed</th>
                <th>Kunde</th>
                <th>Reference</th>
                <th>Dato</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((p: any) => (
                <tr key={p.id} onClick={() => openActivity(p.activity_id)}>
                  <td>
                    <b className="activity-no">
                      {p.order_number || `Del #${p.id}`}
                    </b>
                    <small>
                      {p.parent_order_number
                        ? `Erstatter ${p.parent_order_number}`
                        : "Oprindelig ordre"}
                    </small>
                  </td>
                  <td>
                    <b>{p.part_number}</b>
                    <small>{p.description}</small>
                  </td>
                  <td>
                    <Badge
                      tone={
                        p.status === "Udleveret"
                          ? "green"
                          : ["Bestilt", "Modtaget"].includes(p.status)
                            ? "amber"
                            : p.status === "DOA" || p.status === "WPIB"
                              ? "red"
                              : "gray"
                      }
                    >
                      {p.status}
                    </Badge>
                  </td>
                  <td>
                    <b>
                      #{p.activity_id} · {p.serial_number || "Intet serienr."}
                    </b>
                    <small>{p.product || "—"}</small>
                  </td>
                  <td>{p.customer_name || "—"}</td>
                  <td>{p.return_number || p.supplier_reference || "—"}</td>
                  <td>{date(p.created_at)}</td>
                  <td>
                    <Button
                      kind="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        openActivity(p.activity_id);
                      }}
                    >
                      Åbn sag
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.items.length && (
          <Empty
            icon={Archive}
            title="Ingen reservedelshistorik"
            text="Historikken udfyldes, når der bestilles dele på aktiviteter."
          />
        )}
      </section>
    </>
  );
}

function Customers() {
  const [l, setL] = useState<Lookups>(),
    [show, setShow] = useState(false),
    [f, setF] = useState<any>({ country: "Danmark" });
  const load = () => api<Lookups>("/lookups").then(setL);
  useEffect(() => {
    void load();
  }, []);
  async function add(e: FormEvent) {
    e.preventDefault();
    await api("/customers", { method: "POST", body: JSON.stringify(f) });
    setShow(false);
    load();
  }
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">KUNDEKARTOTEK</span>
          <h1>Kunder</h1>
          <p>Kontakt- og adresseoplysninger samlet ét sted.</p>
        </div>
        <Button onClick={() => setShow(!show)}>
          <Plus />
          Ny kunde
        </Button>
      </div>
      {show && (
        <form className="card customer-form" onSubmit={add}>
          <div className="form-grid">
            <Field label="Kundenavn">
              <input
                required
                onChange={(e) => setF({ ...f, name: e.target.value })}
              />
            </Field>
            <Field label="Kontaktperson">
              <input
                onChange={(e) => setF({ ...f, contact_name: e.target.value })}
              />
            </Field>
            <Field label="E-mail">
              <input
                type="email"
                onChange={(e) => setF({ ...f, email: e.target.value })}
              />
            </Field>
            <Field label="Telefon">
              <input onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label="Adresse">
              <input onChange={(e) => setF({ ...f, street: e.target.value })} />
            </Field>
            <Field label="Postnr.">
              <input
                onChange={(e) => setF({ ...f, postal_code: e.target.value })}
              />
            </Field>
            <Field label="By">
              <input onChange={(e) => setF({ ...f, city: e.target.value })} />
            </Field>
          </div>
          <div className="modal-actions">
            <Button kind="ghost" type="button" onClick={() => setShow(false)}>
              Annuller
            </Button>
            <Button>Opret kunde</Button>
          </div>
        </form>
      )}
      <div className="customer-grid">
        {l?.customers.map((c) => (
          <article className="card customer" key={c.id}>
            <span className="customer-avatar">
              {c.name.substring(0, 2).toUpperCase()}
            </span>
            <div>
              <h3>{c.name}</h3>
              <p>{c.contact_name || "Ingen kontaktperson"}</p>
              <dl>
                <div>
                  <Mail />
                  <span>{c.email || "—"}</span>
                </div>
                <div>
                  <UserRound />
                  <span>{c.phone || "—"}</span>
                </div>
                <div>
                  <ActivityIcon />
                  <span>
                    {[c.street, c.postal_code, c.city]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </span>
                </div>
              </dl>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

function CustomerDialog({
  customer,
  close,
  saved,
}: {
  customer?: any;
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>(
      customer || {
        country: "Danmark",
        customer_type: "Erhverv",
        active: true,
      },
    ),
    [error, setError] = useState(""),
    [looking, setLooking] = useState(false);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  async function lookupCvr() {
    setError("");
    setLooking(true);
    try {
      const data = await api<any>(
        `/cvr/${String(f.vat_number || "").replace(/\D/g, "")}`,
      );
      setF((x: any) => ({ ...x, ...data, country: "Danmark" }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLooking(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(customer ? `/customers/${customer.id}` : "/customers", {
        method: customer ? "PATCH" : "POST",
        body: JSON.stringify(f),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">KUNDEKARTOTEK</span>
            <h2>{customer ? "Rediger kunde" : "Opret ny kunde"}</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Kundetype">
            <select
              value={f.customer_type || "Erhverv"}
              onChange={(e) => set("customer_type", e.target.value)}
            >
              <option>Erhverv</option>
              <option>Privat</option>
            </select>
          </Field>
          <Field label="Kundenummer">
            <input
              value={f.customer_number || ""}
              onChange={(e) => set("customer_number", e.target.value)}
              placeholder="Oprettes automatisk"
            />
          </Field>
          {f.customer_type !== "Privat" && (
            <div className="field">
              <span>CVR-nummer</span>
              <div className="cvr-control">
                <input
                  inputMode="numeric"
                  maxLength={11}
                  value={f.vat_number || ""}
                  onChange={(e) => set("vat_number", e.target.value)}
                  placeholder="8 cifre"
                />
                <Button
                  type="button"
                  kind="secondary"
                  disabled={
                    looking ||
                    String(f.vat_number || "").replace(/\D/g, "").length !== 8
                  }
                  onClick={lookupCvr}
                >
                  {looking ? "Slår op…" : "Hent CVR-data"}
                </Button>
              </div>
            </div>
          )}
          <Field label="Kundenavn">
            <input
              required
              value={f.name || ""}
              onChange={(e) => set("name", e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Kontaktperson">
            <input
              value={f.contact_name || ""}
              onChange={(e) => set("contact_name", e.target.value)}
            />
          </Field>
          <Field label="E-mail">
            <input
              type="email"
              value={f.email || ""}
              onChange={(e) => set("email", e.target.value)}
            />
          </Field>
          <Field label="Telefon">
            <input
              value={f.phone || ""}
              onChange={(e) => set("phone", e.target.value)}
            />
          </Field>
          <Field label="Adresse">
            <input
              value={f.street || ""}
              onChange={(e) => set("street", e.target.value)}
            />
          </Field>
          <Field label="Postnummer">
            <input
              value={f.postal_code || ""}
              onChange={(e) => set("postal_code", e.target.value)}
            />
          </Field>
          <Field label="By">
            <input
              value={f.city || ""}
              onChange={(e) => set("city", e.target.value)}
            />
          </Field>
          <Field label="Land">
            <input
              value={f.country || ""}
              onChange={(e) => set("country", e.target.value)}
            />
          </Field>
          <Field label="Interne noter" wide>
            <textarea
              rows={4}
              value={f.notes || ""}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          {customer && (
            <Button
              type="button"
              kind="danger"
              onClick={async () => {
                await api(`/customers/${customer.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ active: !customer.active }),
                });
                saved();
              }}
            >
              {customer.active ? "Deaktiver kunde" : "Genaktiver kunde"}
            </Button>
          )}
          <span className="spacer" />
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>{customer ? "Gem kunde" : "Opret kunde"}</Button>
        </div>
      </form>
    </div>
  );
}

function CustomersAdmin() {
  const [items, setItems] = useState<any[]>([]),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<any>(),
    [creating, setCreating] = useState(false),
    [showAll, setShowAll] = useState(false);
  const load = () =>
    api<any[]>(
      `/customers?search=${encodeURIComponent(search)}&all=${showAll}`,
    ).then(setItems);
  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [search, showAll]);
  const active = items.filter((x) => x.active).length;
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">KUNDEADMINISTRATION</span>
          <h1>Kunder</h1>
          <p>Opret, rediger og find kunder samt deres åbne aktiviteter.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Opret kunde
        </Button>
      </div>
      <div className="catalog-metrics">
        <article>
          <Users />
          <div>
            <b>{active}</b>
            <span>Aktive kunder</span>
          </div>
        </article>
        <article>
          <BriefcaseBusiness />
          <div>
            <b>
              {items.reduce(
                (n, x) => n + Number(x.open_activity_count || 0),
                0,
              )}
            </b>
            <span>Åbne aktiviteter</span>
          </div>
        </article>
        <article>
          <UserRound />
          <div>
            <b>{items.filter((x) => x.contact_name).length}</b>
            <span>Med kontaktperson</span>
          </div>
        </article>
      </div>
      <section className="card activity-card">
        <div className="filters catalog-filter">
          <label>
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Søg kundenr., navn, kontakt eller e-mail…"
            />
          </label>
          <label className="check-filter">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => setShowAll(e.target.checked)}
            />
            Vis deaktiverede
          </label>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Opret kunde
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kundenr.</th>
                <th>Kunde</th>
                <th>Kontakt</th>
                <th>Adresse</th>
                <th>Aktiviteter</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} onClick={() => setSelected(c)}>
                  <td className="mono">
                    {c.customer_number || `K-${String(c.id).padStart(5, "0")}`}
                  </td>
                  <td>
                    <b>{c.name}</b>
                    <small>
                      {c.vat_number ? `CVR ${c.vat_number}` : "Intet CVR-nr."}
                    </small>
                  </td>
                  <td>
                    <b>{c.contact_name || "—"}</b>
                    <small>{c.email || c.phone || "Ingen kontaktdata"}</small>
                  </td>
                  <td>
                    {[c.street, c.postal_code, c.city]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </td>
                  <td>
                    <b>{c.open_activity_count} åbne</b>
                    <small>{c.activity_count} i alt</small>
                  </td>
                  <td>
                    <Badge tone={c.active ? "green" : "gray"}>
                      {c.active ? "Aktiv" : "Deaktiveret"}
                    </Badge>
                  </td>
                  <td>
                    <Button
                      kind="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(c);
                      }}
                    >
                      Rediger
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <Empty
            icon={Users}
            title="Ingen kunder fundet"
            text="Opret en ny kunde eller justér din søgning."
          />
        )}
      </section>
      {(creating || selected) && (
        <CustomerDialog
          customer={selected}
          close={() => {
            setCreating(false);
            setSelected(undefined);
          }}
          saved={() => {
            setCreating(false);
            setSelected(undefined);
            load();
          }}
        />
      )}
    </>
  );
}

function PartDialog({
  part,
  close,
  saved,
}: {
  part?: any;
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>(
      part || {
        part_type: "Reservedel",
        cost_price: 0,
        sales_price: 0,
        tracking_mode: "Ingen",
        active: true,
      },
    ),
    [error, setError] = useState(""),
    [suppliers, setSuppliers] = useState<any[]>([]);
  useEffect(() => {
    api<any[]>("/suppliers").then(setSuppliers);
  }, []);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(part ? `/part-catalog/${part.id}` : "/part-catalog", {
        method: part ? "PATCH" : "POST",
        body: JSON.stringify(f),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">VARE- OG YDELSESKATALOG</span>
            <h2>{part ? "Rediger vare eller ydelse" : "Opret vare eller ydelse"}</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Varenummer">
            <input
              required
              value={f.part_number || ""}
              onChange={(e) => set("part_number", e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Beskrivelse">
            <input
              required
              value={f.description || ""}
              onChange={(e) => set("description", e.target.value)}
            />
          </Field>
          {f.part_type !== "Ydelse" && <Field label="EAN-nummer">
            <input
              inputMode="numeric"
              pattern="[0-9 -]{8,20}"
              value={f.ean || ""}
              onChange={(e) => set("ean", e.target.value)}
              placeholder="Fx 5701234567890"
            />
          </Field>}
          <Field label="Producent">
            <input
              value={f.manufacturer || ""}
              onChange={(e) => set("manufacturer", e.target.value)}
            />
          </Field>
          <Field label="Type">
            <select
              value={f.part_type}
              onChange={(e) => set("part_type", e.target.value)}
            >
              <option>Reservedel</option>
              <option>Forbrugsvare</option>
              <option>Tilbehør</option>
              <option>Ydelse</option>
            </select>
          </Field>
          {f.part_type !== "Ydelse" && <><Field label="Sporing pr. enhed">
            <select
              value={f.tracking_mode || "Ingen"}
              onChange={(e) => set("tracking_mode", e.target.value)}
            >
              <option>Ingen</option>
              <option>Serienummer</option>
              <option>IMEI</option>
            </select>
          </Field>
          <Field label="Foretrukken leverandør">
            <select
              value={f.preferred_supplier_id || ""}
              onChange={(e) =>
                set("preferred_supplier_id", Number(e.target.value) || null)
              }
            >
              <option value="">Ingen valgt</option>
              {suppliers
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Leverandørens varenr.">
            <input
              value={f.supplier_part_number || ""}
              onChange={(e) => set("supplier_part_number", e.target.value)}
            />
          </Field>
          </>}
          <Field label="Kostpris">
            <input
              type="number"
              min="0"
              step="0.01"
              value={f.cost_price}
              onChange={(e) => set("cost_price", Number(e.target.value))}
            />
          </Field>
          <Field label="Salgspris ekskl. moms">
            <input
              type="number"
              min="0"
              step="0.01"
              value={f.sales_price}
              onChange={(e) => set("sales_price", Number(e.target.value))}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          {part && (
            <Button
              type="button"
              kind="danger"
              onClick={async () => {
                await api(`/part-catalog/${part.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ active: !part.active }),
                });
                saved();
              }}
            >
              {part.active ? "Deaktiver" : "Genaktiver"}
            </Button>
          )}
          <span className="spacer" />
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>{part ? "Gem vare/ydelse" : "Opret vare/ydelse"}</Button>
        </div>
      </form>
    </div>
  );
}

function StockDialog({
  part,
  close,
  saved,
}: {
  part: any;
  close: () => void;
  saved: () => void;
}) {
  return (
    <div className="modal-backdrop">
      <section className="modal stock-modal">
        <div className="modal-head">
          <div>
            <span className="kicker">MULTILAGER</span>
            <h2>
              {part.part_number} · {part.description}
            </h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="stock-current">
          <span>Samlet beholdning i alle butikker</span>
          <b>{part.stock_quantity} stk.</b>
        </div>
        <div className="warehouse-lock-note">
          <ShieldCheck />
          <div>
            <b>Beholdningen rettes på den konkrete butik</b>
            <span>
              Åbn “Lagre”, vælg butik/lager og brug “Lagerbevægelse”. Ved en
              fysisk kontrol bruges “Start optælling”, så forskellen
              dokumenteres som svind, mangel eller overskud.
            </span>
          </div>
        </div>
        <div className="modal-actions">
          <Button onClick={close}>Forstået</Button>
        </div>
      </section>
    </div>
  );
}

function PartsCatalog() {
  const [items, setItems] = useState<any[]>([]),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<any>(),
    [stockPart, setStockPart] = useState<any>(),
    [creating, setCreating] = useState(false),
    [showAll, setShowAll] = useState(false);
  const load = () =>
    api<any[]>(
      `/part-catalog?search=${encodeURIComponent(search)}&all=${showAll}`,
    ).then(setItems);
  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [search, showAll]);
  const total = items.reduce((n, x) => n + Number(x.stock_quantity || 0), 0),
    tracked = items.filter(
      (x) => x.active && x.tracking_mode !== "Ingen",
    ).length;
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">VARER, YDELSER & LAGER</span>
          <h1>Vare- og ydelseskatalog</h1>
          <p>
            Opret lagerførte varer og ikke-lagerførte ydelser. Alle priser vises ekskl. moms.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Opret vare/ydelse
        </Button>
      </div>
      <div className="catalog-metrics">
        <article>
          <Boxes />
          <div>
            <b>{items.filter((x) => x.active).length}</b>
            <span>Aktive varenumre</span>
          </div>
        </article>
        <article>
          <Package />
          <div>
            <b>{total}</b>
            <span>Enheder på lager</span>
          </div>
        </article>
        <article>
          <ShieldCheck />
          <div>
            <b>{tracked}</b>
            <span>Sporbare varenumre</span>
          </div>
        </article>
      </div>
      <section className="card activity-card">
        <div className="filters catalog-filter">
          <label>
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Søg varenr., EAN, beskrivelse, producent eller leverandørvarenr.…"
            />
          </label>
          <label className="check-filter">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => setShowAll(e.target.checked)}
            />
            Vis deaktiverede
          </label>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Opret vare/ydelse
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Varenummer / EAN</th>
                <th>Vare eller ydelse</th>
                <th>Leverandør / sporing</th>
                <th>Beholdning</th>
                <th>Priser</th>
                <th>Status</th>
                <th>Handlinger</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => {
                return (
                  <tr key={p.id}>
                    <td className="mono">
                      <b>{p.part_number}</b>
                      <small>{p.ean ? `EAN ${p.ean}` : "Intet EAN-nr."}</small>
                    </td>
                    <td>
                      <b>{p.description}</b>
                      <small>
                        {p.manufacturer || "Ingen producent"} · {p.part_type}
                      </small>
                    </td>
                    <td>
                      <b>{p.preferred_supplier_name || "Ingen leverandør"}</b>
                      <small>
                        {p.supplier_part_number || "Intet leverandørvarenr."} ·{" "}
                        {p.tracking_mode || "Ingen sporing"}
                      </small>
                    </td>
                    <td>
                      <b>{p.part_type === "Ydelse" ? "Ikke lagerført" : `${p.stock_quantity} stk.`}</b>
                      <small>{p.part_type === "Ydelse" ? "Registreres direkte på sag/prisoverslag" : "Fordelt på alle lokationer"}</small>
                    </td>
                    <td>
                      <b>{money.format(p.sales_price)} ekskl. moms</b>
                      <small>Kost {money.format(p.cost_price)}</small>
                    </td>
                    <td>
                      <Badge tone={p.active ? "green" : "gray"}>
                        {p.active ? "Aktiv" : "Deaktiveret"}
                      </Badge>
                    </td>
                    <td className="row-actions">
                      {p.part_type !== "Ydelse" && <Button kind="secondary" onClick={() => setStockPart(p)}>
                        Lager
                      </Button>}
                      <Button kind="ghost" onClick={() => setSelected(p)}>
                        Rediger
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <Empty
            icon={Boxes}
            title="Ingen reservedele fundet"
            text="Opret første reservedel eller justér din søgning."
          />
        )}
      </section>
      {(creating || selected) && (
        <PartDialog
          part={selected}
          close={() => {
            setCreating(false);
            setSelected(undefined);
          }}
          saved={() => {
            setCreating(false);
            setSelected(undefined);
            load();
          }}
        />
      )}
      {stockPart && (
        <StockDialog
          part={stockPart}
          close={() => setStockPart(undefined)}
          saved={() => {
            setStockPart(undefined);
            load();
          }}
        />
      )}
    </>
  );
}

function InvoiceDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const [candidates, setCandidates] = useState<any[]>([]),
    [f, setF] = useState<any>({
      activity_id: "",
      labor_hours: 0,
      labor_rate: 895,
      vat_rate: 25,
      note: "",
    }),
    [error, setError] = useState("");
  useEffect(() => {
    api<any[]>("/invoice-candidates").then(setCandidates);
  }, []);
  const selected = candidates.find((x) => x.id === Number(f.activity_id));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/invoices", {
        method: "POST",
        body: JSON.stringify({
          ...f,
          parts_total: Number(selected?.parts_total || 0),
        }),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const subtotal =
    Number(f.labor_hours) * Number(f.labor_rate) +
    Number(selected?.parts_total || 0);
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">FAKTURERING</span>
            <h2>Opret fakturagrundlag</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Aktivitet" wide>
            <select
              required
              value={f.activity_id}
              onChange={(e) => setF({ ...f, activity_id: e.target.value })}
            >
              <option value="">Vælg aktivitet…</option>
              {candidates.map((a) => (
                <option value={a.id} key={a.id}>
                  #{a.id} · {a.customer_name || "Ingen kunde"} · {a.task}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Teknikertimer">
            <input
              type="number"
              min="0"
              step="0.25"
              value={f.labor_hours}
              onChange={(e) =>
                setF({ ...f, labor_hours: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Timepris">
            <input
              type="number"
              min="0"
              step="0.01"
              value={f.labor_rate}
              onChange={(e) =>
                setF({ ...f, labor_rate: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Reservedelsbeløb">
            <input
              disabled
              value={Number(selected?.parts_total || 0).toFixed(2)}
            />
          </Field>
          <Field label="Momsprocent">
            <input
              type="number"
              min="0"
              value={f.vat_rate}
              onChange={(e) => setF({ ...f, vat_rate: Number(e.target.value) })}
            />
          </Field>
          <Field label="Note" wide>
            <textarea
              rows={3}
              value={f.note}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </Field>
        </div>
        <div className="invoice-preview">
          <span>
            Subtotal <b>{money.format(subtotal)}</b>
          </span>
          <span>
            Moms <b>{money.format((subtotal * Number(f.vat_rate)) / 100)}</b>
          </span>
          <span>
            Total{" "}
            <strong>
              {money.format(subtotal * (1 + Number(f.vat_rate) / 100))}
            </strong>
          </span>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret grundlag</Button>
        </div>
      </form>
    </div>
  );
}

function Invoices() {
  const [items, setItems] = useState<any[]>([]),
    [status, setStatus] = useState(""),
    [creating, setCreating] = useState(false);
  const load = () =>
    api<any[]>(`/invoices?status=${encodeURIComponent(status)}`).then(setItems);
  useEffect(() => {
    load();
  }, [status]);
  const sum = items.reduce((n, x) => n + Number(x.total), 0);
  async function change(id: number, value: string) {
    await api(`/invoices/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: value }),
    });
    load();
  }
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">ØKONOMI</span>
          <h1>Fakturering</h1>
          <p>Opret, kontrollér og afslut fakturagrundlag fra aktiviteter.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Nyt fakturagrundlag
        </Button>
      </div>
      <div className="catalog-metrics">
        <article>
          <FileText />
          <div>
            <b>{items.length}</b>
            <span>Fakturagrundlag</span>
          </div>
        </article>
        <article>
          <Check />
          <div>
            <b>{items.filter((x) => x.status === "Kontrolleret").length}</b>
            <span>Klar til fakturering</span>
          </div>
        </article>
        <article>
          <BarChart3 />
          <div>
            <b>{money.format(sum)}</b>
            <span>Samlet værdi</span>
          </div>
        </article>
      </div>
      <section className="card activity-card">
        <div className="filters catalog-filter">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Alle statusser</option>
            {[
              "Kladde",
              "Klar til kontrol",
              "Kontrolleret",
              "Faktureret",
              "Krediteret",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Nyt fakturagrundlag
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fakturanr.</th>
                <th>Aktivitet / kunde</th>
                <th>Arbejde</th>
                <th>Reservedele</th>
                <th>Total</th>
                <th>Økonomisystem</th>
                <th>Status</th>
                <th>Næste trin</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="mono">{i.invoice_number}</td>
                  <td>
                    <b>
                      #{i.activity_id} · {i.customer_name || "Ingen kunde"}
                    </b>
                    <small>{i.serial_number || i.task}</small>
                  </td>
                  <td>
                    {i.labor_hours} t. × {money.format(i.labor_rate)}
                  </td>
                  <td>{money.format(i.parts_total)}</td>
                  <td>
                    <b>{money.format(i.total)}</b>
                    <small>inkl. {i.vat_rate}% moms</small>
                  </td>
                  <td>
                    <b>{i.accounting_name || "Ikke valgt"}</b>
                    <small>
                      {i.accounting_provider || i.accounting_status}
                    </small>
                  </td>
                  <td>
                    <Badge
                      tone={
                        i.status === "Faktureret"
                          ? "green"
                          : i.status === "Kontrolleret"
                            ? "blue"
                            : "amber"
                      }
                    >
                      {i.status}
                    </Badge>
                  </td>
                  <td>
                    <select
                      value={i.status}
                      onChange={(e) => change(i.id, e.target.value)}
                    >
                      {[
                        "Kladde",
                        "Klar til kontrol",
                        "Kontrolleret",
                        "Faktureret",
                        "Krediteret",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <Empty
            icon={FileText}
            title="Ingen fakturagrundlag"
            text="Opret et grundlag fra en eksisterende aktivitet."
          />
        )}
      </section>
      {creating && (
        <InvoiceDialog
          close={() => setCreating(false)}
          saved={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </>
  );
}

function InvoiceDialogWorkflow({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const [candidates, setCandidates] = useState<any[]>([]),
    [f, setF] = useState<any>({
      activity_id: "",
      labor_hours: 0,
      labor_rate: 895,
      vat_rate: 25,
      payment_terms: "14 dage netto",
      due_date: "",
      use_quote: true,
      note: "",
    }),
    [error, setError] = useState("");
  useEffect(() => {
    api<any[]>("/invoice-candidates")
      .then(setCandidates)
      .catch((e) => setError(e.message));
  }, []);
  const selected = candidates.find((x) => x.id === Number(f.activity_id)),
    useQuote = !!(f.use_quote && selected?.accepted_quote_id);
  function selectActivity(value: string) {
    const a = candidates.find((x) => x.id === Number(value));
    setF((v: any) => ({
      ...v,
      activity_id: value,
      labor_hours: Number(a?.labor_hours || 0),
      use_quote: !!a?.accepted_quote_id,
    }));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/invoices", {
        method: "POST",
        body: JSON.stringify({
          ...f,
          quote_id: useQuote ? selected.accepted_quote_id : null,
        }),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const subtotal = useQuote
    ? Number(selected?.accepted_quote_total || 0)
    : Number(f.labor_hours) * Number(f.labor_rate) +
      Number(selected?.parts_total || 0);
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">FAKTURERING</span>
            <h2>Opret fakturagrundlag</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Aktivitet" wide>
            <select
              required
              value={f.activity_id}
              onChange={(e) => selectActivity(e.target.value)}
            >
              <option value="">Vælg aktivitet…</option>
              {candidates.map((a) => (
                <option value={a.id} key={a.id}>
                  #{a.id} · {a.customer_name || "Ingen kunde"} · {a.task}
                </option>
              ))}
            </select>
          </Field>
          {selected?.accepted_quote_id && (
            <label className="section-check wide">
              <input
                type="checkbox"
                checked={!!f.use_quote}
                onChange={(e) => setF({ ...f, use_quote: e.target.checked })}
              />
              <span>
                Brug accepteret prisoverslag #{selected.accepted_quote_id} (
                {money.format(selected.accepted_quote_total)}) som fakturalinjer
              </span>
            </label>
          )}
          <Field label="Teknikertimer">
            <input
              type="number"
              min="0"
              step="0.25"
              disabled={useQuote}
              value={f.labor_hours}
              onChange={(e) =>
                setF({ ...f, labor_hours: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Timepris">
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={useQuote}
              value={f.labor_rate}
              onChange={(e) =>
                setF({ ...f, labor_rate: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Udleverede reservedele">
            <input
              disabled
              value={
                useQuote
                  ? "Indgår i prisoverslaget"
                  : money.format(Number(selected?.parts_total || 0))
              }
            />
          </Field>
          <Field label="Momsprocent">
            <input
              type="number"
              min="0"
              value={f.vat_rate}
              onChange={(e) => setF({ ...f, vat_rate: Number(e.target.value) })}
            />
          </Field>
          <Field label="Betalingsbetingelser">
            <input
              value={f.payment_terms}
              onChange={(e) => setF({ ...f, payment_terms: e.target.value })}
            />
          </Field>
          <Field label="Forfaldsdato">
            <input
              type="date"
              value={f.due_date}
              onChange={(e) => setF({ ...f, due_date: e.target.value })}
            />
          </Field>
          <Field label="Intern note" wide>
            <textarea
              rows={3}
              value={f.note}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </Field>
        </div>
        <div className="invoice-preview">
          <span>
            Grundlag <b>{money.format(subtotal)}</b>
          </span>
          <span>
            Moms <b>{money.format((subtotal * Number(f.vat_rate)) / 100)}</b>
          </span>
          <span>
            Total{" "}
            <strong>
              {money.format(subtotal * (1 + Number(f.vat_rate) / 100))}
            </strong>
          </span>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret fakturagrundlag</Button>
        </div>
      </form>
    </div>
  );
}

function InvoicesWorkflow() {
  const [items, setItems] = useState<any[]>([]),
    [status, setStatus] = useState(""),
    [creating, setCreating] = useState(false),
    [selected, setSelected] = useState<any>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [workingId, setWorkingId] = useState<number>(),
    [clock, setClock] = useState(Date.now()),
    [editingLines, setEditingLines] = useState(false),
    [draftLines, setDraftLines] = useState<any[]>([]),
    [draftHeader, setDraftHeader] = useState<any>({});
  const load = () =>
    api<any[]>(`/invoices?status=${encodeURIComponent(status)}`)
      .then((x) => {
        setItems(x);
        if (selected) setSelected(x.find((i) => i.id === selected.id));
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, [status]);
  useEffect(() => {
    const clockTimer = window.setInterval(() => setClock(Date.now()), 1000);
    const refreshTimer = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(refreshTimer);
    };
  }, [status]);
  const sum = items.reduce((n, x) => n + Number(x.total), 0),
    next: Record<string, string[]> = {
      Kladde: ["Klar til kontrol"],
      "Klar til kontrol": ["Kladde", "Kontrolleret"],
      Kontrolleret: ["Kladde"],
    };
  async function change(i: any, value: string) {
    setError("");
    try {
      await api(`/invoices/${i.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: value }),
      });
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function credit(i: any) {
    if (!confirm(`Opret kreditnota til ${i.invoice_number}?`)) return;
    setError("");
    try {
      await api(`/invoices/${i.id}/credit`, {
        method: "POST",
        body: JSON.stringify({ note: `Kreditering af ${i.invoice_number}` }),
      });
      setSelected(undefined);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function economic(i: any, action: "export" | "book") {
    if (action === "book" && !confirm(`Bogfør ${i.invoice_number} endeligt i e-conomic?`)) return;
    setError("");
    setNotice("");
    setWorkingId(i.id);
    try {
      await api(`/invoices/${i.id}/${action === "export" ? "export-economic" : "book-economic"}`, { method: "POST" });
      setNotice(action === "export" ? "Overførslen er planlagt om 60 minutter. Den kan annulleres i nedtællingsperioden." : "Fakturaen er bogført i e-conomic.");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setWorkingId(undefined);
    }
  }
  async function cancelEconomicTransfer(i: any) {
    setError("");
    setNotice("");
    setWorkingId(i.id);
    try {
      await api(`/invoices/${i.id}/cancel-economic-transfer`, { method: "POST" });
      setNotice("Overførslen er annulleret, og fakturagrundlaget er genåbnet til rettelser.");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setWorkingId(undefined);
    }
  }
  function countdown(value: string) {
    const seconds = Math.max(0, Math.ceil((new Date(value).getTime() - clock) / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }
  function beginLineEdit() {
    setDraftLines((selected.lines || []).map((line: any) => ({ ...line })));
    setDraftHeader({
      bill_to_name: selected.bill_to_name || "",
      bill_to_street: selected.bill_to_street || "",
      bill_to_postal_code: selected.bill_to_postal_code || "",
      bill_to_city: selected.bill_to_city || "",
    });
    setEditingLines(true);
  }
  function setDraftLine(index: number, key: string, value: any) {
    setDraftLines((lines) => lines.map((line, i) => i === index ? { ...line, [key]: value } : line));
  }
  async function saveLines() {
    setError("");
    setWorkingId(selected.id);
    try {
      await api(`/invoices/${selected.id}/lines`, { method: "PUT", body: JSON.stringify({ lines: draftLines, ...draftHeader }) });
      setEditingLines(false);
      setNotice("Fakturalinjerne er gemt. Grundlaget skal kontrolleres igen før ny nedtælling.");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setWorkingId(undefined);
    }
  }
  const previewLines = editingLines ? draftLines : (selected?.lines || []),
    previewSubtotal = previewLines.reduce((sum: number, line: any) => sum + Number(line.quantity || 0) * Number(line.unit_price || 0), 0),
    previewTotal = previewLines.reduce((sum: number, line: any) => sum + Number(line.quantity || 0) * Number(line.unit_price || 0) * (1 + Number(line.vat_rate || 0) / 100), 0);
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">ØKONOMI</span>
          <h1>Fakturering</h1>
          <p>
            Fakturalinjer fra arbejde, udleverede reservedele eller accepterede
            prisoverslag. Efter kontrol starter en 60-minutters nedtælling, som
            kan annulleres, så grundlaget kan genåbnes og rettes.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Nyt fakturagrundlag
        </Button>
      </div>
      <div className="catalog-metrics">
        <article>
          <FileText />
          <div>
            <b>{items.length}</b>
            <span>Fakturaer og kreditnotaer</span>
          </div>
        </article>
        <article>
          <Check />
          <div>
            <b>{items.filter((x) => x.status === "Kontrolleret").length}</b>
            <span>Klar til fakturering</span>
          </div>
        </article>
        <article>
          <BarChart3 />
          <div>
            <b>{money.format(sum)}</b>
            <span>Samlet vist værdi</span>
          </div>
        </article>
      </div>
      {error && (
        <div className="error page-error">
          <CircleAlert />
          {error}
        </div>
      )}
      {notice && <div className="success-note"><Check />{notice}</div>}
      <section className="card activity-card">
        <div className="filters catalog-filter">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Alle statusser</option>
            {[
              "Kladde",
              "Klar til kontrol",
              "Kontrolleret",
              "Faktureret",
              "Krediteret",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Nyt fakturagrundlag
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nummer / type</th>
                <th>Aktivitet / kunde</th>
                <th>Forfald</th>
                <th>Total</th>
                <th>Økonomisystem</th>
                <th>Status</th>
                <th>Handlinger</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td>
                    <b className="mono">{i.invoice_number}</b>
                    <small>
                      {i.invoice_type || "Faktura"}
                      {i.parent_invoice_id
                        ? ` · til #${i.parent_invoice_id}`
                        : ""}
                    </small>
                  </td>
                  <td>
                    <b>
                      #{i.activity_id} ·{" "}
                      {i.bill_to_name || i.customer_name || "Ingen kunde"}
                    </b>
                    <small>{i.serial_number || i.task}</small>
                  </td>
                  <td>
                    <b>{i.due_date ? date(i.due_date) : "—"}</b>
                    <small>{i.payment_terms || "—"}</small>
                  </td>
                  <td>
                    <b>{money.format(i.total)}</b>
                    <small>{(i.lines || []).length} fakturalinjer</small>
                  </td>
                  <td>
                    <b>{i.accounting_name || "Ikke valgt"}</b>
                    <small>
                      {i.accounting_status || i.accounting_provider || "Ikke eksporteret"}
                      {i.external_invoice_id ? ` · nr. ${i.external_invoice_id}` : ""}
                      {i.accounting_status === "Planlagt til e-conomic" && i.economic_transfer_scheduled_at
                        ? ` · overføres om ${countdown(i.economic_transfer_scheduled_at)}`
                        : ""}
                    </small>
                    {i.economic_transfer_error && <small className="error-text">{i.economic_transfer_error}</small>}
                  </td>
                  <td>
                    <Badge
                      tone={
                        i.status === "Faktureret"
                          ? "green"
                          : i.status === "Kontrolleret"
                            ? "blue"
                            : i.status === "Krediteret"
                              ? "gray"
                              : "amber"
                      }
                    >
                      {i.status}
                    </Badge>
                  </td>
                  <td className="invoice-actions">
                    <Button kind="ghost" onClick={() => { setSelected(i); setEditingLines(false); }}>
                      Linjer
                    </Button>
                    {i.accounting_status !== "Planlagt til e-conomic" && (next[i.status] || []).map((s) => (
                      <Button
                        key={s}
                        kind="secondary"
                        onClick={() => change(i, s)}
                      >
                        {s}
                      </Button>
                    ))}
                    {i.status === "Kontrolleret" && !i.external_invoice_id && !["Planlagt til e-conomic", "Overfører til e-conomic"].includes(i.accounting_status) && (
                      <Button kind="secondary" disabled={workingId === i.id} onClick={() => economic(i, "export")}>
                        {workingId === i.id ? "Planlægger…" : i.accounting_status === "Overførsel fejlede" ? "Planlæg igen" : "Send til e-conomic om 60 min."}
                      </Button>
                    )}
                    {i.accounting_status === "Planlagt til e-conomic" && (
                      <Button kind="danger" disabled={workingId === i.id} onClick={() => cancelEconomicTransfer(i)}>
                        {workingId === i.id ? "Annullerer…" : "Annuller og genåbn"}
                      </Button>
                    )}
                    {i.status === "Kontrolleret" && i.accounting_status === "Kladde i e-conomic" && (
                      <Button disabled={workingId === i.id} onClick={() => economic(i, "book")}>
                        {workingId === i.id ? "Bogfører…" : "Bogfør i e-conomic"}
                      </Button>
                    )}
                    {i.invoice_type !== "Kreditnota" &&
                      i.status === "Faktureret" && (
                        <Button kind="danger" onClick={() => credit(i)}>
                          Kreditér
                        </Button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <Empty
            icon={FileText}
            title="Ingen fakturagrundlag"
            text="Opret et grundlag fra en eksisterende aktivitet."
          />
        )}
      </section>
      {selected && (
        <div className="modal-backdrop">
          <section className="modal wide-modal invoice-detail">
            <div className="modal-head">
              <div>
                <span className="kicker">
                  {selected.invoice_type || "FAKTURA"}
                </span>
                <h2>{selected.invoice_number}</h2>
              </div>
              <button onClick={() => setSelected(undefined)}>
                <X />
              </button>
            </div>
            <div className="invoice-address">
              <div>
                <span>Faktureres til</span>
                {editingLines ? (
                  <div className="form-grid">
                    <Field label="Navn" wide><input value={draftHeader.bill_to_name || ""} onChange={(e) => setDraftHeader({ ...draftHeader, bill_to_name: e.target.value })} /></Field>
                    <Field label="Adresse" wide><input value={draftHeader.bill_to_street || ""} onChange={(e) => setDraftHeader({ ...draftHeader, bill_to_street: e.target.value })} /></Field>
                    <Field label="Postnr."><input value={draftHeader.bill_to_postal_code || ""} onChange={(e) => setDraftHeader({ ...draftHeader, bill_to_postal_code: e.target.value })} /></Field>
                    <Field label="By"><input value={draftHeader.bill_to_city || ""} onChange={(e) => setDraftHeader({ ...draftHeader, bill_to_city: e.target.value })} /></Field>
                  </div>
                ) : <><b>{selected.bill_to_name || "Ikke angivet"}</b><small>
                  {[
                    selected.bill_to_street,
                    [selected.bill_to_postal_code, selected.bill_to_city]
                      .filter(Boolean)
                      .join(" "),
                  ]
                    .filter(Boolean)
                    .join(", ") || "Adresse mangler"}
                </small></>}
              </div>
              <div>
                <span>Aktivitet</span>
                <b>#{selected.activity_id}</b>
                <small>{selected.payment_terms || "—"}</small>
              </div>
            </div>
            <div className="invoice-lines">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Beskrivelse</th>
                    <th>Antal</th>
                    <th>Enhedspris</th>
                    <th>Moms</th>
                    <th>Beløb</th>
                    {editingLines && <th>Fjern</th>}
                  </tr>
                </thead>
                <tbody>
                  {previewLines.map((l: any, index: number) => (
                    <tr key={l.id || `draft-${index}`}>
                      <td>{editingLines ? (
                        <select value={l.line_type} onChange={(e) => setDraftLine(index, "line_type", e.target.value)}>
                          {["Ydelse", "Reservedel", "Arbejde", "Fragt", "Gebyr", "Andet"].map((type) => <option key={type}>{type}</option>)}
                        </select>
                      ) : l.line_type}</td>
                      <td>{editingLines ? <input value={l.description || ""} onChange={(e) => setDraftLine(index, "description", e.target.value)} /> : l.description}</td>
                      <td>{editingLines ? <input type="number" min="0.01" step="0.01" value={l.quantity} onChange={(e) => setDraftLine(index, "quantity", e.target.value)} /> : Number(l.quantity)}</td>
                      <td>{editingLines ? <input type="number" min="0" step="0.01" value={l.unit_price} onChange={(e) => setDraftLine(index, "unit_price", e.target.value)} /> : money.format(l.unit_price)}</td>
                      <td>{editingLines ? <input type="number" min="0" max="100" step="0.01" value={l.vat_rate} onChange={(e) => setDraftLine(index, "vat_rate", e.target.value)} /> : `${Number(l.vat_rate)}%`}</td>
                      <td>
                        <b>
                          {money.format(
                            Number(l.quantity) * Number(l.unit_price),
                          )}
                        </b>
                      </td>
                      {editingLines && <td><Button kind="ghost" type="button" onClick={() => setDraftLines((lines) => lines.filter((_, i) => i !== index))}><X /></Button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {editingLines && (
                <Button kind="ghost" type="button" onClick={() => setDraftLines((lines) => [...lines, { line_type: "Ydelse", description: "", quantity: 1, unit_price: 0, vat_rate: 25 }])}>
                  <Plus /> Tilføj linje
                </Button>
              )}
            </div>
            <div className="invoice-preview">
              <span>
                Subtotal <b>{money.format(previewSubtotal)}</b>
              </span>
              <span>
                Moms{" "}
                <b>{money.format(previewTotal - previewSubtotal)}</b>
              </span>
              <span>
                Total <strong>{money.format(previewTotal)}</strong>
              </span>
            </div>
            {error && <div className="error"><CircleAlert />{error}</div>}
            <div className="modal-actions">
              {editingLines ? (
                <>
                  <Button kind="ghost" onClick={() => setEditingLines(false)}>Annuller rettelser</Button>
                  <Button disabled={workingId === selected.id || !draftLines.length} onClick={saveLines}>Gem rettelser</Button>
                </>
              ) : (
                <Button kind="ghost" onClick={() => setSelected(undefined)}>Luk</Button>
              )}
              {!editingLines && selected.status === "Kladde" && !selected.economic_transfer_scheduled_at && !selected.external_invoice_id && (
                <Button onClick={beginLineEdit}>Rediger linjer</Button>
              )}
              <Button
                kind="secondary"
                disabled={editingLines}
                onClick={() =>
                  window.open("/api/invoices/" + selected.id + "/pdf", "_blank")
                }
              >
                <Printer />
                PDF
              </Button>
            </div>
          </section>
        </div>
      )}
      {creating && (
        <InvoiceDialogWorkflow
          close={() => setCreating(false)}
          saved={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </>
  );
}

function UserDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({ role: "agent", warehouse_locked: false }),
    [stores, setStores] = useState<any[]>([]),
    [warehouses, setWarehouses] = useState<any[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all([api<any[]>("/stores"), api<any[]>("/warehouses")]).then(
      ([s, w]) => {
        setStores(s);
        setWarehouses(w);
      },
    );
  }, []);
  const available = warehouses.filter(
    (w) => !f.store_id || w.store_id === Number(f.store_id),
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/users", { method: "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">BRUGERADMINISTRATION</span>
            <h2>Opret bruger</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Brugernavn">
            <input
              required
              value={f.username || ""}
              onChange={(e) => setF({ ...f, username: e.target.value })}
            />
          </Field>
          <Field label="Fulde navn">
            <input
              required
              value={f.name || ""}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="E-mail">
            <input
              type="email"
              required
              value={f.email || ""}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Field>
          <Field label="Rolle">
              <select
                value={f.role}
                onChange={(e) => setF({ ...f, role: e.target.value })}
              >
                <option value="agent">Medarbejder</option>
                <option value="auditor">Revisor</option>
                <option value="admin">Administrator</option>
              </select>
          </Field>
          <Field label="Butik">
            <select
              value={f.store_id || ""}
              onChange={(e) =>
                setF({
                  ...f,
                  store_id: Number(e.target.value) || null,
                  default_warehouse_id: null,
                })
              }
            >
              <option value="">Ingen fast butik</option>
              {stores
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Standardlager">
            <select
              required={f.warehouse_locked}
              value={f.default_warehouse_id || ""}
              onChange={(e) =>
                setF({
                  ...f,
                  default_warehouse_id: Number(e.target.value) || null,
                })
              }
            >
              <option value="">Intet standardlager</option>
              {available.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.warehouse_type}
                </option>
              ))}
            </select>
          </Field>
          <label className="section-check wide">
            <input
              type="checkbox"
              checked={!!f.warehouse_locked}
              onChange={(e) =>
                setF({ ...f, warehouse_locked: e.target.checked })
              }
            />
            <span>
              <b>Lås medarbejderen til dette lager og denne butik</b>
              <small>
                Brugeren kan se andre lagre, men ikke sælge, udlevere eller
                regulere fra dem.
              </small>
            </span>
          </label>
          <label className="section-check wide">
            <input
              type="checkbox"
              checked={!!f.store_scoped}
              onChange={(e) => setF({ ...f, store_scoped: e.target.checked })}
            />
            <span>
              <b>Kun egen butiks sager</b>
              <small>
                Medarbejderen ser og arbejder kun med sager fra den valgte
                butik, sager uden butik og sager, vedkommende selv er
                ansvarlig for.
              </small>
            </span>
          </label>
          <Field label="Ansat fra">
            <input
              type="date"
              value={f.employment_start_date || ""}
              onChange={(e) =>
                setF({ ...f, employment_start_date: e.target.value })
              }
            />
          </Field>
          <Field label="Midlertidig adgangskode" wide>
            <input
              type="password"
              required
              minLength={8}
              value={f.password || ""}
              onChange={(e) => setF({ ...f, password: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Opret bruger</Button>
        </div>
      </form>
    </div>
  );
}

function WarehouseAccessDialog({
  person,
  close,
  saved,
}: {
  person: any;
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>({
      store_id: person.store_id || "",
      default_warehouse_id: person.default_warehouse_id || "",
      warehouse_locked: !!person.warehouse_locked,
      store_scoped: !!person.store_scoped,
    }),
    [stores, setStores] = useState<any[]>([]),
    [warehouses, setWarehouses] = useState<any[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all([api<any[]>("/stores"), api<any[]>("/warehouses")]).then(
      ([s, w]) => {
        setStores(s);
        setWarehouses(w);
      },
    );
  }, []);
  const available = warehouses.filter(
    (w) => !f.store_id || w.store_id === Number(f.store_id),
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(`/users/${person.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...f,
          store_id: Number(f.store_id) || null,
          default_warehouse_id: Number(f.default_warehouse_id) || null,
        }),
      });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">BUTIK OG LAGER</span>
            <h2>{person.name}</h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="form-grid">
          <Field label="Fast butik">
            <select
              value={f.store_id || ""}
              onChange={(e) =>
                setF({
                  ...f,
                  store_id: e.target.value,
                  default_warehouse_id: "",
                })
              }
            >
              <option value="">Ingen fast butik</option>
              {stores
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Standardlager">
            <select
              required={f.warehouse_locked}
              value={f.default_warehouse_id || ""}
              onChange={(e) =>
                setF({ ...f, default_warehouse_id: e.target.value })
              }
            >
              <option value="">Intet standardlager</option>
              {available.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.warehouse_type}
                </option>
              ))}
            </select>
          </Field>
          <label className="section-check wide">
            <input
              type="checkbox"
              checked={!!f.warehouse_locked}
              onChange={(e) =>
                setF({ ...f, warehouse_locked: e.target.checked })
              }
            />
            <span>
              <b>Lås til valgt lager</b>
              <small>
                Kan stadig se og anmode om varer fra andre butikker.
              </small>
            </span>
          </label>
          <label className="section-check wide">
            <input
              type="checkbox"
              checked={!!f.store_scoped}
              onChange={(e) => setF({ ...f, store_scoped: e.target.checked })}
            />
            <span>
              <b>Kun egen butiks sager</b>
              <small>
                Ser kun sager fra den valgte butik, sager uden butik og egne
                sager. Gælder ikke administratorer og revisorer.
              </small>
            </span>
          </label>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>Gem</Button>
        </div>
      </form>
    </div>
  );
}

function EmailSettings() {
  const [f, setF] = useState<any>({
      smtp_port: 587,
      encryption: "starttls",
      enabled: false,
    }),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const load = () =>
    api("/email-settings")
      .then(setF)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const x = await api("/email-settings", {
        method: "PUT",
        body: JSON.stringify(f),
      });
      setF(x);
      setNotice("Mailserverens opsætning er gemt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function validate() {
    setError("");
    setNotice("");
    try {
      const x = await api("/email-settings/validate", { method: "POST" });
      setF((v: any) => ({ ...v, ...x }));
      setNotice("SMTP-forbindelsen er godkendt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="card communications-card">
      <div className="card-head">
        <div>
          <h2>Kommunikation</h2>
          <p>
            E-mail er den eneste aktive kundekanal. SMS er reserveret til en
            mulig fremtidig gateway.
          </p>
        </div>
        <Mail />
      </div>
      <div className="communication-grid">
        <form onSubmit={save} className="mail-settings">
          <div className="channel-head">
            <span>
              <Mail />
            </span>
            <div>
              <h3>Mailserver (SMTP)</h3>
              <p>{f.status || "Ikke konfigureret"}</p>
            </div>
            <Badge tone={f.enabled ? "green" : "gray"}>
              {f.enabled ? "Aktiv" : "Deaktiveret"}
            </Badge>
          </div>
          <div className="form-grid">
            <Field label="SMTP-vært">
              <input
                required
                value={f.smtp_host || ""}
                onChange={(e) => set("smtp_host", e.target.value)}
                placeholder="smtp.example.dk"
              />
            </Field>
            <Field label="Port">
              <input
                type="number"
                min="1"
                max="65535"
                required
                value={f.smtp_port || 587}
                onChange={(e) => set("smtp_port", Number(e.target.value))}
              />
            </Field>
            <Field label="Kryptering">
              <select
                value={f.encryption}
                onChange={(e) => set("encryption", e.target.value)}
              >
                <option value="starttls">STARTTLS</option>
                <option value="ssl_tls">SSL/TLS</option>
                <option value="none">Ingen</option>
              </select>
            </Field>
            <Field label="Brugernavn">
              <input
                value={f.username || ""}
                onChange={(e) => set("username", e.target.value)}
              />
            </Field>
            <Field
              label={
                f.has_password ? "Ny adgangskode (valgfri)" : "Adgangskode"
              }
            >
              <input
                type="password"
                value={f.password || ""}
                onChange={(e) => set("password", e.target.value)}
                autoComplete="new-password"
                placeholder={
                  f.has_password
                    ? "Adgangskode er gemt krypteret"
                    : "SMTP-adgangskode"
                }
              />
            </Field>
            <Field label="Afsendernavn">
              <input
                value={f.from_name || ""}
                onChange={(e) => set("from_name", e.target.value)}
                placeholder="FixPhone"
              />
            </Field>
            <Field label="Afsenderadresse">
              <input
                type="email"
                required
                value={f.from_email || ""}
                onChange={(e) => set("from_email", e.target.value)}
              />
            </Field>
            <Field label="Svar til">
              <input
                type="email"
                value={f.reply_to || ""}
                onChange={(e) => set("reply_to", e.target.value)}
              />
            </Field>
            <label className="check-filter">
              <input
                type="checkbox"
                checked={!!f.enabled}
                onChange={(e) => set("enabled", e.target.checked)}
              />
              Aktivér udgående e-mail
            </label>
          </div>
          {error && (
            <div className="error">
              <CircleAlert />
              {error}
            </div>
          )}
          {notice && (
            <div className="success-note">
              <Check />
              {notice}
            </div>
          )}
          <div className="mail-actions">
            <Button
              type="button"
              kind="secondary"
              onClick={validate}
              disabled={!f.enabled}
            >
              Test forbindelse
            </Button>
            <Button>Gem mailserver</Button>
          </div>
        </form>
        <article className="future-channel">
          <div className="channel-head">
            <span>
              <MessageSquare />
            </span>
            <div>
              <h3>SMS-gateway</h3>
              <p>Reserveret til fremtidig integration</p>
            </div>
            <Badge>Fremtidig</Badge>
          </div>
          <p>
            Ingen SMS-funktioner er aktive. Denne plads kan senere kobles til
            eksempelvis en dansk SMS-udbyder uden at ændre e-mailflowet.
          </p>
          <Button kind="secondary" disabled>
            Konfigurér SMS-gateway
          </Button>
        </article>
      </div>
    </section>
  );
}

function CommunicationTemplateSettings(){
  const triggers=[
    ["ONLINE_CREATED","Oprettet online/af partner"],["STORE_RECEIVED","Modtaget eller indskrevet i butik"],["PART_ORDERED","Reservedel bestilt"],["CUSTOMER_CONTACT_REQUIRED","Kunden skal kontakte butikken"],["READY_FOR_PICKUP","Klar til afhentning"],["READY_FOR_PAYMENT","Klar til betaling"],["CLOSED","Sag afsluttet"],
  ];
  const blank={name:"",channel:"E-mail",subject:"",body:"",trigger_events:[] as string[],source_types:["Alle"],active:true};
  const [items,setItems]=useState<any[]>([]),[f,setF]=useState<any>(blank),[editing,setEditing]=useState<number>(),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const load=()=>api<any[]>("/communication-templates").then(setItems).catch(e=>setError(e.message));useEffect(()=>{void load()},[]);
  const toggle=(key:"trigger_events"|"source_types",value:string)=>setF((x:any)=>({...x,[key]:x[key].includes(value)?x[key].filter((v:string)=>v!==value):[...x[key],value]}));
  async function save(e:FormEvent){e.preventDefault();setError("");setNotice("");try{await api(editing?`/communication-templates/${editing}`:"/communication-templates",{method:editing?"PATCH":"POST",body:JSON.stringify(f)});setF(blank);setEditing(undefined);setNotice("Beskedskabelonen er gemt.");load()}catch(e:any){setError(e.message)}}
  function edit(t:any){setEditing(t.id);setF({...t,trigger_events:t.trigger_events||[],source_types:t.source_types||["Alle"]});setNotice("");setError("")}
  return <section className="card communication-template-settings"><div className="card-head"><div><h2>Automatiske beskedskabeloner</h2><p>Vælg tekst, kanal og præcis hvilke hændelser der må udløse beskeden. Hver regel sendes højst én gang pr. sag og hændelse.</p></div><MessageSquare/></div>
    <form onSubmit={save} className="communication-template-form"><div className="form-grid"><Field label="Skabelonnavn"><input required value={f.name} onChange={e=>setF({...f,name:e.target.value})} placeholder="Fx Enhed modtaget"/></Field><Field label="Kanal"><select value={f.channel} onChange={e=>setF({...f,channel:e.target.value})}><option>E-mail</option><option>SMS</option></select></Field>{f.channel==="E-mail"&&<Field label="E-mailemne" wide><input required value={f.subject||""} onChange={e=>setF({...f,subject:e.target.value})} placeholder="Vi har modtaget din {{produkt}} · sag {{sagsnr}}"/></Field>}<Field label="Beskedtekst" wide><textarea required rows={6} value={f.body} onChange={e=>setF({...f,body:e.target.value})} placeholder="Hej {{kunde}} ..."/></Field></div>
      <div className="template-placeholder-help"><b>Felter i teksten</b><code>{"{{kunde}}"}</code><code>{"{{produkt}}"}</code><code>{"{{sagsnr}}"}</code><code>{"{{status}}"}</code><code>{"{{butik}}"}</code><code>{"{{serienummer}}"}</code><code>{"{{tracking}}"}</code></div>
      <div className="template-rule-grid"><fieldset><legend>Send under disse omstændigheder</legend>{triggers.map(([value,label])=><label key={value}><input type="checkbox" checked={f.trigger_events.includes(value)} onChange={()=>toggle("trigger_events",value)}/><span>{label}</span></label>)}</fieldset><fieldset><legend>Gælder for indgang</legend>{[["Alle","Alle sager"],["Online kunde","Online kunde"],["Walk-in","Walk-in / butik"],["Partner","Partner"]].map(([value,label])=><label key={value}><input type="checkbox" checked={f.source_types.includes(value)} onChange={()=>toggle("source_types",value)}/><span>{label}</span></label>)}</fieldset><label className="template-active"><input type="checkbox" checked={!!f.active} onChange={e=>setF({...f,active:e.target.checked})}/><span><b>Aktiv regel</b><small>Deaktivér uden at slette historikken</small></span></label></div>
      {f.channel==="SMS"&&<div className="integration-note"><MessageSquare/><div><b>SMS-skabelonen gemmes, men sendes ikke endnu</b><span>Den bliver først aktiv som kanal på sager, når en SMS-gateway er konfigureret.</span></div></div>}
      {error&&<div className="error"><CircleAlert/>{error}</div>}{notice&&<div className="success-note"><Check/>{notice}</div>}<div className="mail-actions">{editing&&<Button type="button" kind="ghost" onClick={()=>{setEditing(undefined);setF(blank)}}>Annuller redigering</Button>}<Button>{editing?"Gem ændringer":"Opret skabelon"}</Button></div>
    </form>
    <div className="communication-template-list">{items.map(t=><article key={t.id}><span className={t.channel==="SMS"?"sms":""}>{t.channel==="SMS"?<MessageSquare/>:<Mail/>}</span><div><b>{t.name}</b><p>{t.subject||t.body}</p><small>{t.trigger_events.map((x:string)=>triggers.find(([v])=>v===x)?.[1]||x).join(" · ")} · {t.source_types.join(", ")} · {t.sent_count} afsendt</small></div><Badge tone={t.active?"green":"gray"}>{t.active?"Aktiv":"Deaktiveret"}</Badge><div><Button kind="secondary" onClick={()=>edit(t)}>Rediger</Button><Button kind="ghost" onClick={async()=>{await api(`/communication-templates/${t.id}`,{method:"PATCH",body:JSON.stringify({active:!t.active})});load()}}>{t.active?"Deaktivér":"Aktivér"}</Button></div></article>)}</div>
  </section>
}

function FreightSettings() {
  const [f, setF] = useState<any>({
      provider: "Manuel",
      default_carrier: "GLS",
      base_url: "https://api.gls.dk/ws",
      label_price: 0,
      enabled: false,
    }),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const load = () =>
    api<any>("/freight-integration")
      .then(setF)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const x = await api<any>("/freight-integration", {
        method: "PUT",
        body: JSON.stringify(f),
      });
      setF(x);
      setNotice("Fragtopsætningen er gemt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function validate() {
    setError("");
    setNotice("");
    try {
      const x = await api<any>("/freight-integration/validate", {
        method: "POST",
        body: "{}",
      });
      setF((v: any) => ({ ...v, ...x }));
      setNotice(x.status);
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="card integrations-card">
      <div className="card-head">
        <div>
          <h2>Fragt og labels</h2>
          <p>
            GLS direkte opretter automatisk PDF-label og trackingnummer på
            indgående og udgående forsendelser.
          </p>
        </div>
        <Package />
      </div>
      <form onSubmit={save} className="mail-settings">
        <div className="integration-note">
          <ShieldCheck />
          <div>
            <b>Adskilt fra sagsflowet</b>
            <span>
              Sagerne virker fortsat manuelt, hvis en fragtudbyder er nede eller
              endnu ikke tilsluttet.
            </span>
          </div>
        </div>
        <div className="form-grid">
          <Field label="Fragtintegration">
            <select
              value={f.provider}
              onChange={(e) => setF((current: any) => ({
                ...current,
                provider: e.target.value,
                ...(e.target.value === "GLS direkte" ? {
                  base_url: current.base_url || "https://api.gls.dk/ws",
                  default_carrier: "GLS",
                } : {}),
              }))}
            >
              <option>Manuel</option>
              <option>Shipmondo</option>
              <option>GLS direkte</option>
            </select>
          </Field>
          <Field label="Standardfragtmand">
            <input
              value={f.default_carrier || ""}
              onChange={(e) => set("default_carrier", e.target.value)}
            />
          </Field>
          <Field label="Standardservice">
            <input
              value={f.default_service || ""}
              onChange={(e) => set("default_service", e.target.value)}
              placeholder="Fx GLS ShopDelivery"
            />
          </Field>
          <Field label="Pris på selvbetalt label · ekskl. moms">
            <input
              type="number"
              min="0"
              step="0.01"
              value={f.label_price || 0}
              onChange={(e) => set("label_price", Number(e.target.value))}
            />
          </Field>
          <Field label="API-adresse">
            <input
              type="url"
              value={f.base_url || ""}
              onChange={(e) => set("base_url", e.target.value)}
              placeholder="https://api.gls.dk/ws"
            />
          </Field>
          <Field label={f.provider === "GLS direkte" ? "GLS-brugernavn" : "Brugernavn / konto"}>
            <input
              value={f.username || ""}
              onChange={(e) => set("username", e.target.value)}
            />
          </Field>
          {f.provider === "GLS direkte" && (
            <>
              <Field label="GLS-kundenummer">
                <input
                  value={f.gls_customer_id || ""}
                  onChange={(e) => set("gls_customer_id", e.target.value)}
                />
              </Field>
              <Field label="GLS-kontakt-id">
                <input
                  value={f.gls_contact_id || ""}
                  onChange={(e) => set("gls_contact_id", e.target.value)}
                />
              </Field>
            </>
          )}
          <Field
            label={
              f.provider === "GLS direkte"
                ? f.has_credential ? "Ny GLS-adgangskode (valgfri)" : "GLS-adgangskode"
                : f.has_credential ? "Ny API-nøgle (valgfri)" : "API-nøgle / token"
            }
          >
            <input
              type="password"
              value={f.credential || ""}
              onChange={(e) => set("credential", e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <label className="check-filter">
            <input
              type="checkbox"
              checked={!!f.enabled}
              onChange={(e) => set("enabled", e.target.checked)}
            />
            Aktivér automatisk fragtconnector
          </label>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        {notice && (
          <div className="success-note">
            <Check />
            {notice}
          </div>
        )}
        <div className="mail-actions">
          <Button type="button" kind="secondary" onClick={validate}>
            Kontrollér opsætning
          </Button>
          <Button>Gem fragtopsætning</Button>
        </div>
      </form>
    </section>
  );
}

function StripeSettings() {
  const [f, setF] = useState<any>({
      provider: "Stripe",
      mode: "test",
      currency: "dkk",
      enabled: false,
    }),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const set = (key: string, value: any) =>
    setF((current: any) => ({ ...current, [key]: value }));
  const load = () =>
    api<any>("/payment-integration")
      .then(setF)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const result = await api<any>("/payment-integration", {
        method: "PUT",
        body: JSON.stringify(f),
      });
      setF(result);
      setNotice("Stripe-opsætningen er gemt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function validate() {
    setError("");
    setNotice("");
    try {
      const result = await api<any>("/payment-integration/validate", {
        method: "POST",
        body: "{}",
      });
      setF((current: any) => ({ ...current, ...result }));
      setNotice(`Forbindelsen virker${result.account_name ? ` · ${result.account_name}` : ""}.`);
    } catch (e: any) {
      setError(e.message);
    }
  }
  const webhookUrl = `${window.location.origin}/api/public/stripe/webhook`;
  return (
    <section className="card integrations-card stripe-settings">
      <div className="card-head">
        <div>
          <h2>Online betaling med Stripe</h2>
          <p>
            Kunden betaler det accepterede prisoverslag via Stripe Checkout.
            Sagen godkendes først, når betalingen er bekræftet.
          </p>
        </div>
        <CreditCard />
      </div>
      <form onSubmit={save} className="mail-settings">
        <div className="integration-note">
          <ShieldCheck />
          <div>
            <b>Stripe-nøgler opbevares krypteret</b>
            <span>
              Secret key og webhook secret vises aldrig igen og sendes ikke til
              kundens browser.
            </span>
          </div>
        </div>
        <div className="form-grid">
          <Field label="Tilstand">
            <select value={f.mode || "test"} onChange={(e) => set("mode", e.target.value)}>
              <option value="test">Test</option>
              <option value="live">Live</option>
            </select>
          </Field>
          <Field label="Valuta">
            <input value="DKK" disabled />
          </Field>
          <Field label="Publishable key">
            <input
              value={f.publishable_key || ""}
              onChange={(e) => set("publishable_key", e.target.value)}
              placeholder={f.mode === "live" ? "pk_live_…" : "pk_test_…"}
            />
          </Field>
          <Field label={f.has_secret_key ? "Ny Secret key (valgfri)" : "Secret key"}>
            <input
              type="password"
              autoComplete="new-password"
              value={f.secret_key || ""}
              onChange={(e) => set("secret_key", e.target.value)}
              placeholder={f.has_secret_key ? "Allerede gemt" : f.mode === "live" ? "sk_live_…" : "sk_test_…"}
            />
          </Field>
          <Field label="Webhook-adresse" wide>
            <input value={webhookUrl} readOnly onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <Field label={f.has_webhook_secret ? "Ny Webhook secret (valgfri)" : "Webhook secret"} wide>
            <input
              type="password"
              autoComplete="new-password"
              value={f.webhook_secret || ""}
              onChange={(e) => set("webhook_secret", e.target.value)}
              placeholder={f.has_webhook_secret ? "Allerede gemt" : "whsec_…"}
            />
          </Field>
          <label className="check-filter">
            <input type="checkbox" checked={!!f.enabled} onChange={(e) => set("enabled", e.target.checked)} />
            Aktivér Stripe til online prisoverslag
          </label>
        </div>
        <div className="integration-note">
          <ExternalLink />
          <div>
            <b>Webhook skal oprettes i Stripe</b>
            <span>
              Brug adressen ovenfor og vælg hændelserne
              checkout.session.completed og checkout.session.async_payment_succeeded.
            </span>
          </div>
        </div>
        {f.status && <small>Status: {f.status}{f.last_tested_at ? ` · kontrolleret ${date(f.last_tested_at)}` : ""}</small>}
        {error && <div className="error"><CircleAlert />{error}</div>}
        {notice && <div className="success-note"><Check />{notice}</div>}
        <div className="mail-actions">
          <Button type="button" kind="secondary" onClick={validate}>Kontrollér forbindelse</Button>
          <Button>Gem Stripe-opsætning</Button>
        </div>
      </form>
    </section>
  );
}

function AccountingIntegrationDialog({
  integration,
  close,
  saved,
}: {
  integration?: any;
  close: () => void;
  saved: () => void;
}) {
  const [f, setF] = useState<any>(
      integration || {
        provider: "e-conomic",
        display_name: "FixPhone e-conomic",
        base_url: "https://restapi.e-conomic.com",
        vat_zone_number: 1,
        send_by: "none",
      },
    ),
    [error, setError] = useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(
        integration
          ? `/accounting-integrations/${integration.id}`
          : "/accounting-integrations",
        { method: integration ? "PATCH" : "POST", body: JSON.stringify(f) },
      );
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">ØKONOMIINTEGRATION</span>
            <h2>
              {integration ? "Rediger forbindelse" : "Tilføj økonomisystem"}
            </h2>
          </div>
          <button type="button" onClick={close}>
            <X />
          </button>
        </div>
        <div className="integration-note">
          <ShieldCheck />
          <div>
            <b>Sikker forbindelse til e-conomic</b>
            <span>
              Begge adgangsnøgler krypteres og vises aldrig igen. Tomme
              nøglefelter beholder de eksisterende nøgler.
            </span>
          </div>
        </div>
        <div className="form-grid">
          <Field label="Økonomisystem">
            <select
              value={f.provider}
              onChange={(e) => {
                set("provider", e.target.value);
                if (e.target.value === "e-conomic")
                  setF((x: any) => ({
                    ...x,
                    provider: "e-conomic",
                    base_url: "https://restapi.e-conomic.com",
                  }));
              }}
            >
              <option>e-conomic</option>
              <option>Dinero</option>
              <option>Billy</option>
              <option>Navision</option>
              <option>Anden</option>
            </select>
          </Field>
          <Field label="Navn på forbindelsen">
            <input
              required
              value={f.display_name || ""}
              onChange={(e) => set("display_name", e.target.value)}
              placeholder="Fx FixPhone e-conomic"
            />
          </Field>
          {f.provider === "e-conomic" ? (
            <>
          <Field label="API-adresse" wide>
            <input
              type="url"
              value={f.base_url || ""}
              readOnly
              placeholder="https://restapi.e-conomic.com"
            />
          </Field>
          <Field label={integration?.has_app_secret ? "Ny App Secret Token (valgfri)" : "App Secret Token"}>
            <input
              type="password"
              autoComplete="new-password"
              value={f.app_secret_token || ""}
              onChange={(e) => set("app_secret_token", e.target.value)}
              placeholder={integration?.has_app_secret ? "Allerede gemt" : "Indsæt App Secret Token"}
            />
          </Field>
          <Field label={integration?.has_agreement_grant ? "Ny Agreement Grant Token (valgfri)" : "Agreement Grant Token"}>
            <input
              type="password"
              autoComplete="new-password"
              value={f.agreement_grant_token || ""}
              onChange={(e) => set("agreement_grant_token", e.target.value)}
              placeholder={integration?.has_agreement_grant ? "Allerede gemt" : "Indsæt Agreement Grant Token"}
            />
          </Field>
          <Field label="Kundegruppe nr.">
            <input required type="number" min="1" value={f.customer_group_number || ""} onChange={(e) => set("customer_group_number", e.target.value)} />
          </Field>
          <Field label="Betalingsbetingelse nr.">
            <input required type="number" min="1" value={f.payment_terms_number || ""} onChange={(e) => set("payment_terms_number", e.target.value)} />
          </Field>
          <Field label="Fakturalayout nr.">
            <input required type="number" min="1" value={f.layout_number || ""} onChange={(e) => set("layout_number", e.target.value)} />
          </Field>
          <Field label="Momszone nr.">
            <input required type="number" min="1" value={f.vat_zone_number || 1} onChange={(e) => set("vat_zone_number", e.target.value)} />
          </Field>
          <Field label="e-conomic varenr. · ydelser">
            <input required value={f.service_product_number || ""} onChange={(e) => set("service_product_number", e.target.value)} placeholder="Fx SERVICE" />
          </Field>
          <Field label="e-conomic varenr. · reservedele">
            <input required value={f.parts_product_number || ""} onChange={(e) => set("parts_product_number", e.target.value)} placeholder="Fx RESERVEDEL" />
          </Field>
          <Field label="e-conomic varenr. · fragt">
            <input required value={f.freight_product_number || ""} onChange={(e) => set("freight_product_number", e.target.value)} placeholder="Fx FRAGT" />
          </Field>
          <Field label="Efter bogføring">
            <select value={f.send_by || "none"} onChange={(e) => set("send_by", e.target.value)}>
              <option value="none">Bogfør uden at sende</option>
              <option value="Email">Send med e-mail fra e-conomic</option>
              <option value="ean">Send via EAN / NemHandel</option>
            </select>
          </Field>
            </>
          ) : (
            <>
              <Field label="API-adresse" wide><input type="url" value={f.base_url || ""} onChange={(e) => set("base_url", e.target.value)} /></Field>
              <Field label="Firma-/organisations-ID"><input value={f.tenant_id || ""} onChange={(e) => set("tenant_id", e.target.value)} /></Field>
              <Field label="API-nøgle / token"><input type="password" value={f.credential || ""} onChange={(e) => set("credential", e.target.value)} autoComplete="new-password" /></Field>
            </>
          )}
        </div>
        {f.provider === "e-conomic" && (
          <div className="integration-note">
            <ExternalLink />
            <div>
              <b>Varer skal allerede findes i e-conomic</b>
              <span>CSM bruger ét varenummer til ydelser, ét til reservedele og ét til fragt. Forbindelsestesten kontrollerer dem alle.</span>
            </div>
          </div>
        )}
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button type="button" kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button>
            {integration ? "Gem forbindelse" : "Tilføj forbindelse"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function AccountingSettings() {
  const [items, setItems] = useState<any[]>([]),
    [editing, setEditing] = useState<any>(),
    [creating, setCreating] = useState(false),
    [error, setError] = useState("");
  const load = () =>
    api<any[]>("/accounting-integrations")
      .then(setItems)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function activate(id: number) {
    setError("");
    try {
      await api(`/accounting-integrations/${id}/activate`, { method: "POST" });
      await load();
    } catch (e: any) { setError(e.message); }
  }
  async function validate(id: number) {
    setError("");
    try {
      await api(`/accounting-integrations/${id}/validate`, { method: "POST" });
      await load();
    } catch (e: any) { setError(e.message); await load(); }
  }
  return (
    <section className="card integrations-card">
      <div className="card-head">
        <div>
          <h2>Økonomisystemer</h2>
          <p>
            Forbind CSM med e-conomic. Kontrollerede fakturaer venter 60 minutter,
            overføres derefter som kladde og bogføres med et særskilt klik.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Tilføj system
        </Button>
      </div>
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="integration-list">
        {items.map((x) => (
          <article key={x.id} className={x.enabled ? "active" : ""}>
            <span className="integration-logo">
              <BriefcaseBusiness />
            </span>
            <div>
              <div className="integration-title">
                <b>{x.display_name}</b>
                <Badge tone={x.enabled ? "green" : "gray"}>
                  {x.enabled ? "Aktiv" : "Ikke aktiv"}
                </Badge>
              </div>
              <p>
                {x.provider} · {x.tenant_id || "Intet firma-ID"}
              </p>
              <small>
                {x.status} · App Secret: {x.has_app_secret ? "gemt" : "mangler"}
                {x.provider === "e-conomic" && ` · Agreement Grant: ${x.has_agreement_grant ? "gemt" : "mangler"}`}
              </small>
            </div>
            <div className="integration-actions">
              <Button kind="ghost" onClick={() => validate(x.id)}>
                Kontrollér forbindelse
              </Button>
              {!x.enabled && (
                <Button kind="secondary" onClick={() => activate(x.id)}>
                  Gør aktiv
                </Button>
              )}
              <Button kind="ghost" onClick={() => setEditing(x)}>
                Rediger
              </Button>
            </div>
          </article>
        ))}
        {!items.length && (
          <Empty
            icon={BriefcaseBusiness}
            title="e-conomic er ikke tilsluttet"
            text="Tilføj forbindelsen og angiv de to tokens samt numrene på kundegruppe, betalingsbetingelse, layout og varer."
          />
        )}
      </div>
      {(creating || editing) && (
        <AccountingIntegrationDialog
          integration={editing}
          close={() => {
            setCreating(false);
            setEditing(undefined);
          }}
          saved={() => {
            setCreating(false);
            setEditing(undefined);
            load();
          }}
        />
      )}
    </section>
  );
}

function MasterDataSettings() {
  const categories = [
    ["status", "Statusser"],
    ["queue", "Køer"],
    ["service_type", "Servicetyper"],
    ["error_code", "Fejlkoder"],
    ["carrier", "Fragtmænd"],
    ["payment_type", "Afregningstyper"],
  ] as const;
  const [items, setItems] = useState<any[]>([]),
    [category, setCategory] = useState("status"),
    [f, setF] = useState<any>({
      valid_from: new Date().toISOString().slice(0, 10),
    }),
    [error, setError] = useState("");
  const load = () =>
    api<any[]>("/master-data")
      .then(setItems)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function add(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/master-data", {
        method: "POST",
        body: JSON.stringify({
          category,
          name: f.name,
          valid_from: f.valid_from,
        }),
      });
      setF({ valid_from: new Date().toISOString().slice(0, 10) });
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function update(item: any, kind: "edit" | "toggle") {
    setError("");
    try {
      if (kind === "edit") {
        const name = window.prompt("Nyt navn", item.name);
        if (!name || name === item.name) return;
        await api(`/master-data/${item.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name }),
        });
      } else if (item.active) {
        const valid_to = window.prompt(
          "Sidste aktive dato (ÅÅÅÅ-MM-DD)",
          new Date().toISOString().slice(0, 10),
        );
        if (!valid_to) return;
        await api(`/master-data/${item.id}`, {
          method: "PATCH",
          body: JSON.stringify({ active: false, valid_to }),
        });
      } else {
        const valid_from = window.prompt(
          "Ny startdato ved genåbning (ÅÅÅÅ-MM-DD)",
          new Date().toISOString().slice(0, 10),
        );
        if (!valid_from) return;
        await api(`/master-data/${item.id}`, {
          method: "PATCH",
          body: JSON.stringify({ active: true, valid_from }),
        });
      }
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const shown = items.filter((i) => i.category === category),
    label = categories.find((x) => x[0] === category)?.[1] || "Stamdata";
  return (
    <section className="card activity-card master-data-admin">
      <div className="card-head">
        <div>
          <h2>Statusser og køer</h2>
          <p>
            Admin kan oprette, omdøbe og inaktivere valg. Historiske sager
            beholder altid deres oprindelige status, kø og ansvarlige.
          </p>
        </div>
        <Settings />
      </div>
      <div className="master-category-tabs">
        {categories.map(([value, text]) => (
          <button
            className={category === value ? "active" : ""}
            key={value}
            onClick={() => setCategory(value)}
          >
            {text}
          </button>
        ))}
      </div>
      <form className="master-inline" onSubmit={add}>
        <input
          required
          placeholder={`Navn på ny ${label.toLowerCase().replace(/er$/, "")}`}
          value={f.name || ""}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <label className="master-date">
          Aktiv fra
          <input
            required
            type="date"
            value={f.valid_from}
            onChange={(e) => setF({ ...f, valid_from: e.target.value })}
          />
        </label>
        <Button>
          <Plus />
          Opret
        </Button>
      </form>
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Navn</th>
              <th>Intern kode</th>
              <th>Gyldighed</th>
              <th>Status</th>
              <th>Handlinger</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id}>
                <td>
                  <b>{i.name}</b>
                </td>
                <td className="mono">{i.code}</td>
                <td>
                  <b>Fra {date(i.valid_from)}</b>
                  <small>
                    {i.valid_to ? `Til ${date(i.valid_to)}` : "Ingen slutdato"}
                  </small>
                </td>
                <td>
                  <Badge tone={i.active ? "green" : "gray"}>
                    {i.active ? "Aktiv" : "Inaktiv"}
                  </Badge>
                </td>
                <td className="row-actions">
                  <Button kind="secondary" onClick={() => update(i, "edit")}>
                    Omdøb
                  </Button>
                  <Button kind="ghost" onClick={() => update(i, "toggle")}>
                    {i.active ? "Gør inaktiv" : "Genåbn fra ny dato"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && (
        <Empty
          icon={Settings}
          title={`Ingen ${label.toLowerCase()}`}
          text="Opret det første valg ovenfor."
        />
      )}
      <div className="warehouse-lock-note">
        <ShieldCheck />
        <div>
          <b>Intet slettes permanent</b>
          <span>
            Når en kø eller status gøres inaktiv, forsvinder den kun fra nye
            valg. Eksisterende sager, historik og rapporter ændres ikke.
          </span>
        </div>
      </div>
    </section>
  );
}

function RepairTemplateSettings() {
  const [items, setItems] = useState<any[]>([]),
    [catalog,setCatalog]=useState<any[]>([]),
    [f, setF] = useState<any>({ default_hours: 1, hourly_rate: 895,accepted_repair_text:"",rejected_repair_text:"",lines:[{outcome_section:"accepted",line_type:"Ydelse",description:"",quantity:1,unit_price:0},{outcome_section:"rejected",line_type:"Gebyr",description:"Prisoverslag afvist · diagnosegebyr",quantity:1,unit_price:160}] }),
    [error, setError] = useState("");
  const load = () => api<any[]>("/repair-templates").then(setItems);
  useEffect(() => {
    void load();
    api<any[]>("/part-catalog").then(setCatalog);
  }, []);
  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/repair-templates", {
        method: "POST",
        body: JSON.stringify(f),
      });
      setF({ default_hours: 1, hourly_rate: 895,accepted_repair_text:"",rejected_repair_text:"",lines:[{outcome_section:"accepted",line_type:"Ydelse",description:"",quantity:1,unit_price:0},{outcome_section:"rejected",line_type:"Gebyr",description:"Prisoverslag afvist · diagnosegebyr",quantity:1,unit_price:160}] });
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="card integrations-card">
      <div className="card-head">
        <div>
          <h2>Reparationsskabeloner</h2>
          <p>Standardtekst samt varer og ydelser for både accepteret og afvist prisoverslag.</p>
        </div>
        <Wrench />
      </div>
      <form className="template-form" onSubmit={add}>
        <input
          required
          placeholder="Skabelonnavn"
          value={f.name || ""}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <input
          placeholder="Leverandør"
          value={f.vendor || ""}
          onChange={(e) => setF({ ...f, vendor: e.target.value })}
        />
        <input
          type="number"
          min="0"
          step="0.25"
          value={f.default_hours}
          onChange={(e) =>
            setF({ ...f, default_hours: Number(e.target.value) })
          }
        />
        <input
          type="number"
          min="0"
          step="0.01"
          value={f.hourly_rate}
          onChange={(e) => setF({ ...f, hourly_rate: Number(e.target.value) })}
        />
        <textarea
          required
          placeholder="Reparationsbeskrivelse"
          value={f.description || ""}
          onChange={(e) => setF({ ...f, description: e.target.value })}
        />
        <textarea
          placeholder="Reparationstekst ved accepteret prisoverslag"
          value={f.accepted_repair_text || ""}
          onChange={(e) => setF({ ...f, accepted_repair_text: e.target.value })}
        />
        <textarea
          placeholder="Reparationstekst ved afvist prisoverslag"
          value={f.rejected_repair_text || ""}
          onChange={(e) => setF({ ...f, rejected_repair_text: e.target.value })}
        />
        <div className="template-quote-lines">
          {["accepted","rejected"].map(section=><div key={section}><b>{section==="accepted"?"Ved accept":"Ved afvisning"}</b>{f.lines.filter((x:any)=>x.outcome_section===section).map((l:any)=><div className="template-mini-line" key={`${section}-${f.lines.indexOf(l)}`}><select value={l.line_type} onChange={e=>setF({...f,lines:f.lines.map((x:any)=>x===l?{...x,line_type:e.target.value}:x)})}><option>Ydelse</option><option>Reservedel</option><option>Arbejde</option><option>Fragt</option><option>Gebyr</option><option>Andet</option></select><select value={l.part_catalog_id||""} onChange={e=>{const p=catalog.find(x=>x.id===Number(e.target.value));setF({...f,lines:f.lines.map((x:any)=>x===l?{...x,part_catalog_id:p?.id||null,line_type:p?.part_type==="Ydelse"?"Ydelse":"Reservedel",description:p?.description||x.description,unit_price:Number(p?.sales_price||0)}:x)})}}><option value="">Manuel linje…</option>{catalog.filter(x=>x.active).map(p=><option value={p.id} key={p.id}>{p.description}</option>)}</select><input required placeholder="Beskrivelse" value={l.description} onChange={e=>setF({...f,lines:f.lines.map((x:any)=>x===l?{...x,description:e.target.value}:x)})}/><input type="number" min="0.01" step="0.01" value={l.quantity} onChange={e=>setF({...f,lines:f.lines.map((x:any)=>x===l?{...x,quantity:Number(e.target.value)}:x)})}/><input type="number" min="0" step="0.01" value={l.unit_price} onChange={e=>setF({...f,lines:f.lines.map((x:any)=>x===l?{...x,unit_price:Number(e.target.value)}:x)})}/><button type="button" onClick={()=>setF({...f,lines:f.lines.filter((x:any)=>x!==l)})}><X/></button></div>)}<Button type="button" kind="ghost" onClick={()=>setF({...f,lines:[...f.lines,{outcome_section:section,line_type:section==="accepted"?"Ydelse":"Gebyr",description:"",quantity:1,unit_price:0}]})}><Plus/>Tilføj linje</Button></div>)}
        </div>
        <Button>
          <Plus />
          Opret skabelon
        </Button>
      </form>
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="template-list">
        {items.map((t) => (
          <article key={t.id}>
            <div>
              <b>{t.name}</b>
              <small>
                {t.vendor || "Alle leverandører"} · {t.default_hours} t. ×{" "}
                {money.format(t.hourly_rate)}
              </small>
            </div>
            <strong>
              {money.format(
                t.fixed_price ??
                  Number(t.default_hours) * Number(t.hourly_rate),
              )}
            </strong>
            <Button
              kind="ghost"
              onClick={async () => {
                await api(`/repair-templates/${t.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ active: !t.active }),
                });
                load();
              }}
            >
              {t.active ? "Deaktiver" : "Aktivér"}
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}

function PartnerAccountSettings() {
  const [items, setItems] = useState<any[]>([]),
    [f, setF] = useState<any>({}),
    [error, setError] = useState("");
  const load = () =>
    api<any[]>("/partner-accounts")
      .then(setItems)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function add(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/partner-accounts", {
        method: "POST",
        body: JSON.stringify(f),
      });
      setF({});
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="card activity-card">
      <div className="card-head">
        <div>
          <h2>Partnerkonti</h2>
          <p>
            Separate portalbrugere, som kun kan oprette og se status på deres
            egne sager.
          </p>
        </div>
        <a
          className="button secondary"
          href="/partner"
          target="_blank"
          rel="noreferrer"
        >
          Åbn partnerportal
        </a>
      </div>
      <form className="master-inline partner-account-form" onSubmit={add}>
        <input
          required
          placeholder="Partnerkode"
          value={f.code || ""}
          onChange={(e) => setF({ ...f, code: e.target.value })}
        />
        <input
          required
          placeholder="Partnernavn"
          value={f.name || ""}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <input
          required
          type="email"
          placeholder="Login-e-mail"
          value={f.email || ""}
          onChange={(e) => setF({ ...f, email: e.target.value })}
        />
        <input
          placeholder="Kontaktperson"
          value={f.contact_name || ""}
          onChange={(e) => setF({ ...f, contact_name: e.target.value })}
        />
        <input
          required
          minLength={10}
          type="password"
          autoComplete="new-password"
          placeholder="Adgangskode · mindst 10 tegn"
          value={f.password || ""}
          onChange={(e) => setF({ ...f, password: e.target.value })}
        />
        <Button>
          <Plus />
          Opret partner
        </Button>
      </form>
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Partner</th>
              <th>Kode / login</th>
              <th>Kontakt</th>
              <th>Sager</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td>
                  <b>{p.name}</b>
                </td>
                <td>
                  <b className="mono">{p.code}</b>
                  <small>{p.email}</small>
                </td>
                <td>
                  {p.contact_name || "—"}
                  <small>{p.phone || ""}</small>
                </td>
                <td>{p.activity_count}</td>
                <td>
                  <Badge tone={p.active ? "green" : "gray"}>
                    {p.active ? "Aktiv" : "Deaktiveret"}
                  </Badge>
                </td>
                <td>
                  <Button
                    kind="ghost"
                    onClick={async () => {
                      await api(`/partner-accounts/${p.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ active: !p.active }),
                      });
                      load();
                    }}
                  >
                    {p.active ? "Deaktiver" : "Aktivér"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PrinterSettings() {
  const [f, setF] = useState<any>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    api("/printer-settings")
      .then(setF)
      .catch((e: any) => setError(e.message));
  }, []);
  const set = (key: string, value: any) =>
    setF((current: any) => ({ ...current, [key]: value }));
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      setF(
        await api("/printer-settings", {
          method: "PUT",
          body: JSON.stringify(f),
        }),
      );
      setNotice("Dine printerprofiler er gemt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  function test(kind: string) {
    window.open(
      `/api/printer-settings/test/${kind}`,
      "_blank",
      "noopener,noreferrer",
    );
  }
  if (!f)
    return (
      <section className="card printer-settings-card">
        <div className="loading">Henter printeropsætning…</div>
      </section>
    );
  return (
    <section className="card printer-settings-card">
      <div className="card-head">
        <div>
          <h2>Mine printere</h2>
          <p>
            Personlige profiler til labels, boner og almindelige dokumenter.
            Alle medarbejdere kan ændre deres egne printervalg.
          </p>
        </div>
        <Printer />
      </div>
      <div className="printer-info">
        <CircleAlert />
        <div>
          <b>Browserens sikre printdialog</b>
          <span>
            Browserprint virker: CSM åbner den korrekte label-, bon- eller
            papirstørrelse. Vælg den navngivne printer første gang; browseren og
            Windows husker normalt det seneste valg.
          </span>
          <span>
            <b>Mangler for lydløs direkte udskrivning:</b> En lokal printagent
            på butikkens computer, eksempelvis QZ Tray eller PrintNode. En
            almindelig webside må af sikkerhedsgrunde ikke selv vælge og bruge
            en lokal printer uden en printdialog.
          </span>
        </div>
      </div>
      <form onSubmit={save}>
        <div className="printer-profile-grid">
          <fieldset>
            <legend>Labelprinter</legend>
            <Field label="Profilnavn / printer">
              <input
                value={f.label_printer_name || ""}
                onChange={(e) => set("label_printer_name", e.target.value)}
                placeholder="Fx Zebra ZD421 - Service"
              />
            </Field>
            <div className="printer-size-row">
              <Field label="Bredde (mm)">
                <input
                  type="number"
                  min="20"
                  max="110"
                  step="0.1"
                  value={f.label_width_mm}
                  onChange={(e) =>
                    set("label_width_mm", Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Højde (mm)">
                <input
                  type="number"
                  min="15"
                  max="150"
                  step="0.1"
                  value={f.label_height_mm}
                  onChange={(e) =>
                    set("label_height_mm", Number(e.target.value))
                  }
                />
              </Field>
            </div>
            <Field label="Antal labels pr. tryk">
              <input
                type="number"
                min="1"
                max="10"
                value={f.label_copies}
                onChange={(e) => set("label_copies", Number(e.target.value))}
              />
            </Field>
            <Button
              type="button"
              kind="secondary"
              onClick={() => test("label")}
            >
              <Printer />
              Test label
            </Button>
          </fieldset>
          <fieldset>
            <legend>Bonprinter</legend>
            <Field label="Profilnavn / printer">
              <input
                value={f.receipt_printer_name || ""}
                onChange={(e) => set("receipt_printer_name", e.target.value)}
                placeholder="Fx Epson TM-T20III - Kasse 1"
              />
            </Field>
            <Field label="Papirbredde">
              <select
                value={f.receipt_width_mm}
                onChange={(e) =>
                  set("receipt_width_mm", Number(e.target.value))
                }
              >
                <option value={58}>58 mm</option>
                <option value={80}>80 mm</option>
              </select>
            </Field>
            <p className="printer-profile-help">
              Boner formateres uden A4-margener og tilpasses den valgte
              rullebredde.
            </p>
            <Button
              type="button"
              kind="secondary"
              onClick={() => test("receipt")}
            >
              <Printer />
              Test bon
            </Button>
          </fieldset>
          <fieldset>
            <legend>Almindelig printer</legend>
            <Field label="Profilnavn / printer">
              <input
                value={f.document_printer_name || ""}
                onChange={(e) => set("document_printer_name", e.target.value)}
                placeholder="Fx Kontor - HP LaserJet"
              />
            </Field>
            <div className="printer-size-row">
              <Field label="Papir">
                <select
                  value={f.document_paper_size}
                  onChange={(e) => set("document_paper_size", e.target.value)}
                >
                  <option>A4</option>
                  <option>A5</option>
                  <option>Letter</option>
                </select>
              </Field>
              <Field label="Retning">
                <select
                  value={f.document_orientation}
                  onChange={(e) => set("document_orientation", e.target.value)}
                >
                  <option value="portrait">Stående</option>
                  <option value="landscape">Liggende</option>
                </select>
              </Field>
            </div>
            <p className="printer-profile-help">
              Bruges til servicerapporter, fakturaer, følgesedler og øvrige
              PDF-udskrifter.
            </p>
            <Button
              type="button"
              kind="secondary"
              onClick={() => test("document")}
            >
              <Printer />
              Test side
            </Button>
          </fieldset>
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        {notice && (
          <div className="success-note">
            <Check />
            {notice}
          </div>
        )}
        <div className="printer-actions">
          <Button>
            <Check />
            Gem mine printere
          </Button>
        </div>
      </form>
    </section>
  );
}

function PermissionsDialog({
  person,
  close,
}: {
  person: any;
  close: () => void;
}) {
  const [items, setItems] = useState<any[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    api<any[]>(`/users/${person.id}/permissions`)
      .then(setItems)
      .catch((e) => setError(e.message));
  }, []);
  async function save() {
    try {
      await api(`/users/${person.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({
          permissions: items.filter((x) => x.allowed).map((x) => x.permission),
        }),
      });
      close();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <section className="modal">
        <div className="modal-head">
          <div>
            <span className="kicker">RETTIGHEDER</span>
            <h2>{person.name}</h2>
          </div>
          <button onClick={close}>
            <X />
          </button>
        </div>
        <div className="permission-list">
          {items.map((p, i) => (
            <label key={p.permission}>
              <input
                type="checkbox"
                checked={p.allowed}
                onChange={(e) =>
                  setItems(
                    items.map((x, n) =>
                      n === i ? { ...x, allowed: e.target.checked } : x,
                    ),
                  )
                }
              />
              <span>
                <b>{p.permission}</b>
                <small>Giver adgang til dette funktionsområde</small>
              </span>
            </label>
          ))}
        </div>
        {error && (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <Button kind="ghost" onClick={close}>
            Annuller
          </Button>
          <Button onClick={save}>Gem rettigheder</Button>
        </div>
      </section>
    </div>
  );
}

function AIControl({ openActivity }: { openActivity: (id: number) => void }) {
  const [data, setData] = useState<any>({ items: [], summary: {} }),
    [policy, setPolicy] = useState<any>(),
    [status, setStatus] = useState("Åben"),
    [severity, setSeverity] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const load = () =>
    api<any>(
      `/ai/findings?status=${encodeURIComponent(status)}&severity=${encodeURIComponent(severity)}`,
    )
      .then(setData)
      .catch((e) => setError(e.message));
  useEffect(() => {
    api("/ai/policy").then(setPolicy);
    void load();
  }, []);
  useEffect(() => {
    void load();
  }, [status, severity]);
  async function run() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await api<any>("/ai/review", { method: "POST", body: "{}" });
      setMessage(
        `${r.scanned} aktiviteter kontrolleret · ${r.findings} kontrolpunkter fundet`,
      );
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function update(id: number, next: string) {
    try {
      await api(`/ai/findings/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const s = data.summary || {};
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">FORKLARLIG KONTROL</span>
          <h1>Kontrolagent</h1>
          <p>
            Finder sandsynlige fejl i priser, garanti, prisoverslag og fakturering. En
            medarbejder træffer altid afgørelsen.
          </p>
        </div>
        <Button onClick={run} disabled={busy}>
          <Sparkles />
          {busy ? "Kontrollerer…" : "Kør kontrol på alle"}
        </Button>
      </div>
      <div className="catalog-metrics ai-metrics">
        <article>
          <CircleAlert />
          <div>
            <b>{s.open || 0}</b>
            <span>Åbne kontrolpunkter</span>
          </div>
        </article>
        <article className="warning">
          <ShieldCheck />
          <div>
            <b>{s.critical || 0}</b>
            <span>Kritiske fund</span>
          </div>
        </article>
        <article>
          <Clock3 />
          <div>
            <b>{s.handling || 0}</b>
            <span>Under behandling</span>
          </div>
        </article>
      </div>
      {message && (
        <div className="success-note">
          <Check />
          {message}
        </div>
      )}
      {error && (
        <div className="error page-error">
          <CircleAlert />
          {error}
        </div>
      )}
      {policy && (
        <section className="ai-policy-grid">
          <article className="card ai-policy allowed">
            <div className="card-head">
              <div>
                <h2>Agenten må</h2>
                <p>{policy.mode}</p>
              </div>
              <Check />
            </div>
            <ul>
              {policy.may.map((x: string) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </article>
          <article className="card ai-policy denied">
            <div className="card-head">
              <div>
                <h2>Agenten må ikke</h2>
                <p>Tekniske grænser – ikke blot instruktioner</p>
              </div>
              <X />
            </div>
            <ul>
              {policy.mayNot.map((x: string) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </article>
        </section>
      )}
      <section className="card activity-card ai-findings">
        <div className="card-head">
          <div>
            <h2>Kontrolpunkter</h2>
            <p>
              Alle fund viser årsag, datagrundlag og anbefalet manuel handling.
            </p>
          </div>
          <div>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Åben">Åbne</option>
              <option value="Behandles">Behandles</option>
              <option value="Accepteret risiko">Accepteret risiko</option>
              <option value="Løst">Løste</option>
              <option value="">Alle</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              <option value="">Alle niveauer</option>
              <option>Kritisk</option>
              <option>Høj</option>
              <option>Mellem</option>
              <option>Lav</option>
            </select>
          </div>
        </div>
        <div className="ai-finding-list">
          {data.items.map((f: any) => (
            <article
              key={f.id}
              className={`ai-finding severity-${String(f.severity).toLowerCase()}`}
            >
              <div className="finding-mark">
                <CircleAlert />
              </div>
              <div className="finding-body">
                <div className="finding-title">
                  <Badge
                    tone={
                      f.severity === "Kritisk"
                        ? "red"
                        : f.severity === "Høj"
                          ? "amber"
                          : "blue"
                    }
                  >
                    {f.severity}
                  </Badge>
                  <b>{f.title}</b>
                  <span>Aktivitet #{f.activity_id}</span>
                </div>
                <p>{f.explanation}</p>
                <small>
                  <strong>Anbefaling:</strong> {f.recommendation}
                </small>
                <div className="finding-context">
                  {f.customer_name} ·{" "}
                  {[f.vendor, f.product].filter(Boolean).join(" ") ||
                    "Produkt ikke angivet"}{" "}
                  · {f.payment_type}
                </div>
              </div>
              <div className="finding-actions">
                <Button
                  kind="secondary"
                  onClick={() => openActivity(f.activity_id)}
                >
                  Åbn sag
                </Button>
                {f.status !== "Behandles" && (
                  <Button
                    kind="ghost"
                    onClick={() => update(f.id, "Behandles")}
                  >
                    Behandles
                  </Button>
                )}
                {f.status !== "Accepteret risiko" && (
                  <Button
                    kind="ghost"
                    onClick={() => update(f.id, "Accepteret risiko")}
                  >
                    Acceptér risiko
                  </Button>
                )}
                {f.status !== "Løst" && (
                  <Button onClick={() => update(f.id, "Løst")}>
                    Markér løst
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
        {!data.items.length && (
          <Empty
            icon={Sparkles}
            title="Ingen kontrolpunkter i dette udvalg"
            text="Kør kontrollen eller vælg en anden status."
          />
        )}
      </section>
    </>
  );
}

function RepairMatrixSettings() {
  const [data, setData] = useState<any>(), [error, setError] = useState(""), [starting, setStarting] = useState(false);
  const load = () => api<any>("/repair-matrix/status").then(setData).catch((e) => setError(e.message));
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!data?.running) return;
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [data?.running]);
  async function sync() {
    setError(""); setStarting(true);
    try { await api("/repair-matrix/sync", { method: "POST" }); await load(); }
    catch (e: any) { setError(e.message); }
    finally { setStarting(false); }
  }
  return <section className="card matrix-settings-card">
    <div className="card-head"><div><h2>FixPhone reparationsmatrix</h2><p>Modeller, reparationstyper og kundepriser til online indskrivning. Priser fra bookingmodulet behandles som inkl. moms.</p></div><Button onClick={sync} disabled={starting || data?.running}><History />{data?.running ? "Opdaterer…" : "Opdater prismatrix"}</Button></div>
    {error && <div className="error"><CircleAlert />{error}</div>}
    <div className="matrix-settings-summary">
      <article><span>Aktive modeller</span><b>{data?.model_count || 0}</b></article>
      <article><span>Reparationer og priser</span><b>{data?.repair_count || 0}</b></article>
      <article><span>Oprettede skabeloner</span><b>{data?.generated_template_count || 0}</b><small>Oprettes først, når en kunde vælger ydelsen</small></article>
      <article><span>Seneste opdatering</span><b>{data?.latest?.status || "Ikke kørt"}</b><small>{data?.latest?.completed_at ? date(data.latest.completed_at) : "—"}</small></article>
    </div>
    {!!data?.brands?.length && <div className="matrix-brand-list">{data.brands.map((item: any) => <span key={item.brand}><b>{item.brand}</b>{item.model_count} modeller</span>)}</div>}
    <div className="matrix-source-note"><ShieldCheck /><span><b>Struktureret og sporbar import</b><small>Modeller, reparationsnavne og priser hentes fra <a href="https://www.fixphone.dk/model" target="_blank" rel="noreferrer">FixPhones offentlige bookingmatrix</a>. Gamle sager beholder altid deres oprindelige pris.</small></span></div>
  </section>;
}

function SettingsPage({ user }: { user: User }) {
  const [users, setUsers] = useState<any[]>([]),
    [creating, setCreating] = useState(false),
    [permissions, setPermissions] = useState<any>(),
    [warehouseAccess, setWarehouseAccess] = useState<any>(),
    [error, setError] = useState("");
  const canManageUsers = allowed(user, "users.manage"),
    canManageSettings = allowed(user, "settings.manage"),
    canFinanceSettings = allowed(user, "finance.settings");
  const load = () =>
    canManageUsers
      ? api<any[]>("/users")
          .then(setUsers)
          .catch((e) => setError(e.message))
      : Promise.resolve();
  useEffect(() => {
    void load();
  }, []);
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">SYSTEM</span>
          <h1>Indstillinger</h1>
          <p>
            Dine printere samt de systemområder, du har rettighed til at
            administrere.
          </p>
        </div>
        {user.role === "admin" && (
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Opret bruger
          </Button>
        )}
      </div>
      {canManageSettings && <CompanySettings />}
      {canManageSettings && <TroubleshootingSettings />}
      {canManageSettings && <BulletinSettings />}
      <PrinterSettings />
      {canManageUsers &&
        (error ? (
          <div className="error">
            <CircleAlert />
            {error}
          </div>
        ) : (
          <>
            <section className="card activity-card">
              <div className="card-head">
                <div>
                  <h2>Brugere og rettigheder</h2>
                  <p>
                    Medarbejdere kan knyttes til en butik og låses til deres
                    eget standardlager.
                  </p>
                </div>
                <Button onClick={() => setCreating(true)}>
                  <Plus />
                  Opret bruger
                </Button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Bruger</th>
                      <th>Brugernavn</th>
                      <th>Rolle</th>
                      <th>Butik / lager</th>
                      <th>Butik og lageradgang</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <b>{u.name}</b>
                          <small>{u.email}</small>
                        </td>
                        <td className="mono">{u.username || "—"}</td>
                        <td>
                          {u.role === "admin"
                            ? "Administrator"
                            : u.role === "auditor"
                              ? "Revisor"
                              : "Medarbejder"}
                        </td>
                        <td>
                          <b>{u.store_name || "Ingen fast butik"}</b>
                          <small>
                            {u.warehouse_name || "Intet standardlager"}
                          </small>
                        </td>
                        <td>
                          <Badge
                            tone={
                              u.role === "admin" || !u.warehouse_locked
                                ? "blue"
                                : "amber"
                            }
                          >
                            {u.role === "admin"
                              ? "Alle lagre"
                              : u.warehouse_locked
                                ? "Låst til eget"
                                : "Fri adgang"}
                          </Badge>
                          {u.role !== "admin" && u.role !== "auditor" && u.store_scoped && (
                            <small>Kun egen butiks sager</small>
                          )}
                        </td>
                        <td>
                          <Badge tone={u.active ? "green" : "gray"}>
                            {u.active ? "Aktiv" : "Deaktiveret"}
                          </Badge>
                          <small>
                            {u.active
                              ? `Ansat fra ${date(u.employment_start_date)}`
                              : `Stoppet ${date(u.employment_end_date)}`}
                          </small>
                        </td>
                        <td className="row-actions">
                          {u.role !== "admin" && (
                            <>
                              <Button
                                kind="secondary"
                                onClick={() => setWarehouseAccess(u)}
                              >
                                Butik og lager
                              </Button>
                              <Button
                                kind="secondary"
                                onClick={() => setPermissions(u)}
                              >
                                Rettigheder
                              </Button>
                            </>
                          )}
                          {u.id !== user.id && (
                            <Button
                              kind="ghost"
                              onClick={async () => {
                                const field = u.active
                                    ? "employment_end_date"
                                    : "employment_start_date",
                                  value = window.prompt(
                                    u.active
                                      ? "Sidste ansættelsesdato (ÅÅÅÅ-MM-DD)"
                                      : "Ny ansættelsesdato (ÅÅÅÅ-MM-DD)",
                                    new Date().toISOString().slice(0, 10),
                                  );
                                if (!value) return;
                                await api(`/users/${u.id}`, {
                                  method: "PATCH",
                                  body: JSON.stringify({
                                    active: !u.active,
                                    [field]: value,
                                  }),
                                });
                                load();
                              }}
                            >
                              {u.active ? "Deaktiver" : "Genaktiver"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <PartnerAccountSettings />
          </>
        ))}
      {canManageSettings && (
        <>
          <MasterDataSettings />
          <RepairMatrixSettings />
          <RepairTemplateSettings />
          <FreightSettings />
          <EmailSettings />
          <CommunicationTemplateSettings />
        </>
      )}
      {canFinanceSettings && (
        <>
          <StripeSettings />
          <AccountingSettings />
        </>
      )}
      {creating && (
        <UserDialog
          close={() => setCreating(false)}
          saved={() => {
            setCreating(false);
            load();
          }}
        />
      )}
      {permissions && (
        <PermissionsDialog
          person={permissions}
          close={() => setPermissions(undefined)}
        />
      )}{" "}
      {warehouseAccess && (
        <WarehouseAccessDialog
          person={warehouseAccess}
          close={() => setWarehouseAccess(undefined)}
          saved={() => {
            setWarehouseAccess(undefined);
            load();
          }}
        />
      )}
    </>
  );
}

function Reports({ user }: { user: User }) {
  const localIso = (d: Date) => {
      const x = new Date(d);
      x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
      return x.toISOString().slice(0, 10);
    },
    now = new Date(),
    today = localIso(now),
    thirty = new Date(now);
  thirty.setDate(thirty.getDate() - 29);
  const [preset, setPreset] = useState("30"),
    [from, setFrom] = useState(localIso(thirty)),
    [to, setTo] = useState(today);
  function choose(value: string) {
    setPreset(value);
    const n = new Date(),
      end = new Date(n),
      start = new Date(n);
    if (value === "30") start.setDate(start.getDate() - 29);
    if (value === "current") start.setDate(1);
    if (value === "previous") {
      start.setMonth(start.getMonth() - 1, 1);
      end.setDate(0);
    }
    if (value !== "custom") {
      setFrom(localIso(start));
      setTo(localIso(end));
    }
  }
  const reports = [
    {
      t: "Aktivitetsliste",
      p: "Udskriv arbejdskøen med åbne sager oprettet i perioden.",
      i: BriefcaseBusiness,
      url: "activities",
    },
    {
      t: "Serienummerhistorik",
      p: "Tidligere og åbne aktiviteter grupperet pr. produkt.",
      i: History,
      url: "serial-history",
    },
    {
      t: "Reservedelshistorik",
      p: "Bestillinger, leverancer, retur, DOA og WPIB.",
      i: Package,
      url: "parts-history",
    },
    {
      t: "Bekræftelsesrapport",
      p: "Samlet oversigt over oprettede sager og kundekvitteringer.",
      i: FileText,
      url: "confirmations",
    },
    {
      t: "Faktureringsgrundlag",
      p: "Afsluttede aktiviteter og deres fakturastatus.",
      i: BarChart3,
      url: "billing",
    },
    {
      t: "Returdele uden kreditnota",
      p: "Leverandørreturer afsendt i perioden, som endnu mangler kreditnota.",
      i: Package,
      url: "supplier-returns",
    },
    {
      t: "Flow og kapacitet",
      p: "Fordeling på status, kø og gennemsnitlig sagsalder.",
      i: Gauge,
      url: "flow",
    },
  ].filter((x) => x.url !== "billing" || allowed(user, "finance.reports"));
  const valid = !!from && !!to && from <= to;
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">INDSIGT & PRINT</span>
          <h1>Rapporter</h1>
          <p>Driftsrapporter og arbejdsudskrifter fra CSM.</p>
        </div>
      </div>
      <section className="card report-period">
        <div>
          <Clock3 />
          <span>
            <b>Rapportperiode</b>
            <small>
              Alle rapporter nedenfor bruger det valgte datointerval.
            </small>
          </span>
        </div>
        <select value={preset} onChange={(e) => choose(e.target.value)}>
          <option value="30">Seneste 30 dage</option>
          <option value="current">Indeværende måned</option>
          <option value="previous">Sidste måned</option>
          <option value="custom">Valgfrit interval</option>
        </select>
        <label>
          Fra
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPreset("custom");
              setFrom(e.target.value);
            }}
          />
        </label>
        <label>
          Til
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPreset("custom");
              setTo(e.target.value);
            }}
          />
        </label>
        {!valid && (
          <span className="error">Fra-dato skal være før til-dato.</span>
        )}
      </section>
      <div className="report-grid">
        {reports.map((x) => (
          <article className="card report" key={x.t}>
            <span>
              <x.i />
            </span>
            <h3>{x.t}</h3>
            <p>{x.p}</p>
            <small className="report-range">
              {date(from)} – {date(to)}
            </small>
            <a
              className={"button secondary" + (!valid ? " disabled" : "")}
              href={
                valid
                  ? "/api/reports/" +
                    x.url +
                    ".pdf?from=" +
                    encodeURIComponent(from) +
                    "&to=" +
                    encodeURIComponent(to)
                  : undefined
              }
              target="_blank"
              rel="noreferrer"
              aria-disabled={!valid}
            >
              <Printer />
              Åbn rapport
            </a>
          </article>
        ))}
      </div>
    </>
  );
}

function InternalApp() {
  const directActivityMatch = window.location.pathname.match(/^\/sag\/(\d+)\/?$/);
  const directActivityId = directActivityMatch
    ? Number(directActivityMatch[1])
    : undefined;
  const [user, setUser] = useState<User>(),
    [ready, setReady] = useState(false),
    [page, setPage] = useState<Page>("dashboard"),
    [collapsed, setCollapsed] = useState(false),
    [search, setSearch] = useState(""),
    [activityId, setActivityId] = useState<number | undefined>(directActivityId);
  const openActivity = (id: number) => {
    const width = Math.max(640, Math.min(1100, window.screen.availWidth - 80)),
      height = Math.max(560, Math.min(760, window.screen.availHeight - 80)),
      offset = (id % 6) * 22,
      centeredLeft = Math.round((window.screen.availWidth - width) / 2),
      centeredTop = Math.round((window.screen.availHeight - height) / 2),
      left = Math.max(0, Math.min(window.screen.availWidth - width, centeredLeft + offset)),
      top = Math.max(0, Math.min(window.screen.availHeight - height, centeredTop + offset)),
      popup = window.open(
        `/sag/${id}`,
        `csm-sag-${id}-${Date.now()}`,
        `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,status=no,toolbar=no,menubar=no,location=no`,
      );
    if (!popup) window.open(`/sag/${id}`, "_blank", "noopener,noreferrer");
    else popup.focus();
  };
  useEffect(() => {
    api<User>("/me")
      .then(setUser)
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  if (!ready)
    return (
      <div className="splash">
        <Wrench />
        <CompanyName /> CSM
      </div>
    );
  if (!user) return <Login onLogin={setUser} />;
  const canFinance = allowed(user, "finance.view");
  if (directActivityId)
    return (
      <div className="standalone-activity">
        <ActivityDetail
          id={directActivityId}
          canFinance={canFinance}
          onClose={() => {
            window.close();
            if (!window.closed) window.location.assign("/");
          }}
        />
      </div>
    );
  const content =
    page === "dashboard" ? (
      <Dashboard
        openActivity={openActivity}
        newActivity={() => setPage("new")}
        navigate={setPage}
      />
    ) : page === "overview" ? (
      <OperationsOverview openActivity={openActivity} />
    ) : page === "activities" ? (
      <Activities globalSearch={search} openActivity={openActivity} />
    ) : page === "new" ? (
      <NewActivityModern
        onCreated={setActivityId}
        onCancel={() => setPage("activities")}
      />
    ) : page === "history" ? (
      <ServiceHistory openActivity={openActivity} />
    ) : page === "customers" ? (
      <CustomersAdmin />
    ) : page === "parts" ? (
      <PartsCatalog />
    ) : page === "warehouses" ? (
      <WarehousesPage user={user} openActivity={openActivity} />
    ) : page === "pos" ? (
      <PosPage user={user} />
    ) : page === "logistics" ? (
      <LogisticsPage openActivity={openActivity} />
    ) : page === "part-history" ? (
      <PartsHistoryPage openActivity={openActivity} />
    ) : page === "invoices" && canFinance ? (
      <InvoicesWorkflow />
    ) : page === "ai-control" ? (
      <AIControl openActivity={openActivity} />
    ) : page === "settings" ? (
      <SettingsPage user={user} />
    ) : (
      <Reports user={user} />
    );
  return (
    <div className="app">
      <Sidebar
        page={page}
        setPage={setPage}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        user={user}
        onLogout={async () => {
          await api("/logout", { method: "POST" });
          setUser(undefined);
        }}
      />
      <div className="workspace">
        <Topbar
          page={page}
          onSearch={(s) => {
            setSearch(s);
            if (s) setPage("activities");
          }}
          onOpen={openActivity}
          onShowAll={() => setPage("activities")}
          onNew={() => setPage("new")}
        />
        <main className="content">{content}</main>
      </div>
      {activityId && (
        <ActivityDetail
          id={activityId}
          canFinance={canFinance}
          onClose={() => {
            if (directActivityId) {
              window.close();
              if (!window.closed) {
                window.history.replaceState({}, "", "/");
                setActivityId(undefined);
              }
            } else {
              setActivityId(undefined);
            }
          }}
        />
      )}
    </div>
  );
}
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/indskrivning") return <PublicIntakePage />;
  if (path === "/partner") return <PartnerPortalPage />;
  if (path.startsWith("/foto/")) return <PublicPhotoUploadPage token={decodeURIComponent(path.slice(6))} />;
  if (path.startsWith("/prisoverslag/")) return <PublicQuoteResponsePage token={decodeURIComponent(path.slice(14))} />;
  if (path.startsWith("/tilbud/")) return <PublicQuoteResponsePage token={decodeURIComponent(path.slice(8))} />;
  return <InternalApp />;
}
