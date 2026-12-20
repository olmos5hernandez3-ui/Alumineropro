import type { jsPDF as JsPdfType } from 'jspdf';
import { formatMXN, TallerConfig } from './storageHelpers';
import { buildPdfHeaderSpec, computePdfLogoMetrics, PdfLogoMetrics } from './pdfHeaderUtils';
import {
  formatDateTimeEsMx,
  MANDATORY_TICKET_FOOTER_NOTE,
  METODO_PAGO_LABELS,
  PagoProyectoRecord,
  TIPO_COMPROBANTE_LABELS,
} from './finanzasLogic';
import {
  deduplicateLocationSegments,
  formatMxWhatsappPairs,
  FREE_BRANDING_FOOTER_TEXT,
  sanitizeConceptoPartidas,
} from './reciboPngExport';

export interface ReciboPagoPdfResult {
  blob: Blob;
  file: File;
  filename: string;
}

function getSafeImageDims(doc: JsPdfType, dataUrl: string): { width?: number; height?: number } {
  if (!dataUrl) return {};
  try {
    const props = doc.getImageProperties(dataUrl);
    if (props && Number(props.width) > 0 && Number(props.height) > 0) {
      return { width: Number(props.width), height: Number(props.height) };
    }
  } catch {
    // ignore invalid image metadata
  }
  return {};
}

function drawLogoBox(
  doc: JsPdfType,
  logoDataUrl: string,
  x: number,
  y: number,
  metrics: PdfLogoMetrics
): void {
  if (!logoDataUrl) return;
  try {
    const fmt = logoDataUrl.startsWith('data:image/webp')
      ? 'WEBP'
      : logoDataUrl.startsWith('data:image/png')
        ? 'PNG'
        : 'JPEG';
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, metrics.frameW, metrics.frameH, 2, 2, 'F');
    doc.addImage(
      logoDataUrl,
      fmt,
      x + metrics.innerPadMm,
      y + metrics.innerPadMm,
      metrics.drawW,
      metrics.drawH
    );
  } catch {
    // ignore broken logo image
  }
}

function drawSignatureInBox(
  doc: JsPdfType,
  dataUrl: string | undefined,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): void {
  if (!dataUrl) return;
  try {
    const fmt = dataUrl.startsWith('data:image/webp')
      ? 'WEBP'
      : dataUrl.startsWith('data:image/png')
        ? 'PNG'
        : 'JPEG';
    const dims = getSafeImageDims(doc, dataUrl);
    const pad = 2;
    const maxW = Math.max(10, boxW - pad * 2);
    const maxH = Math.max(8, boxH - pad * 2);
    let drawW = maxW;
    let drawH = maxH;
    if (dims.width && dims.height) {
      const ratio = dims.width / dims.height;
      if (maxW / maxH > ratio) {
        drawH = maxH;
        drawW = drawH * ratio;
      } else {
        drawW = maxW;
        drawH = drawW / ratio;
      }
    }
    const dx = boxX + (boxW - drawW) / 2;
    const dy = boxY + (boxH - drawH) / 2;
    doc.addImage(dataUrl, fmt, dx, dy, drawW, drawH);
  } catch {
    // ignore invalid signature data url
  }
}

export function buildReciboPagoPdfFilename(folio: string, clienteNombre: string): string {
  const slug =
    (clienteNombre || 'cliente')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cliente';
  const cleanFolio = (folio || 'REC-001').trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '-');
  return `${cleanFolio}-${slug}.pdf`;
}

