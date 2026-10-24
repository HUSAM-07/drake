// OpenRouter OAuth (PKCE): the browser keeps the verifier, OpenRouter sends back a code,
// and the server trades code + verifier for a key, so the key itself never reaches this page.
const VERIFIER = "shipwith:openrouter-verifier";

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const openRouterCallbackUrl = () => `${location.origin}/app/connect/openrouter`;

export async function startOpenRouterConnect(authUrl: string): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(VERIFIER, verifier);
  const url = new URL(authUrl);
  url.searchParams.set("callback_url", openRouterCallbackUrl());
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("key_label", "shipwith");
  location.assign(url.toString());
}

/** The verifier saved by startOpenRouterConnect, removed as it's read (codes are single-use). */
export function takeOpenRouterVerifier(): string | null {
  const v = sessionStorage.getItem(VERIFIER);
  sessionStorage.removeItem(VERIFIER);
  return v;
}
