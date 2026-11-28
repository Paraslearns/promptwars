import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Baby,
  Bookmark,
  ChevronRight,
  CircleHelp,
  CookingPot,
  HeartPulse,
  House,
  Leaf,
  LoaderCircle,
  MapPin,
  Moon,
  Navigation,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Train,
  Users,
  Wind,
  X,
} from "lucide-react";

type Household = "children" | "older adult" | "asthma or heart/lung condition" | "outdoor worker";
type Routine =
  | "school or childcare commute"
  | "commute by road or transit"
  | "outdoor exercise"
  | "cooking on a gas or solid-fuel stove"
  | "limited budget or no air purifier";
type HomeSetup =
  | "no air cleaner; use low-cost steps"
  | "a portable HEPA air cleaner"
  | "a recirculating air conditioner or HVAC filter"
  | "windows that must stay open for ventilation";

interface Place {
  name: string;
  country: string;
  admin1?: string | null;
  latitude: number;
  longitude: number;
}
interface AirData {
  current: { us_aqi?: number | null; pm2_5?: number | null; pm10?: number | null; time?: string | null };
  hourly?: { time?: string[]; us_aqi?: (number | null)[]; pm2_5?: (number | null)[] };
  timezone?: string;
  grid?: { latitude: number; longitude: number };
  source?: string;
}
interface AdviceAction {
  title: string;
  do: string;
  why_fit: string;
  direct_impact: string;
  impact_type: "Personal exposure" | "Shared emissions";
}
interface Plan {
  summary: string;
  actions: AdviceAction[];
  caveat: string;
}
interface SavedPlan extends Plan {
  id: string;
  city: string;
  aqi: number | null;
  pm25: number | null;
  forecastAt: string | null;
  createdAt: string;
  expiresAt: string;
}

interface Preferences {
  household: Household[];
  routines: Routine[];
  home: HomeSetup;
  place: Place;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  preferences: Preferences;
}

const homeOptions: { value: HomeSetup; label: string }[] = [
  { value: "no air cleaner; use low-cost steps", label: "No air cleaner" },
  { value: "a portable HEPA air cleaner", label: "A HEPA air cleaner" },
  { value: "a recirculating air conditioner or HVAC filter", label: "AC or HVAC filter" },
  { value: "windows that must stay open for ventilation", label: "Limited ventilation options" },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(String(body.detail || body.error || `Request failed (${response.status})`));
  }
  return body as T;
}

function airBand(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return { label: "No reading", tone: "unknown", action: "Follow local alerts" };
  if (value <= 50) return { label: "Good", tone: "good", action: "Usual outdoor plans" };
  if (value <= 100) return { label: "Moderate", tone: "moderate", action: "Sensitive people take care" };
  if (value <= 150) return { label: "Sensitive groups: higher risk", tone: "elevated", action: "Reduce prolonged exertion" };
  if (value <= 200) return { label: "Unhealthy", tone: "unhealthy", action: "Move exercise indoors" };
  if (value <= 300) return { label: "Very unhealthy", tone: "hazardous", action: "Avoid outdoor exertion" };
  return { label: "Hazardous", tone: "hazardous", action: "Stay in filtered indoor air" };
}

