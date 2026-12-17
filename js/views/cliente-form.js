// Formulario de cliente (crear y editar). Obligatorios: nombre, teléfono, documento y dirección.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja } from '../ui/sheet.js';
import { campo, inputTelefono } from '../ui/components.js';
import { confirmar } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { normalizarTelefono } from '../core/format.js';
import * as store from '../services/store.js';
import { insertar, actualizar, eliminar, ejecutar } from '../services/api.js';

/**
 * @param {{ cliente?: object, alGuardar?: (cliente:object)=>void, alEliminar?: Function }} op
 */
export function abrirFormCliente(op = {}) {
  const c = op.cliente ?? null;
  const nombre = h('input.input', { type: 'text', autocomplete: 'name', autocapitalize: 'words', enterkeyhint: 'next', maxlength: 120, placeholder: 'Ana Pérez', value: c?.nombre ?? '' });
  const telefono = inputTelefono({ valor: c?.telefono ?? '' });
  const documento = h('input.input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'next', maxlength: 20, placeholder: 'Cédula', value: c?.documento ?? '' });
  const direccion = h('input.input', { type: 'text', autocomplete: 'street-address', enterkeyhint: 'next', maxlength: 200, placeholder: 'Calle 10 # 20-30, barrio', value: c?.direccion ?? '' });
  const notas = h('textarea.textarea', { rows: 3, maxlength: 2000, placeholder: 'Opcional' });
  notas.value = c?.notas ?? '';

  const fNombre = campo('Nombre completo', nombre);
  const fTel = campo('Teléfono (WhatsApp)', telefono, { ayuda: 'Celular colombiano de 10 dígitos o fijo 60x.' });
  const fDoc = campo('Documento', documento);
  const fDir = campo('Dirección', direccion);
  const fNotas = campo('Notas', notas);

  const valores = () => ({
    nombre: nombre.value.trim().replace(/\s+/g, ' '),
    telefono: normalizarTelefono(telefono.value),
    documento: documento.value.trim(),
    direccion: direccion.value.trim(),
    notas: notas.value.trim() || null,
  });
  const sucio = () => {
    const v = valores();
    if (!c) return !!(v.nombre || telefono.value.trim() || v.documento || v.direccion || v.notas);
    return v.nombre !== c.nombre || (v.telefono ?? telefono.value) !== c.telefono || v.documento !== c.documento || v.direccion !== c.direccion || (v.notas ?? null) !== (c.notas ?? null);
  };

  function validar() {
    const v = valores();
    let ok = true;
    const err = (f, msg) => { f.setError(msg); if (msg) ok = false; };
    err(fNombre, v.nombre.length < 2 ? 'Escribe el nombre (mínimo 2 letras).' : null);
    err(fTel, !v.telefono ? 'Escribe un teléfono colombiano válido, por ejemplo 300 123 4567.' : null);
    err(fDoc, v.documento.length < 3 ? 'Escribe el documento (mínimo 3 caracteres).' : null);
    err(fDir, v.direccion.length < 3 ? 'Escribe la dirección.' : null);
    const repetido = v.documento && store.datos().clientes.find((x) => x.documento.trim() === v.documento && x.id !== c?.id);
    if (repetido) err(fDoc, `Ya existe un cliente con ese documento: ${repetido.nombre}.`);
    if (!ok) vibrar('error');
    return ok ? v : null;
  }
  for (const [inp, f] of [[nombre, fNombre], [telefono, fTel], [documento, fDoc], [direccion, fDir]]) {
    inp.addEventListener('input', () => f.setError(null));
  }

  const guardar = h('button.btn.block', { type: 'button' }, icon('check'), c ? 'Guardar cambios' : 'Crear cliente');
  guardar.addEventListener('click', async () => {
    const v = validar();
    if (!v) { hoja.el.querySelector('.invalid')?.focus(); return; }
    try {
      const fila = await ejecutar(guardar, async () => {
        if (c) return (await actualizar('clientes', { id: c.id }, v))[0];
        return insertar('clientes', v);
      }, { exito: c ? 'Cliente actualizado' : 'Cliente creado' });
      if (fila) store.parchear('clientes', fila);
      guardado = true;
      hoja.cerrar(true);
      op.alGuardar?.(fila);
    } catch { /* error mostrado */ }
  });

  let guardado = false;
  const borrar = c ? h('button.btn.tinted-danger.block.mt-8', { type: 'button' }, icon('basura'), 'Eliminar cliente') : null;
  borrar?.addEventListener('click', async () => {
    if (store.creditosDe(c.id).length) {
      toast('No se puede eliminar', { tipo: 'aviso', detalle: 'Este cliente tiene créditos registrados. Su historial se conserva.' });
      return;
    }
    const ok = await confirmar({ titulo: `¿Eliminar a ${c.nombre}?`, mensaje: 'Esta acción no se puede deshacer.', confirmar: 'Eliminar', destructivo: true });
    if (!ok) return;
    try {
      await ejecutar(borrar, () => eliminar('clientes', { id: c.id }), { exito: 'Cliente eliminado' });
      store.quitar('clientes', c.id);
      guardado = true;
      hoja.cerrar(true);
      op.alEliminar?.();
    } catch { /* error mostrado */ }
  });

  const hoja = abrirHoja({
    titulo: c ? 'Editar cliente' : 'Nuevo cliente', detente: 'completa',
    izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
    antesDeCerrar: async () => {
      if (guardado || !sucio()) return true;
      return confirmar({ titulo: '¿Descartar los cambios?', confirmar: 'Descartar', destructivo: true });
    },
    contenido: h('form.form', { onsubmit: (e) => { e.preventDefault(); guardar.click(); }, novalidate: true },
      fNombre, fTel, fDoc, fDir, fNotas, borrar),
    pie: guardar,
  });
  if (!c) nombre.setAttribute('autofocus', '');
  return hoja;
}
