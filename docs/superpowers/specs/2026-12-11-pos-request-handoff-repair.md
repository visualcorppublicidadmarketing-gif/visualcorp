# Corrección del traspaso de solicitud web al POS

**Fecha:** 2026-12-11
**Estado:** Aprobado bajo la instrucción del usuario «corrige todo aquello».
**Alcance:** Carga de una solicitud web mediante el parámetro fromRequest.

## Hallazgo confirmado

CheckoutWorkspace filtraba public.public_requests por organization_id, pero la tabla no contiene esa columna. La migración inicial define la bandeja como solicitudes globales y la política RLS vigente restringe la lectura autenticada al permiso crm.view. El efecto también podía fallar sin aviso, marcar el ID antes de completar la carga, mezclarse con la recuperación durable, conservar un cliente o carrito anterior y calcular dimensiones en metros como centímetros.

El efecto actual captura cualquier error y sale sin cargar datos; por eso una URL con una solicitud válida no cambia al modo Cotización ni precarga cliente y artículos.

## Solución

- Consultar la solicitud por id, sin filtrar por una columna inexistente.
- Mantener RLS como autoridad de acceso; no ampliar permisos ni exponer la tabla a otros roles.
- Esperar a que termine la recuperación durable y bloquear pedidos aparcados antes de reemplazar el checkout.
- Preparar cliente y todas las líneas antes de aplicar el cambio; conservar el pedido actual si falla alguna línea y mostrar una alerta con reintento.
- Convertir las medidas unitarias en metros a centímetros, respetando dimensiones explícitas en cm.
- Sustituir los datos de cliente y carrito del pedido actual para evitar asociaciones residuales.
- No añadir organización a la tabla, migración ni firma RPC.

## Aceptación

- La prueba confirma el esquema global y la política vigente CRM de lectura.
- La consulta del POS filtra por id y no pide organization_id.
- El traspaso espera la recuperación durable, informa los fallos y aplica todo o nada.
- Las mismas dimensiones convertidas a cm o especificadas como m producen la misma área y total.
- No se modifica ninguna política RLS ni se agregan datos de prueba a producción.

## Fuentes

- supabase/migrations/20261022154601_visualcorp_core_inventory_sales.sql, definición de public_requests.
- supabase/migrations/20261126170131_crm_follow_up_workspace.sql, política vigente public_requests_staff_read y permiso crm.view.
- Supabase production information_schema, consultado el 2026-12-11: public_requests no tiene organization_id.
- Supabase production, consulta de id/created_at/status: no hay solicitudes reales disponibles para una prueba de ruta.