function fallbackPlan(aqi: number | null, household: Household[], routines: Routine[], home: HomeSetup): Plan {
  const high = aqi !== null && aqi > 100;
  const severe = aqi !== null && aqi > 150;
  const actions: AdviceAction[] = [];
  if (household.length) {
    actions.push({
      title: "Give sensitive family members first choice",
      do: "Choose an easier indoor activity for children, older adults, or anyone with a heart or lung condition. Follow any existing clinician-provided care plan.",
      why_fit: "These groups can be more affected by particle pollution, so planning around them is a practical first step.",
      direct_impact: "Reducing strenuous time in polluted air can lower personal exposure. This is not a substitute for medical advice.",
      impact_type: "Personal exposure",
    });
  }
  actions.push({
    title: severe ? "Bring outdoor activity indoors" : high ? "Choose a gentler outdoor window" : "Plan outdoor time around the outlook",
    do: severe
      ? "Skip outdoor exercise today. Move play or sports indoors where safe, and check the local forecast and alerts again before essential trips."
      : high
        ? "Keep outdoor activity shorter and easier, especially for sensitive people. Recheck the hourly outlook before a longer trip."
        : "Check the hourly forecast before school, exercise, or a longer commute; keep an indoor option ready if the air worsens.",
    why_fit: "The regional model is a forecast, not a street-level monitor, and can change through the day.",
    direct_impact: "Choosing a lower-pollution time or less strenuous activity may reduce personal exposure during that activity; it does not change city AQI.",
    impact_type: "Personal exposure",
  });
  actions.push({
    title: "Protect one room at home",
    do: home === "a portable HEPA air cleaner"
      ? "Run the correctly sized HEPA cleaner in the room where your household spends the most time. Close outdoor-facing windows while particle pollution is high."
      : "If practical and safe, close outdoor-facing windows while particle pollution is high. A suitable HEPA cleaner can help, but is optional.",
    why_fit: "A single room can be a useful refuge without needing to change the whole home.",
    direct_impact: "Reducing particles that enter and are produced indoors may improve the air your household breathes in that space.",
    impact_type: "Personal exposure",
  });
  actions.push({
    title: routines.includes("cooking on a gas or solid-fuel stove") ? "Clear cooking smoke at the source" : "Skip the idling, if a car trip is part of today",
    do: routines.includes("cooking on a gas or solid-fuel stove")
      ? "Use an exhaust hood vented outdoors if available. Avoid incense and candles near cooking. Ventilate only when outdoor air is better and it is safe."
      : routines.includes("commute by road or transit") || routines.includes("school or childcare commute")
        ? "Avoid idling at pickup and consider transit, a shared ride, or a lower-traffic route when the air and trip make that practical."
        : "Combine errands or switch off an idling engine during a wait when safe to do so.",
    why_fit: routines.length ? "This matches one of the routines you selected." : "A simple household or travel choice can avoid some unnecessary emissions.",
    direct_impact: "Source control reduces some indoor pollution; avoiding vehicle emissions helps nearby air, though one household will not shift the citywide AQI.",
    impact_type: routines.includes("cooking on a gas or solid-fuel stove") ? "Personal exposure" : "Shared emissions",
  });
  if (routines.includes("limited budget or no air purifier")) {
    actions.push({
      title: "Use a no-purchase step",
      do: "Avoid smoking, incense, and candles indoors. Do not block required vents or close windows if that creates dangerous heat or indoor fumes.",
      why_fit: "This works without buying a purifier or filter.",
      direct_impact: "It can reduce some pollution produced inside your home, but it cannot filter particles that have already entered.",
      impact_type: "Personal exposure",
    });
  }
  const summary = aqi == null
    ? "No current regional reading is available, so this is a general practical plan."
    : high
      ? `The regional model is ${airBand(aqi).label.toLowerCase()} right now. Here are practical steps for your household.`
      : "The regional reading is lower right now, but air quality varies by street and can change. Here are practical steps for your household.";
  return {
    summary,
    actions: actions.slice(0, 5),
    caveat: "General information, not medical advice. Follow official local alerts, building ventilation safety, and any care plan from your clinician.",
  };
}

function formatClock(value: string | null | undefined, timeZone?: string) {
  if (!value) return "Time unavailable";
  try {
    return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: timeZone || undefined }).format(new Date(value));
  } catch {
    return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
}

