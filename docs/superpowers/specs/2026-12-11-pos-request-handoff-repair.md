# Corrección del traspaso de solicitud web al POS

**Fecha:** 2026-12-11  
**Estado:** Aprobado bajo la instrucción del usuario «corrige todo aquello».  
**Alcance:** Carga de una solicitud web mediante el parámetro fromRequest.

## Hallazgo confirmado

CheckoutWorkspace filtra public.public_requests por organization_id, pero la tabla no contiene esa columna. La migración inicial define la bandeja como solicitudes globales y una migración posterior documenta explícitamente que public_requests no tiene organization_id. La política RLS de lectura restringe el acceso autenticado al permiso crm.view.

El efecto actual captura cualquier error y sale sin cargar datos; por eso una URL con una solicitud válida no cambia al modo Cotización ni precarga cliente y artículos.

## Solución

- Consultar la solicitud por id, sin filtrar por una columna inexistente.
- Mantener RLS como autoridad de acceso; no ampliar permisos ni exponer la tabla a otros roles.
- Conservar las validaciones posteriores de producto, datos de cliente y cotización.
- No añadir organización a la tabla, migración ni firma RPC.

## Aceptación

- La prueba confirma el esquema global y la política CRM de lectura.
- La consulta del POS filtra por id y no pide organization_id.
- No se modifica ninguna política RLS ni se agregan datos de prueba a producción.

## Fuentes

- supabase/migrations/20261022154601_visualcorp_core_inventory_sales.sql, definición de public_requests.
- supabase/migrations/20261023215919_visualcorp_editable_access_profiles.sql, política global public_requests_staff_read y permiso crm.view.
- Supabase production information_schema, consultado el 2026-12-11: public_requests no tiene organization_id.
- Supabase production, consulta de id/created_at/status: no hay solicitudes reales disponibles para una prueba de ruta.
