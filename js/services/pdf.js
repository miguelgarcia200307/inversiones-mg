// Plan de pagos en PDF con diseño de marca. Nunca incluye tasas, ganancias ni rendimiento.
// Librerías: jspdf 4.2.1 y jspdf-autotable 5.0.9 (jsDelivr, ES modules), cargadas bajo demanda.
import { cop, fechaCorta, fechaLarga, telefonoBonito, slugArchivo, hoyBogota } from '../core/format.js';
import { nombreCredito } from '../core/templates.js';
import { cuotaPagada, saldoCuota, estadoVisible } from '../core/mora.js';
import { toast } from '../ui/toast.js';

let libs = null;
let logo = null;

export async function precargar() {
  if (!libs) {
    libs = Promise.all([
      import('https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm'),
      import('https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/+esm'),
    ]).catch((e) => { libs = null; throw e; });
  }
  if (!logo) {
    logo = fetch('./assets/icons/pdf-logo.png').then((r) => r.blob()).then((b) => new Promise((res) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(b);
    })).catch(() => null);
  }
  return Promise.all([libs, logo]);
}

const VERDE = [11, 110, 79], DORADO = [184, 146, 90], TINTA = [18, 20, 23], GRIS = [94, 99, 107], GRIS3 = [154, 160, 168], LINEA = [230, 226, 217], FONDO = [245, 243, 238];

const ESTADO_TXT = { pagada: 'Pagada', vencida: 'Vencida', hoy: 'Vence hoy', parcial: 'Parcial', pendiente: 'Pendiente' };

/**
 * @returns {Promise<{blob: Blob, nombre: string}>}
 */