function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try { return window.localStorage.getItem("promptwars-theme") === "dark" ? "dark" : "light"; }
    catch { return "light"; }
  });
  const [place, setPlace] = useState<Place>({ name: "Delhi", country: "India", latitude: 28.6139, longitude: 77.209 });
  const [cityInput, setCityInput] = useState("Delhi");
  const [air, setAir] = useState<AirData | null>(null);
  const [airLoading, setAirLoading] = useState(true);
  const [airError, setAirError] = useState("");
  const [airCheckedAt, setAirCheckedAt] = useState<number | null>(null);
  const airRequestId = useRef(0);
  const [household, setHousehold] = useState<Household[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [home, setHome] = useState<HomeSetup>(homeOptions[0].value);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planSource, setPlanSource] = useState<"genai" | "local">("local");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Ready when you are");
  const [dbAvailable, setDbAvailable] = useState<boolean | null>(null);
  const [aiProvider, setAiProvider] = useState<string | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [modal, setModal] = useState<"about" | "sources" | "saved" | "view" | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<SavedPlan | null>(null);
  const [savedLoading, setSavedLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [profileReady, setProfileReady] = useState(false);
  const [dateLabel] = useState(() => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date()));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { window.localStorage.setItem("promptwars-theme", theme); } catch { /* Theme still works for this session. */ }
  }, [theme]);

  const aqi = air?.current?.us_aqi ?? null;
  const pm25 = air?.current?.pm2_5 ?? null;
  const band = useMemo(() => airBand(aqi), [aqi]);
  const locationLabel = `${place.name}${place.admin1 ? `, ${place.admin1}` : ""}${place.country ? `, ${place.country}` : ""}`;

  async function refreshAir(nextPlace: Place, showLoading = false) {
    const requestId = ++airRequestId.current;
    if (showLoading) setAirLoading(true);
    setAirError("");
    try {
      const response = await api<AirData>(`/air?latitude=${encodeURIComponent(nextPlace.latitude)}&longitude=${encodeURIComponent(nextPlace.longitude)}`);
      if (requestId !== airRequestId.current) return;
      setAir(response);
      setAirCheckedAt(Date.now());
    } catch (error) {
      if (requestId !== airRequestId.current) return;
      setAirError(error instanceof Error ? error.message : "The local forecast is unavailable.");
    } finally {
      if (requestId === airRequestId.current) setAirLoading(false);
    }
  }

  async function loadAir(nextPlace: Place) {
    setPlace(nextPlace);
    setCityInput(nextPlace.name);
    setAir(null);
    setAirCheckedAt(null);
    await refreshAir(nextPlace, true);
  }

  useEffect(() => {
    let active = true;
    void api<{ user: UserProfile | null }>("/auth/me").then(async ({ user: currentUser }) => {
      if (!active) return;
      setUser(currentUser);
      if (currentUser) {
        const prefs = currentUser.preferences;
        setHousehold(prefs.household);
        setRoutines(prefs.routines);
        setHome(prefs.home);
        setProfileReady(true);
        await loadAir(prefs.place);
      }
    }).catch(() => { if (active) setUser(null); }).finally(() => { if (active) setAuthLoading(false); });
    void api<{ database: boolean; aiConfigured: boolean; aiProvider: string | null }>("/health").then((health) => {
      setDbAvailable(health.database);
      setAiConfigured(health.aiConfigured);
      setAiProvider(health.aiProvider);
    }).catch(() => { setDbAvailable(false); setAiConfigured(false); setAiProvider(null); });
    const timer = window.setInterval(() => {
      void api<{ database: boolean; aiConfigured: boolean; aiProvider: string | null }>("/health").then((health) => {
        setDbAvailable(health.database);
        setAiConfigured(health.aiConfigured);
        setAiProvider(health.aiProvider);
      }).catch(() => { setDbAvailable(false); setAiConfigured(false); setAiProvider(null); });
    }, 12000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => { void refreshAir(place); }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [user, place.latitude, place.longitude]);

  useEffect(() => {
    if (!user || !profileReady) return;
    const timer = window.setTimeout(() => {
      void api("/profile/preferences", {
        method: "PATCH",
        body: JSON.stringify({ context: { household, routines, home }, place }),
      }).catch(() => setToast("Could not update your saved preferences. Check your connection and try again."));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [user, profileReady, household, routines, home, place]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!modal) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setModal(null);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [modal]);

  function toggleHousehold(value: Household) {
    setHousehold((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }
  function toggleRoutine(value: Routine) {
    setRoutines((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }

  async function searchPlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = cityInput.trim();
    if (search.length < 2) {
      setToast("Enter a city or place name.");
      return;
    }
    setAirLoading(true);
    try {
      const data = await api<{ results: Place[] }>(`/geocode?q=${encodeURIComponent(search)}`);
      if (!data.results.length) throw new Error("No matching place found. Try a nearby city or another spelling.");
      const exact = data.results.find((result) => result.name.toLowerCase() === search.toLowerCase());
      await loadAir(exact || data.results[0]);
    } catch (error) {
      setAirLoading(false);
      setToast(error instanceof Error ? error.message : "Location search failed.");
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setToast("Your browser does not offer location access. Search by city instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => void loadAir({ name: "Your area", country: "", latitude: position.coords.latitude, longitude: position.coords.longitude }),
      (error) => setToast(error.code === 1 ? "Location permission was not granted. Search by city instead." : "Could not read your location. Search by city instead."),
      { timeout: 10000, maximumAge: 600000 },
    );
  }

  async function makePlan(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const fallback = fallbackPlan(aqi, household, routines, home);
    setBusy(true);
    setStatus("Pairing your local outlook with your routine…");
    setPlan(fallback);
    setPlanSource("local");
    try {
      const generated = await api<Plan>("/assistant", {
        method: "POST",
        body: JSON.stringify({ place, air, context: { household, routines, home } }),
      });
      setPlan(generated);
      setPlanSource("genai");
      setStatus(`Personalized with ${aiProvider || "GenAI"} · selected context used for this plan`);
    } catch (error) {
      setPlan(fallback);
      setPlanSource("local");
      const detail = error instanceof Error ? error.message : "GenAI could not connect.";
      setStatus(`Local safety plan · ${detail}`);
      setToast(`${detail} Your local plan is ready.`);
    } finally {
      setBusy(false);
    }
  }

  async function savePlan() {
    if (!plan) return;
    try {
      await api("/plans", {
        method: "POST",
        body: JSON.stringify({
          city: locationLabel,
          aqi,
          pm25,
          forecast_at: air?.current?.time || null,
          ...plan,
        }),
      });
      setToast("Plan saved in MongoDB for 30 days.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "This plan could not be saved.");
    }
  }

  async function openSavedPlans() {
    setModal("saved");
    setSavedLoading(true);
    try {
      const result = await api<{ plans: SavedPlan[] }>("/plans");
      setSavedPlans(result.plans);
    } catch (error) {
      setSavedPlans([]);
      setToast(error instanceof Error ? error.message : "Saved plans could not be loaded.");
    } finally {
      setSavedLoading(false);
    }
  }

  async function deleteSavedPlan(id: string) {
    try {
      await api(`/plans/${encodeURIComponent(id)}`, { method: "DELETE" });
      setSavedPlans((current) => current.filter((planItem) => planItem.id !== id));
      setSelectedPlan(null);
      setModal("saved");
      setToast("Saved plan deleted.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "This plan could not be deleted.");
    }
  }

  function viewSavedPlan(planItem: SavedPlan) {
    setSelectedPlan(planItem);
    setModal("view");
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    try {
      const result = await api<{ user: UserProfile }>(`/auth/${authMode === "register" ? "register" : "login"}`, {
        method: "POST", body: JSON.stringify(body),
      });
      setUser(result.user);
      setHousehold(result.user.preferences.household);
      setRoutines(result.user.preferences.routines);
      setHome(result.user.preferences.home);
      setProfileReady(true);
      await loadAir(result.user.preferences.place);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "We could not sign you in. Please try again.");
    } finally { setAuthBusy(false); }
  }

  async function logout() {
    try { await api("/auth/logout", { method: "POST" }); }
    finally {
      setUser(null);
      setProfileReady(false);
      setHousehold([]);
      setRoutines([]);
      setHome(homeOptions[0].value);
      setPlan(null);
      setSavedPlans([]);
    }
  }

  if (authLoading) return <main className="auth-screen"><div className="auth-panel auth-loading"><span className="brand-icon"><Sparkles size={18} /></span><p>Preparing your air plan…</p></div></main>;
  if (!user) return <AuthPage mode={authMode} theme={theme} onThemeToggle={() => setTheme((current) => current === "light" ? "dark" : "light")} onModeChange={(mode) => { setAuthMode(mode); setAuthError(""); }} onSubmit={submitAuth} busy={authBusy} error={authError} />;

  return (
    <div className="page-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <aside className="sidebar" aria-label="Main navigation">
        <a className="sidebar-brand" href="#main"><span className="brand-icon"><Sparkles size={16} /></span> clearday</a>
        <p className="side-label">YOUR AIR, YOUR DAY</p>
        <nav className="side-nav">
          <a className="side-link active" href="#main"><Activity size={17} /> Today’s plan</a>
          <a className="side-link" href="#guide"><House size={17} /> Cleaner indoors</a>
          <a className="side-link" href="#actions"><Leaf size={17} /> Small changes</a>
          <button className="side-link" type="button" onClick={() => void openSavedPlans()}><Bookmark size={17} /> Saved plans</button>
        </nav>
        <div className="side-grow" />
        <div className="side-note"><Sparkles size={17} className="text-amber-700" /><strong className="mt-2 block text-sm">One day at a time.</strong><p>Small choices can protect the people you love and support cleaner streets.</p></div>
        <div className="side-footer"><span className={`side-footer-dot ${dbAvailable === true ? "" : "!bg-amber-600"}`} /><span>{dbAvailable === null ? "Checking MongoDB connection…" : dbAvailable ? "MongoDB ready · saved plans enabled" : "MongoDB offline · saved plans unavailable"}</span><span className={`side-footer-dot ${aiConfigured ? "" : "!bg-amber-600"}`} /><span>{aiConfigured ? `${aiProvider || "GenAI"} configured` : "GenAI not configured"}</span></div>
      </aside>

      <main id="main" className="main-area">
        <header className="topbar"><div className="breadcrumb">YOUR SPACE <span className="px-2 text-stone-300">/</span> <b>WINTER AIR PLAN</b></div><div className="topbar-right"><span>{dateLabel}</span><ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === "light" ? "dark" : "light")} /><span className="welcome-user">Hi, {user.name.split(" ")[0]}</span><button className="text-button" type="button" onClick={() => void logout()}>Sign out</button><button className="round-button" type="button" aria-label="About ClearDay" onClick={() => setModal("about")}><CircleHelp size={14} /></button></div></header>
        <section className="hero">
          <div><div className="eyebrow flex items-center gap-2 text-sm font-bold tracking-[1.3px] text-[#738d75]"><Sparkles size={14} className="text-amber-700" /> A LITTLE MORE CLARITY FOR HAZY DAYS</div><h1>Make room for<br /><em>an easier breath.</em></h1><p>A calmer plan for your family, your neighborhood, and the air you share.</p></div>
          <div className="hero-art" aria-hidden="true"><div className="hero-orb" /><div className="hero-sun" /><div className="hero-hill back" /><div className="hero-hill front" /><div className="hero-city"><span /><span /><span /><span /></div><div className="air-line one" /><div className="air-line two" /><div className="air-line three" /><Wind className="absolute bottom-4 right-2 rotate-[-35deg] text-[#728f76]" size={28} /></div>
        </section>

        <section className="location-panel" aria-label="Location and air quality">
          <div className="location-info"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#edf4ed] text-[#357355]"><MapPin size={17} /></span><div><span className="micro-label">CURRENT AQI FOR {place.name.toUpperCase()}</span><div className="location-name">{locationLabel}</div></div></div>
          <form className="location-form" onSubmit={(event) => void searchPlace(event)}><label className="sr-only" htmlFor="city">City or place</label><input id="city" value={cityInput} onChange={(event) => setCityInput(event.target.value)} placeholder="Enter a city" maxLength={80} autoComplete="address-level2" /><button type="submit" aria-label="Search city"><Search size={14} /><span className="ml-1">Update</span></button></form>
          <button className="location-action" type="button" onClick={useMyLocation}><Navigation size={14} /> Use my location</button>
          <div className={`air-reading ${band.tone}`} aria-live="polite" aria-busy={airLoading}>
            {airLoading ? <LoaderCircle size={13} className="animate-spin" /> : <span className="reading-dot" />}
            <span>{airLoading ? "Checking outlook…" : airError ? "Forecast unavailable" : `US AQI ${aqi == null ? "—" : Math.round(aqi)} · ${band.label}`}</span>
            {pm25 !== null && !airLoading && <span className="ml-1 border-l border-current/20 pl-2">PM2.5 {pm25.toFixed(1)} µg/m³</span>}
          </div>
          <button className="location-action" type="button" onClick={() => void refreshAir(place, true)} disabled={airLoading} aria-label="Refresh local air quality now"><RefreshCw size={14} className={airLoading ? "animate-spin" : ""} /> Refresh</button>
        </section>
        <p className="data-disclaimer">{airError || (air?.current?.time
          ? `Checked ${airCheckedAt ? new Date(airCheckedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "just now"} · ${place.name} current model reading for ${formatClock(air.current.time, air.timezone)} local time${air.grid ? ` · Nearest grid ${air.grid.latitude.toFixed(2)}, ${air.grid.longitude.toFixed(2)}` : ""} · Open-Meteo / CAMS. Rechecked every 15 minutes; model data is not a roadside sensor.`
          : `Loading the latest regional air-quality estimate for ${place.name}. This is modelled data, not a roadside monitor.`)}</p>

        <section className="workspace-grid">
          <div className="stack">
            <section className="card card-pad" aria-labelledby="context-heading">
              <div className="card-heading"><div><span className="overline">THE PEOPLE &amp; PLACES YOU CARE ABOUT</span><h2 id="context-heading">Shape today’s advice</h2></div><Users size={19} className="text-[#7c9876]" /></div>
              <form onSubmit={(event) => void makePlan(event)}>
                <fieldset className="context-block"><legend>Who are we planning for?</legend><div className="choice-grid">
                  <label className="choice"><input type="checkbox" checked={household.includes("children")} onChange={() => toggleHousehold("children")} /><span className="choice-icon"><Baby size={14} /></span> Children</label>
                  <label className="choice"><input type="checkbox" checked={household.includes("older adult")} onChange={() => toggleHousehold("older adult")} /><span className="choice-icon"><Users size={14} /></span> Older adult</label>
                  <label className="choice"><input type="checkbox" checked={household.includes("asthma or heart/lung condition")} onChange={() => toggleHousehold("asthma or heart/lung condition")} /><span className="choice-icon"><HeartPulse size={14} /></span> Heart or lung condition</label>
                  <label className="choice"><input type="checkbox" checked={household.includes("outdoor worker")} onChange={() => toggleHousehold("outdoor worker")} /><span className="choice-icon"><Activity size={14} /></span> Outdoor worker</label>
                </div></fieldset>
                <fieldset className="context-block"><legend>What’s part of your usual day?</legend><div className="chip-row">
                  {([
                    ["school or childcare commute", "School run", Baby],
                    ["commute by road or transit", "Daily commute", Train],
                    ["outdoor exercise", "Outdoor activity", Activity],
                    ["cooking on a gas or solid-fuel stove", "Home cooking", CookingPot],
                    ["limited budget or no air purifier", "Limited budget", ShieldCheck],
                  ] as const).map(([value, label, Icon]) => <label className="toggle-chip" key={value}><input type="checkbox" checked={routines.includes(value)} onChange={() => toggleRoutine(value)} /><span className="flex items-center gap-1.5"><Icon size={12} />{label}</span></label>)}
                </div></fieldset>
                <div className="context-bottom"><label className="field-label" htmlFor="home-setup">At home, we have</label><select id="home-setup" className="home-select" value={home} onChange={(event) => setHome(event.target.value as HomeSetup)}>{homeOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select><button className="primary-button" type="submit" disabled={busy}><span>{busy ? "Making your plan…" : "Make my day plan"}</span>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowUpRight className="button-arrow" size={16} />}</button></div>
              </form>
            </section>

            <section className="card card-pad" aria-labelledby="plan-heading" aria-live="polite" aria-busy={busy}>
              <div className="card-heading"><div><span className="overline">A PLAN FOR TODAY</span><h2 id="plan-heading">Your thoughtful next steps</h2></div><Sparkles size={19} className="text-[#c78657]" /></div>
              {!plan ? <div><div className="welcome-state"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#e9f1e7] text-[#357355]"><ArrowRight size={15} /></span><div><strong>Your day, made a little easier.</strong><p>Choose the people and routines that matter. I’ll pair that context with your local air outlook.</p></div></div><button className="soft-button" type="button" onClick={() => void makePlan()}>Create a plan for {place.name} <ChevronRight size={13} className="inline" /></button></div> : <PlanContent plan={plan} source={planSource} onSave={() => void savePlan()} />}
              <div className="ai-status"><span className="status-dot" /><span>{status}</span></div>
            </section>
          </div>

          <div className="stack right-stack">
            <section id="guide" className="card card-pad"><div className="card-heading"><div><span className="overline">A CLEANER CORNER OF HOME</span><h2>Start indoors</h2></div><House size={19} className="text-[#7c9876]" /></div><div className="guide-list">
              <GuideItem number="01" title="Make one room your clean-air space">Close windows when outdoor particles are high. A correctly sized HEPA cleaner can lower particles in that room; keep its filter maintained.</GuideItem>
              <GuideItem number="02" title="Keep indoor smoke out">Avoid incense, candles, and smoking indoors. When cooking, use an exhaust hood vented outdoors if available.</GuideItem>
              <GuideItem number="03" title="Ventilate when outside air improves">Check the hourly outlook before airing rooms. Balance ventilation with heat, safety, and any cooking or heating fumes at home.</GuideItem>
            </div><div className="guide-foot"><Sparkles size={12} className="text-amber-700" /> Choose steps that fit your home and budget.</div></section>
            <section id="actions" className="impact-card"><div className="grid h-7 w-7 place-items-center rounded-lg bg-[#e2eddf] text-[#5f8662]"><Leaf size={15} /></div><div><span className="overline">YOUR CHOICES HAVE TWO PATHS</span><h2>Protect today. Shift tomorrow.</h2><p>Cleaner indoor air can reduce what your household breathes. Walking, transit, and less idling can reduce vehicle emissions per trip. One household’s actions do not change the neighborhood AQI alone.</p><div className="impact-key"><span><i className="key-dot" /> Personal exposure</span><span><i className="key-dot community" /> Shared emissions</span></div></div></section>
            <section className="source-card"><ShieldCheck size={15} className="shrink-0 text-[#789077]" /><p><strong>Location is used only for the forecast.</strong><br />Open-Meteo receives your place or coordinates. ClearDay does not save your location.</p></section>
          </div>
        </section>
        <footer className="page-footer"><span>Care for your air. Care for each other.</span><button className="text-button" type="button" onClick={() => setModal("sources")}>Sources &amp; how this works</button></footer>
      </main>

      {toast && <div className="toast show" role="status" aria-live="polite">{toast}</div>}
      {modal && <Modal title={modalTitle(modal, selectedPlan)} onClose={() => setModal(null)}>
        {modal === "about" && <AboutContent />}
        {modal === "sources" && <SourcesContent />}
        {modal === "saved" && <SavedContent plans={savedPlans} loading={savedLoading} onView={viewSavedPlan} onDelete={(id) => void deleteSavedPlan(id)} />}
        {modal === "view" && selectedPlan && <SavedPlanContent plan={selectedPlan} onDelete={() => void deleteSavedPlan(selectedPlan.id)} />}
      </Modal>}
    </div>
  );
}

function AuthPage({ mode, theme, onThemeToggle, onModeChange, onSubmit, busy, error }: {
  mode: "login" | "register";
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onModeChange: (mode: "login" | "register") => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  error: string;
}) {
  const registering = mode === "register";
  return <main className="auth-screen">
    <header className="auth-topbar"><a className="sidebar-brand" href="/" aria-label="ClearDay home"><span className="brand-icon"><Sparkles size={18} /></span> clearday</a><span>YOUR AIR, YOUR DAY</span><ThemeToggle theme={theme} onToggle={onThemeToggle} /></header>
    <div className="auth-layout">
      <section className="auth-story"><span className="auth-kicker"><Leaf size={15} /> A LITTLE MORE CLARITY FOR HAZY DAYS</span><h1>Better air choices,<br /><em>made for your day.</em></h1><p>Keep your household needs and routines together so every plan feels a little more personal.</p><div className="auth-benefits"><span><MapPin size={17} /> Your saved local outlook</span><span><Users size={17} /> Advice shaped around your household</span><span><Bookmark size={17} /> Your own private saved plans</span></div><div className="auth-orb" aria-hidden="true" /></section>
      <section className="auth-panel" aria-labelledby="auth-title"><div className="auth-panel-heading"><span className="overline">YOUR PERSONAL AIR SPACE</span><h2 id="auth-title">{registering ? "Create your account" : "Welcome back"}</h2><p>{registering ? "A few details, then we’ll tailor the plan to your household." : "Sign in to pick up your household’s air plan."}</p></div>
        <form className="auth-form" onSubmit={onSubmit}>
          {registering && <label>Your name<input autoComplete="name" name="name" type="text" minLength={2} maxLength={60} placeholder="How should we greet you?" required /></label>}
          <label>Email address<input autoComplete="email" name="email" type="email" maxLength={254} placeholder="you@example.com" required /></label>
          <label>Password<input autoComplete={registering ? "new-password" : "current-password"} name="password" type="password" minLength={registering ? 10 : 1} maxLength={128} placeholder={registering ? "At least 10 characters" : "Your password"} required /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : registering ? "Create my account" : "Sign in"}<ArrowUpRight size={17} /></button>
        </form>
        <p className="auth-switch">{registering ? "Already have an account?" : "New to ClearDay?"} <button type="button" onClick={() => onModeChange(registering ? "login" : "register")}>{registering ? "Sign in" : "Create an account"}</button></p>
        <p className="auth-privacy"><ShieldCheck size={14} /> Your household selections and location stay in your ClearDay profile. Never enter names or medical records for other people.</p>
      </section>
    </div>
    <footer className="auth-footer">Regional forecasts · Practical steps · Your choices stay yours</footer>
  </main>;
}

function ThemeToggle({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
  const nextTheme = theme === "light" ? "dark" : "light";
  const Icon = nextTheme === "dark" ? Moon : Sun;
  return <button className="theme-toggle" type="button" onClick={onToggle} aria-label={`Switch to ${nextTheme} theme`} title={`Switch to ${nextTheme} theme`}><Icon size={15} /><span>{nextTheme === "dark" ? "Dark" : "Light"}</span></button>;
}

function PlanContent({ plan, source, onSave }: { plan: Plan; source: "genai" | "local"; onSave: () => void }) {
  return <div>
    {source === "genai" && <div className="ai-badge"><Sparkles size={12} /> PERSONALIZED WITH GENAI</div>}
    <p className="plan-intro">{plan.summary}</p>
    <div className="plan-actions">{plan.actions.map((action, index) => <article className="action-card" key={`${action.title}-${index}`}>
      <span className="action-index">{String(index + 1).padStart(2, "0")}</span><div><h3>{action.title}</h3><p>{action.do}</p><div className="action-meta"><div className="meta-row"><span>Why it fits</span><p>{action.why_fit}</p></div><div className="meta-row"><span>Direct impact</span><p>{action.direct_impact}</p></div></div><span className="impact-tag">{action.impact_type === "Personal exposure" ? <Wind size={10} /> : <Leaf size={10} />}{action.impact_type}</span></div>
    </article>)}</div>
    <div className="plan-caveat">{plan.caveat}</div>
    <button className="save-plan-button mt-3 inline-flex items-center gap-2 rounded-md border border-[#dce8d9] bg-[#f1f6ef] px-3 py-2 text-sm font-semibold text-[#456b4c] hover:border-[#8eaa8f]" type="button" onClick={onSave}><Bookmark size={13} /> Save this plan in MongoDB for 30 days</button>
  </div>;
}

function GuideItem({ number, title, children }: { number: string; title: string; children: ReactNode }) {
  return <article className="guide-item"><span className="guide-number">{number}</span><div><h3>{title}</h3><p>{children}</p></div></article>;
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><span className="inline-flex items-center gap-2 text-sm font-bold text-[#357355]"><Sparkles size={14} /> clearday</span><button className="round-button" type="button" aria-label="Close dialog" onClick={onClose}><X size={15} /></button></div><h2 id="modal-title">{title}</h2><div className="modal-copy">{children}</div><button className="primary-button mt-4" type="button" onClick={onClose}>Got it <ArrowUpRight size={14} /></button></section></div>;
}

function modalTitle(modal: "about" | "sources" | "saved" | "view", plan: SavedPlan | null) {
  if (modal === "about") return "A practical guide for hazy days.";
  if (modal === "sources") return "Sources & how this works";
  if (modal === "view") return `${plan?.city || "Saved"} · saved plan`;
  return "Saved plans";
}

function AboutContent() {
  return <><h3>What ClearDay does</h3><p>It combines a regional Open-Meteo/CAMS air-quality model estimate with your selected household and routine to suggest practical exposure-reduction steps. This is a forecast, not a roadside sensor.</p><h3>Your profile and GenAI</h3><p>Your email, display name, and chosen household, routines, home setup, and preferred forecast location are saved to your ClearDay account. When configured, only the selected context and current air snapshot go to the active GenAI provider for a plan. Do not enter medical records or other sensitive personal details.</p><h3>Saved plans</h3><p>Saved plans are private to your account, expire after 30 days, and can be deleted sooner. A saved answer can mention health-related selections, so save only if you are comfortable retaining it.</p><h3>Use with care</h3><p>Advice is general and cannot diagnose or replace medical guidance. Follow local alerts, clinician instructions, and building ventilation safety requirements.</p></>;
}

function SourcesContent() {
  return <><h3>Air-quality outlook</h3><p>Regional forecast from <a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">Open-Meteo Air Quality API</a>, based on <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS data</a>. It is a forecast, not a sensor observation. The displayed AQI is the US scale and may differ from a country’s national index.</p><h3>Exposure guidance</h3><p>See <a href="https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf" target="_blank" rel="noreferrer">AirNow’s particle-pollution guide</a> and the <a href="https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication" target="_blank" rel="noreferrer">WHO guidance on personal interventions</a>.</p><h3>Impact, plainly stated</h3><p>Actions can reduce personal exposure or avoid some emissions. ClearDay does not claim an individual choice saves a specific number of micrograms or AQI points.</p></>;
}

function SavedContent({ plans, loading, onView, onDelete }: { plans: SavedPlan[]; loading: boolean; onView: (plan: SavedPlan) => void; onDelete: (id: string) => void }) {
  if (loading) return <p className="inline-flex items-center gap-2"><LoaderCircle size={14} className="animate-spin" /> Loading saved plans…</p>;
  if (!plans.length) return <p>No saved plans yet. Create a plan and save it when you are ready.</p>;
  return <><p>Only plans you explicitly save appear here. MongoDB expires saved plans after 30 days.</p><div className="saved-list">{plans.map((plan) => <article className="saved-row" key={plan.id}><div><strong>{plan.city} · AQI {plan.aqi == null ? "—" : Math.round(plan.aqi)}</strong><small>Saved {new Date(plan.createdAt).toLocaleString()} · expires {new Date(plan.expiresAt).toLocaleDateString()}</small></div><div className="saved-actions"><button type="button" onClick={() => onView(plan)}>View</button><button type="button" aria-label={`Delete saved plan for ${plan.city}`} onClick={() => onDelete(plan.id)}><Trash2 size={12} /></button></div></article>)}</div></>;
}

function SavedPlanContent({ plan, onDelete }: { plan: SavedPlan; onDelete: () => void }) {
  return <><p>{plan.summary}</p><div className="saved-advice">{plan.actions.map((action, index) => <article className="action-card" key={`${action.title}-${index}`}><span className="action-index">{index + 1}</span><div><h3>{action.title}</h3><p>{action.do}</p><div className="action-meta"><div className="meta-row"><span>Why it fits</span><p>{action.why_fit}</p></div><div className="meta-row"><span>Direct impact · {action.impact_type}</span><p>{action.direct_impact}</p></div></div></div></article>)}<p className="mt-3">{plan.caveat}</p></div><button className="mt-4 inline-flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800" type="button" onClick={onDelete}><Trash2 size={13} /> Delete this saved plan</button></>;
}

export default App;
