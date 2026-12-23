export type POSCorrectionAction = 'void' | 'refund' | 'edit';

export type POSCorrectionImpact = {
  action: POSCorrectionAction;
  originalDocumentCode: string;
  title: string;
  cashEffect: string;
  stockEffect: string;
  productionEffect: string;
  traceabilityNote: string;
};

export function describePOSCorrectionImpact(
  sale: Record<string, any>,
  action: POSCorrectionAction,
): POSCorrectionImpact {
  const code = String(sale.sale_code || sale.code || sale.id || 'Sin código');

  if (action === 'void') {
    return {
      action,
      originalDocumentCode: code,
      title: `Impacto antes de anular ${code}`,
      cashEffect: 'Los pagos registrados quedarán marcados para reversión y deben revisarse en caja.',
      stockEffect: 'Las existencias descontadas pueden revertirse según el flujo autorizado de inventario.',
      productionEffect: 'Las órdenes de trabajo asociadas requieren cancelación o pausa en Taller.',
      traceabilityNote: `Se conserva trazabilidad con el documento original ${code}.`,
    };
  }

  if (action === 'refund') {
    return {
      action,
      originalDocumentCode: code,
      title: `Impacto antes de registrar devolución de ${code}`,
      cashEffect: 'El reembolso afecta el saldo neto y se registra como movimiento separado en caja.',
      stockEffect: 'Solo reingresan a inventario las unidades devueltas que se confirmen en buen estado.',
      productionEffect: 'Revisa si el pedido sigue en proceso para detener impresión o acabado.',
      traceabilityNote: `La devolución queda vinculada al documento original ${code}.`,
    };
  }

  return {
    action,
    originalDocumentCode: code,
    title: `Impacto antes de corregir ${code}`,
    cashEffect: 'Los pagos previos conservan su sesión de caja original; solo lo nuevo usa el turno actual.',
    stockEffect: 'Cambiar cantidades o variantes ajusta diferencias de existencia al confirmar.',
    productionEffect: 'Notifica a Producción si cambian medidas, acabado o fecha de entrega.',
    traceabilityNote: `El historial de correcciones queda ligado a ${code}.`,
  };
}
