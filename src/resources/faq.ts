import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const FAQ_ENTRIES: Record<string, { title: string; description: string; content: string }> = {
  "getting-started": {
    title: "Primeros pasos",
    description: "Cómo obtener tu API key y configurar el MCP server",
    content: `# Primeros pasos con SMS Masivos MCP

## Obtener tu API key

1. Inicia sesión en [smsmasivos.com.mx](https://smsmasivos.com.mx)
2. Ve a **Configuración** → **API**
3. Copia tu API key

## Configurar en Claude Desktop

Agrega esto a tu archivo de configuración de Claude Desktop (\`claude_desktop_config.json\`):

\`\`\`json
{
  "mcpServers": {
    "smsmasivos": {
      "command": "npx",
      "args": ["-y", "@smsmasivos/mcp-server"],
      "env": {
        "SMSMASIVOS_API_KEY": "tu-api-key-aquí"
      }
    }
  }
}
\`\`\`

## Verificar conexión

Pregunta a Claude: "¿Cuántos créditos SMS tengo?" — si responde con tu saldo, todo está configurado.
`,
  },
  "common-errors": {
    title: "Errores comunes",
    description: "Soluciones a los errores más frecuentes",
    content: `# Errores comunes

## AuthError — API key inválida o no proporcionada
- Verifica que \`SMSMASIVOS_API_KEY\` esté configurada correctamente
- Asegúrate de que la API key esté activa en tu panel

## RateLimitError — Demasiadas solicitudes
- La API tiene límites de velocidad por Cloudflare
- El MCP reintenta automáticamente una vez con el header Retry-After, solo si es de 10 s o menos
- Si persiste, espera lo que indique el mensaje (si trae segundos, esos) antes de volver a intentar

## NetworkError — Error de conexión
- Verifica tu conexión a internet
- El servidor puede estar en mantenimiento temporal
- Por timeout el MCP solo reintenta las consultas GET; un envío o cambio (POST/DELETE) que se corta no se repite y pudo haberse procesado: verifica su resultado antes de repetirlo

## "Créditos insuficientes"
- Usa \`check_balance\` para verificar tu saldo
- Recarga créditos en smsmasivos.com.mx → Créditos

## "Número inválido"
- Los números deben tener 10 dígitos (sin código de país)
- No incluyas el prefijo +52
- Ejemplo correcto: \`5512345678\`
`,
  },
  "limits-and-pricing": {
    title: "Límites y créditos",
    description: "Información sobre créditos, límites por request y rate limiting",
    content: `# Límites y créditos

## Créditos
- Cada SMS consume **1 crédito**
- Consulta tu saldo con \`check_balance\`
- Los envíos en modo sandbox (\`sandbox='1'\`) **no consumen créditos**

## Límites por request
- **Máximo 100 números** por llamada a \`send_sms\`
- Para envíos masivos mayores, divide en lotes de 100, cada uno con su confirmación

## Rate limiting
- La API está protegida por Cloudflare
- Límite general: ~60 requests por minuto
- El MCP maneja reintentos automáticamente

## Cupo diario de consultas
- \`list_campaigns\`, \`get_campaign_stats\` y \`get_report_details\` tienen un cupo de **10 consultas al día por apikey y por endpoint** (\`get_campaign_stats\` y \`get_report_details\` comparten \`/reports/details\`; se reinicia a medianoche, hora de la Ciudad de México)
- Al agotarlo la API responde 429 \`rate_limit_daily\`: **no reintentes** ni repitas la consulta en bucle; espera al día siguiente
- Para conocer el estado de los envíos en tiempo real configura el webhook de reportes (\`manage_webhook\`) en lugar de consultar en bucle

## Verificación OTP
- Cada verificación consume **1 crédito** (por cualquier canal: SMS, voz o WhatsApp)
- Los códigos expiran por defecto en **24 horas** (configurable, máximo 3 días)
- Cada código admite **7 intentos** de verificación; al agotarlos se bloquea hasta rotarlo (\`code_rotate\`); tras **21 verificaciones fallidas en 24 h** para un mismo número la API lo bloquea 24 h y rotar no lo levanta
`,
  },
  "sandbox-mode": {
    title: "Modo sandbox",
    description: "Cómo usar el modo sandbox para pruebas sin envío real",
    content: `# Modo sandbox

El modo sandbox permite probar el flujo completo sin enviar mensajes reales ni consumir créditos.

## Cómo activar
- En \`send_sms\`: usa \`sandbox='1'\`
- En \`list_campaigns\`: \`sandbox='1'\` solo si el usuario pide expresamente campañas de prueba; si no, omítelo
- En \`get_campaign_stats\`: usa \`sandbox='1'\` si la campaña fue de sandbox

## Comportamiento
- El SMS **no se envía** realmente
- **No se consumen créditos**
- Se genera un ID de campaña válido
- Las estadísticas muestran "en proceso" brevemente y luego datos simulados

## Cuándo usar
- Pruebas de integración
- Validar flujos antes de envíos reales
- Desarrollo y debugging
`,
  },
  "tool-examples": {
    title: "Ejemplos de uso",
    description: "Ejemplos prácticos de cada tool disponible",
    content: `# Ejemplos de uso

## Consultar saldo
> "¿Cuántos créditos tengo?"
→ Usa \`check_balance\`

## Enviar SMS
> "Envía 'Hola mundo' al 5512345678"
→ Usa \`send_sms\` con numbers y message. Un envío real exige confirm=true, que se pone solo después de que el usuario lo aprobó.

## SMS programado
> "Programa un SMS para mañana a las 10am"
→ Usa \`send_sms\` con el parámetro date

## SMS en sandbox
> "Envía un mensaje de prueba sin enviar realmente"
→ Usa \`send_sms\` con sandbox='1'

## Ver campañas
> "¿Cuáles son mis últimas campañas?"
→ Usa \`list_campaigns\` (rango máximo de 31 días, por defecto los últimos 31; si la respuesta indica que hay más, trae un cursor para la página siguiente)

## Estadísticas de campaña
> "¿Cómo fue la entrega de la campaña 12345?"
→ Usa \`get_campaign_stats\` con el campaign_id

## Gestionar agendas
> "¿Qué agendas tengo?"
→ Usa \`list_agendas\`, luego \`get_contacts\` con el list_key

## Verificación OTP
> "Verifica el número 5512345678"
→ Usa \`send_otp\`, luego \`verify_otp\` con el código. Si no le llegó, repite \`send_otp\` (mismo código, o cambia \`channel\` a voice/whatsapp); \`get_otp_status\` consulta el estado sin enviar, y \`delete_otp\` invalida la verificación.

## Lealtad
> "¿Cuántos sellos tiene el cliente 5512345678?"
→ Usa \`list_loyalty_cards\` para obtener el key, luego \`get_loyalty_contact\`

## Monedero
> "¿Cuál es el saldo del cliente en mi monedero?"
→ Usa \`list_wallets\` para obtener el key, luego \`get_wallet_contact\`

## Crear / borrar / renombrar agendas (v1.0.0+)
> "Crea una agenda llamada 'Clientes VIP'"
→ Usa \`create_agenda\` con agenda_name. Devuelve list_key.

> "Renombra la agenda XYZ a 'Prospectos Q2'"
→ Usa \`rename_agenda\` con list_key + agenda_name nuevo.

> "Elimina la agenda XYZ"
→ Usa \`delete_agenda\` (DESTRUCTIVO — confirma con el usuario primero).

> "Busca agendas que contengan 'cliente' en el nombre"
→ Usa \`find_agenda\` con query.

## Actualizar / duplicar contactos (v1.0.0+)
> "Cambia el nombre del contacto 5512345678 en la agenda XYZ"
→ Usa \`update_contact\`.

> "Copia el contacto 123 de agenda A a agenda B"
→ Usa \`duplicate_contact\` con current_list_key + new_list_key + contact_id.

## Webhooks (v1.0.0+)
> "¿Cuál es mi webhook configurado?"
→ Usa \`manage_webhook\` con action='list'.

> "Registra https://hooks.example.com/sms y actívalo"
→ Usa \`manage_webhook\` con action='add', url, status='1' y confirm=true (después de que el usuario lo aprobó). URL debe ser https.

> "Desactiva el webhook"
→ Usa \`manage_webhook\` con action='toggle', status='0' y confirm=true (después de que el usuario lo aprobó).

> "Elimina el webhook"
→ Usa \`manage_webhook\` con action='delete' (DESTRUCTIVO).

## Reports (v1.0.0+)
> "Dame el reporte de la campaña 12345"
→ Usa \`get_report_details\` con campaign_id (rápido, agregados).

> "Dame el reporte detallado del 1 al 5 de abril"
→ Usa \`generate_report\` con start_date + end_date (máximo 7 días por consulta).

## Solicitudes de pago (v1.0.0+)
> "Manda solicitud de pago al 5512345678 con template tok_abc por 500 pesos"
→ Usa \`send_payment_request\` con template + number + amount.
`,
  },
  "v1-changes": {
    title: "Cambios v1.0.0 (BREAKING)",
    description: "Tools añadidas, removidas y cambios de comportamiento en v1.0.0",
    content: `# v1.0.0 — Cambios importantes

Primer release estable del MCP. **Contiene cambios breaking** respecto a v0.4.x.

## Tools removidas (BREAKING)

- \`register_loyalty_sale\` — removida en esta versión. Puede reintroducirse más adelante.

## Tools nuevas (10)

### Agendas CRUD
- \`create_agenda\` — crea una nueva agenda
- \`rename_agenda\` — cambia el nombre
- \`delete_agenda\` — elimina (DESTRUCTIVO)
- \`find_agenda\` — busca por nombre (búsqueda parcial, GET endpoint)

### Contactos
- \`update_contact\` — actualiza datos de un contacto existente
- \`duplicate_contact\` — copia un contacto entre agendas

### Webhooks (consolidado)
- \`manage_webhook\` con \`action\` enum: 'list', 'add', 'toggle', 'delete'
  - URLs deben ser https; rechaza IPs privadas y localhost por seguridad

### Reports
- \`generate_report\` — reporte detallado por rango de fechas (máx. 7 días)
- \`get_report_details\` — agregados rápidos por campaign_id

### Operación
- \`send_payment_request\` — envía solicitud de pago a cliente vía SMS

## Total

- v0.4.x: 19 tools
- v1.0.0: **27 tools** (-1 dropped, +9 nuevas; \`manage_webhook\` consolida 4 ops)

## Migración para clientes existentes

Si tu integración invocaba \`register_loyalty_sale\`:
1. Registra las ventas de lealtad desde el panel web.
`,
  },
};

export function registerFaqResources(server: McpServer) {
  for (const [key, entry] of Object.entries(FAQ_ENTRIES)) {
    server.registerResource(
      entry.title,
      `smsmasivos://faq/${key}`,
      { description: entry.description, mimeType: "text/markdown" },
      () => ({
        contents: [
          {
            uri: `smsmasivos://faq/${key}`,
            text: entry.content,
            mimeType: "text/markdown",
          },
        ],
      }),
    );
  }
}
