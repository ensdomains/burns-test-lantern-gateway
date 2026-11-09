/** The gateway's requests and responses, independent of the HTTP server that carries them. */

export interface GatewayRequest {
  readonly method: string;
  /** Path without the query string. */
  readonly path: string;
  readonly query: URLSearchParams;
  /** Header names in lower case. */
  readonly headers: Readonly<Record<string, string | undefined>>;
  /** The parsed JSON body, if there was one. */
  readonly body?: unknown;
}

export interface GatewayResponse {
  readonly status: number;
  readonly body: unknown;
}

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The JSON object a request carried, or a 400. */
export function objectBody(req: GatewayRequest): Record<string, unknown> {
  if (typeof req.body !== "object" || req.body === null || Array.isArray(req.body)) {
    throw new HttpError(400, "expected a JSON object");
  }
  return req.body as Record<string, unknown>;
}
