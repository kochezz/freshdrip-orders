"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CONTACT_TYPES, OPEN_STATUSES, PRIORITIES, STATUSES, ZONES,
  distanceKm, estimateUnits, isOverdue, lusakaToday, statusOf,
} from "@/lib/prospects";
import { discard, flush, newRef, onOutboxChange, outbox, retry, send } from "@/lib/offline-queue";

// One screen with three views (list, prospect, add), switched by the URL
// hash so the phone's back button works and nothing needs the network:
//   #            list          #p/<id>      a prospect          #new   add
// The list and segments are kept on the phone (localStorage) and refreshed
// from the server whenever there is a connection.

const CACHE = "fd_prospects_v1";
const HIST = "fd_prospect_hist_v1";
const PREFS = "fd_prospects_prefs_v1";

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const fmtDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const fmtWhen = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lusaka" }) : "");
const addDays = (n) => { const t = new Date(`${lusakaToday()}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const waNumber = (raw) => {
  let d = String(raw || "").split("/")[0].replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = `260${d.slice(1)}`;
  return d.length >= 11 ? d : null;
};
const telOf = (raw) => String(raw || "").split("/")[0].trim();

// Re-apply changes still waiting in the outbox on top of a fresh server list,
// so a refresh never "undoes" what the salesperson just did offline.
function withPending(prospects, items) {
  let list = prospects.slice();
  for (const it of items) {
    if (it.method === "POST" && it.url === "/api/staff/prospects") {
      if (!list.some((p) => p.client_ref === it.body.client_ref)) list.unshift({ ...it.body, prospect_id: it.body.client_ref, prospect_ref: "New", status: "not_contacted", visits: 0, _pending: true });
      continue;
    }
    const m = /^\/api\/staff\/prospects\/([0-9a-f-]{36})(\/engagements)?$/i.exec(it.url);
    if (!m) continue;
    const id = m[1];
    list = list.map((p) => {
      if (p.prospect_id !== id && p.client_ref !== id) return p;
      if (m[2]) return { ...p, status: it.body.status || p.status, next_action: it.body.next_action || null, next_action_date: it.body.next_action_date || null, last_contact_at: it.body.happened_at, visits: (p.visits || 0) + 1, _pending: true };
      return { ...p, ...it.body, _pending: true };
    });
  }
  return list;
}

export default function ProspectsApp({ initial, me, canReassign, team }) {
  const [data, setData] = useState(initial);
  const [items, setItems] = useState([]);
  const [online, setOnline] = useState(true);
  const [route, setRoute] = useState({ view: "list" });
  const [here, setHere] = useState(null);
  const [toast, setToast] = useState("");

  // Start-up: use whichever copy is newer (an offline reload serves an old page).
  useEffect(() => {
    const cached = load(CACHE, null);
    if (cached?.at && cached.at > initial.at) setData(cached);
    else save(CACHE, initial);
    setItems(outbox());
    setOnline(navigator.onLine !== false);
    const off = onOutboxChange(setItems);
    const up = () => { setOnline(true); sync(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    sync();
    return () => { off(); window.removeEventListener("online", up); window.removeEventListener("offline", down); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hash routing.
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace(/^#/, "");
      if (h === "new") setRoute({ view: "new" });
      else if (h.startsWith("p/")) setRoute({ view: "prospect", id: h.slice(2) });
      else setRoute({ view: "list" });
      window.scrollTo(0, 0);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const go = (h) => { window.location.hash = h; };

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/staff/prospects", { cache: "no-store" });
      if (r.status === 401) { window.location.assign("/staff/login?next=/staff/prospects"); return; }
      if (!r.ok) return;
      const fresh = await r.json();
      save(CACHE, fresh);
      setData(fresh);
    } catch {}
  }, []);

  const sync = useCallback(async () => {
    await flush();
    await refresh();
  }, [refresh]);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 2600); };

  const prospects = useMemo(() => withPending(data.prospects || [], items), [data, items]);
  const segments = data.segments || [];
  const segOf = useMemo(() => Object.fromEntries(segments.map((s) => [s.segment_key, s])), [segments]);

  // Apply a change to the local copy straight away (the server copy follows).
  const patchLocal = (id, change) => {
    setData((d) => {
      const next = { ...d, prospects: d.prospects.map((p) => (p.prospect_id === id || p.client_ref === id ? { ...p, ...change } : p)) };
      save(CACHE, next);
      return next;
    });
  };
  const putLocal = (p) => {
    setData((d) => {
      const rest = d.prospects.filter((x) => x.prospect_id !== p.prospect_id && !(p.client_ref && x.client_ref === p.client_ref));
      const next = { ...d, prospects: [p, ...rest] };
      save(CACHE, next);
      return next;
    });
  };

  const locate = useCallback(() => new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => { const g = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }; setHere(g); resolve(g); },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }), []);

  const blocked = items.filter((i) => i.blocked);
  const waiting = items.length - blocked.length;

  return (
    <main className="wrap fx" style={{ paddingBottom: 90 }}>
      {(!online || items.length > 0) && (
        <div className={`fx-sync ${!online ? "off" : ""}`} role="status">
          <span>
            {!online ? "No signal. " : ""}
            {waiting > 0 ? `${waiting} change${waiting === 1 ? "" : "s"} waiting to send.` : !online ? "Changes will be saved on this phone." : ""}
            {blocked.length > 0 && ` ${blocked.length} need${blocked.length === 1 ? "s" : ""} your attention.`}
          </span>
          {online && waiting > 0 && <button type="button" className="btn small ghost" onClick={sync}>Send now</button>}
        </div>
      )}
      {blocked.length > 0 && <Blocked items={blocked} onOpen={(id) => go(`p/${id}`)} flash={flash} />}

      {route.view === "list" && (
        <List prospects={prospects} segments={segments} segOf={segOf} me={me} here={here} locate={locate} go={go} refresh={sync} online={online} />
      )}
      {route.view === "prospect" && (
        <Detail
          key={route.id}
          id={route.id}
          prospect={prospects.find((p) => p.prospect_id === route.id || p.client_ref === route.id)}
          segments={segments}
          segOf={segOf}
          items={items}
          online={online}
          canReassign={canReassign}
          team={team}
          locate={locate}
          patchLocal={patchLocal}
          putLocal={putLocal}
          flash={flash}
          go={go}
        />
      )}
      {route.view === "new" && (
        <AddProspect segments={segments} locate={locate} go={go} putLocal={putLocal} flash={flash} me={me} />
      )}

      {route.view === "list" && <button type="button" className="fx-fab" onClick={() => go("new")} aria-label="Add a prospect">+ Add prospect</button>}
      {toast && <div className="fx-toast" role="status">{toast}</div>}
    </main>
  );
}

// ── List ────────────────────────────────────────────────────────────────────
function List({ prospects, segments, segOf, me, here, locate, go, refresh, online }) {
  const [prefs, setPrefs] = useState({ seg: "", status: "open", mine: false, sort: "priority", q: "" });
  useEffect(() => { setPrefs((p) => ({ ...p, ...load(PREFS, {}), q: "" })); }, []);
  const set = (k, v) => setPrefs((p) => { const n = { ...p, [k]: v }; save(PREFS, { ...n, q: "" }); return n; });
  const [locating, setLocating] = useState(false);
  const today = lusakaToday();

  const sortNear = async () => {
    if (prefs.sort === "near") return set("sort", "priority");
    setLocating(true);
    await locate();
    setLocating(false);
    set("sort", "near");
  };

  const q = prefs.q.trim().toLowerCase();
  const base = prospects.filter((p) => (!prefs.mine || p.owner_id === me.id || (p._pending && !p.owner_id))
    && (prefs.status === "all" || (prefs.status === "open" ? OPEN_STATUSES.includes(p.status) : prefs.status === "due" ? isOverdue(p, today) || p.next_action_date === today : p.status === prefs.status))
    && (!q || [p.business_name, p.prospect_ref, p.zone, p.address, p.contact_name].some((v) => String(v || "").toLowerCase().includes(q))));
  const counts = Object.fromEntries(segments.map((s) => [s.segment_key, base.filter((p) => p.segment_key === s.segment_key).length]));
  const rows = base
    .filter((p) => !prefs.seg || p.segment_key === prefs.seg)
    .map((p) => ({ ...p, _km: here ? distanceKm(here, p) : null }))
    .sort((a, b) => {
      if (prefs.sort === "near") return (a._km ?? 1e9) - (b._km ?? 1e9);
      if (prefs.sort === "next") return String(a.next_action_date || "9999").localeCompare(String(b.next_action_date || "9999"));
      if (prefs.sort === "name") return a.business_name.localeCompare(b.business_name);
      return a.priority.localeCompare(b.priority) || Number(isOverdue(b, today)) - Number(isOverdue(a, today)) || a.business_name.localeCompare(b.business_name);
    });
  const pinned = rows.filter((r) => r._km != null).length;
  const approached = prospects.filter((p) => p.status !== "not_contacted").length;
  const due = prospects.filter((p) => isOverdue(p, today)).length;

  return (
    <>
      <div className="fx-head">
        <div>
          <span className="label">Field prospecting</span>
          <h1 className="serif">Prospects</h1>
          <p className="muted">{approached} of {prospects.length} approached{due ? ` · ` : ""}{due ? <b style={{ color: "var(--bad)" }}>{due} overdue</b> : null}</p>
        </div>
        <div className="fx-head-actions">
          {online && <button type="button" className="btn small ghost" onClick={refresh}>Refresh</button>}
          <a className="btn small ghost" href="/api/staff/prospects/export?type=prospects">CSV</a>
        </div>
      </div>

      <input className="fx-search" type="search" placeholder="Search name, ref, area, contact" value={prefs.q} onChange={(e) => set("q", e.target.value)} aria-label="Search prospects" />

      <div className="fx-chips" role="tablist" aria-label="Segment">
        <button type="button" aria-pressed={!prefs.seg} onClick={() => set("seg", "")}>All · {base.length}</button>
        {segments.map((s) => (
          <button key={s.segment_key} type="button" aria-pressed={prefs.seg === s.segment_key} onClick={() => set("seg", prefs.seg === s.segment_key ? "" : s.segment_key)}>
            {s.name} · {counts[s.segment_key] || 0}
          </button>
        ))}
      </div>

      <div className="fx-filters">
        <select value={prefs.status} onChange={(e) => set("status", e.target.value)} aria-label="Status">
          <option value="open">Open (not won or lost)</option>
          <option value="due">Due today or overdue</option>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select value={prefs.sort === "near" ? "near" : prefs.sort} onChange={(e) => (e.target.value === "near" ? sortNear() : set("sort", e.target.value))} aria-label="Sort">
          <option value="priority">Priority first</option>
          <option value="next">Next action date</option>
          <option value="near">Nearest to me</option>
          <option value="name">A to Z</option>
        </select>
        <label className="fx-toggle"><input type="checkbox" checked={prefs.mine} onChange={(e) => set("mine", e.target.checked)} /> Mine</label>
      </div>
      {prefs.sort === "near" && (
        <p className="muted fx-note">{locating ? "Finding your location…" : here ? `${pinned} of ${rows.length} have a map pin. Others appear at the end. A prospect gets pinned on its first logged visit.` : "Couldn't get your location. Allow location for this site in your browser."}</p>
      )}

      {rows.length === 0 ? (
        <p className="empty">Nothing matches. Clear the filters or add a prospect.</p>
      ) : (
        <ul className="fx-list">
          {rows.map((p) => {
            const st = statusOf(p.status);
            const od = isOverdue(p, today);
            return (
              <li key={p.prospect_id}>
                <a href={`#p/${p.prospect_id}`} className="fx-card">
                  <div className="fx-card-top">
                    <b>{p.business_name}</b>
                    <span className={`fx-pri p${p.priority}`}>{p.priority}</span>
                  </div>
                  <div className="fx-card-sub">
                    {p.prospect_ref} · {segOf[p.segment_key]?.name || p.segment_key}{p.zone ? ` · ${p.zone}` : ""}{p._km != null ? ` · ${p._km < 1 ? `${Math.round(p._km * 1000)} m` : `${p._km.toFixed(1)} km`}` : ""}
                  </div>
                  <div className="fx-card-foot">
                    <span className={`pill ${st.pill}`}>{st.label}</span>
                    {p._pending && <span className="fx-wait">waiting to send</span>}
                    {p.next_action && <span className={od ? "fx-od" : "muted"}>{od ? "Overdue: " : "Next: "}{p.next_action}{p.next_action_date ? ` · ${fmtDate(p.next_action_date)}` : ""}</span>}
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

// ── One prospect ────────────────────────────────────────────────────────────
function Detail({ id, prospect: p, segments, segOf, items, online, canReassign, team, locate, patchLocal, putLocal, flash, go }) {
  const [hist, setHist] = useState(() => (typeof window === "undefined" ? [] : load(HIST, {})[id] || []));
  const [tab, setTab] = useState("log");

  useEffect(() => {
    if (!online || !p || p._pending && p.prospect_ref === "New") return;
    let stop = false;
    fetch(`/api/staff/prospects/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || stop) return;
        setHist(d.engagements);
        const all = load(HIST, {});
        all[id] = d.engagements;
        save(HIST, all);
      })
      .catch(() => {});
    return () => { stop = true; };
  }, [id, online, p?.visits, p?.prospect_ref]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p) {
    return (
      <div className="fx-panel">
        <p>This prospect isn't on this phone yet.</p>
        <button type="button" className="btn small ghost" onClick={() => go("")}>Back to the list</button>
      </div>
    );
  }
  const seg = segOf[p.segment_key] || {};
  const st = statusOf(p.status);
  const est = estimateUnits(p.size_value, seg.units_per_size);
  const pendingLogs = items.filter((i) => i.url === `/api/staff/prospects/${id}/engagements` || i.url === `/api/staff/prospects/${p.client_ref}/engagements`);
  const tel = telOf(p.contact_phone || p.public_phone);
  const wa = waNumber(p.contact_phone || p.public_phone);

  return (
    <>
      <button type="button" className="fx-back" onClick={() => (window.history.length > 1 ? window.history.back() : go(""))}>← Prospects</button>
      <div className="fx-panel">
        <div className="fx-card-top">
          <h1 className="serif" style={{ margin: 0, fontSize: "1.5rem" }}>{p.business_name}</h1>
          <span className={`fx-pri p${p.priority}`}>{p.priority}</span>
        </div>
        <p className="muted" style={{ margin: "4px 0 8px" }}>
          {p.prospect_ref} · {seg.name || p.segment_key}{p.zone ? ` · ${p.zone}` : ""}{p.address ? ` · ${p.address}` : ""}
        </p>
        <span className={`pill ${st.pill}`}>{st.label}</span>
        {p.owner_name && <span className="muted" style={{ marginLeft: 8, fontSize: ".85rem" }}>Owner: {p.owner_name}</span>}

        <div className="fx-actions">
          {tel && <a className="btn small ghost" href={`tel:${tel}`}>Call</a>}
          {wa && <a className="btn small ghost" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          {p.lat != null && <a className="btn small ghost" href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">Directions</a>}
          <PinButton p={p} id={id} locate={locate} patchLocal={patchLocal} flash={flash} />
        </div>

        {(p.next_action || p.known_info || p.pitch || est != null) && (
          <dl className="fx-facts">
            {p.next_action && <><dt>Next action</dt><dd className={isOverdue(p) ? "fx-od" : ""}>{p.next_action}{p.next_action_date ? ` · ${fmtDate(p.next_action_date)}` : ""}</dd></>}
            {est != null && <><dt>Estimate</dt><dd>~{est.toLocaleString()} units/month of {seg.primary_sku}{seg.unit_price_zmw ? ` (≈K${Math.round(est * seg.unit_price_zmw).toLocaleString()} at wholesale)` : ""}. Rule of thumb, not their figure.</dd></>}
            {p.actual_units_month != null && <><dt>Actual volume</dt><dd>{p.actual_units_month.toLocaleString()} units/month</dd></>}
            {p.current_supplier && <><dt>Current supplier</dt><dd>{p.current_supplier}{p.current_price_zmw != null ? ` · K${p.current_price_zmw}/unit` : ""}</dd></>}
            {p.known_info && <><dt>What we know</dt><dd>{p.known_info}</dd></>}
            {p.pitch && <><dt>Pitch</dt><dd>{p.pitch}</dd></>}
          </dl>
        )}
      </div>

      <nav className="fx-tabs" aria-label="Prospect sections">
        <button type="button" aria-pressed={tab === "log"} onClick={() => setTab("log")}>Log a visit</button>
        <button type="button" aria-pressed={tab === "facts"} onClick={() => setTab("facts")}>Details</button>
        <button type="button" aria-pressed={tab === "hist"} onClick={() => setTab("hist")}>History · {(p.visits || 0)}</button>
      </nav>

      {tab === "log" && <LogVisit p={p} id={id} locate={locate} patchLocal={patchLocal} putLocal={putLocal} flash={flash} onDone={() => setTab("hist")} />}
      {tab === "facts" && <Facts p={p} id={id} segments={segments} seg={seg} canReassign={canReassign} team={team} patchLocal={patchLocal} putLocal={putLocal} flash={flash} />}
      {tab === "hist" && (
        <div className="fx-panel">
          {pendingLogs.map((i) => (
            <div key={i.id} className="fx-hist pending">
              <b>{CONTACT_TYPES.find((c) => c.key === i.body.contact_type)?.label} · {fmtWhen(i.body.happened_at)}</b>
              <span className="fx-wait">{i.blocked ? i.error : "waiting to send"}</span>
              {i.body.notes && <p>{i.body.notes}</p>}
            </div>
          ))}
          {hist.length === 0 && pendingLogs.length === 0 && <p className="muted" style={{ margin: 0 }}>{online ? "No visits logged yet." : "History loads when you have signal."}</p>}
          {hist.map((e) => (
            <div key={e.engagement_id} className="fx-hist">
              <b>{CONTACT_TYPES.find((c) => c.key === e.contact_type)?.label || e.contact_type} · {fmtWhen(e.happened_at)}</b>
              <span className="muted">{e.by_name}{e.person_met ? ` · met ${e.person_met}` : ""}{e.status_after && e.status_after !== e.status_before ? ` · ${statusOf(e.status_before).label} → ${statusOf(e.status_after).label}` : ""}</span>
              {e.notes && <p>{e.notes}</p>}
              {e.next_action && <span className="muted">Next: {e.next_action}{e.next_action_date ? ` · ${fmtDate(e.next_action_date)}` : ""}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function PinButton({ p, id, locate, patchLocal, flash }) {
  const [busy, setBusy] = useState(false);
  async function pin() {
    if (p.lat != null && !window.confirm("Move the map pin to where you are now?")) return;
    setBusy(true);
    const g = await locate();
    setBusy(false);
    if (!g) return flash("Couldn't get your location. Allow location for this site.");
    if (g.acc > 150) flash(`Location is rough (±${Math.round(g.acc)} m). Saved anyway.`);
    const change = { lat: Math.round(g.lat * 1e6) / 1e6, lng: Math.round(g.lng * 1e6) / 1e6 };
    patchLocal(id, change);
    const r = await send({ url: `/api/staff/prospects/${id}`, method: "PATCH", body: change, label: `Pin ${p.business_name}` });
    if (r.queued) flash("Pin saved on this phone. It will send when you have signal.");
    else if (r.sent) flash("Pinned here.");
    else flash(r.data?.error || "Couldn't save the pin.");
  }
  return <button type="button" className="btn small ghost" onClick={pin} disabled={busy}>{busy ? "Locating…" : p.lat != null ? "Re-pin here" : "Pin here"}</button>;
}

function LogVisit({ p, id, locate, patchLocal, putLocal, flash, onDone }) {
  const [f, setF] = useState({ contact_type: "visit", status: p.status === "not_contacted" ? "contacted" : p.status, person_met: "", notes: "", next_action: "", next_action_date: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target ? e.target.value : e }));

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!f.notes.trim() && f.status === p.status && !f.next_action.trim()) return setErr("Say what happened, change the status or set a next action.");
    setBusy(true);
    const inPerson = CONTACT_TYPES.find((c) => c.key === f.contact_type)?.inPerson;
    const g = inPerson ? await Promise.race([locate(), new Promise((r) => setTimeout(() => r(null), 6000))]) : null;
    const body = { ...f, client_ref: newRef(), happened_at: new Date().toISOString(), ...(g ? { lat: g.lat, lng: g.lng } : {}) };
    patchLocal(id, { status: f.status, next_action: f.next_action || null, next_action_date: f.next_action_date || null, last_contact_at: body.happened_at });
    const r = await send({ url: `/api/staff/prospects/${id}/engagements`, body, label: `${p.business_name}: ${f.contact_type}` });
    setBusy(false);
    if (r.queued) flash("Saved on this phone. It will send when you have signal.");
    else if (r.sent) { if (r.data?.prospect) putLocal(r.data.prospect); flash("Visit logged."); }
    else return setErr(r.data?.error || "Couldn't save. Try again.");
    setF((x) => ({ ...x, person_met: "", notes: "", next_action: "", next_action_date: "" }));
    onDone();
  }

  return (
    <form className="fx-panel" onSubmit={submit}>
      <div className="fx-seg" role="radiogroup" aria-label="How did you make contact">
        {CONTACT_TYPES.map((c) => (
          <button key={c.key} type="button" role="radio" aria-checked={f.contact_type === c.key} onClick={() => setF((x) => ({ ...x, contact_type: c.key }))}>{c.label}</button>
        ))}
      </div>
      <label className="field"><span>Status now</span>
        <select value={f.status} onChange={set("status")}>{STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
      </label>
      <label className="field"><span>Who did you speak to? <i>name and role</i></span>
        <input value={f.person_met} onChange={set("person_met")} placeholder="e.g. Mary Banda, F&B manager" autoComplete="off" />
      </label>
      <label className="field"><span>What did you learn? <i>volume, current supplier, price, payment, delivery</i></span>
        <textarea value={f.notes} onChange={set("notes")} placeholder="e.g. Uses about 30 x 24-packs a week from Brand X at K110. Pays on 30 days. Deliveries before 10am." />
      </label>
      <label className="field"><span>Next action</span>
        <input value={f.next_action} onChange={set("next_action")} placeholder="e.g. Drop samples, send quote" autoComplete="off" />
      </label>
      <div className="fx-quick">
        {[["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7], ["In 2 weeks", 14]].map(([l, n]) => (
          <button key={l} type="button" aria-pressed={f.next_action_date === addDays(n)} onClick={() => setF((x) => ({ ...x, next_action_date: addDays(n) }))}>{l}</button>
        ))}
        <input type="date" value={f.next_action_date} onChange={set("next_action_date")} aria-label="Next action date" />
      </div>
      {err && <p className="form-err">{err}</p>}
      <button type="submit" className="btn block" style={{ marginTop: 14 }} disabled={busy}>{busy ? "Saving…" : "Save visit"}</button>
      <p className="muted fx-note">Visits, tastings and meetings record your GPS position. The log can't be edited afterwards: log again to correct it. Put volume, supplier and price in Details too, so they show in reports.</p>
    </form>
  );
}

const FACT_FIELDS = [
  ["contact_name", "Decision-maker", "text"], ["contact_role", "Their role", "text"], ["contact_phone", "Their phone", "tel"], ["contact_email", "Their email", "email"],
  ["current_supplier", "Current water supplier / brand", "text"], ["actual_units_month", "Actual volume (units a month)", "number"],
  ["current_price_zmw", "Price they pay now (ZMW a unit)", "number"], ["payment_terms", "Payment terms", "text"], ["delivery_window", "Delivery days / times", "text"],
  ["other_skus", "Other products to pitch", "text"], ["address", "Address / directions", "text"], ["public_phone", "Business phone", "tel"],
  ["known_info", "What we know", "textarea"], ["pitch", "Pitch angle", "textarea"],
];

function Facts({ p, id, segments, seg, canReassign, team, patchLocal, putLocal, flash }) {
  const pick = () => Object.fromEntries([...FACT_FIELDS.map(([k]) => k), "size_value", "zone", "priority", "segment_key", "lost_reason", "owner_id", "business_name"].map((k) => [k, p[k] ?? ""]));
  const [f, setF] = useState(pick);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const segNow = segments.find((s) => s.segment_key === f.segment_key) || seg;

  async function submit(e) {
    e.preventDefault();
    setErr("");
    const change = {};
    for (const [k, v] of Object.entries(f)) if (String(v ?? "") !== String(p[k] ?? "")) change[k] = v;
    if (!canReassign) delete change.owner_id;
    if (!Object.keys(change).length) return flash("Nothing changed.");
    setBusy(true);
    patchLocal(id, change);
    const r = await send({ url: `/api/staff/prospects/${id}`, method: "PATCH", body: change, label: `Update ${p.business_name}` });
    setBusy(false);
    if (r.queued) flash("Saved on this phone. It will send when you have signal.");
    else if (r.sent) { putLocal(r.data.prospect); flash("Saved."); }
    else { patchLocal(id, pick()); setErr(r.data?.error || "Couldn't save."); }
  }

  return (
    <form className="fx-panel" onSubmit={submit}>
      <label className="field"><span>Business name</span><input value={f.business_name} onChange={set("business_name")} /></label>
      <div className="fx-2">
        <label className="field"><span>Segment</span>
          <select value={f.segment_key} onChange={set("segment_key")}>{segments.map((s) => <option key={s.segment_key} value={s.segment_key}>{s.name}</option>)}</select>
        </label>
        <label className="field"><span>Priority</span>
          <select value={f.priority} onChange={set("priority")}>{PRIORITIES.map((x) => <option key={x}>{x}</option>)}</select>
        </label>
      </div>
      <div className="fx-2">
        <label className="field"><span>Zone</span>
          <select value={f.zone} onChange={set("zone")}><option value="">Not confirmed</option>{ZONES.map((z) => <option key={z}>{z}</option>)}</select>
        </label>
        <label className="field"><span>Size <i>{segNow?.size_basis}</i></span><input type="number" inputMode="decimal" min="0" value={f.size_value} onChange={set("size_value")} /></label>
      </div>
      {FACT_FIELDS.map(([k, l, t]) => (
        <label key={k} className="field"><span>{l}</span>
          {t === "textarea" ? <textarea value={f[k]} onChange={set(k)} /> : <input type={t} inputMode={t === "number" ? "decimal" : undefined} min={t === "number" ? "0" : undefined} step={t === "number" ? "any" : undefined} value={f[k]} onChange={set(k)} />}
        </label>
      ))}
      {p.status === "lost" && <label className="field"><span>Why we lost it</span><input value={f.lost_reason} onChange={set("lost_reason")} /></label>}
      {canReassign && (
        <label className="field"><span>Owner <i>(managers)</i></span>
          <select value={f.owner_id} onChange={set("owner_id")}><option value="">No owner</option>{team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </label>
      )}
      {err && <p className="form-err">{err}</p>}
      <button type="submit" className="btn block" style={{ marginTop: 14 }} disabled={busy}>{busy ? "Saving…" : "Save details"}</button>
    </form>
  );
}

// ── Add a prospect not on the list ──────────────────────────────────────────
function AddProspect({ segments, locate, go, putLocal, flash, me }) {
  const [f, setF] = useState({ business_name: "", segment_key: "", zone: "", address: "", public_phone: "", contact_name: "", contact_role: "", contact_phone: "", priority: "B", known_info: "" });
  const [gps, setGps] = useState(null);
  const [gpsState, setGpsState] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [matches, setMatches] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const useHere = async () => {
    setGpsState("locating");
    const g = await locate();
    setGps(g);
    setGpsState(g ? "ok" : "fail");
  };
  useEffect(() => { useHere(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function submit(e, force = false) {
    e?.preventDefault();
    setErr("");
    if (f.business_name.trim().length < 2) return setErr("Give the business name.");
    if (!f.segment_key) return setErr("Pick a segment.");
    setBusy(true);
    const body = { ...f, client_ref: newRef(), force, ...(gps ? { lat: Math.round(gps.lat * 1e6) / 1e6, lng: Math.round(gps.lng * 1e6) / 1e6 } : {}) };
    const r = await send({ url: "/api/staff/prospects", body, label: `Add ${f.business_name}` });
    setBusy(false);
    if (r.queued) {
      putLocal({ ...body, prospect_id: body.client_ref, prospect_ref: "New", status: "not_contacted", owner_id: me.id, owner_name: me.name, visits: 0, _pending: true });
      flash("Saved on this phone. It will send when you have signal.");
      go(`p/${body.client_ref}`);
      return;
    }
    if (r.status === 409) return setMatches(r.data.matches || []);
    if (!r.sent) return setErr(r.data?.error || "Couldn't save. Try again.");
    putLocal(r.data.prospect);
    flash(`Added as ${r.data.prospect.prospect_ref}.`);
    go(`p/${r.data.prospect.prospect_id}`);
  }

  return (
    <>
      <button type="button" className="fx-back" onClick={() => go("")}>← Prospects</button>
      <form className="fx-panel" onSubmit={submit}>
        <h1 className="serif" style={{ margin: 0, fontSize: "1.5rem" }}>Add a prospect</h1>
        <p className="muted fx-note" style={{ marginTop: 4 }}>For businesses not on the list. Search the list first to avoid duplicates.</p>
        <label className="field"><span>Business name</span><input value={f.business_name} onChange={set("business_name")} autoComplete="off" autoFocus /></label>
        <label className="field"><span>Segment</span>
          <select value={f.segment_key} onChange={set("segment_key")}><option value="">Pick one</option>{segments.map((s) => <option key={s.segment_key} value={s.segment_key}>{s.name}</option>)}</select>
        </label>
        <div className="fx-2">
          <label className="field"><span>Zone</span>
            <select value={f.zone} onChange={set("zone")}><option value="">Not sure</option>{ZONES.map((z) => <option key={z}>{z}</option>)}</select>
          </label>
          <label className="field"><span>Priority</span>
            <select value={f.priority} onChange={set("priority")}>{PRIORITIES.map((x) => <option key={x}>{x}</option>)}</select>
          </label>
        </div>
        <label className="field"><span>Address / directions</span><input value={f.address} onChange={set("address")} /></label>
        <label className="field"><span>Business phone</span><input type="tel" value={f.public_phone} onChange={set("public_phone")} /></label>
        <div className="fx-2">
          <label className="field"><span>Contact name</span><input value={f.contact_name} onChange={set("contact_name")} /></label>
          <label className="field"><span>Their role</span><input value={f.contact_role} onChange={set("contact_role")} /></label>
        </div>
        <label className="field"><span>Contact phone</span><input type="tel" value={f.contact_phone} onChange={set("contact_phone")} /></label>
        <label className="field"><span>Notes <i>what they do, size, who supplies them</i></span><textarea value={f.known_info} onChange={set("known_info")} /></label>
        <div className="fx-gps">
          {gpsState === "locating" && <span className="muted">Getting your location…</span>}
          {gpsState === "ok" && <span>📍 Location captured{gps?.acc ? ` (±${Math.round(gps.acc)} m)` : ""}. Add it while you're at the business.</span>}
          {gpsState === "fail" && <span className="muted">No location. Allow location for this site, or pin it later from the prospect.</span>}
          <button type="button" className="btn small ghost" onClick={useHere}>{gpsState === "ok" ? "Update" : "Try again"}</button>
          {gps && <button type="button" className="btn small ghost" onClick={() => { setGps(null); setGpsState(""); }}>Not here</button>}
        </div>

        {matches && (
          <div className="fx-dupes" role="alert">
            <b>This may already be on the list:</b>
            <ul>
              {matches.map((m) => (
                <li key={m.prospect_id}><a href={`#p/${m.prospect_id}`}>{m.business_name}</a> <span className="muted">{m.prospect_ref} · {statusOf(m.status).label}{m.km != null ? ` · ${Math.round(m.km * 1000)} m away` : ""}</span></li>
              ))}
            </ul>
            <button type="button" className="btn small ghost" onClick={(e) => submit(e, true)} disabled={busy}>It's a different business, add it</button>
          </div>
        )}
        {err && <p className="form-err">{err}</p>}
        <button type="submit" className="btn block" style={{ marginTop: 14 }} disabled={busy}>{busy ? "Saving…" : "Add prospect"}</button>
      </form>
    </>
  );
}

