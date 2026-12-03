# Flujo de Diseño por grupos

## Cinco pasos aplicados

1. **Cuestionar supuestos.** El asesor responsable es el registrado en la venta. El disparador es un abono neto positivo registrado, incluso cuando la ruta de impresión exige un anticipo mayor. Una venta puede incluir varias órdenes y solo entran a Diseño las que contienen una etapa DIS.
2. **Eliminar fricción.** POS conserva su flujo de confirmación, abono, brief y adjuntos. La base de datos asigna el grupo cuando ya existen venta, etapa y abono. La ficha de Diseño reúne los datos técnicos y los adjuntos comerciales. El aviso de faltantes llega al asesor responsable en Mi semana.
3. **Simplificar.** Una sucursal puede tener tantos grupos como necesite. Cada asesor tiene un grupo de enrutamiento por sucursal. Cada grupo admite varios asesores y diseñadores. Un diseñador puede pertenecer a varios grupos. Los trabajos ya admitidos conservan el grupo de ingreso.
4. **Acelerar.** Los botones y las teclas 0–4 operan sobre la ficha o tarjeta con foco. El estado se confirma en línea y el último cambio propio admite deshacer cuando las etapas dependientes y el historial de arte lo permiten.
5. **Automatizar con seguridad.** Las políticas y RPC consultan las membresías vigentes en cada solicitud. Cada cambio usa una revisión bajo bloqueo de fila. La aprobación existente y los controles de entrega de arte siguen aplicando.

## Operación y permisos

| Tecla | Estado | Acción |
|---|---|---|
| 0 | En cola | Estado inicial. Asesoría, Diseño o coordinación pueden volver desde En proceso. |
| 1 | En proceso | Asesoría, Diseño o coordinación pueden iniciar si ya se cumplen los requisitos. Si el asesor inicia sin responsable, un diseñador del grupo puede tomar el trabajo pulsando 1 en su ficha. |
| 2 | Finalizado | Asesoría, Diseño o coordinación pueden finalizar según los controles de la etapa. Si se exige revisión de arte, la persona asignada entrega primero su versión en la ficha y esta acción actualiza el estado automáticamente. |
| 3 | Aprobado | Asesoría o coordinación. Si se exige revisión, confirma el asesor responsable o coordinación mediante el circuito de revisión existente. |
| 4 | Enviado | Asesoría o coordinación registra que ya realizó el envío. El botón registra el hito en la orden, sin contactar al cliente. |

Diseño y coordinación pueden enviar el aviso **Falta información** con el motivo. El evento guarda actor, fecha y motivo. El asesor responsable recibe un aviso persistente con enlace a la ficha y puede marcarlo como leído. El filtro **Ingresos de Diseño** de Mi semana usa la fecha local de Guayaquil en que se admitió el trabajo. Un pago revertido conserva el historial y bloquea nuevos cambios hasta que haya un abono válido.

## Configuración de los primeros grupos

Crear **Grupo 1** y **Grupo 2** en `design_workgroups` con el UUID confirmado de la organización y sucursal. Registrar en `design_workgroup_members` las cuentas de Google ya vinculadas a los perfiles activos `asesoras` y `disenador_grafico`. La RLS permite a coordinación crear y actualizar grupos y agregar o retirar integrantes en su sucursal. La ficha de equipo existente no incluye un editor de grupos.

```sql
insert into public.design_workgroups (organization_id, branch_id, name)
values (:organization_id, :branch_id, 'Grupo 1'),
       (:organization_id, :branch_id, 'Grupo 2')
returning id, name;

insert into public.design_workgroup_members (group_id, user_id, member_role)
values (:group_1, :advisor_1, 'advisor'), (:group_1, :designer_1, 'designer'),
       (:group_2, :advisor_2, 'advisor'), (:group_2, :designer_2, 'designer');
```

Los parámetros representan identificadores confirmados. Al agregar la asociación del asesor se admiten sus órdenes pagadas abiertas con etapa DIS y sin ingreso previo. Conservar el grupo histórico al revocar una persona permite mantener la trazabilidad de trabajos ya admitidos.

**Preflight de producción (2026-12-03):** Supabase tiene los perfiles `asesoras` y `disenador_grafico` activos, pero no hay membresías activas asignadas a esos perfiles. No se sembraron integrantes ni parejas por inferencia. Después de activar las cuentas de Google y asignarles el perfil y sucursal correctos, coordinación debe crear los grupos y agregar a las personas confirmadas. La tabla histórica `production_orders` no tenía órdenes activas durante la revisión.

## Checklist

- [x] Ejecutar `node --test scripts/test-design-workgroups.mjs` sobre PostgreSQL embebido con un esquema de prueba. Verifica abono anterior y posterior a la creación de la etapa, varios asesores en un grupo, asesor duplicado entre grupos, aislamiento de órdenes y archivos, supervisor por sucursal, aviso, revisiones, deshacer, reversión de abono y revocación de membresía.
- [x] Ejecutar `node scripts/test-design-workflow-browser.mjs`. Verifica teclado en controles, escritura en el textarea, bloqueo de aprobación para diseñador, deshacer y aviso dentro del portal del detalle; cambio de superficies claro/oscuro; contraste mínimo 4.5:1 en estados y enlaces; y ausencia de desbordamiento a 390, 768, 950, 1280 y 1366 px en ambos temas.
- [x] Ejecutar `npm run typecheck`, `npm run build:checked` y `git diff --check` en el worktree.
- [ ] En Supabase de pruebas, aplicar la migración sobre el esquema completo y abrir Google con las cuatro cuentas confirmadas y una de coordinación.
- [ ] Desde POS, confirmar un trabajo con brief, imagen, enlace y abono. Confirmar otro sin abono y registrar el pago en una segunda operación. Comparar cartelera de Mi semana, cola DIS y enlaces directos con cuentas de ambos grupos.
- [ ] Validar la sincronización entre dos sesiones, enlaces privados del brief y aviso recibido tras abrir Mi semana en una sesión del asesor.
- [ ] Validar una ruta con revisión de arte, con y sin correcciones, y confirmar que el atajo 4 solo registra Enviado. Verificar que se preserven los gates de entrega y producción.
- [ ] Con la sesión del diseñador abierta, revocar primero su grupo y luego, en otro caso, su perfil. Refrescar y verificar ausencia de la orden, rechazo de acciones y de nuevos enlaces de Storage. Los enlaces firmados que ya se emitieron conservan su vencimiento.
- [ ] Revisar las pantallas completas a 390, 768, 1280 y 1366 px, con barra lateral desplegada y compactada.

## Selección de interfaz

Se revisaron Kbd y Alert de HeroUI v3, Toast de shadcn y Animated List de Magic UI. Se usaron botones, etiquetas de teclado, mensajes en línea y la ficha existente de la Suite. El estado persistente y las notificaciones se pueden leer sin animación y sin dependencias adicionales. La guía compartida de interfaz de Obsidian no estaba en la ruta indicada.