export async function buildPdfReciboPagoFile(args: {
  pago: PagoProyectoRecord;
  taller: TallerConfig;
  historialPagosProyecto?: PagoProyectoRecord[];
  showFreeBrandingFooter?: boolean;
}): Promise<ReciboPagoPdfResult> {
  const {
    pago,
    taller,
    historialPagosProyecto = [],
    showFreeBrandingFooter = false,
  } = args;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });

  const fechaHoraLabel = formatDateTimeEsMx(pago.fechaHoraIso || pago.createdAt);
  const dims = getSafeImageDims(doc, taller.logoDataUrl);
  const headerSpec = buildPdfHeaderSpec(taller, 'cotizacion', {
    dateLabel: fechaHoraLabel,
    naturalLogoWidth: dims.width,
    naturalLogoHeight: dims.height,
  });
  const logoMetrics = headerSpec.showLogo
    ? computePdfLogoMetrics({
        naturalWidth: dims.width,
        naturalHeight: dims.height,
        zoomPct: headerSpec.logoZoomPct,
        align: headerSpec.logoAlign,
      })
    : null;

  const h = Math.max(34, headerSpec.headerHeightMm);

  // Encabezado del taller con logo, nombre, WhatsApp/teléfono y dirección
  doc.setFillColor(...headerSpec.theme.bgRgb);
  doc.rect(0, 0, 216, h, 'F');
  doc.setFillColor(...headerSpec.theme.accentRgb);
  doc.rect(0, h - 1.6, 216, 1.6, 'F');

  let textStartX = 14;
  if (headerSpec.showLogo && logoMetrics) {
    const logoY = Math.max(4.5, (h - 1.6 - logoMetrics.frameH) / 2);
    drawLogoBox(doc, headerSpec.logoDataUrl, 14, logoY, logoMetrics);
    textStartX = 14 + logoMetrics.frameW + 5;
  }

  const workshopTitle = (taller.nombre || 'Mi Taller de Aluminio y Vidrio').trim();
  const formattedWa = formatMxWhatsappPairs(taller.tel);
  const contactBits = [
    formattedWa ? `WhatsApp / Tel: ${formattedWa}` : '',
    taller.responsable ? `Resp: ${taller.responsable}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const addressBits = deduplicateLocationSegments(
    taller.ubicacion,
    taller.municipio,
    taller.estado
  );

  doc.setTextColor(...headerSpec.theme.textRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const titleLines = doc.splitTextToSize(workshopTitle, 118) as string[];
  doc.text(titleLines[0] || workshopTitle, textStartX, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...headerSpec.theme.mutedRgb);
  if (contactBits) {
    const contactLines = doc.splitTextToSize(contactBits, 118) as string[];
    doc.text(contactLines[0] || '', textStartX, 18.2);
  }
  if (addressBits) {
    const addrLines = doc.splitTextToSize(`Dirección: ${addressBits}`, 118) as string[];
    doc.text(addrLines[0] || '', textStartX, 23.0);
  }

  // Bloque derecho del encabezado: Folio REC-XXX y fecha/hora
  doc.setTextColor(...headerSpec.theme.accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('COMPROBANTE DE PAGO', 202, 10.5, { align: 'right' });

  doc.setTextColor(...headerSpec.theme.textRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(pago.folio, 202, 17.0, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...headerSpec.theme.mutedRgb);
  doc.text(fechaHoraLabel, 202, 22.5, { align: 'right' });

  let y = h + 8;

  // Banda de tipo de comprobante + estado LIQUIDADO
  const isLiquidado = pago.tipo === 'liquidacion' || pago.saldoPendienteSnapshot <= 0.01;
  const tipoLabel = TIPO_COMPROBANTE_LABELS[pago.tipo];

  if (isLiquidado) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(16, 185, 129);
  } else {
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(37, 99, 235);
  }
  doc.setLineWidth(0.4);
  doc.roundedRect(14, y, 188, 12, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  if (isLiquidado) {
    doc.setTextColor(6, 95, 70);
  } else {
    doc.setTextColor(30, 64, 175);
  }
  doc.text(tipoLabel.toUpperCase(), 19, y + 7.6);

  if (isLiquidado) {
    doc.setFillColor(5, 150, 105);
    doc.roundedRect(154, y + 2.3, 44, 7.4, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text('LIQUIDADO 100%', 176, y + 7.2, { align: 'center' });
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Cotización: ${pago.cotizacionFolio}`, 197, y + 7.4, { align: 'right' });
  }

  y += 17;

  // Caja de datos del cliente y operación
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 188, 34, 2, 2, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text('DATOS DEL CLIENTE Y OPERACIÓN', 18, y + 6.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Cliente: ${pago.clienteNombre}`, 18, y + 12.6);
  doc.text(`Método de pago: ${METODO_PAGO_LABELS[pago.metodoPago]}`, 122, y + 12.6);

  doc.text(`Teléfono: ${pago.clienteTelefono || 'No especificado'}`, 18, y + 18.2);
  doc.text(`Cotización ref.: ${pago.cotizacionFolio}`, 122, y + 18.2);

  const conceptoLimpio = sanitizeConceptoPartidas(pago.proyectoConcepto);
  const conceptoLines = doc.splitTextToSize(`Concepto: ${conceptoLimpio}`, 178) as string[];
  doc.text(conceptoLines[0] || '', 18, y + 23.8);

  const entregaText = pago.fechaEntregaEstimada
    ? `Fecha estimada de entrega: ${pago.fechaEntregaEstimada}`
    : 'Fecha estimada de entrega: A convenir con el cliente';
  doc.text(entregaText, 18, y + 29.4);

  y += 40;

  // Bloque de desglose financiero principal
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, y, 188, 42, 2, 2, 'FD');

  doc.setFillColor(15, 23, 42);
  doc.rect(14, y, 188, 7.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('RESUMEN DEL COMPROBANTE (MXN)', 18, y + 5.1);

  const rowX = 18;
  const valX = 198;
  let ry = y + 14;

  const drawRow = (label: string, value: string, bold = false, accentRgb?: [number, number, number]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9);
    doc.setTextColor(...(accentRgb || ([30, 41, 59] as [number, number, number])));
    doc.text(label, rowX, ry);
    doc.text(value, valX, ry, { align: 'right' });
    ry += bold ? 7.2 : 6.2;
  };

  drawRow('Total del proyecto:', formatMXN(pago.totalProyectoSnapshot));
  if (pago.pagadoPrevioSnapshot > 0) {
    drawRow('Anticipos / abonos previos:', formatMXN(pago.pagadoPrevioSnapshot));
  }
  drawRow(
    pago.tipo === 'anticipo'
      ? 'Anticipo recibido hoy:'
      : pago.tipo === 'liquidacion'
        ? 'Pago final de liquidación recibido hoy:'
        : 'Abono recibido hoy:',
    formatMXN(pago.monto),
    true,
    [4, 120, 87]
  );

  doc.setDrawColor(226, 232, 240);
  doc.line(18, ry - 3.5, 198, ry - 3.5);

  drawRow(
    'Saldo pendiente por liquidar:',
    isLiquidado ? '$0.00 MXN (LIQUIDADO)' : formatMXN(pago.saldoPendienteSnapshot),
    true,
    isLiquidado ? [4, 120, 87] : [180, 83, 9]
  );

  y += 48;

  // Historial de abonos + pago final (especialmente útil en abonos intermedios y liquidación total)
  const historyRows = [...historialPagosProyecto]
    .sort((a, b) => a.createdAt - b.createdAt);
  const hasCurrentInHistory = historyRows.some((r) => r.id === pago.id || r.folio === pago.folio);
  const fullHistory = hasCurrentInHistory ? historyRows : [...historyRows, pago];

  if (fullHistory.length > 0 && (pago.tipo === 'liquidacion' || fullHistory.length > 1)) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('HISTORIAL DE PAGOS DEL PROYECTO', 14, y);
    y += 4;

    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 188, 6.5, 'F');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    doc.text('Folio', 17, y + 4.5);
    doc.text('Fecha', 42, y + 4.5);
    doc.text('Tipo', 74, y + 4.5);
    doc.text('Método', 132, y + 4.5);
    doc.text('Monto', 198, y + 4.5, { align: 'right' });
    y += 6.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    for (const item of fullHistory.slice(0, 8)) {
      const isCurrent = item.id === pago.id || item.folio === pago.folio;
      doc.setFont('helvetica', isCurrent ? 'bold' : 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(item.folio, 17, y + 4.5);
      doc.text(formatDateTimeEsMx(item.fechaHoraIso || item.createdAt).slice(0, 10), 42, y + 4.5);
      doc.text(TIPO_COMPROBANTE_LABELS[item.tipo].replace(' (100% Pagado)', ''), 74, y + 4.5);
      doc.text(METODO_PAGO_LABELS[item.metodoPago], 132, y + 4.5);
      doc.text(formatMXN(item.monto), 198, y + 4.5, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(14, y + 6.2, 202, y + 6.2);
      y += 6.4;
    }
    y += 6;
  }

  if (pago.notas) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    const notaLines = doc.splitTextToSize(`Observaciones: ${pago.notas}`, 188) as string[];
    doc.text(notaLines.slice(0, 2), 14, y);
    y += notaLines.slice(0, 2).length * 4.2 + 4;
  }

  // Espacio de firmas digitales (Taller y Cliente)
  const sigY = Math.max(y + 4, 198);
  const boxW = 86;
  const boxH = 26;

  // Firma Taller
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(14, sigY, boxW, boxH, 1.5, 1.5, 'FD');
  drawSignatureInBox(doc, pago.firmaTallerDataUrl, 14, sigY, boxW, boxH);
  doc.setDrawColor(100, 116, 139);
  doc.line(20, sigY + boxH + 3, 94, sigY + boxH + 3);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Recibí conforme (Taller)', 57, sigY + boxH + 7.2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text((taller.responsable || workshopTitle).slice(0, 40), 57, sigY + boxH + 11, {
    align: 'center',
  });

  // Firma Cliente
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(116, sigY, boxW, boxH, 1.5, 1.5, 'FD');
  drawSignatureInBox(doc, pago.firmaClienteDataUrl, 116, sigY, boxW, boxH);
  doc.setDrawColor(100, 116, 139);
  doc.line(122, sigY + boxH + 3, 196, sigY + boxH + 3);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Conformidad del Cliente', 159, sigY + boxH + 7.2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(pago.clienteNombre.slice(0, 40), 159, sigY + boxH + 11, { align: 'center' });

  // Nota legal obligatoria al pie
  const footerY = 252;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, footerY, 188, 13, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(146, 64, 14);
  const noteLines = doc.splitTextToSize(`NOTA IMPORTANTE: ${MANDATORY_TICKET_FOOTER_NOTE}`, 180) as string[];
  doc.text(noteLines, 18, footerY + 5.4);

  if (showFreeBrandingFooter) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139); // #64748b
    doc.text(FREE_BRANDING_FOOTER_TEXT, 108, footerY + 18.2, { align: 'center' });
  }

  const blob = doc.output('blob');
  const filename = buildReciboPagoPdfFilename(pago.folio, pago.clienteNombre);
  const file = new File([blob], filename, { type: 'application/pdf' });
  return { blob, file, filename };
}
