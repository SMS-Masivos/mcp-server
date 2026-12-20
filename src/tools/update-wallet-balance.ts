import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApiCall } from "../api-client.js";
import { updateWalletBalanceInput } from "../schemas.js";
import { SmsmasivosError } from "../errors.js";
import { pedirConfirmacion } from "../confirm.js";

export function registerUpdateWalletBalance(server: McpServer, apiCall: ApiCall) {
  server.tool(
    "update_wallet_balance",
    "Agrega o resta saldo en el monedero de un contacto. transaction_type '1' = agregar, '2' = restar. Requiere wallet_key, teléfono, monto y usertool_id. Mueve dinero del cliente: muéstrale al usuario la operación y llama con confirm=true solo cuando él la apruebe.",
    updateWalletBalanceInput.shape,
    async ({ confirm, ...params }) => {
      try {
        if (confirm !== true) {
          const accion = params.transaction_type === "1" ? "agregar" : "restar";
          return pedirConfirmacion(
            `${accion} $${params.transaction_amount} en el monedero de ${params.phone} (wallet_key ${params.wallet_key})`,
          );
        }
        await apiCall("/wallet/balance/update", params);
        const action = params.transaction_type === "1" ? "agregados" : "restados";
        return {
          content: [
            {
              type: "text" as const,
              text: `✓ $${params.transaction_amount} ${action} al monedero de ${params.phone}.`,
            },
          ],
        };
      } catch (error) {
        const message = error instanceof SmsmasivosError ? error.message : String(error);
        return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true };
      }
    },
  );
}
