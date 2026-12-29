# Motor local de rutas de Cartelera

Cartelera puede agrupar visitas y comparar órdenes sin un servicio de pago. Para calcular tiempos y distancias por carretera se necesita un motor OSRM local y el trabajador de la Suite. Mientras esté desconectado, Cartelera conserva la planificación manual y las estimaciones en línea recta.

## Preparación en la computadora del local

1. Instalar Node.js 24 y preparar OSRM con los datos de OpenStreetMap de la zona necesaria. Seguir la guía oficial de [OSRM](https://github.com/Project-OSRM/osrm-backend) y sus [servicios HTTP](https://project-osrm.org/docs/v5.24.0/api/). Incluir las zonas de salida, instalaciones y regreso en el archivo de datos. Revisar la licencia de los datos y conservar la atribución de OpenStreetMap.
2. Iniciar osrm-routed con el conjunto preparado y la interfaz HTTP local 127.0.0.1:5000. Verificar la respuesta del servicio desde la misma computadora. No abrir el puerto a Internet.
3. Configurar en el entorno protegido del proceso SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y, si cambia el puerto, WORKSHOP_OSRM_URL. La clave de servicio solo debe estar en la computadora autorizada. Nunca usarla en variables VITE ni guardarla en el repositorio.
4. Desde la carpeta de la Suite ejecutar node scripts/workshop-road-worker.mjs. Para una comprobación puntual añadir --once. Configurar el inicio automático con la cuenta de servicio local y supervisar sus registros.

## Verificación y recuperación

Abrir Cartelera, elegir visitas autorizadas y solicitar el cálculo por carretera. Comparar tiempos de trayectos conocidos y revisar la propuesta antes de confirmar. Si el motor se detiene, la solicitud vence y la agenda manual sigue disponible. Reiniciar ambos procesos y repetir el cálculo. Antes de ampliar el piloto, medir puntualidad, kilómetros y tiempo de planificación con Coordinación.

El trabajador solicita únicamente coordenadas para el motor local. La ubicación puntual del navegador requiere autorización del dispositivo y no se guarda como historial de seguimiento. El trazado mostrado en el mapa es una guía entre paradas; las distancias y los tiempos viales provienen de la matriz del motor.
