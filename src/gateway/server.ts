/** Carries the gateway over HTTP: a Node server, or a `fetch` that calls it in process. */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Gateway } from "./gateway.ts";
import type { GatewayRequest } from "./http.ts";

const MAX_BODY = 64 * 1024;

function toRequest(
  method: string,
  url: URL,
  headers: Record<string, string | undefined>,
  text: string,
): GatewayRequest {
  let body: unknown;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
  }
  return { method, path: url.pathname, query: url.searchParams, headers, body };
}

async function readBody(req: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Error("request body too large");
  }
  return text;
}

export function listen(gateway: Gateway, port: number): Server {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://gateway");
      const headers: Record<string, string | undefined> = {};
      for (const [name, value] of Object.entries(req.headers)) {
        headers[name] = Array.isArray(value) ? value.join(", ") : value;
      }
      const reply = await gateway(
        toRequest(req.method ?? "GET", url, headers, await readBody(req)),
      );
      res.writeHead(reply.status, { "content-type": "application/json" });
      res.end(JSON.stringify(reply.body));
    } catch {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "bad request" }));
    }
  });
  server.listen(port);
  return server;
}

/** A `fetch` that answers from the gateway in this process, for tests and embedding. */
export function inProcessFetch(gateway: Gateway): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const headers: Record<string, string | undefined> = {};
    request.headers.forEach((value, name) => {
      headers[name] = value;
    });
    const reply = await gateway(
      toRequest(request.method, new URL(request.url), headers, await request.text()),
    );
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  };
}
