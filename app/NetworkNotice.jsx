"use client";

import { useEffect, useState } from "react";
import { PORTAL_HOME } from "@/lib/config";

// On the old address (*.vercel.app), which some Zambian mobile networks can't
// reach, tell people the portal has moved and link to the same page on the
// new address. Hidden everywhere else, or once closed (remembered on this
// phone only).
const KEY = "fd-moved-notice";

export default function NetworkNotice() {
  const [link, setLink] = useState(null);
  useEffect(() => {
    let closed = false;
    try { closed = localStorage.getItem(KEY) === "1"; } catch {}
    const { hostname, pathname, search } = window.location;
    if (!closed && hostname.endsWith(".vercel.app") && pathname !== "/moved") setLink(`${PORTAL_HOME.url}${pathname}${search}`);
  }, []);
  if (!link) return null;
  const close = () => {
    try { localStorage.setItem(KEY, "1"); } catch {}
    setLink(null);
  };
  return (
    <div className="banner net-notice" role="status">
      <div className="wrap">
        <p>
          <b>We&apos;ve moved.</b> freshDRIP ordering is now at <a href={link}><b>{PORTAL_HOME.host}</b></a>, which also works on mobile data.
          Please use the new address and update your bookmark. You&apos;ll need to sign in again there.
        </p>
        <button type="button" onClick={close} aria-label="Close this notice">×</button>
      </div>
    </div>
  );
}