export async function generarPDFPlan({ credito, cliente, cuotas, visibilidad: vis, ajustes, portalUrl, hoy = hoyBogota() }) {
  const [[{ jsPDF }, { autoTable }], logoData] = await precargar();
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 48;
  const negocio = ajustes?.nombre_negocio || 'Inversiones MG';
  doc.setProperties({ title: `Plan de pagos — ${nombreCredito(credito)}`, author: negocio, creator: negocio, subject: 'Plan de pagos' });

  // Encabezado de marca
  doc.setFillColor(...FONDO); doc.rect(0, 0, W, 96, 'F');
  doc.setDrawColor(...DORADO); doc.setLineWidth(1.5); doc.line(0, 96, W, 96);
  if (logoData) doc.addImage(logoData, 'PNG', M, 24, 48, 48);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(...TINTA);
  doc.text(negocio, M + 62, 46);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GRIS);
  doc.text(ajustes?.telefono_negocio ? `WhatsApp ${telefonoBonito(ajustes.telefono_negocio)}` : 'Plan de pagos', M + 62, 64);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...VERDE);
  doc.text('PLAN DE PAGOS', W - M, 46, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRIS);
  doc.text(credito.codigo, W - M, 62, { align: 'right' });

  // Título
  let y = 136;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(...TINTA);
  doc.text(nombreCredito(credito), M, y);
  const anchoTitulo = doc.getTextWidth(nombreCredito(credito));
  doc.setFont('helvetica', 'normal'); doc.setFontSize(13); doc.setTextColor(...GRIS);
  doc.text(`  ·  Inicia el ${fechaLarga(credito.fecha_inicio)}`, M + anchoTitulo, y);
  y += 26;

  // Datos del cliente
  if (vis.mostrar_cliente && cliente) {
    doc.setFontSize(10); doc.setTextColor(...GRIS3); doc.text('CLIENTE', M, y); y += 15;
    doc.setFontSize(12); doc.setTextColor(...TINTA); doc.setFont('helvetica', 'bold'); doc.text(cliente.nombre, M, y);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRIS); doc.setFontSize(10.5);
    y += 15; doc.text(`Documento ${cliente.documento}  ·  ${telefonoBonito(cliente.telefono)}`, M, y);
    if (cliente.direccion) { y += 14; doc.text(cliente.direccion, M, y, { maxWidth: W - 2 * M }); }
    y += 22;
  }

  // Resumen (solo lo que el usuario decidió mostrar)
  const pendientes = cuotas.filter((c) => !cuotaPagada(c));
  const saldo = pendientes.reduce((s, c) => s + saldoCuota(c), 0);
  const proxima = [...pendientes].sort((a, b) => a.numero - b.numero)[0];
  const resumen = [];
  if (vis.mostrar_monto) resumen.push(['Valor prestado', cop(credito.monto)]);
  if (vis.mostrar_total) resumen.push(['Total a pagar', cop(credito.valor_cuota * credito.num_cuotas)]);
  if (vis.mostrar_progreso) resumen.push(['Cuotas pagadas', `${cuotas.length - pendientes.length} de ${credito.num_cuotas}`]);
  if (vis.mostrar_saldo) resumen.push(['Saldo pendiente', cop(saldo)]);
  if (vis.mostrar_proxima && proxima) resumen.push(['Próxima cuota', `${cop(saldoCuota(proxima))} · ${fechaCorta(proxima.fecha_vencimiento)}`]);
  // Tarjetas en filas de hasta 3
  for (let f = 0; f < resumen.length; f += 3) {
    const fila = resumen.slice(f, f + 3);
    const ancho = (W - 2 * M - (fila.length - 1) * 10) / fila.length;
    fila.forEach(([k, v], i) => {
      const x = M + i * (ancho + 10);
      doc.setFillColor(...FONDO); doc.roundedRect(x, y, ancho, 52, 8, 8, 'F');
      doc.setFontSize(9); doc.setTextColor(...GRIS); doc.text(k.toUpperCase(), x + 12, y + 19);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(v.length > 18 ? 12.5 : 15); doc.setTextColor(...(k === 'Saldo pendiente' ? VERDE : TINTA)); doc.text(v, x + 12, y + 40);
      doc.setFont('helvetica', 'normal');
    });
    y += 62;
  }
  if (resumen.length) y += 8;

  // Tabla de cuotas
  const ord = [...cuotas].sort((a, b) => a.numero - b.numero);
  const conEstado = !!vis.mostrar_estado;
  const head = [['N.º', 'Fecha', 'Valor', ...(conEstado ? ['Estado'] : [])]];
  const body = ord.map((c) => {
    const est = estadoVisible(c, hoy);
    const estTxt = est === 'parcial' || (Number(c.pagado) > 0 && est !== 'pagada') ? `Abonado ${cop(c.pagado)}` : ESTADO_TXT[est];
    return [String(c.numero), fechaCorta(c.fecha_vencimiento), cop(c.valor), ...(conEstado ? [estTxt] : [])];
  });
  autoTable(doc, {
    startY: y, head, body, margin: { left: M, right: M, bottom: 60 },
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 11, cellPadding: { top: 9, bottom: 9, left: 10, right: 10 }, textColor: TINTA, lineColor: LINEA, lineWidth: { bottom: 0.6 } },
    headStyles: { fillColor: VERDE, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 46, halign: 'center' }, 2: { halign: 'right', fontStyle: 'bold' }, 3: { halign: 'left' } },
    alternateRowStyles: { fillColor: [251, 250, 247] },
    didParseCell(data) {
      // El encabezado sigue la alineación de su columna (N.º centrado, Valor a la derecha)
      if (data.section === 'head') { data.cell.styles.halign = ['center', 'left', 'right', 'left'][data.column.index] ?? 'left'; return; }
      if (data.section !== 'body' || !conEstado) return;
      const c = ord[data.row.index];
      if (cuotaPagada(c)) data.cell.styles.textColor = GRIS3;
      if (data.column.index === 3) {
        const est = estadoVisible(c, hoy);
        data.cell.styles.textColor = est === 'pagada' ? [19, 122, 74] : est === 'vencida' ? [179, 47, 47] : est === 'hoy' ? [154, 93, 11] : GRIS;
        data.cell.styles.fontStyle = 'bold';
        if (est === 'pagada') data.cell.styles.cellPadding = { top: 9, bottom: 9, left: 26, right: 10 };
      }
    },
    didDrawCell(data) {
      if (data.section !== 'body' || !conEstado) return;
      const c = ord[data.row.index];
      if (!cuotaPagada(c)) return;
      const { x, y: cy, width, height } = data.cell;
      if (data.column.index <= 2) {
        // Tachado sobre el texto de las cuotas pagadas
        const texto = String(data.cell.raw);
        doc.setFontSize(11);
        const tw = doc.getTextWidth(texto) * (data.column.index === 2 ? 1.04 : 1);
        const align = data.cell.styles.halign;
        const pad = 10;
        const x0 = align === 'right' ? x + width - pad - tw : align === 'center' ? x + (width - tw) / 2 : x + pad;
        doc.setDrawColor(...GRIS3); doc.setLineWidth(0.9);
        doc.line(x0 - 1, cy + height / 2, x0 + tw + 1, cy + height / 2);
      }
      if (data.column.index === 3) {
        // Check dibujado (las fuentes estándar de PDF no tienen "✓")
        const cx = x + 11, my = cy + height / 2;
        doc.setDrawColor(30, 158, 98); doc.setLineWidth(1.8);
        doc.line(cx, my, cx + 3.5, my + 3.8);
        doc.line(cx + 3.5, my + 3.8, cx + 10, my - 4.2);
      }
    },
  });
  y = doc.lastAutoTable.finalY + 26;

  // Enlace al portal
  if (vis.incluir_enlace && portalUrl) {
    if (y > H - 110) { doc.addPage(); y = 64; }
    doc.setFillColor(230, 242, 236); doc.roundedRect(M, y, W - 2 * M, 50, 8, 8, 'F');
    doc.setFontSize(10.5); doc.setTextColor(...VERDE); doc.setFont('helvetica', 'bold');
    doc.text('Consulta tu plan en cualquier momento', M + 14, y + 20);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    doc.textWithLink('Abrir mi plan de pagos en línea', M + 14, y + 36, { url: portalUrl });
    y += 66;
  }

  // Pie en cada página
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINEA); doc.setLineWidth(0.6); doc.line(M, H - 44, W - M, H - 44);
    doc.setFontSize(9); doc.setTextColor(...GRIS3); doc.setFont('helvetica', 'normal');
    doc.text(`Generado el ${fechaLarga(hoy)} · ${negocio}`, M, H - 28);
    doc.text(`Página ${i} de ${paginas}`, W - M, H - 28, { align: 'right' });
  }

  const nombre = `Plan-de-pagos-${slugArchivo(`Credito-${credito.consecutivo_cliente}`)}-${slugArchivo(cliente?.nombre ?? 'cliente')}.pdf`;
  return { blob: doc.output('blob'), nombre };
}

/** Comparte con el menú de iOS (Web Share API con archivo); si no hay soporte, descarga. */
export async function compartirPDF(blob, nombre, titulo) {
  const file = new File([blob], nombre, { type: 'application/pdf' });
  const compartir = () => navigator.share({ files: [file], title: titulo });
  if (navigator.canShare?.({ files: [file] })) {
    try { await compartir(); return; }
    catch (e) {
      if (e?.name === 'AbortError') return;
      if (e?.name === 'NotAllowedError') {
        // El gesto del usuario expiró mientras se generaba el PDF: pedir un toque más
        toast('PDF listo', { tipo: 'info', detalle: 'Toca Compartir para enviarlo.', accion: { texto: 'Compartir', fn: () => compartir().catch(() => {}) }, ms: 10000 });
        return;
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('PDF descargado', { detalle: nombre });
}
