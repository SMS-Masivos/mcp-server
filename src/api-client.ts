import {
  SmsmasivosError,
  AuthError,
  RateLimitError,
  DailyRateLimitError,
  NetworkError,
  TimeoutError,
} from "./errors.js";
import { USER_AGENT } from "./version.js";

const DEFAULT_BASE_URL = "https://api.smsmasivos.com.mx";
const DEFAULT_TIMEOUT = 30_000;
// Un 429 que pide esperar más que esto no se duerme: se devuelve el error con su Retry-After.
const MAX_RETRY_WAIT_SECONDS = 10;

export interface ApiClientConfig {
  apiKey: string;
  baseUrl?: string;
  cfAccessClientId?: string;
  cfAccessClientSecret?: string;
  /**
   * IP del usuario final cuando este cliente corre dentro de un servidor intermedio (el Worker
   * remoto): la API solo ve la IP de salida del intermediario. Se manda como `X-MCP-Client-IP`.
   * Cualquiera puede poner ese encabezado: quien lo lee debe aceptarlo solo si la petición viene
   * del Worker (p. ej. por `cf-worker` y la credencial de Access). Una IP inválida se descarta.
   */
  clientIp?: string;
  /**
   * Firma de `clientIp` para quien la verifica (api): `timestamp` en segundos y `signature`, HMAC-SHA256
   * hex de `v1|<ip>|<timestamp>` con el secreto que comparten el Worker y api. Se manda como
   * `X-MCP-Client-IP-Ts` y `X-MCP-Client-IP-Sig`, solo junto con una `clientIp` válida; la firma la calcula
   * quien tiene el secreto, esta librería solo la reenvía.
   */
  clientIpProof?: { timestamp: string; signature: string };
  timeout?: number;
}

export interface ApiCallOptions {
  timeout?: number;
  method?: "GET" | "POST" | "DELETE";
  /**
   * Modo status-aware: en vez de mapear 401→AuthError / reintentar en 429 / lanzar en
   * `success:false`, devuelve `{ status, body }` crudo y deja que el caller ramifique sobre
   * el HTTP code. Requerido por los endpoints v2 (p. ej. OTP) cuyo contrato ES el status
   * (401 = código incorrecto, 402 = saldo, 404/409/410/429 = estados de la verificación).
   * Los errores de red/timeout SÍ se siguen lanzando (el retry de timeout es solo para GET).
   */
  raw?: boolean;
}

export interface RawResponse {
  status: number;
  body: Record<string, unknown>;
}

export type ApiCall = <T>(
  endpoint: string,
  params?: Record<string, unknown>,
  opts?: ApiCallOptions,
) => Promise<T>;

export function createApiClient(config: ApiClientConfig): ApiCall {
  const baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
  const defaultTimeout = config.timeout ?? DEFAULT_TIMEOUT;

  async function apiCall<T>(
    endpoint: string,
    params?: Record<string, unknown>,
    opts?: ApiCallOptions,
  ): Promise<T> {
    const timeout = opts?.timeout ?? defaultTimeout;
    const method = opts?.method ?? "POST";
    const raw = opts?.raw ?? false;
    return executeWithRetry<T>(
      baseUrl,
      endpoint,
      config.apiKey,
      timeout,
      method,
      raw,
      params,
      config.cfAccessClientId,
      config.cfAccessClientSecret,
      clientIpHeaders(config.clientIp, config.clientIpProof),
    );
  }

  return apiCall;
}

