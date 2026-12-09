# Reconciliación de migraciones — 2026-12-09

- Hotfolder: aplicada en producción y verificada como `20261209185635_fleet_hotfolder_operator_and_w_index`: seis columnas, índice y restricción presentes. La copia anterior está archivada aquí; no debe reaplicarse.
- `admin_scoped_inventory_security`: el conector confirmó éxito al aplicar en producción las tres migraciones históricas de consumo de producción y políticas por sucursal, más `REVOKE SELECT` para anon en `inventory_active_inks` e `inventory_roll_logs`. Después el conector falló en dos consultas de verificación y una lista de migraciones. El identificador remoto y los objetos aún deben confirmarse; no reaplicar ni fusionar hasta reconciliar los archivos.
- Se conserva archivada la propuesta de revocación global; no se aplicó. Los controles generales que cubría siguen pendientes de diseño y pruebas para las rutas actuales.
- Pruebas locales de cambios acotados: tres suites, 57/57; sin la revocación global, la suite completa reportó 14 controles fallidos (12 generales y 2 ya corregidos con revocaciones puntuales en el laboratorio).
- Pendiente: confirmar historial y definiciones remotas; reubicar las tres migraciones antiguas fuera de la carpeta ejecutable y añadir el SQL aplicado con su versión real; probar y publicar el PR; revisar controles generales sin interrumpir rutas públicas.

Confirmación posterior: el historial remoto registra `20261209190203_admin_scoped_inventory_security`. Consulta de solo lectura confirmó las cuatro políticas con sucursal, ausencia de SELECT anónimo en ambas tablas y guardia de consumo. Las tres copias antiguas quedan archivadas; la versión remota canónica es la ejecutable. El diseño de privilegios generales permanece pendiente.
