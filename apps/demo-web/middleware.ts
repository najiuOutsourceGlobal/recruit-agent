import { NextResponse, type NextRequest } from "next/server";

/**
 * Simple password for the hosted demo: set DEMO_PASSWORD and every page and API route asks for it
 * (browser sign-in box, any username). Unset, the demo is open, as in local development.
 */
export function middleware(req: NextRequest) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) return NextResponse.next();

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = atob(header.slice(6));
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (safeEqual(given, password)) return NextResponse.next();
  }
  return new NextResponse("Password required", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="Recruit agent demo", charset="UTF-8"' },
  });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const config = {
  // Everything except Next's static build files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