async function executeWithRetry<T>(
  baseUrl: string,
  endpoint: string,
  apiKey: string,
  timeout: number,
  method: "GET" | "POST" | "DELETE",
  raw: boolean,
  params?: Record<string, unknown>,
  cfAccessClientId?: string,
  cfAccessClientSecret?: string,
  clientIpHdrs?: Record<string, string>,
  attempt: number = 1,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
      apikey: apiKey,
    };
    if (cfAccessClientId && cfAccessClientSecret) {
      headers["CF-Access-Client-Id"] = cfAccessClientId;
      headers["CF-Access-Client-Secret"] = cfAccessClientSecret;
    }

    if (clientIpHdrs) Object.assign(headers, clientIpHdrs);

    const url = method === "GET"
      ? `${baseUrl}${endpoint}${buildQueryString({ source: "mcp", ...params })}`
      : `${baseUrl}${endpoint}`;

    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal,
    };
    if (method !== "GET") {
      init.body = JSON.stringify({ source: "mcp", ...params });
    }

    const response = await fetch(url, init);

    clearTimeout(timer);

    // Modo status-aware (v2): NO interceptar 401/429 ni lanzar en success:false.
    // El caller ramifica sobre el HTTP code. Solo se parsea el body y se devuelve crudo.
    if (raw) {
      let rawBody: Record<string, unknown>;
      try {
        rawBody = (await response.json()) as Record<string, unknown>;
      } catch {
        throw new NetworkError("Respuesta inválida de la API (JSON malformado)");
      }
      return { status: response.status, body: rawBody } as T;
    }

    if (response.status === 401) {
      throw new AuthError();
    }

    if (response.status === 429) {
      const retryAfterHeader = parseInt(response.headers.get("Retry-After") ?? "", 10);
      const retryAfter = Number.isNaN(retryAfterHeader) ? undefined : retryAfterHeader;
      let rateBody: { code?: unknown; limit?: unknown } | null = null;
      try {
        rateBody = (await response.json()) as { code?: unknown; limit?: unknown };
      } catch {
        rateBody = null;
      }
      // Cupo diario del Worker: no se duerme el Retry-After (llega a horas) ni se reintenta.
      if (rateBody?.code === "rate_limit_daily") {
        throw new DailyRateLimitError(
          retryAfter,
          typeof rateBody.limit === "number" ? rateBody.limit : undefined,
        );
      }
      const wait = retryAfter ?? 2;
      if (attempt < 2 && wait <= MAX_RETRY_WAIT_SECONDS) {
        await sleep(wait * 1000);
        return executeWithRetry<T>(
          baseUrl,
          endpoint,
          apiKey,
          timeout,
          method,
          raw,
          params,
          cfAccessClientId,
          cfAccessClientSecret,
          clientIpHdrs,
          attempt + 1,
        );
      }
      throw new RateLimitError(retryAfter);
    }

    let body: Record<string, unknown>;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new NetworkError("Respuesta inválida de la API (JSON malformado)");
    }

    if (body.success === false) {
      throw SmsmasivosError.fromApiResponse(
        body as { success: boolean; message?: string; code?: string; status?: number },
      );
    }

    return body as T;
  } catch (error) {
    clearTimeout(timer);

    if (error instanceof SmsmasivosError) {
      throw error;
    }

    if (error instanceof DOMException && error.name === "AbortError") {
      // Solo GET: un POST/DELETE cortado por tiempo pudo llegar a la API (cobrar, enviar). ⇒ api#366
      if (method === "GET" && attempt < 2) {
        return executeWithRetry<T>(
          baseUrl,
          endpoint,
          apiKey,
          timeout,
          method,
          raw,
          params,
          cfAccessClientId,
          cfAccessClientSecret,
          clientIpHdrs,
          attempt + 1,
        );
      }
      throw new TimeoutError();
    }

    if (error instanceof TypeError) {
      throw new NetworkError(error.message);
    }

    throw new NetworkError(String(error));
  }
}

// Solo una IPv4 o IPv6 literal válida; cualquier otra cosa se descarta (nunca llega al encabezado).
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
function sanitizeClientIp(ip?: string): string | undefined {
  if (!ip || ip.length > 45 || !/^[0-9a-fA-F:.]+$/.test(ip)) return undefined;
  if (!ip.includes(":")) return IPV4.test(ip) ? ip : undefined;
  try {
    // El parser de URL rechaza lo que no es IPv6 literal; el filtro de arriba impide inyectar otra cosa.
    return new URL(`http://[${ip}]/`).hostname ? ip : undefined;
  } catch {
    return undefined;
  }
}

// Encabezados de la IP del cliente. La firma solo viaja con una IP válida y con su formato exacto
// (segundos de hasta 11 dígitos y 64 hex en minúscula): lo demás se descarta, nunca llega al encabezado.
function clientIpHeaders(
  ip?: string,
  proof?: { timestamp: string; signature: string },
): Record<string, string> | undefined {
  const clean = sanitizeClientIp(ip);
  if (!clean) return undefined;
  const out: Record<string, string> = { "X-MCP-Client-IP": clean };
  if (proof && /^\d{1,11}$/.test(proof.timestamp) && /^[0-9a-f]{64}$/.test(proof.signature)) {
    out["X-MCP-Client-IP-Ts"] = proof.timestamp;
    out["X-MCP-Client-IP-Sig"] = proof.signature;
  }
  return out;
}

function buildQueryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    search.append(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
