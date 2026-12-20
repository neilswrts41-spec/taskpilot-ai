import { createRemoteJWKSet, jwtVerify } from "jose";

let cachedJwks;
let cachedJwksUrl = "";

export async function requireAuth(req, res, next) {
  if (req.app.locals.skipAuthForTests === true) {
    if (req.app.locals.testAuthUser) req.authUser = req.app.locals.testAuthUser;
    return next();
  }

  const authorization = req.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return res.status(401).json({ error: "Authentication is required." });

  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!jwksUrl || !authBaseUrl) return res.status(503).json({ error: "Authentication is not configured." });

  // Neon Auth's JWT issuer is the Auth service origin, not the branch
  // endpoint path (for example, /taskpilot/auth).
  let issuer;
  try {
    issuer = new URL(authBaseUrl).origin;
  } catch {
    return res.status(503).json({ error: "Authentication is not configured correctly." });
  }

  try {
    if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
      cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
      cachedJwksUrl = jwksUrl;
    }
    const { payload } = await jwtVerify(token, cachedJwks, { issuer });
    if (typeof payload.sub !== "string" || !payload.sub) {
      return res.status(401).json({ error: "The session token is invalid." });
    }
    req.authUser = {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "",
      name: typeof payload.name === "string" ? payload.name : ""
    };
    return next();
  } catch {
    return res.status(401).json({ error: "Your session is invalid or has expired. Please sign in again." });
  }
}
