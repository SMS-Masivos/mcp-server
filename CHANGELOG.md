# Changelog

All notable changes to `@smsmasivos/mcp-server` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Removed

- **Cambio incompatible** — se quita la herramienta `update_wallet_balance`. La API retira `POST /wallet/balance/update`, que ya no modificaba el saldo, y contestará 410 con el código `balance_update_13`. El saldo se sigue consultando con `get_wallet_contact`. Origen: #12589.

### Changed

- **Cambio incompatible** — `send_sms` (envío real, es decir `sandbox` distinto de `'1'`) y `manage_webhook` con `add` o `toggle` exigen `confirm: true`. Sin él la herramienta no llama a la API y devuelve qué mostrarle al usuario; el modelo debe pedir la aprobación y repetir la llamada. Quien automatice esas llamadas tiene que agregar `confirm: true`. `send_sms` con `sandbox='1'`, `manage_webhook` con `list` y `delete` (que ya pedía confirmación en su descripción) no cambian. Origen: auditoría Fase 126, #10 y #14.
- **Cambio incompatible** — `send_otp`: `code_length` ahora exige mínimo 6 (antes 4); 4 o 5 fallan en la validación. `code_rotate` no levanta el bloqueo de 24 h por número que la API aplica tras 21 verificaciones fallidas. No publicar hasta que api#555 esté en producción. Origen: auditoría Fase 126.
- La confirmación de `send_sms` muestra a qué números va el envío y con qué código de país, no solo cuántos son. También la fecha programada, el remitente, si es flash y si se acortan las URL, cuando vienen.
- `send_sms` baja de 500 a 100 números por llamada. Para más, el modelo manda varias llamadas, cada una con su confirmación. El cupo diario sigue siendo del Worker de la API, no de este paquete.
- Node.js mínimo: 22.12 (antes 18). Node 18 y 20 ya no tienen soporte, y una dependencia del SDK pide 22.12. Con una versión anterior, npm muestra una advertencia al instalar.

### Security

- Dependencias: `zod` sube a la versión 4 (`^4.6.7`) por un aviso de seguridad que no se corrigió en la 3. Las herramientas aceptan lo mismo que antes (también el tope de texto, donde un emoji cuenta como 2), salvo que un número entero mayor que 2^53-1 ahora se rechaza y una URL de webhook con espacios alrededor se recorta. Quien use este paquete como librería debe usar también `zod` 4: con `zod` 3 en su proyecto, `tools/list` pierde las descripciones y los límites de cada campo.
- Dependencias: `@modelcontextprotocol/sdk` sube a `^1.32.3`, y con él `hono`, `body-parser`, `fast-uri` y otras indirectas, por avisos de seguridad ya publicados. Las herramientas no cambian.
- `send_otp`: se quita `code_show` del esquema, que ya no aplica (api lo ignora desde v14), y `formatOtp` deja de mostrar el campo `code` si alguna respuesta lo trajera. Es defensa en profundidad: el código OTP no debe llegar al modelo, porque con él un prompt injection podría dar por verificado un teléfono sin que el usuario lo viera. Cierra #11. Origen: auditoría Fase 126.

## [2.3.0] — 2026-12-18

Minor — el cliente puede reenviar la IP del usuario final con su firma, y `send_otp` muestra la `reference`. Origen: #12656.

### Added

- `api-client`: opción `clientIp`; manda `X-MCP-Client-IP` con la IP del usuario final cuando el cliente corre detrás de un intermediario (el Worker remoto). Sin la opción no cambia nada. Con `clientIpProof` manda además `X-MCP-Client-IP-Ts` y `X-MCP-Client-IP-Sig` (firma HMAC que calcula quien tiene el secreto).
- `send_otp`: muestra la `reference` que la API devuelve al crear o reenviar (`POST /v2/otp`, api 26.12.2), la misma que llega en el webhook de estatus de entrega. Antes el MCP la descartaba.

## [2.2.0] — 2026-11-20

Minor — el MCP deja de martillar `/campaigns` y `/reports/details` y entiende el cupo diario de la API. Origen: una cuenta corriendo este paquete en bucle con un agente de IA (cientos de miles de `POST /reports/details` al día) degradó la base de producción.

### Added

- `api-client`: cabecera `User-Agent: smsmasivos-mcp/<versión>` en todas las peticiones (antes salía `node`), para poder identificar este tráfico en la API.
- `list_campaigns`: parámetro opcional `cursor` y paginación (`pagination.has_more` / `next_cursor`), igual que `generate_report`. Si la API aún no devuelve paginación, la respuesta se ve como antes.
- `DailyRateLimitError` (`code: "rate_limit_daily"`, con `retryAfter` y `limit`): el 429 del cupo diario de la API (10 consultas al día por apikey y por endpoint en `/campaigns` y `/reports/details`; `get_campaign_stats` y `get_report_details` comparten `/reports/details`).
- FAQ: sección «Cupo diario de consultas».

