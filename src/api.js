import { authClient, getLastAuthRequestUrl } from "./authClient.js";

// Neon documents getSession() as the browser-client path for retrieving
// the JWT. The JWT is returned in data.session.token.
export async function getAuthToken() {
  let token;
  try {
    const result = await authClient.getSession();
    if (result?.error) throw result.error;
    token = result?.data?.session?.token;
  } catch (error) {
    let endpoint = getLastAuthRequestUrl();
    try {
      const parsed = new URL(endpoint);
      endpoint = parsed.origin + parsed.pathname;
    } catch {}
    throw new Error(`Neon session token request failed before reaching TaskPilot API: ${error?.message || "Unknown authentication error"} | Auth endpoint: ${endpoint}`);
  }
  if (!token) {
    let endpoint = getLastAuthRequestUrl();
    try {
      const parsed = new URL(endpoint);
      endpoint = parsed.origin + parsed.pathname;
    } catch {}
    throw new Error(`Neon returned no session JWT. Please sign in again. | Auth endpoint: ${endpoint}`);
  }
  return token;
}

export async function apiFetch(path, options = {}) {
  const token = await getAuthToken();
  const headers = {
    "Content-Type": "application/json",
    Authorization: "Bearer " + token,
    ...(options.headers || {})
  };
  const response = await fetch(path, { ...options, headers });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${data?.error || "The request could not be completed."} (HTTP ${response.status} ${options.method || "GET"} ${path})`);
  return data;
}
