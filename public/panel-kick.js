// Panel · Conexiones → Kick: iniciar sesión con tu cuenta de Kick (título, categoría y chat).
export function createKickAuthUi({ api, toast, run }) {
  const $ = s => document.querySelector(s);
  $('#kk-redirect').textContent = `${location.protocol}//localhost:${location.port || 80}/api/kick/callback`;

  let last = '';
  function render(st = {}) {
    const on = !!st.login;
    last = st.login || '';
    $('#kk-login').textContent = on ? 'Volver a iniciar sesión' : 'Iniciar sesión con Kick';
    $('#kk-login').classList.toggle('primary', !on);
    $('#kk-logout').hidden = !on;
    const el = $('#kk-auth-status');
    el.className = `status-line grow ${on ? 'ok' : ''}`;
    el.textContent = !on ? 'Sin sesión: el chat de Kick se lee, pero no se puede responder ni cambiar el título.'
      : `Conectado como ${st.name || st.login}.` + (st.canEdit ? '' : ' ⚠ Falta el permiso para cambiar el título.') + (st.canChat ? '' : ' ⚠ Falta el permiso para escribir en el chat.');
  }

  $('#kk-login').onclick = run(async () => {
    const { url } = await api('POST', '/api/kick/login');
    const w = window.open(url, '_blank', 'noopener');
    if (!w) location.href = url;
    toast('Se abrió Kick: autoriza la app y vuelve aquí.');
  });
  $('#kk-logout').onclick = run(async () => {
    if (!confirm('¿Cerrar la sesión de Kick? Dejarás de poder cambiar el título y responder en su chat.')) return;
    await api('POST', '/api/kick/logout');
  });

  function onMessage(msg) {
    if (msg.type === 'snapshot' && msg.kickAuthStatus) render(msg.kickAuthStatus);
    if (msg.type === 'kickAuthStatus') {
      const was = last;
      render(msg.status);
      if (msg.status?.login && !was) toast(`Sesión de Kick iniciada: ${msg.status.name || msg.status.login}.`);
    }
  }
  return { onMessage };
}
