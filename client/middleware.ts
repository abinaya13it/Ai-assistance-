
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  // Authentication is handled by the frontend AuthContext
  // and ProtectedRoute using the backend /api/auth/me endpoint.
  //
  // Do not check auth_token here because the authentication
  // cookie belongs to the Render backend, not the Vercel frontend.

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/interview/:path*",
    "/mentor/:path*",
    "/admin/:path*",
    "/security/:path*",
    "/arena/:path*",
    "/recruiter/:path*",
  ],
};
