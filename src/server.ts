import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Endereço próprio da UTM7 (ex.: utm7-m7.vercel.app): abre direto nela, com ícone e manifest dela.
const isUtm7Host = (url: URL) => url.hostname.startsWith("utm7");

async function asUtm7App(response: Response): Promise<Response> {
  if (!(response.headers.get("content-type") ?? "").includes("text/html")) return response;
  const html = (await response.text())
    .replaceAll("/manifest.webmanifest", "/utm7.webmanifest")
    .replaceAll("/favicon-32.png", "/utm7-icon-192.png")
    .replaceAll("/apple-touch-icon.png", "/utm7-icon-192.png")
    .replaceAll('content="Painel M7"', 'content="UTM7"');
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(html, { status: response.status, headers });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);
      if (isUtm7Host(url) && (url.pathname === "/" || url.pathname === "/inicio"))
        return Response.redirect(new URL("/utm7", url), 302);
      if (url.pathname.startsWith("/api/utm7/")) {
        const { utm7Proxy } = await import("./lib/utm7-proxy.server.mjs");
        return await utm7Proxy(request);
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      // A página /utm7 já sai do servidor com o manifest dela, para o "adicionar à tela inicial" abrir nela.
      return isUtm7Host(url) || url.pathname.startsWith("/utm7")
        ? await asUtm7App(normalized)
        : normalized;
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};

