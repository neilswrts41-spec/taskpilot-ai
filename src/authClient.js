import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

let lastAuthRequestUrl = "No Neon Auth request was captured";

export function getLastAuthRequestUrl() {
  return lastAuthRequestUrl;
}

export const authClient = createAuthClient(import.meta.env.VITE_NEON_AUTH_URL, {
  adapter: BetterAuthReactAdapter({
    fetchOptions: {
      credentials: "include",
      onRequest: (request) => {
        try {
          lastAuthRequestUrl = String(request?.url || request?.request?.url || "Unknown Neon Auth request URL");
        } catch {
          lastAuthRequestUrl = "Neon Auth request URL could not be read";
        }
      }
    }
  })
});
