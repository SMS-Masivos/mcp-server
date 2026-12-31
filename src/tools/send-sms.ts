import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApiCall } from "../api-client.js";
import { sendSmsInput } from "../schemas.js";
import { SmsmasivosError } from "../errors.js";
import { pedirConfirmacion } from "../confirm.js";

interface SendSmsResponse {
  total_messages: number;
  references: Array<{ reference: string; number: string }>;
  credit: number;
  campaignId?: number;
}

export function registerSendSms(server: McpServer, apiCall: ApiCall) {
  server.tool(
    "send_sms",
    "Envía uno o varios mensajes SMS a través de SMS Masivos. Requiere números de teléfono (separados por coma, máximo 100 por llamada), texto del mensaje y código de país. Un envío real gasta créditos: muéstrale al usuario el resumen (a qué números, el código de país, el texto y, si vienen, la fecha programada, el remitente, si es flash y si se acortan las URL) y llama con confirm=true solo cuando él lo apruebe. Usa sandbox='1' para pruebas sin envío real (no necesita confirm). El código de país por defecto es 52 (México).",
    sendSmsInput.shape,
    async ({ confirm, ...params }) => {
      try {
        if (params.sandbox !== "1" && confirm !== true) {
          const numeros = params.numbers.split(",").filter(Boolean).map((n) => n.trim());
          const opciones = [
            params.date && `programado para ${params.date} (hora de México)`,
            params.sender && `remitente «${params.sender}»`,
            params.flash === "1" && "como SMS flash (se muestra sin guardar)",
            params.shorten_url === "1" && "con las URL del texto acortadas",
          ].filter(Boolean);
          return pedirConfirmacion(
            `enviar un SMS real a ${numeros.length} número(s) con código de país ${params.country_code} (${numeros.join(", ")}) con el texto «${params.message}»${opciones.map((o) => `, ${o}`).join("")} (gasta créditos)`,
          );
        }
        const result = await apiCall<SendSmsResponse>("/sms/send", {
          ...params,
          showCampaignId: "true",
        });

        const lines = [
          `✓ ${result.total_messages} mensaje(s) enviado(s)`,
          `Créditos restantes: ${result.credit}`,
        ];
        if (result.campaignId) {
          lines.push(`ID de campaña: ${result.campaignId} (úsalo con get_campaign_stats para ver resultados)`);
        }

        return { content: [{ type: "text" as const, text: lines.join("\n") }] };
      } catch (error) {
        const message = error instanceof SmsmasivosError ? error.message : String(error);
        return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true };
      }
    },
  );
}
