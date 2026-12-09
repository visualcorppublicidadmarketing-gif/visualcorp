# Canje de PIN de Tailscale para el bridge Windows

La función de Supabase `fleet-tailscale-pin` admite dos acciones por POST. El bridge llama desde su proceso principal con la clave pública del proyecto en `apikey` y el JWT de su sesión de dispositivo en `Authorization: Bearer`. El endpoint valida la sesión vigente, la identidad Windows, la sucursal activa y la aprobación de esa identidad para la PC.

| Acción | Cuerpo | Respuesta 200 |
| --- | --- | --- |
| `status` | `{ "action": "status", "deviceId": "<uuid>" }` | `{ "tailnetDnsSuffix": "<nombre>.ts.net" }` |
| `redeem` | `{ "action": "redeem", "deviceId": "<uuid>", "pin": "<6 dígitos>", "currentTailnetDnsSuffix": null }` | `{ "authKey": "<credencial>", "tailnetDnsSuffix": "<nombre>.ts.net", "expiresAt": "<ISO 8601>" }` |

En el canje, `currentTailnetDnsSuffix` es el sufijo observado en Tailscale cuando el equipo tiene una tailnet identificada. Usa `null` cuando no existe una identidad local conocida. Un sufijo distinto recibe `409 tailnet_mismatch`. Los demás resultados esperados son `400 invalid_request`, `401 invalid_pin`, `403 access_denied`, `429 rate_limited` con `Retry-After` y `retryAfterSeconds`, y `503 unavailable`. La respuesta usa `Cache-Control: no-store`.

## Alta y rotación

1. Aplica la migración y prepara la Edge Function con su configuración de proyecto. Las tablas quedan privadas y vacías. La aprobación de una PC existente requiere una fila en `app_private.fleet_tailscale_approvals` vinculada a su `id` y `auth_user_id` actuales en `public.printer_controller_devices`. Cuando el proceso de recuperación crea una nueva identidad, vuelve a comprobar y aprobar esa PC.
2. Guarda la llave reutilizable autorizada en [Supabase Vault](https://supabase.com/docs/guides/database/vault) con acceso administrativo, usando la interfaz de Vault o una consulta parametrizada. Usa el UUID de Vault en `app_private.fleet_tailscale_credentials.vault_secret_id`. Conserva el sufijo MagicDNS corporativo exacto, en minúsculas, y el vencimiento real de la llave, con un máximo de 90 días desde `configured_at`. Mantén `enabled = false` hasta que la configuración y las aprobaciones estén listas.
3. Configura `FLEET_TAILSCALE_PIN_PEPPER_HEX` en [Edge Function secrets](https://supabase.com/docs/guides/functions/secrets) con 32 bytes aleatorios representados en 64 caracteres hexadecimales. Genera el valor de `pin_verifier` con HMAC-SHA256, usando esos 32 bytes como llave y la cadena UTF-8 `visualcorp/fleet-tailscale-pin/v1:` seguida del PIN de seis dígitos como mensaje. Conserva los 32 bytes del resultado en la columna `bytea`. Si rotas el pepper, actualiza los verificadores de todas las organizaciones antes de reactivar el servicio.
4. Verifica el prefijo del resultado y la conexión en una PC aprobada. La llave y el PIN viajan por HTTPS hacia los componentes que los necesitan. El bridge mantiene la llave en memoria durante el alta, evita registrarla y verifica la tailnet resultante antes de montar recursos compartidos.

## Límites y revocación

- Cada PC tiene un máximo de 5 intentos aceptados en 15 minutos. El límite por organización es 30. El servidor aplica ambos límites en la misma transacción que registra el intento.
- El registro privado `app_private.fleet_tailscale_pin_audit` guarda la organización, el dispositivo, la identidad, la fecha y el resultado del canje. `issued` registra la entrega de la credencial. La conexión efectiva se comprueba en Tailscale y en el bridge.
- Para cerrar futuros canjes, revoca la aprobación, la sesión, el dispositivo o deshabilita la configuración. Una llave reutilizable ya entregada sigue vigente hasta que Tailscale la revoque o llegue su vencimiento. Para retirar el acceso de un equipo ya conectado, revoca el nodo en Tailscale. La revocación de la llave y del nodo son acciones distintas. [Tailscale Auth keys](https://tailscale.com/docs/features/access-control/auth-keys)
