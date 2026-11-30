"use client";

import { useState } from "react";

export default function IssueClient({ sale }) {
  const [dn, setDn] = useState(sale.dnId ? { dn_id: sale.dnId, dn_number: sale.dnNumber } : null);
  const [handover, setHandover] = useState("collected");
  const [f, setF] = useState({ delivery_address: "", site_contact: sale.customer === "Walk-in" ? "" : sale.customer, site_phone: sale.phone || "", customer_po: "", vehicle_reg: "", driver_name: "", notes: "", received_by: sale.customer === "Walk-in" ? "" : sale.customer });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  if (sale.voided) return <p className="form-err">This sale was voided: no delivery note.</p>;

  async function issue(e) {
    e.preventDefault();
    setErr("");
    if (handover === "delivery" && !f.delivery_address.trim()) return setErr("Enter the delivery address.");
    if (handover === "collected" && !f.received_by.trim()) return setErr("Who took the goods? Enter the customer's name.");
    setBusy(true);
    try {
      const body = Object.fromEntries(Object.entries({ ...f, transaction_id: sale.id, handover }).map(([k, v]) => [k, typeof v === "string" ? v.trim() || undefined : v]));
      const r = await fetch("/api/staff/erp/field-sales/delivery-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) return window.location.assign(`/staff/login?next=/staff/notes/issue?sale=${sale.id}`);
      if (!r.ok) throw new Error(d.error || "Couldn't issue the delivery note");
      setDn(d.delivery_note);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  if (dn) {
    return (
      <section className="panel">
        <p style={{ marginTop: 0 }}><b>{dn.dn_number}</b> {dn.status === "issued" ? "issued: deliver it, then confirm under Delivery notes." : "is on this sale."}</p>
        <a className="btn block" href={`/api/staff/erp/field-sales/delivery-notes/${dn.dn_id}/pdf`} target="_blank" rel="noopener">Open / print {dn.dn_number}</a>
        <p style={{ marginBottom: 0 }}><a href="/staff/notes">All delivery notes</a> · <a href="/staff/sales">Back to sales</a></p>
      </section>
    );
  }

  return (
    <form className="panel" onSubmit={issue} noValidate>
      <h2>How did the goods leave?</h2>
      <div className="chips">
        <button type="button" className={handover === "collected" ? "pal" : ""} onClick={() => setHandover("collected")}>Customer took them</button>
        <button type="button" className={handover === "delivery" ? "pal" : ""} onClick={() => setHandover("delivery")}>We deliver(ed)</button>
      </div>
      {handover === "collected" ? (
        <label className="field"><span>Taken by</span><input value={f.received_by} onChange={set("received_by")} placeholder="Customer's name" /></label>
      ) : (
        <>
          <label className="field"><span>Deliver to (address)</span><input value={f.delivery_address} onChange={set("delivery_address")} placeholder="Plot, street, town" /></label>
          <div className="grid2">
            <label className="field"><span>Site contact</span><input value={f.site_contact} onChange={set("site_contact")} /></label>
            <label className="field"><span>Contact phone</span><input inputMode="tel" value={f.site_phone} onChange={set("site_phone")} /></label>
            <label className="field"><span>Customer PO <i>(optional)</i></span><input value={f.customer_po} onChange={set("customer_po")} /></label>
            <label className="field"><span>Vehicle reg <i>(optional)</i></span><input value={f.vehicle_reg} onChange={set("vehicle_reg")} /></label>
            <label className="field"><span>Driver <i>(optional)</i></span><input value={f.driver_name} onChange={set("driver_name")} /></label>
          </div>
          <p className="muted" style={{ fontSize: ".82rem" }}>Already delivered? Issue it, then confirm delivery (who signed) under Delivery notes.</p>
        </>
      )}
      <label className="field"><span>Notes <i>(optional)</i></span><input value={f.notes} onChange={set("notes")} placeholder={handover === "collected" ? "e.g. issued after the sale on request" : ""} /></label>
      {err && <p className="form-err">{err}</p>}
      <button className="btn block" disabled={busy}>{busy ? "Issuing…" : "Issue delivery note"}</button>
    </form>
  );
}
