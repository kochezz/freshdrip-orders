"use client";

import { useCallback, useEffect, useState } from "react";

const fmt = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lusaka" }) : "—");
const fmtT = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lusaka" }) : "");

function Status({ n }) {
  if (n.status === "void") return <span className="pill cancelled">Void</span>;
  if (n.status === "delivered") return <span className="pill delivered">{n.handover === "collected" ? "Handed over" : "Delivered"}</span>;
  return <span className="pill new">To deliver</span>;
}

export default function NotesClient() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null); // dn_id being confirmed
  const [received, setReceived] = useState("");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/staff/erp/field-sales/delivery-notes?limit=200");
      if (r.status === 401) return window.location.assign("/staff/login?next=/staff/notes");
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't load");
      setRows(d.delivery_notes || []);
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function confirm(e, n) {
    e.preventDefault();
    setFormErr("");
    if (!received.trim()) return setFormErr("Who received the goods? Enter the name of the person who signed.");
    setBusy(true);
    try {
      const r = await fetch(`/api/staff/erp/field-sales/delivery-notes/${n.dn_id}/deliver`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ received_by: received.trim(), remarks: remarks.trim() || undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't confirm delivery");
      setOpen(null); setReceived(""); setRemarks("");
      await load();
    } catch (e2) {
      setFormErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const toDeliver = (rows || []).filter((n) => n.status === "issued").length;

  return (
    <>
      <div className="page-head" style={{ paddingBottom: 6 }}>
        <span className="label">Sales</span>
        <h1>Delivery notes</h1>
        <p className="muted">
          Every phone sale gets one (DN-VTL-000001 onwards). Notes for goods the customer took at the sale close themselves;
          for deliveries, print, deliver, have the customer sign, then confirm here who received them.
          {rows && toDeliver > 0 ? <> <b>{toDeliver} to deliver.</b></> : null}
        </p>
      </div>
      {err && <p className="form-err">{err}</p>}
      {!rows ? <p className="muted">Loading…</p> : rows.length === 0 ? <p className="muted">No delivery notes yet.</p> : (
        <div className="tbl">
          <table>
            <thead><tr><th>Note</th><th>Date</th><th>Customer</th><th>Sale</th><th>By</th><th className="num">Units</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.map((n) => {
                const lines = Array.isArray(n.lines) ? n.lines : [];
                return [
                  <tr key={n.dn_id}>
                    <td><b>{n.dn_number}</b></td>
                    <td>{fmt(n.dispatch_date)}</td>
                    <td>{n.customer_name}{n.handover === "delivery" && n.delivery_address ? <div className="muted">{n.delivery_address}</div> : null}</td>
                    <td>{n.receipt_number || "—"}{n.portal_order_no ? <div className="muted">{n.portal_order_no}</div> : null}</td>
                    <td>{n.created_by_name || "—"}</td>
                    <td className="num">{lines.reduce((s, l) => s + Number(l.units || 0), 0).toLocaleString()}</td>
                    <td>
                      <Status n={n} />
                      {n.status === "delivered" && <div className="muted" style={{ fontSize: ".78rem" }}>{n.received_by ? `to ${n.received_by}` : ""}{n.delivered_at ? ` · ${fmtT(n.delivered_at)}` : ""}{n.delivered_by_name && n.handover !== "collected" ? ` · confirmed by ${n.delivered_by_name}` : ""}</div>}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <a href={`/api/staff/erp/field-sales/delivery-notes/${n.dn_id}/pdf`} target="_blank" rel="noopener">Print</a>
                      {n.status === "issued" && (
                        <> · <button type="button" className="linkbtn" onClick={() => { setOpen(open === n.dn_id ? null : n.dn_id); setFormErr(""); setReceived(""); setRemarks(""); }}>Confirm delivered</button></>
                      )}
                    </td>
                  </tr>,
                  open === n.dn_id && (
                    <tr key={`${n.dn_id}-f`}>
                      <td colSpan={8}>
                        <form onSubmit={(e) => confirm(e, n)} noValidate className="grid2" style={{ alignItems: "end" }}>
                          <label className="field"><span>Received by (name on the signed note)</span><input autoFocus value={received} onChange={(e) => setReceived(e.target.value)} /></label>
                          <label className="field"><span>Remarks <i>(optional: shortages, damage)</i></span><input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
                          {formErr && <p className="form-err" style={{ gridColumn: "1 / -1" }}>{formErr}</p>}
                          <div style={{ display: "flex", gap: 8 }}>
                            <button className="btn small" disabled={busy}>{busy ? "Saving…" : `Confirm ${n.dn_number} delivered`}</button>
                            <button type="button" className="btn small ghost" onClick={() => setOpen(null)}>Cancel</button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
