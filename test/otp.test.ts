import { describe, it, expect } from "vitest";
import { formatOtp } from "../src/otp.js";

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
