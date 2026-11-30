import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { kwacha } from "@/lib/pricing";
import StaffBar from "../../StaffBar";
import IssueClient from "./IssueClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "freshDRIP · Issue delivery note" };

// Issue a delivery note for an older sale that doesn't have one
// (sales since 30 Nov 2026 get theirs automatically).
export default async function IssueNote({ searchParams }) {
  const id = String(searchParams?.sale || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = sql();
  const [s] = await db`
    SELECT st.transaction_id, st.receipt_number, st.transaction_date, st.status, st.customer_phone,
           ROUND(COALESCE(st.total_amount_zmw, 0), 2) AS total_zmw,
           COALESCE(c.trading_name, NULLIF(st.customer_name, ''), 'Walk-in') AS customer,
           dn.dn_id, dn.dn_number
      FROM sales_transactions st
      LEFT JOIN customers c ON c.customer_id = st.customer_id
      LEFT JOIN delivery_notes dn ON dn.transaction_id = st.transaction_id AND dn.status <> 'void'
     WHERE st.transaction_id = ${id}`;
  if (!s) notFound();
  return (
    <div className="staff">
      <StaffBar current="notes" />
      <main className="wrap pos" style={{ maxWidth: 640 }}>
        <div className="page-head" style={{ paddingBottom: 6 }}>
          <span className="label">Delivery note</span>
          <h1>{s.receipt_number}</h1>
          <p className="muted">{s.customer} · {kwacha(s.total_zmw)} · {new Date(s.transaction_date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lusaka" })}</p>
        </div>
        <IssueClient sale={{ id: s.transaction_id, customer: s.customer, phone: s.customer_phone, voided: String(s.status).trim() !== "completed", dnId: s.dn_id, dnNumber: s.dn_number }} />
      </main>
    </div>
  );
}
