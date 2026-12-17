// Inicio de sesión: un solo usuario (el inversionista). La sesión queda abierta indefinidamente.
import { supabase } from '../supabase.js';
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { vibrar, esIOS } from '../ui/haptics.js';
import { toast } from '../ui/toast.js';
import { confirmar, alerta } from '../ui/dialog.js';
import { traducir } from '../services/api.js';
import { LOGIN_DOMAIN } from '../../config.js';

export function correoDesdeUsuario(texto) {
  const t = String(texto ?? '').trim().toLowerCase();
  return t.includes('@') ? t : `${t}@${LOGIN_DOMAIN}`;
}

export function urlApp() { return `${location.origin}${location.pathname.replace(/[^/]*$/, '')}index.html`; }

export default function login({ alEntrar }) {
  const usuario = h('input.input', { type: 'text', id: 'login-usuario', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', placeholder: 'Usuario o correo', required: true });
  const clave = h('input.input', { type: 'password', id: 'login-clave', autocomplete: 'current-password', enterkeyhint: 'go', placeholder: 'Contraseña', required: true });
  const ver = h('button.nav-btn', { type: 'button', 'aria-label': 'Mostrar contraseña' }, icon('ojo'));
  ver.addEventListener('click', () => {
    const oculto = clave.type === 'password';
    clave.type = oculto ? 'text' : 'password';
    ver.setAttribute('aria-label', oculto ? 'Ocultar contraseña' : 'Mostrar contraseña');
    ver.replaceChildren(icon(oculto ? 'ojoNo' : 'ojo'));
  });
  const error = h('div.field-error', { role: 'alert', hidden: true });
  const entrar = h('button.btn.block', { type: 'submit' }, h('span', 'Entrar'));
  const olvide = h('button.btn.plain.block', { type: 'button' }, 'Olvidé mi contraseña');

  const form = h('form.login-card', { novalidate: true },
    h('div.logo-wrap', h('img.logo-in', { src: './assets/logo-mark.svg', alt: 'Inversiones MG', width: 76, height: 76 }),
      h('h1.anim-fade-up', 'Inversiones MG'), h('p.anim-fade-up', { style: { animationDelay: '80ms' } }, 'Tu cartera, clara y al día')),
    h('div.stack.anim-fade-up', { style: { animationDelay: '140ms', gap: '14px' } },
      h('div.login-fields',
        h('div.lf', h('label.sr-only', { for: 'login-usuario' }, 'Usuario o correo'), icon('usuario'), usuario),
        h('div.lf', h('label.sr-only', { for: 'login-clave' }, 'Contraseña'), icon('candado'), clave, ver)),
      error, entrar, olvide),
  );

  const mostrarError = (msg) => {
    error.textContent = msg;
    error.hidden = false;
    form.classList.remove('anim-shake'); void form.offsetWidth; form.classList.add('anim-shake');
    vibrar('error');
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    if (!usuario.value.trim() || !clave.value) { mostrarError('Escribe tu usuario y tu contraseña.'); return; }
    if (!navigator.onLine) { mostrarError('Sin conexión. Necesitas internet para iniciar sesión.'); return; }
    entrar.disabled = true; entrar.classList.add('loading');
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({ email: correoDesdeUsuario(usuario.value), password: clave.value });
      if (err) throw err;
      vibrar('exito');
      alEntrar(data.user);
    } catch (err) {
      mostrarError(traducir(err).message);
    } finally { entrar.disabled = false; entrar.classList.remove('loading'); }
  });

  olvide.addEventListener('click', async () => {
    const valor = await confirmar({
      titulo: 'Recuperar contraseña',
      mensaje: 'Te enviaremos un enlace para crear una nueva contraseña al correo de tu cuenta.',
      campo: { placeholder: 'Usuario o correo', valor: usuario.value, requerido: true, tipo: 'email' },
      confirmar: 'Enviar',
    });
    if (!valor) return;
    const correo = correoDesdeUsuario(valor);
    if (correo.endsWith(`@${LOGIN_DOMAIN}`)) {
      await alerta('Tu usuario no tiene un correo real',
        'Para recuperar la contraseña por correo, primero agrega un correo real en Ajustes → Cuenta → Correo de recuperación. Si ya no puedes entrar, restablécela desde el panel de Supabase (Authentication → Users).');
      return;
    }
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(correo, { redirectTo: urlApp() });
      if (err) throw err;
      toast('Revisa tu correo', { detalle: 'Si la cuenta existe, te llegará el enlace en unos minutos.' });
    } catch (err) { toast(traducir(err).message, { tipo: 'error' }); }
  });

  const consejo = esIOS && !(matchMedia('(display-mode: standalone)').matches || navigator.standalone);
  const pie = h('div.stack', { style: { marginTop: '22px', gap: '8px', alignItems: 'center', maxWidth: '340px' } },
    h('p.secure', icon('escudo'), 'Conexión segura y cifrada'),
    consejo ? h('p.t-footnote.ink-3.center', 'Consejo: agrégala a tu pantalla de inicio desde Compartir → Agregar a inicio.') : null);
  setTimeout(() => usuario.focus({ preventScroll: true }), 500);
  return h('main.login', form, pie);
}
