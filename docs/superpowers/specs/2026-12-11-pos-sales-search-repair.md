# Corrección del historial de ventas del POS

**Fecha:** 2026-12-11
**Estado:** Aprobado para implementación por instrucción del usuario «haz todo aquello».
**Alcance:** Consulta del historial de ventas y su paginación mediante una migración correctiva aditiva.

## Hallazgo confirmado

El RPC existente search_visualcorp_pos_sales falla en producción con SQLSTATE 42703: column c.name does not exist. La tabla public.customers tiene full_name, no name. Los logs de producción registraron 29 errores entre el 10 y el 11 de diciembre de 2026. La función también construye el campo JSON paid desde collected, pero esa columna no está proyectada por el CTE paginado. La consulta calcula row_number antes de OFFSET y filtra filas por v_limit, lo que deja vacías las páginas siguientes; el método común no usa payment_method cuando una venta todavía no tiene pagos registrados.

## Solución

- Añadir una migración nueva y aditiva con CREATE OR REPLACE FUNCTION para corregir ambas referencias.
- Conservar sin cambios los nueve argumentos, tipos, valores predeterminados y tipo de retorno de la firma RPC actual.
- Buscar nombres mediante customers.full_name.
- Proyectar visualcorp_sale_balance.collected al resultado filtrado y devolverlo como JSON paid.
- Aplicar el límite de página considerando v_offset y usar payment_method como respaldo cuando no hay filas en sale_payments.
- Hacer que el POS acumule páginas sin duplicar ventas.
- No aplicar la migración directamente a Supabase en este trabajo.

## Aceptación

- Una prueba PGlite ejecuta la migración sobre tablas fixture mínimas con la columna customers.full_name.
- La consulta devuelve ventas y pagos, permite filtrar por nombre de cliente y no hace referencia a columnas inexistentes.
- Las páginas posteriores devuelven resultados, los resúmenes de pagos pendientes usan el método legado y las devoluciones liquidadas reducen el total cobrado.
- La firma de nueve argumentos se conserva.
- No se modifica ninguna otra firma RPC ni se altera el ledger de migraciones aplicado.

## Fuentes

- Logs de Supabase de producción consultados el 2026-12-11; error 42703 repetido 29 veces.
- public.customers en producción: columnas confirmadas mediante information_schema; contiene full_name.
- supabase/migrations/20261124190020_pos_reliable_balance_and_search.sql en origin/main 234245a3a5c3a97d550b9de62775b59f09f47e26.