### Changed

- `list_campaigns`: rango máximo de **31 días** (31 fechas contando inicio y fin, o sea hasta 30 de diferencia). Sin fechas pide los últimos 31 días (antes pedía todo el historial); con solo `end_date` pone `start_date` 30 días antes; con solo `start_date` pone `end_date` en hoy y, si eso pasa de 31 días, lo rechaza (no lo recorta); un rango mayor se rechaza antes de llamar a la API. La descripción de la tool avisa del cupo diario y remite al webhook de reportes.
- `list_campaigns`: la descripción del parámetro `sandbox` y el FAQ ya no sugieren `sandbox='1'` como primera opción: solo si el usuario pide campañas de prueba.
- `api-client`: ante un 429 que pide esperar más de 10 s el cliente ya no duerme el `Retry-After` (podía ser de horas, con la tool colgada); devuelve `RateLimitError` con su `retryAfter`. Un 429 con espera corta se sigue reintentando una vez.

### Fixed

- `list_campaigns`, `get_campaign_stats` y `get_report_details`: ante el 429 diario el cliente dormía el `Retry-After` completo, reintentaba y volvía a fallar sin dar contexto. Ahora responden de inmediato que no se reintente, cuándo se reinicia el cupo y que use el webhook de reportes.

## [2.1.0] — 2026-11-02

Minor — `generate_report` avisa cuando el reporte está incompleto y permite pedir la página siguiente.

### Added

- `generate_report`: parámetro opcional `cursor`. `/reports/generate` entrega el reporte en páginas de unos 10,000 mensajes; con el cursor que indica la respuesta anterior, las mismas fechas y el mismo `sandbox` se pide la siguiente.

### Fixed

- `generate_report` presentaba la primera página como el total: con más de 10,000 mensajes en la ventana respondía «10000 mensaje(s)» sin ningún aviso. Ahora, si la API indica `pagination.has_more`, la respuesta dice que el reporte está incompleto (también cuando la página llega vacía) y da el cursor de la página siguiente.
- La descripción de la tool decía «límite de 4 reportes por usuario». El límite es de 10 consultas de reporte al día por cuenta, y cada página cuenta como una.
- `api-client`: cuando una petición POST o DELETE se cortaba por tiempo, el cliente la mandaba otra vez. Pero la primera pudo haber llegado a la API: `send_sms`, `send_otp`, `send_payment_request` o `update_wallet_balance` podían ejecutarse dos veces, y `generate_report` gastaba dos consultas de la cuota por una sola página. Ahora solo se repiten por tiempo las peticiones GET; un POST o DELETE que se corta devuelve el error de tiempo agotado. El reintento ante un 429 no cambia: en ese caso la API no procesó la petición.

## [2.0.1] — 2026-07-22

Patch — limpieza de documentación (sin cambios de código de tools). Se excluyen los source maps (`*.map`) del paquete publicado.

## [2.0.0] — 2026-07-22

Major — **breaking**. Se reemplazan las 4 tools OTP v1 por las 4 tools OTP v2, alineadas con el backend `/v2/otp` y la referencia oficial de la API. El conteo total de tools se mantiene en **30**.

### Removed (breaking)

- Tools OTP v1: `verify_phone`, `check_verification`, `resend_verification`, `reset_verification` (endpoints de verificación v1, deprecados). Prompts/automatizaciones que las invoquen por nombre dejarán de resolver — migrar a las tools v2.

### Added

- **`send_otp`** → `POST /v2/otp`. Punto único: crea, reenvía el mismo código (cooldown 30s), cambia de canal (`sms`/`whatsapp`/`voice`) o rota (`code_rotate: true`). Reemplaza a `verify_phone` + `resend_verification` + `reset_verification`.
- **`verify_otp`** → `POST /v2/otp/verify`. Valida el `code` (antes `verification_code`). Reemplaza a `check_verification`.
- **`get_otp_status`** → `GET /v2/otp/status`. Estado read-only, sin efectos secundarios. Nuevo.
- **`delete_otp`** → `DELETE /v2/otp`. Invalida la verificación activa sin enviar nada. Nuevo.
- `api-client`: modo `raw` (status-aware) + soporte `DELETE`. La v2 usa HTTP status reales (401 código incorrecto, 402 saldo, 404/409/410/429 estados); en modo `raw` el cliente devuelve `{status, body}` sin mapear 401→AuthError ni reintentar en 429. El camino no-raw (las otras 26 tools) queda intacto.
- Tests: `test/api-client-raw.test.ts` (6 casos del modo raw). Total suite: 94 tests.

### Changed

