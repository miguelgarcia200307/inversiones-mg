// Diálogos de confirmación estilo iOS (alerta centrada).
import { h } from './dom.js';
import { vibrar } from './haptics.js';

/**
 * @param {object} op
 * @param {string} op.titulo
 * @param {string} [op.mensaje]
 * @param {string} [op.confirmar='Aceptar']
 * @param {string} [op.cancelar='Cancelar']
 * @param {boolean} [op.destructivo]
 * @param {{placeholder?:string, valor?:string, multilinea?:boolean, requerido?:boolean, tipo?:string}} [op.campo]
 * @returns {Promise<false|true|string>}  texto del campo si hay campo, true si se confirmó, false si se canceló
 */
export function confirmar(op) {
  return new Promise((resolve) => {
    const prevFoco = document.activeElement;
    let campo = null;
    if (op.campo) {
      campo = op.campo.multilinea
        ? h('textarea.textarea', { placeholder: op.campo.placeholder ?? '', rows: 3, 'aria-label': op.titulo })
        : h('input.input', { type: op.campo.tipo ?? 'text', placeholder: op.campo.placeholder ?? '', 'aria-label': op.titulo, autocomplete: 'off' });
      if (op.campo.valor) campo.value = op.campo.valor;
    }
    const btnOk = h('button', { type: 'button', class: op.destructivo ? 'destructive bold' : 'bold' }, op.confirmar ?? 'Aceptar');
    const btnNo = op.soloAceptar ? null : h('button', { type: 'button' }, op.cancelar ?? 'Cancelar');
    const titulo = h('h3', { id: 'dlg-t' }, op.titulo);
    const dlg = h('div.dialog', { role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
      h('div.d-body', titulo, op.mensaje ? h('p', op.mensaje) : null, campo),
      h('div.d-actions', btnNo, btnOk),
    );
    const fondo = h('div.dialog-backdrop', dlg);
    const cerrar = (valor) => {
      fondo.classList.remove('open');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => fondo.remove(), 220);
      prevFoco?.focus?.();
      resolve(valor);
    };
    const ok = () => {
      if (campo) {
        const v = campo.value.trim();
        if (op.campo.requerido && v.length < (op.campo.minimo ?? 1)) {
          campo.classList.add('invalid', 'anim-shake');
          vibrar('error');
          setTimeout(() => campo.classList.remove('anim-shake'), 450);
          campo.focus();
          return;
        }
        cerrar(v);
      } else cerrar(true);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') cerrar(false);
      if (e.key === 'Enter' && !(campo && op.campo.multilinea)) { e.preventDefault(); ok(); }
    };
    btnOk.addEventListener('click', ok);
    btnNo?.addEventListener('click', () => cerrar(false));
    fondo.addEventListener('click', (e) => { if (e.target === fondo && !op.soloAceptar) cerrar(false); });
    document.addEventListener('keydown', onKey);
    document.body.append(fondo);
    requestAnimationFrame(() => fondo.classList.add('open'));
    setTimeout(() => (campo ?? btnOk).focus(), 60);
  });
}

export const alerta = (titulo, mensaje) => confirmar({ titulo, mensaje, soloAceptar: true, confirmar: 'Entendido' });