// ── Items the server refused (e.g. an offline add that looks like a duplicate)
function Blocked({ items, onOpen, flash }) {
  return (
    <div className="fx-panel fx-blocked">
      {items.map((i) => (
        <div key={i.id} className="fx-hist">
          <b>{i.label || "Change"}</b>
          <span className="form-err" style={{ margin: "4px 0" }}>{i.error}</span>
          {i.reply?.matches?.length > 0 && (
            <span className="muted">Possible match: {i.reply.matches.map((m) => <a key={m.prospect_id} href={`#p/${m.prospect_id}`} style={{ marginRight: 8 }} onClick={() => onOpen(m.prospect_id)}>{m.business_name}</a>)}</span>
          )}
          <div className="fx-actions">
            {i.reply?.matches?.length > 0
              ? <button type="button" className="btn small ghost" onClick={async () => { await retry(i.id, { force: true }); flash("Sending…"); }}>It's different, add it</button>
              : <button type="button" className="btn small ghost" onClick={async () => { await retry(i.id); flash("Sending…"); }}>Try again</button>}
            <button type="button" className="btn small ghost" onClick={() => { if (window.confirm("Discard this change? It hasn't reached the server.")) discard(i.id); }}>Discard</button>
          </div>
        </div>
      ))}
    </div>
  );
}