- Tabla de equivalencias v1→v2 documentada en la referencia oficial de la API.
- `README.md`, `package.json` (description), `src/prompts/index.ts`, `src/resources/faq.ts`: actualizados a los nombres y contrato v2 (expiración default 24h, 7 intentos por código).

## [1.1.2] — 2026-06-01

Patch — docs + housekeeping. Sin cambios de código de tools (`dist` idéntico).

### Changed

- **Conteo de tools corregido: 30 tools** (incluye `get_metrics`). Alineado en `package.json` (description) y `README.md` (header).
- `README.md`: documentada la paginación page-based de `find_agenda` (`page`/`limit`/`next_page`), agregada tabla de acciones de `manage_webhook`, y corregido el conteo de recursos FAQ (6, consistente con `faq.ts`).

### Removed

- Workflow de CI obsoleto. La publicación a npm es manual.

## [1.1.1] — 2026-04-29

Patch — README only. v1.1.0 publicó las tools `resend_verification` y `reset_verification` correctamente pero el README no las listó en la tabla "Verificación OTP". Sin cambios de código.

### Changed

- `README.md`: tabla "Verificación OTP" ahora lista las 4 tools (start, check, resend, reset).
- Header de features: "27 tools" → "29 tools" + nota explícita "OTP: start/check/resend/reset".

## [1.1.0] — 2026-04-29

Minor bump (no breaking). Completa el flujo OTP que quedó parcial en v1.0.0.

### Added — 2 new tools

- **`resend_verification`**. Reenvía el código a un número con verificación activa. Por default reenvía el mismo código; con `reset_code: "1"` regenera uno nuevo.
- **`reset_verification`**. Limpia los intentos fallidos de una verificación. Útil cuando el usuario excedió max attempts o el código expiró. Con `reset_code: "1"` además genera un código nuevo.

### Why

Estas tools no estaban en v1.0.0. En la práctica el flujo lo necesita: si un usuario dice *"no me llegó el SMS"*, el asistente debería poder reenviar el código directo en vez de redirigir a soporte humano.

### Tool count

- v1.0.0: 27 tools
- v1.1.0: **29 tools** (+2 OTP completion)

### Migration

Sin breaking changes. Clientes existentes funcionan sin tocar nada. Worker MCP (`mcp.smsmasivos.com.mx`) auto-pickea v1.1.0 vía caret `^1.0.0` en su `package.json` en el próximo deploy.

## [1.0.0] — 2026-04-27

First stable release. Contains breaking changes vs. 0.4.x.
Merged via [PR #2](https://github.com/SMS-Masivos/mcp-server/pull/2) (`feature/fase-4-v1.0.0` → `main`).

### Added — 10 new tools

- **Agendas CRUD:** `create_agenda`, `rename_agenda`, `delete_agenda`, `find_agenda` (GET).
- **Contacts:** `update_contact`, `duplicate_contact`.
- **Webhooks:** `manage_webhook` with `action` discriminator (`list` / `add` / `toggle` / `delete`). URLs must be `https://`; private IPs and localhost are rejected.
- **Reports:** `generate_report` (sync, 5 min timeout, ≤7 day range cap), `get_report_details` (fast aggregates by `campaign_id`).
- **Operations:** `send_payment_request`.

### Added — infra

- `api-client.ts`: per-call `{ timeout, method }` options. Backward-compatible third arg.
- GET method support: serializes params as querystring and preserves `source=mcp` for `type_method=43` tracking.
- New reusable Zod schema `webhookUrl` (https-only, rejects private IPs / loopback / IPv6 link-local).
- Eval suite scaffolding under `test/eval/` (run with `npm run test:eval`, requires `ANTHROPIC_API_KEY`).
- Regression test suite under `test/regression/` (Iron Rule: tools dropeadas no se re-registran por error).

### Removed (BREAKING)

- `register_loyalty_sale` — removida en esta versión. Puede reintroducirse en una versión futura.

### Tool count

- v0.4.x: 19 tools
- v1.0.0: **27 tools** (–1 dropped, +9 new; `manage_webhook` consolidates 4 ops in 1 tool)

### Migration

If your integration called `register_loyalty_sale`:
- Usa el panel web para registrar ventas de lealtad.

---

## [0.4.1] — 2026-04-15

- Bumped version to publish bug fixes from QA testing on npm.

## [0.4.0] — 2026-04-15

- Added input validation to all tool schemas.
- Bug fixes from QA testing: sandbox `verify_phone`, loyalty schema, error messages, end_date range.

## [0.3.x] — 2026-04-08

- Phase 2: 19 tools, FAQ resources, prompts, telemetry.
- Loyalty and wallet tools added.

## [0.2.x] — 2026-04-07

- Phase 2 start: `list_campaigns` tool, `check_verification` error handling.

## [0.1.0] — 2026-04-04

- Initial release. 8 tools (Phase 1 MVP): SMS sending, balance, agendas, contacts, campaigns, OTP verification.
