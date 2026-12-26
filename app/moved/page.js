import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { PORTAL_HOME } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "freshDRIP ordering has moved · orders.vilag.io",
  description: "freshDRIP ordering now lives at orders.vilag.io, and it works on mobile data.",
  robots: { index: false, follow: false },
};

// Shown for every page on the old address (*.vercel.app) once
// PORTAL_OLD_HOST_PAGE=moved is set there (see next.config.mjs). On the new
// address this page isn't needed, so it sends people home.
export default async function Moved() {
  const host = headers().get("x-forwarded-host") || headers().get("host") || "";
  if (!host.endsWith(".vercel.app") && !host.startsWith("localhost") && !host.startsWith("127.")) redirect("/");
  const qr = await QRCode.toString(`${PORTAL_HOME.url}/`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1a40", light: "#ffffff00" } });

  return (
    <main className="mv">
      <style>{`
        .mv { min-height: 100vh; background: #f6f2e8; color: #0b1a40; font-family: Jost, system-ui, sans-serif; display: flex; justify-content: center; padding: 20px 16px 40px; }
        .mv-wrap { width: 100%; max-width: 520px; display: flex; flex-direction: column; gap: 18px; }
        .mv-logo { display: block; width: 150px; height: auto; margin: 6px auto 0; }
        .mv-hero { position: relative; border-radius: 22px; overflow: hidden; background: #0b1a40; color: #fff; box-shadow: 0 18px 40px rgba(11, 26, 64, .22); animation: mv-in .6s ease-out both; }
        .mv-hero img { display: block; width: 100%; height: 250px; object-fit: cover; object-position: center 30%; }
        .mv-media { position: relative; }
        .mv-media .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(11,26,64,0) 35%, rgba(11,26,64,.7) 72%, #0b1a40 100%); }
        .mv-copy { position: relative; margin-top: -58px; padding: 0 22px 24px; }
        .mv-eyebrow { font-size: .9rem; font-weight: 500; letter-spacing: .04em; color: #efd261; }
        .mv h1 { margin: 6px 0 0; font-family: 'Bodoni Moda', Georgia, serif; font-weight: 500; font-size: 2.5rem; line-height: 1.02; }
        .mv-lead { margin: 10px 0 0; font-size: 1.02rem; line-height: 1.5; color: #dfe6f7; }
        .mv-lead b { color: #fff; }
        .mv-go { position: relative; display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 18px; min-height: 56px; border-radius: 14px; background: #efd261; color: #0b1a40; font-weight: 700; font-size: 1.08rem; text-decoration: none; }
        .mv-go::after { content: ""; position: absolute; inset: -4px; border-radius: 18px; border: 2px solid rgba(239,210,97,.6); animation: mv-pulse 2.2s ease-out infinite; }
        .mv-go:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
        .mv-url { margin-top: 10px; text-align: center; font-size: .92rem; color: #c9d3ee; }
        .mv-card { background: #fff; border-radius: 18px; padding: 18px 20px; box-shadow: 0 4px 18px rgba(11,26,64,.06); animation: mv-in .6s ease-out .12s both; }
        .mv-card h2 { margin: 0; font-size: .78rem; font-weight: 600; letter-spacing: .2em; text-transform: uppercase; color: #8f7140; }
        .mv-steps { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
        .mv-steps li { display: grid; grid-template-columns: 34px 1fr; gap: 12px; align-items: start; font-size: .98rem; line-height: 1.45; }
        .mv-steps .n { width: 34px; height: 34px; border-radius: 50%; background: #0b1a40; color: #efd261; display: flex; align-items: center; justify-content: center; font-family: 'Bodoni Moda', Georgia, serif; font-size: 1.05rem; }
        .mv-steps b { display: block; }
        .mv-steps span { color: #4b5876; }
        .mv-qr { display: grid; grid-template-columns: 112px 1fr; gap: 16px; align-items: center; }
        .mv-qr .code { width: 112px; height: 112px; padding: 8px; background: #fff; border: 1px solid #e6dfcf; border-radius: 12px; }
        .mv-qr .code svg { display: block; width: 100%; height: 100%; }
        .mv-qr p { margin: 6px 0 0; font-size: .95rem; line-height: 1.45; color: #4b5876; }
        .mv-foot { text-align: center; font-size: .9rem; line-height: 1.6; color: #4b5876; animation: mv-in .6s ease-out .24s both; }
        .mv-foot a { color: #0b1a40; font-weight: 600; }
        .mv-foot .sign { margin-top: 8px; font-family: 'Bodoni Moda', Georgia, serif; font-style: italic; color: #0b1a40; }
        @keyframes mv-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes mv-pulse { 0% { opacity: .9; transform: scale(1); } 100% { opacity: 0; transform: scale(1.06); } }
        @media (prefers-reduced-motion: reduce) { .mv-hero, .mv-card, .mv-foot, .mv-go::after { animation: none; } }
        @media (max-width: 380px) { .mv h1 { font-size: 2.1rem; } .mv-qr { grid-template-columns: 1fr; } }
      `}</style>
      <div className="mv-wrap">
        <img className="mv-logo" src="/brand/vilagio-logo.png" alt="Vilagio – Nothing Better" width="640" height="452" />

        <section className="mv-hero">
          <div className="mv-media">
            <img src="/brand/bottle-top.jpg" alt="A chilled freshDRIP 500ml bottle" width="900" height="566" />
            <div className="shade" aria-hidden="true"></div>
          </div>
          <div className="mv-copy">
            <div className="mv-eyebrow">fresh<span style={{ fontWeight: 700 }}>DRIP</span> online ordering</div>
            <h1>We&apos;ve moved.</h1>
            <p className="mv-lead">Ordering now lives at <b>{PORTAL_HOME.host}</b>, and it works on mobile data as well as Wi-Fi. This old address is closed.</p>
            <a className="mv-go" href={PORTAL_HOME.url}>Open {PORTAL_HOME.host} <span aria-hidden="true">→</span></a>
            <div className="mv-url">or type <b>{PORTAL_HOME.host}</b> into your browser</div>
          </div>
        </section>

        <section className="mv-card">
          <h2>Three things to know</h2>
          <ol className="mv-steps">
            <li><span className="n">1</span><div><b>Same login.</b><span>Sign in with the same phone number and PIN. Your orders and account are all there.</span></div></li>
            <li><span className="n">2</span><div><b>Forgot your PIN?</b><span>Tap &ldquo;Forgot your PIN? Reset it&rdquo; on the sign-in screen. You keep the same number.</span></div></li>
            <li><span className="n">3</span><div><b>Save the new address.</b><span>Add {PORTAL_HOME.host} to your home screen or bookmarks, and delete the old one.</span></div></li>
          </ol>
        </section>

        <section className="mv-card mv-qr">
          <div className="code" role="img" aria-label={`QR code for ${PORTAL_HOME.host}`} dangerouslySetInnerHTML={{ __html: qr }} />
          <div>
            <h2>On a computer?</h2>
            <p>Scan this with your phone camera to open {PORTAL_HOME.host} there.</p>
          </div>
        </section>

        <footer className="mv-foot">
          Questions, or rather order by phone? Call <a href="tel:+260571403871" style={{ whiteSpace: "nowrap" }}>+260 571 403 871</a> or email <a href="mailto:sales@vilag.io">sales@vilag.io</a>.
          <div className="sign">Pure Water. Pure Growth. Pure Success.</div>
        </footer>
      </div>
    </main>
  );
}
