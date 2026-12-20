import { describe, it, expect } from "vitest";
import { formatOtp } from "../src/otp.js";
import { sendOtpInput } from "../src/schemas.js";

describe("formatOtp", () => {
  it("muestra la reference cuando la API la devuelve", () => {
    const text = formatOtp({
      success: true,
      action: "created",
      state: "pending",
      reference: "ref-de-prueba-0123456789",
      request_id: "abc123",
    });
    expect(text).toContain("referencia: ref-de-prueba-0123456789");
  });

  it("no inventa la línea si la API no trae reference", () => {
    const text = formatOtp({ success: true, state: "pending", request_id: "abc123" });
    expect(text).not.toContain("referencia");
  });

  it("no confunde reference con request_id", () => {
    const text = formatOtp({ success: true, state: "pending", reference: "r1", request_id: "q1" });
    expect(text).toContain("referencia: r1");
    expect(text).not.toContain("q1");
  });
});

describe("el código OTP no llega al modelo (Fase 126, mcp-server#11)", () => {
  it("formatOtp no muestra `code` aunque la API lo devuelva", () => {
    // `code` ya no está en OtpEnvelope: se simula una respuesta de api que lo traiga igual.
    const respuesta = { success: true, state: "pending", code: "123456", request_id: "abc123" } as Parameters<typeof formatOtp>[0];
    const text = formatOtp(respuesta);
    expect(text).not.toContain("123456");
    expect(text).not.toContain("código");
  });

  it("sendOtpInput no expone code_show: se descarta si el modelo lo manda", () => {
    expect(Object.keys(sendOtpInput.shape)).not.toContain("code_show");
    const r = sendOtpInput.safeParse({ phone_number: "5512345678", country_code: "52", company: "ACME", code_show: "1" });
    expect(r.success).toBe(true);
    expect(r.success && "code_show" in r.data).toBe(false);
  });
});
