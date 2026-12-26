import { NextResponse } from "next/server";
import { PORTAL_HOME } from "@/lib/config";

export const dynamic = "force-dynamic";

// Every API call on the old address once it's closed (next.config.mjs).
const gone = () => NextResponse.json({ error: `freshDRIP ordering has moved to ${PORTAL_HOME.host}. Please open it there.`, movedTo: PORTAL_HOME.url }, { status: 410 });
export const GET = gone;
export const POST = gone;
export const PUT = gone;
export const PATCH = gone;
export const DELETE = gone;
