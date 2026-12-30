import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApiClient } from "../src/api-client.js";
import { AuthError, ValidationError, RateLimitError, NetworkError, TimeoutError } from "../src/errors.js";
import { mockFetch } from "./setup.js";

function jsonResponse(body: object, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("createApiClient", () => {
  const apiCall = createApiClient({ apiKey: "test-key", timeout: 5000 });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends POST with apikey header and returns parsed body", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true, credit: 100 }));

    const result = await apiCall<{ credit: number }>("/credits/consult", { foo: "bar" });

    expect(result.credit).toBe(100);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.smsmasivos.com.mx/credits/consult",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ apikey: "test-key" }),
        body: JSON.stringify({ source: "mcp", foo: "bar" }),
      }),
    );
  });

  it("throws AuthError on HTTP 401", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: false }, 401));

    await expect(apiCall("/credits/consult")).rejects.toThrow(AuthError);
  });

  it("throws AuthError on success:false with code auth_01", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ success: false, message: "Unauthorized", code: "auth_01" }),
    );

    await expect(apiCall("/credits/consult")).rejects.toThrow(AuthError);
  });

  it("throws ValidationError on success:false with API message", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ success: false, message: "Número inválido", code: "sms_12" }),
    );

    const error = await apiCall("/sms/send").catch((e) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toBe("Número inválido");
    expect(error.code).toBe("sms_12");
  });

  it("retries once on HTTP 429 then throws RateLimitError", async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({}, 429, { "Retry-After": "0" }))
      .mockResolvedValueOnce(jsonResponse({}, 429, { "Retry-After": "0" }));

    await expect(apiCall("/credits/consult")).rejects.toThrow(RateLimitError);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("succeeds on retry after 429", async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({}, 429, { "Retry-After": "0" }))
      .mockResolvedValueOnce(jsonResponse({ success: true, credit: 50 }));

    const result = await apiCall<{ credit: number }>("/credits/consult");
    expect(result.credit).toBe(50);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("throws NetworkError on fetch failure", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(apiCall("/credits/consult")).rejects.toThrow(NetworkError);
  });

  it("throws NetworkError on malformed JSON", async () => {
    mockFetch.mockResolvedValueOnce(new Response("not json", { status: 200 }));

    const error = await apiCall("/credits/consult").catch((e) => e);
    expect(error).toBeInstanceOf(NetworkError);
    expect(error.message).toContain("JSON malformado");
  });

  it("throws TimeoutError on abort after retry", async () => {
    const apiCallShort = createApiClient({ apiKey: "test-key", timeout: 1 });

    mockFetch.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject(new DOMException("Aborted", "AbortError")), 10)),
    );

    await expect(apiCallShort("/credits/consult")).rejects.toThrow(TimeoutError);
  });

  it("does not retry a POST on timeout (it may have reached the API)", async () => {
    const apiCallShort = createApiClient({ apiKey: "test-key", timeout: 1 });
    mockFetch.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject(new DOMException("Aborted", "AbortError")), 10)),
    );

    await expect(apiCallShort("/reports/generate", {})).rejects.toThrow(TimeoutError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry a DELETE on timeout", async () => {
    const apiCallShort = createApiClient({ apiKey: "test-key", timeout: 1 });
    mockFetch.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject(new DOMException("Aborted", "AbortError")), 10)),
    );

    await expect(apiCallShort("/v2/otp", {}, { method: "DELETE", raw: true })).rejects.toThrow(TimeoutError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries a GET once on timeout", async () => {
    const apiCallShort = createApiClient({ apiKey: "test-key", timeout: 1 });
    mockFetch.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject(new DOMException("Aborted", "AbortError")), 10)),
    );

    await expect(apiCallShort("/contactlist/find", {}, { method: "GET" })).rejects.toThrow(TimeoutError);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("returns the GET retry result when the second attempt succeeds", async () => {
    const apiCallShort = createApiClient({ apiKey: "test-key", timeout: 1 });
    mockFetch
      .mockImplementationOnce(
        () => new Promise((_, reject) => setTimeout(() => reject(new DOMException("Aborted", "AbortError")), 10)),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: [] }), { status: 200 }));

    await expect(apiCallShort("/contactlist/find", {}, { method: "GET" })).resolves.toEqual({ success: true, data: [] });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe("apiCall GET method", () => {
  const apiCall = createApiClient({ apiKey: "test-key", timeout: 5000 });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses GET with querystring when method='GET'", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true, agendas: [] }));

    await apiCall("/contactlist/find", { name: "Clientes VIP" }, { method: "GET" });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/contactlist/find?"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("preserves source=mcp as query param in GET (critical for type_method=43 tracking)", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true, agendas: [] }));

    await apiCall("/contactlist/find", { name: "Test" }, { method: "GET" });

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain("source=mcp");
    expect(calledUrl).toContain("name=Test");
  });

  it("does not send a body on GET", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true }));

    await apiCall("/contactlist/find", { foo: "bar" }, { method: "GET" });

    const init = mockFetch.mock.calls[0][1] as RequestInit;
    expect(init.body).toBeUndefined();
  });

  it("encodes special characters in query string", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true }));

    await apiCall("/contactlist/find", { name: "Cli&entes VIP" }, { method: "GET" });

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain("name=Cli%26entes+VIP");
  });

  it("skips undefined and null params in querystring", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true }));

    await apiCall(
      "/contactlist/find",
      { name: "Test", optional: undefined, missing: null },
      { method: "GET" },
    );

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).not.toContain("optional");
    expect(calledUrl).not.toContain("missing");
    expect(calledUrl).toContain("name=Test");
  });

  it("defaults to POST when no method opt is passed (regression)", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true }));

    await apiCall("/credits/consult", { foo: "bar" });

    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.smsmasivos.com.mx/credits/consult",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ source: "mcp", foo: "bar" }),
      }),
    );
  });
});

