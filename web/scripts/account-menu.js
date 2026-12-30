function bindAccountMenuOnce() {
  if (window._accMenuBound) return;
  window._accMenuBound = true;
  document.addEventListener('mousedown', function (e) {
    var wrap = document.getElementById('accountWrap');
    if (!wrap || wrap.contains(e.target)) return;
    var panel = wrap.querySelector('.acc-panel');
    if (panel) { panel.hidden = true; var trg = wrap.querySelector('.acc-trigger'); if (trg) trg.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var wrap = document.getElementById('accountWrap');
    if (!wrap) return;
    var panel = wrap.querySelector('.acc-panel');
    if (panel) { panel.hidden = true; var trg = wrap.querySelector('.acc-trigger'); if (trg) trg.setAttribute('aria-expanded', 'false'); }
  });
}

function renderAccountMenu(user) {
  bindAccountMenuOnce();
  var host = document.getElementById('accountWrap');
  if (!host) return;
  host.innerHTML = '';
  if (!user) {
    if (!state.sessionReady) {
      host.appendChild(h('span', { 'aria-hidden': 'true', style: 'display:inline-block;width:88px;height:30px;border-radius:999px;background:rgba(127,127,127,0.12)' }));
      return;
    }
    host.appendChild(h('a', { class: 'acc-login', href: '/login', text: t('navLogin') }));
    if (pf.boot && pf.boot.allow_registration) {
      host.appendChild(h('a', { class: 'acc-reg', href: '/register', text: t('navRegister') }));
    }
    return;
  }
  var trigger = h('button', {
    class: 'acc-trigger', type: 'button', 'data-testid': 'account-trigger',
    'aria-haspopup': 'menu', 'aria-expanded': 'false',
    text: (user.name || user.email || 'Account') + ' ▾',
  });
  var adminLink = user.role === 'admin'
    ? h('a', { class: 'acc-item', href: '/admin', 'data-testid': 'admin-console-link', role: 'menuitem' }, [
        h('span', { text: t('navAdmin') }), h('span', { class: 'acc-ext', text: '↗' }),
      ])
    : null;
  var panel = h('div', { class: 'acc-panel', hidden: true, role: 'menu' }, [
    user.email ? h('div', { class: 'acc-email', text: user.email }) : null,
    h('a', { class: 'acc-item', href: '/settings/account', role: 'menuitem' }, [
      h('span', { text: t('navSettings') }), h('span', { class: 'acc-ext', text: '↗' }),
    ]),
    adminLink,
    h('div', { class: 'acc-sep' }),
    h('button', {
      class: 'acc-item acc-logout', type: 'button', role: 'menuitem', text: t('navLogout'),
      onclick: function () { pf.logout(); },
    }),
  ]);
  trigger.addEventListener('click', function (e) {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    trigger.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
  });
  host.appendChild(h('div', { class: 'acc-menu-root' }, [trigger, panel]));
}
