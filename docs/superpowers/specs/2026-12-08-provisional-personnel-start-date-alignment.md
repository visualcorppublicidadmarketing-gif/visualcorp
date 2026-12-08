# Alineación de fecha provisional del personal

**Estado:** decisión confirmada por Esteban; corrección de datos de arranque del sistema.
**Fecha:** 2026-12-08.
**Fuente:** conversación con Esteban del 2026-12-08 y consulta de personnel_records / personnel_employment_periods en Supabase iomdmclkimfmvlzcrkyz.

## Requisito

Usar el 1 de diciembre de 2026 como fecha de inicio provisional para todas las fichas activas mientras Visual Corp comienza a usar Visual Corp Control. No representa una fecha laboral real confirmada. Esteban avisará cuándo comenzar a usar el sistema para cálculos de pagos, deudas, salarios u otros valores.

## Estado verificado antes del cambio

Hay 12 fichas activas y un período abierto por ficha. Diez fichas ya usan 2026-12-01. Las dos excepciones son:

- Esteban Nicola, Marketing / Diseñador en Marketing: ficha y período abierto 2026-09-28.
- Jonathan, Diseño / Diseñador: ficha y período abierto 2026-12-08.

## Alcance

Alinear a 2026-12-01 el campo de inicio de la ficha y el período abierto solo para esas dos excepciones. Mantener estado activo, compensación, cuentas vinculadas y demás historial. No cambiar períodos laborales cerrados ni iniciar cálculos financieros.

Registrar un evento de auditoría por ficha que indique la fecha anterior, la nueva fecha y su carácter provisional.

## Restricciones técnicas

- La tabla de períodos impide editar start_date mediante el flujo ordinario.
- El trigger sync_personnel_employment_period puede poner inactivo al trabajador al procesar una actualización; debe suspenderse durante el cambio y start_date de la ficha debe actualizarse explícitamente.
- El trigger de período laboral también se ejecuta ante cualquier UPDATE; suspenderlo durante esta corrección evita un cierre falso.
- Mantener activos los controles de acceso de Visual Corp y el trigger que asigna el actor. Atribuir la operación y su evento a Esteban.
- Si los datos ya cambiaron o no coinciden exactamente con la evidencia previa, abortar sin modificar nada.
- Validar que las 12 fichas activas y sus períodos abiertos queden en 2026-12-01.