describe("apiCall timeout override", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("respects per-call timeout override (uses opts.timeout, not config.timeout)", async () => {
    const apiCall = createApiClient({ apiKey: "test-key", timeout: 30_000 });
    let abortFiredAt = 0;

    mockFetch.mockImplementation((_url, init) => {
      const start = Date.now();
      return new Promise((_, reject) => {
        const signal = (init as RequestInit).signal as AbortSignal;
        signal.addEventListener("abort", () => {
          abortFiredAt = Date.now() - start;
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const promise = apiCall("/reports/generate", {}, { timeout: 50 });

    await expect(promise).rejects.toThrow(TimeoutError);
    // Date.now() redondea a ms: un temporizador de 50 puede medirse como 49.
    expect(abortFiredAt).toBeGreaterThanOrEqual(45);
    expect(abortFiredAt).toBeLessThan(500);
  });

  it("falls back to config timeout when opts.timeout not provided", async () => {
    const apiCall = createApiClient({ apiKey: "test-key", timeout: 50 });

    mockFetch.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) => {
          const signal = (init as RequestInit).signal as AbortSignal;
          signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );

    await expect(apiCall("/credits/consult")).rejects.toThrow(TimeoutError);
  });
});

describe("createApiClient clientIp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function headersSent(clientIp?: string) {
    mockFetch.mockResolvedValueOnce(jsonResponse({ success: true }));
    await createApiClient({ apiKey: "k", clientIp })("/credits/consult");
    return (mockFetch.mock.calls[0][1] as { headers: Record<string, string> }).headers;
  }

  it("manda X-MCP-Client-IP con una IPv4 o IPv6 válida", async () => {
    expect((await headersSent("203.0.113.7"))["X-MCP-Client-IP"]).toBe("203.0.113.7");
    vi.clearAllMocks();
    expect((await headersSent("2001:db8::1"))["X-MCP-Client-IP"]).toBe("2001:db8::1");
    vi.clearAllMocks();
    expect((await headersSent("::1"))["X-MCP-Client-IP"]).toBe("::1");
    vi.clearAllMocks();
    expect((await headersSent("::ffff:1.2.3.4"))["X-MCP-Client-IP"]).toBe("::ffff:1.2.3.4");
  });

  describe("firma de la IP (clientIpProof)", () => {
    const SIG = "a".repeat(64);
    async function sent(config: Record<string, unknown>) {
      vi.clearAllMocks();
      mockFetch.mockResolvedValueOnce(jsonResponse({ success: true }));
      await createApiClient({ apiKey: "k", ...config })("/credits/consult");
      return (mockFetch.mock.calls[0][1] as { headers: Record<string, string> }).headers;
    }

    it("manda ts y firma junto con la IP", async () => {
      const h = await sent({ clientIp: "203.0.113.7", clientIpProof: { timestamp: "1700000000", signature: SIG } });
      expect(h["X-MCP-Client-IP"]).toBe("203.0.113.7");
      expect(h["X-MCP-Client-IP-Ts"]).toBe("1700000000");
      expect(h["X-MCP-Client-IP-Sig"]).toBe(SIG);
    });

    it("sin IP válida no manda la firma", async () => {
      const h = await sent({ clientIp: "no-es-ip", clientIpProof: { timestamp: "1700000000", signature: SIG } });
      expect(h).not.toHaveProperty("X-MCP-Client-IP-Sig");
      expect(h).not.toHaveProperty("X-MCP-Client-IP-Ts");
    });

    it.each([
      ["ts con basura", "17000x", SIG],
      ["ts de 12 dígitos", "170000000000", SIG],
      ["firma corta", "1700000000", "a".repeat(63)],
      ["firma en mayúsculas", "1700000000", "A".repeat(64)],
      ["firma con salto de línea", "1700000000", "a".repeat(63) + "\n"],
    ])("descarta una firma mal formada: %s", async (_n, timestamp, signature) => {
      const h = await sent({ clientIp: "203.0.113.7", clientIpProof: { timestamp, signature } });
      expect(h["X-MCP-Client-IP"]).toBe("203.0.113.7");
      expect(h).not.toHaveProperty("X-MCP-Client-IP-Sig");
      expect(h).not.toHaveProperty("X-MCP-Client-IP-Ts");
    });

    it("conserva la firma al reintentar tras un 429", async () => {
      vi.clearAllMocks();
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ success: false }, 429, { "Retry-After": "0" }))
        .mockResolvedValueOnce(jsonResponse({ success: true }));
      await createApiClient({
        apiKey: "k",
        clientIp: "203.0.113.7",
        clientIpProof: { timestamp: "1700000000", signature: SIG },
      })("/credits/consult");
      const headers = (mockFetch.mock.calls[1][1] as { headers: Record<string, string> }).headers;
      expect(headers["X-MCP-Client-IP-Sig"]).toBe(SIG);
    });
  });

  it("no manda el encabezado si no hay IP o no parece una IP", async () => {
    expect(await headersSent()).not.toHaveProperty("X-MCP-Client-IP");
    vi.clearAllMocks();
    expect(await headersSent("1.2.3.4, 5.6.7.8")).not.toHaveProperty("X-MCP-Client-IP");
    vi.clearAllMocks();
    expect(await headersSent("a".repeat(60))).not.toHaveProperty("X-MCP-Client-IP");
  });

  it("descarta valores con forma de IP pero inválidos", async () => {
    for (const bad of ["deadbeef", ".", ":", ":::", "...", "999.1.1.1", "1.2.3", "1.2.3.4.5", "01.2.3.4", "12345::1"]) {
      vi.clearAllMocks();
      expect(await headersSent(bad)).not.toHaveProperty("X-MCP-Client-IP");
    }
  });

  it("conserva X-MCP-Client-IP al reintentar tras un 429", async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ success: false }, 429, { "Retry-After": "0" }))
      .mockResolvedValueOnce(jsonResponse({ success: true }));
    await createApiClient({ apiKey: "k", clientIp: "203.0.113.7" })("/credits/consult");
    const headers = (mockFetch.mock.calls[1][1] as { headers: Record<string, string> }).headers;
    expect(headers["X-MCP-Client-IP"]).toBe("203.0.113.7");
  });
});
