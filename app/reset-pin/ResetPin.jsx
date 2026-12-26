"use client";

import { useState } from "react";

export default function ResetPin({ token }) {
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const digits = (fn) => (e) => fn(e.target.value.replace(/\D/g, "").slice(0, 4));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const res = await fetch("/api/auth/reset-pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, pin, pinConfirm }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setErrors(data.errors || { form: data.error || "Something went wrong. Please try again." });
      window.location.href = "/shop";
    } catch {
      setErrors({ form: "Couldn't reach freshDRIP. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="gate-card">
        <h2>Reset link missing</h2>
        <p className="sub">Open the link from your reset email again, or <a href="/">go back to sign in</a> and ask for a new one.</p>
      </div>
    );
  }
  return (
    <form className="gate-card" onSubmit={submit} noValidate>
      <span className="label">PIN reset</span>
      <h2>Choose a new PIN</h2>
      <p className="sub">Pick 4 digits you'll remember. You'll be signed in straight away.</p>
      <label className="field">
        <span>New 4-digit PIN</span>
        <input className={`pin ${errors.pin ? "bad" : ""}`} type="password" inputMode="numeric" autoComplete="new-password" placeholder="••••" value={pin} onChange={digits(setPin)} />
        {errors.pin && <span className="err">{errors.pin}</span>}
      </label>
      <label className="field">
        <span>Type it again</span>
        <input className={`pin ${errors.pinConfirm ? "bad" : ""}`} type="password" inputMode="numeric" autoComplete="new-password" placeholder="••••" value={pinConfirm} onChange={digits(setPinConfirm)} />
        {errors.pinConfirm && <span className="err">{errors.pinConfirm}</span>}
      </label>
      {errors.form && <p className="form-err">{errors.form}</p>}
      <button className="btn block" style={{ marginTop: 16 }} disabled={busy}>{busy ? "Saving…" : "Save PIN and sign in"}</button>
      <p className="sub" style={{ marginTop: 14, fontSize: ".85rem" }}><a href="/">Back to sign in</a></p>
    </form>
  );
}
