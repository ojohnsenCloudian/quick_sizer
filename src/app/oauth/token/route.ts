// OAuth 2.0 Token Endpoint
// Issues a long-lived bearer token for any valid code exchange.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  // Accept any code — we don't store codes so we can't validate them.
  // The authorization endpoint already auto-approved; reaching here means
  // the client completed the redirect flow correctly.
  let grantType = "authorization_code";
  try {
    const ct = request.headers.get("content-type") ?? "";
    if (ct.includes("application/x-www-form-urlencoded")) {
      const text = await request.text();
      const params = new URLSearchParams(text);
      grantType = params.get("grant_type") ?? grantType;
    } else {
      const body = await request.json();
      grantType = body?.grant_type ?? grantType;
    }
  } catch {
    // ignore parse errors
  }

  if (grantType !== "authorization_code") {
    return Response.json(
      { error: "unsupported_grant_type" },
      { status: 400, headers: CORS }
    );
  }

  const accessToken = crypto.randomUUID().replace(/-/g, "");

  return Response.json(
    {
      access_token: accessToken,
      token_type: "Bearer",
      // 1-year expiry — clients should re-auth if token is rejected.
      expires_in: 31_536_000,
      scope: "mcp",
    },
    { headers: CORS }
  );
}
