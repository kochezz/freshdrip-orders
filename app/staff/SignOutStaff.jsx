"use client";

export default function SignOutStaff() {
  async function out() {
    try { await fetch("/api/staff/logout", { method: "POST" }); } catch {}
    // Prospect data kept on the phone for offline use belongs to this sign-in.
    // Changes still waiting to send stay, so a quick sign-out doesn't lose a visit.
    try {
      for (const k of ["fd_prospects_v1", "fd_prospect_hist_v1"]) localStorage.removeItem(k);
      if ("caches" in window) await caches.delete("fd-staff-pages");
    } catch {}
    window.location.assign("/staff/login");
  }
  return (
    <button type="button" onClick={out} style={{ background: "none", border: 0, padding: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", font: "inherit" }}>
      Sign out
    </button>
  );
}
