"use client";

import { useEffect, useState } from "react";
import { NETWORK_NOTICE } from "@/lib/config";

// Tells people why the app may not load on mobile data and asks them to use
// Wi-Fi until the date in NETWORK_NOTICE. Hidden after that date, or once the
// person closes it (remembered on this phone only).
const KEY = `fd-network-notice-${NETWORK_NOTICE.until}`;

export default function NetworkNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const ends = new Date(`${NETWORK_NOTICE.until}T23:59:59+02:00`);
    let closed = false;
    try { closed = localStorage.getItem(KEY) === "1"; } catch {}
    setShow(new Date() <= ends && !closed);
  }, []);
  if (!show) return null;
  const close = () => {
    try { localStorage.setItem(KEY, "1"); } catch {}
    setShow(false);
  };
  return (
    <div className="banner net-notice" role="status">
      <div className="wrap">
        <p>
          <b>Trouble on mobile data?</b> Some mobile networks in Zambia currently can&apos;t connect to this app, even with a good signal.
          We&apos;re working with the networks and our hosting provider and aim to have it fixed by <b>{NETWORK_NOTICE.untilLabel}</b>.
          Until then, please use <b>Wi-Fi</b>, or order by phone on <a href="tel:+260571403871">0571 403 871</a>.
        </p>
        <button type="button" onClick={close} aria-label="Close this notice">×</button>
      </div>
    </div>
  );
}
