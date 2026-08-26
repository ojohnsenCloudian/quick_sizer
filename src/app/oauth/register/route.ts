// OAuth 2.0 Dynamic Client Registration (RFC 7591)
// Accepts any client registration — this is an internal tool with no sensitive data.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  let redirectUris: string[] = [];
  try {
    const body = await request.json();
    redirectUris = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  } catch {
    // body is optional
  }

  const clientId = `qsizer_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const clientSecret = crypto.randomUUID().replace(/-/g, "");

  return Response.json(
    {
      client_id: clientId,
      client_secret: clientSecret,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      redirect_uris: redirectUris,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: CORS }
  );
}
