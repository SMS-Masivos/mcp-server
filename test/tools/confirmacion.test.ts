import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSendSms } from "../../src/tools/send-sms.js";
import { registerManageWebhook } from "../../src/tools/manage-webhook.js";
import { sendSmsInput, manageWebhookInput } from "../../src/schemas.js";

type Respuesta = { content: { text: string }[]; isError?: boolean };
type Handler = (p: Record<string, unknown>) => Promise<Respuesta>;

function registrar(register: (s: McpServer, a: never) => void, apiCall: unknown) {
  let handler: Handler = async () => ({ content: [] });
  // Como el SDK: el handler recibe lo que sobrevive a z.object(shape), así que un campo que falte del shape registrado se pierde aquí también.
  const server = { tool: (_n: string, _d: string, shape: z.ZodRawShape, h: Handler) => { const esquema = z.object(shape); handler = (p) => h(esquema.parse(p)); } };
  register(server as unknown as McpServer, apiCall as never);
  return (p: Record<string, unknown>) => handler(p);
}

const sms = { numbers: "5512345678", message: "Hola", country_code: "52" };

describe("send_sms pide confirmación en envíos reales", () => {
  it("sin confirm no llama a la API y explica qué pedir", async () => {
    const apiCall = vi.fn();
    const r = await registrar(registerSendSms, apiCall)(sms);
    expect(apiCall).not.toHaveBeenCalled();
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/Falta confirmación/);
    expect(r.content[0].text).toMatch(/confirm=true/);
  });

  it("el resumen muestra todos los números, el código de país y el texto", async () => {
    const apiCall = vi.fn();
    const numeros = Array.from({ length: 100 }, (_, i) => String(5500000000 + i));
    const r = await registrar(registerSendSms, apiCall)({ ...sms, country_code: "1", numbers: numeros.join(" ,") });
    expect(apiCall).not.toHaveBeenCalled();
    expect(r.content[0].text).toContain(`a 100 número(s) con código de país 1 (${numeros.join(", ")}) con el texto «Hola»`);
  });

  it("el resumen muestra fecha programada, remitente, flash y URL acortadas cuando vienen", async () => {
    const r = await registrar(registerSendSms, vi.fn())({ ...sms, date: "2027-01-15 09:30:00", sender: "ACME", flash: "1", shorten_url: "1" });
    expect(r.content[0].text).toContain(
      "«Hola», programado para 2027-01-15 09:30:00 (hora de México), remitente «ACME», como SMS flash (se muestra sin guardar), con las URL del texto acortadas (gasta créditos)",
    );
  });

  it("el resumen no menciona opciones que no vienen o van en '0'", async () => {
    const correr = registrar(registerSendSms, vi.fn());
    for (const extra of [{}, { flash: "0", shorten_url: "0" }]) {
      const r = await correr({ ...sms, ...extra });
      expect(r.content[0].text).toContain("con el texto «Hola» (gasta créditos)");
    }
  });

  it("con confirm=true envía y no manda confirm a la API", async () => {
    const apiCall = vi.fn().mockResolvedValue({ total_messages: 1, credit: 9, references: [] });
    const r = await registrar(registerSendSms, apiCall)({ ...sms, confirm: true });
    expect(r.isError).toBeUndefined();
    expect(apiCall).toHaveBeenCalledTimes(1);
    expect(apiCall.mock.calls[0][1]).not.toHaveProperty("confirm");
  });

  it("confirm distinto de true (por ejemplo false) tampoco envía", async () => {
    const apiCall = vi.fn();
    const r = await registrar(registerSendSms, apiCall)({ ...sms, confirm: false });
    expect(apiCall).not.toHaveBeenCalled();
    expect(r.isError).toBe(true);
  });

  it("sandbox='1' no necesita confirm porque no envía de verdad", async () => {
    const apiCall = vi.fn().mockResolvedValue({ total_messages: 1, credit: 9, references: [] });
    const r = await registrar(registerSendSms, apiCall)({ ...sms, sandbox: "1" });
    expect(r.isError).toBeUndefined();
    expect(apiCall).toHaveBeenCalledTimes(1);
  });
});

describe("send_sms topa los números por llamada", () => {
  const lista = (n: number) => Array.from({ length: n }, (_, i) => String(5500000000 + i)).join(",");

  // El 100 va escrito a mano: con la constante del esquema, subir el tope no haría fallar la prueba.
  it("acepta 100 números", () => {
    expect(sendSmsInput.safeParse({ ...sms, numbers: lista(100) }).success).toBe(true);
  });

  it("rechaza 101 números", () => {
    expect(sendSmsInput.safeParse({ ...sms, numbers: lista(101) }).success).toBe(false);
  });
});

describe("manage_webhook pide confirmación en add y toggle", () => {
  const add = { action: "add", url: "https://hooks.example.com/sms", status: "1" };

  it("add sin confirm no llama a la API", async () => {
    const apiCall = vi.fn();
    const r = await registrar(registerManageWebhook, apiCall)(add);
    expect(apiCall).not.toHaveBeenCalled();
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/hooks\.example\.com/);
  });

  it("add con confirm=true registra", async () => {
    const apiCall = vi.fn().mockResolvedValue({});
    const r = await registrar(registerManageWebhook, apiCall)({ ...add, confirm: true });
    expect(r.isError).toBeUndefined();
    expect(apiCall).toHaveBeenCalledWith("/webhook/add", { url: add.url, status: "1" });
  });

  it("toggle sin confirm no llama a la API y con confirm=true sí", async () => {
    const apiCall = vi.fn().mockResolvedValue({});
    const correr = registrar(registerManageWebhook, apiCall);
    const sin = await correr({ action: "toggle", status: "0" });
    expect(apiCall).not.toHaveBeenCalled();
    expect(sin.isError).toBe(true);
    const con = await correr({ action: "toggle", status: "0", confirm: true });
    expect(con.isError).toBeUndefined();
    expect(apiCall).toHaveBeenCalledWith("/webhook/status", { status: "0" });
  });

  it("list no pide confirm", async () => {
    const apiCall = vi.fn().mockResolvedValue({ result: { url: "https://hooks.example.com/sms", status: "1" } });
    const r = await registrar(registerManageWebhook, apiCall)({ action: "list" });
    expect(r.isError).toBeUndefined();
    expect(apiCall).toHaveBeenCalledTimes(1);
  });

  it("el esquema conserva confirm en add y toggle", () => {
    const a = manageWebhookInput.safeParse({ ...add, confirm: true });
    const t = manageWebhookInput.safeParse({ action: "toggle", status: "1", confirm: true });
    expect(a.success && "confirm" in a.data && a.data.confirm).toBe(true);
    expect(t.success && "confirm" in t.data && t.data.confirm).toBe(true);
  });
});
