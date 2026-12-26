import ResetPin from "./ResetPin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a new PIN · freshDRIP" };

// Landing page for the emailed PIN reset link (?t=...). The token is checked
// when the new PIN is submitted (app/api/auth/reset-pin).
export default function Page({ searchParams }) {
  return (
    <main className="wrap" style={{ display: "flex", justifyContent: "center", paddingTop: 32, paddingBottom: 48 }}>
      <ResetPin token={String(searchParams?.t || "")} />
    </main>
  );
}
