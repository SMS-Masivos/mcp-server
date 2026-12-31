import { describe, it, expect } from "vitest";
import { addContactInput, schemas, sendOtpInput, sendSmsInput } from "../src/schemas.js";

describe("webhookUrl schema", () => {
  it("acepta URL https con dominio público", () => {
    const result = schemas.webhookUrl.safeParse("https://hooks.example.com/webhook");
    expect(result.success).toBe(true);
  });

  it("acepta URL https con path y query", () => {
    const result = schemas.webhookUrl.safeParse(
      "https://api.example.com/v1/hook?token=abc",
    );
    expect(result.success).toBe(true);
  });

  it("rechaza URL http (no https)", () => {
    const result = schemas.webhookUrl.safeParse("http://example.com/hook");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain("https");
    }
  });

  it("rechaza URL malformada", () => {
    const result = schemas.webhookUrl.safeParse("not-a-url");
    expect(result.success).toBe(false);
  });

  it("rechaza localhost", () => {
    const result = schemas.webhookUrl.safeParse("https://localhost/hook");
    expect(result.success).toBe(false);
  });

  it("rechaza 127.0.0.1 (loopback)", () => {
    const result = schemas.webhookUrl.safeParse("https://127.0.0.1/hook");
    expect(result.success).toBe(false);
  });

  it("rechaza 127.x.x.x range completo", () => {
    const result = schemas.webhookUrl.safeParse("https://127.1.2.3/hook");
    expect(result.success).toBe(false);
  });

  it("rechaza 10.x.x.x (privada)", () => {
    const result = schemas.webhookUrl.safeParse("https://10.0.0.1/hook");
    expect(result.success).toBe(false);
  });

  it("rechaza 192.168.x.x (privada)", () => {
    const result = schemas.webhookUrl.safeParse("https://192.168.1.100/hook");
    expect(result.success).toBe(false);
  });

  it("rechaza 172.16.x.x – 172.31.x.x (privada)", () => {
    expect(schemas.webhookUrl.safeParse("https://172.16.0.1/hook").success).toBe(false);
    expect(schemas.webhookUrl.safeParse("https://172.20.5.5/hook").success).toBe(false);
    expect(schemas.webhookUrl.safeParse("https://172.31.255.254/hook").success).toBe(false);
  });

  it("acepta 172.x fuera del rango privado", () => {
    expect(schemas.webhookUrl.safeParse("https://172.15.0.1/hook").success).toBe(true);
    expect(schemas.webhookUrl.safeParse("https://172.32.0.1/hook").success).toBe(true);
  });

  it("rechaza IPv6 loopback ::1", () => {
    const result = schemas.webhookUrl.safeParse("https://[::1]/hook");
    expect(result.success).toBe(false);
  });

  it("rechaza IPv6 link-local fe80:", () => {
    const result = schemas.webhookUrl.safeParse("https://[fe80::1]/hook");
    expect(result.success).toBe(false);
  });

  it("acepta dominio que CONTIENE 'localhost' como substring", () => {
    // hostname check exacto, no substring
    const result = schemas.webhookUrl.safeParse("https://my-localhost-domain.com/hook");
    expect(result.success).toBe(true);
  });
});

describe("phoneNumber schema (regression)", () => {
  it("acepta 10 dígitos", () => {
    expect(schemas.phoneNumber.safeParse("5512345678").success).toBe(true);
  });

  it("rechaza menos de 10", () => {
    expect(schemas.phoneNumber.safeParse("12345").success).toBe(false);
  });

  it("rechaza con espacios", () => {
    expect(schemas.phoneNumber.safeParse("55 1234 5678").success).toBe(false);
  });
});

describe("sendOtpInput code_length (Fase 126)", () => {
  const base = { phone_number: "5512345678", country_code: "52", company: "ACME" };
  it("rechaza códigos de menos de 6 dígitos", () => {
    expect(sendOtpInput.safeParse({ ...base, code_length: 4 }).success).toBe(false);
    expect(sendOtpInput.safeParse({ ...base, code_length: 5 }).success).toBe(false);
  });
  it("acepta de 6 a 10", () => {
    expect(sendOtpInput.safeParse({ ...base, code_length: 6 }).success).toBe(true);
    expect(sendOtpInput.safeParse({ ...base, code_length: 10 }).success).toBe(true);
  });
});

describe("addContactInput country_code", () => {
  const contacto = { list_key: "k", number: "5512345678" };

  it("no agrega country_code si no viene", () => {
    expect(addContactInput.parse(contacto)).toEqual(contacto);
  });

  it("respeta el country_code que viene", () => {
    expect(addContactInput.parse({ ...contacto, country_code: "1" }).country_code).toBe("1");
  });
});

describe("tope de texto con emojis", () => {
  const sms = (message: string) => sendSmsInput.safeParse({ numbers: "5512345678", message }).success;

  it("send_sms cuenta cada emoji como 2 caracteres", () => {
    expect(sms("😀".repeat(800))).toBe(true);
    expect(sms("😀".repeat(801))).toBe(false);
  });

  it("send_sms acepta 1600 caracteres y rechaza 0 y 1601", () => {
    expect(sms("a".repeat(1600))).toBe(true);
    expect(sms("a".repeat(1601))).toBe(false);
    expect(sms("")).toBe(false);
  });
});
