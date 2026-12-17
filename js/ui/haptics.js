// Vibraciones. La Vibration API no existe en iOS Safari:
// - iOS 18+: alternar un <input type="checkbox" switch> oculto dispara la vibración del sistema.
// - Android: navigator.vibrate.
// - Otros: no hace nada.

export const esIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const soportaSwitch = (() => {
  if (!esIOS) return false;
  const m = /OS (\d+)_/.exec(navigator.userAgent);
  return !m || Number(m[1]) >= 18;
})();

let label = null;
function asegurar() {
  if (label || !soportaSwitch) return;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.id = 'haptic-switch';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  label = document.createElement('label');
  label.htmlFor = input.id;
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px;overflow:hidden';
  label.append(input);
  document.body.append(label);
}

const PATRONES = { toque: 8, seleccion: 6, exito: [12, 60, 18], error: [30, 40, 30, 40, 30], aviso: [20, 50, 20] };
const PULSOS = { toque: 1, seleccion: 1, exito: 2, error: 3, aviso: 2 };

/** @param {'toque'|'seleccion'|'exito'|'error'|'aviso'} tipo */
export function vibrar(tipo = 'toque') {
  try {
    if (soportaSwitch) {
      asegurar();
      const n = PULSOS[tipo] ?? 1;
      label.click();
      for (let i = 1; i < n; i++) setTimeout(() => label?.click(), i * 110);
    } else if (!esIOS && typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATRONES[tipo] ?? 8);
    }
  } catch { /* sin vibración disponible */ }
}
