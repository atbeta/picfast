(function () {
  'use strict';

  var pf = window.PicFastKit;
  if (!pf) return;

  var dict = {
    'zh-CN': {
      navHome: '封面',
      navGallery: '本期图库',
      navUpload: '投稿',
      navAlbums: '专栏',
      navTags: '选题',
      navSettings: '设置',
      navAdmin: '管理后台',
      navLogout: '退出登录',
      navRegister: '注册',
      navLogin: '登录',
      eyebrow: 'PicFast · 独立影像志',
      titleA: '把每一帧，',
      titleB: '写成故事。',
      lead: '一本由你主编的影像杂志。用封面、专栏与选题整理照片，让每一次分享都有清晰的版面。',
      drop: '把照片放上本期封面',
      browse: '选择图片',
      viewWall: '翻阅本期',
      colLabel: '图片署名',
      copy: '复制链接',
      copied: '链接已复制',
      again: '再发一篇',
      limitNote: '单篇上限 {size} · 保留 {ttl}',
      permDays: '长期有效',
      collection: '本期图库',
      worksCount: '共 {n} 篇影像故事',
      albumAll: '全部故事',
      dropHint: '拖入或粘贴照片，下一篇故事即刻排版',
      uploadBtn: '发布新故事',
      empty: '这一期还留着空白，等待第一张照片。',
      needLogin: '登录后即可翻阅你的完整图库',
      goLogin: '登录翻阅',
      sizeLimit: '图片超过上传大小上限',
      wallView: '故事流',
      cinemaView: '单页',
      close: '合上故事',
      confirmDel: '确定删除这篇影像故事吗？',
      del: '删除故事',
      copyUrl: '复制原图链接',
      copyMd: '复制 Markdown',
      copyHtml: '复制 HTML',
      copyBb: '复制 BBCode',
      tagsIndexTitle: '选题索引',
      newTagPh: '新选题名称',
      addTagBtn: '添加选题',
      allTagsLabel: '全部故事',
      noTags: '还没有选题',
      exhibitionsEyebrow: '专栏与系列',
      membersOnlyEyebrow: '会员图库',
      labelEyebrow: '专栏信息',
      tagsEyebrow: '按选题阅读',
      intakeFrameEyebrow: '封面投稿',
      acqEyebrow: '新稿发布',
      loadFailedWorks: '故事加载失败',
      newExhibition: '新建专栏',
      albumNamePh: '专栏名称',
      albumIntroPh: '专栏导语（可选）',
      saveExhibition: '保存专栏',
      cancelEdit: '取消',
      editLabel: '编辑',
      viewLabel: '阅读',
      confirmDelExh: '确定删除这个专栏吗？',
      backExhibitions: '返回专栏',
      addWorks: '添加故事',
      worksLabel: '{n} 篇故事',
      uploadHallTitle: '发布新故事',
      uploadHallSub: '选择专栏与可见范围，把照片编排成可分享的页面。',
      permLabel: '可见范围',
      permPub: '公开发布',
      permPriv: '私人稿件',
      noAlbumPick: '不归入专栏',
      acquisitionDone: '已发布故事',
      backToHall: '返回图库',
      notFoundWork: '故事不存在或您没有阅读权限',
    },
    'en-US': {
      navHome: 'Cover',
      navGallery: 'The Issue',
      navUpload: 'Contribute',
      navAlbums: 'Columns',
      navTags: 'Topics',
      navSettings: 'Settings',
      navAdmin: 'Admin Console',
      navLogout: 'Sign out',
      navRegister: 'Sign up',
      navLogin: 'Sign in',
      eyebrow: 'PicFast · Independent Photo Journal',
      titleA: 'Every frame,',
      titleB: 'a story.',
      lead: 'A photo magazine edited by you. Shape images into covers, columns and topics, with a considered layout for every share.',
      drop: 'Place a photograph on the cover',
      browse: 'Choose images',
      viewWall: 'Read the issue',
      colLabel: 'Image credit',
      copy: 'Copy link',
      copied: 'Link copied',
      again: 'Publish another',
      limitNote: 'Up to {size} · kept {ttl}',
      permDays: 'indefinitely',
      collection: 'The Current Issue',
      worksCount: '{n} visual stories',
      albumAll: 'All stories',
      dropHint: 'Drop or paste a photograph to typeset the next story',
      uploadBtn: 'Publish a story',
      empty: 'This issue has a blank page waiting for its first photograph.',
      needLogin: 'Sign in to read your complete collection',
      goLogin: 'Sign in to read',
      sizeLimit: 'Image exceeds the maximum size',
      wallView: 'Stories',
      cinemaView: 'Single page',
      close: 'Close story',
      confirmDel: 'Delete this visual story?',
      del: 'Delete story',
      copyUrl: 'Copy image URL',
      copyMd: 'Copy Markdown',
      copyHtml: 'Copy HTML',
      copyBb: 'Copy BBCode',
      tagsIndexTitle: 'Topic Index',
      newTagPh: 'New topic name',
      addTagBtn: 'Add topic',
      allTagsLabel: 'All stories',
      noTags: 'No topics yet',
      exhibitionsEyebrow: 'COLUMNS & SERIES',
      membersOnlyEyebrow: 'MEMBER EDITION',
      labelEyebrow: 'COLUMN DETAILS',
      tagsEyebrow: 'READ BY TOPIC',
      intakeFrameEyebrow: 'COVER SUBMISSION',
      acqEyebrow: 'NEW STORIES',
      loadFailedWorks: 'Failed to load stories',
      newExhibition: 'New column',
      albumNamePh: 'Column title',
      albumIntroPh: 'Column introduction (optional)',
      saveExhibition: 'Save column',
      cancelEdit: 'Cancel',
      editLabel: 'Edit',
      viewLabel: 'Read',
      confirmDelExh: 'Delete this column?',
      backExhibitions: 'Back to columns',
      addWorks: 'Add stories',
      worksLabel: '{n} stories',
      uploadHallTitle: 'Publish a New Story',
      uploadHallSub: 'Choose a column and audience, then turn a photograph into a shareable page.',
      permLabel: 'Audience',
      permPub: 'Public edition',
      permPriv: 'Private draft',
      noAlbumPick: 'No column',
      acquisitionDone: 'Published stories',
      backToHall: 'Back to the issue',
      notFoundWork: 'Story not found or access denied',
    },
  };

  var t = pf.messages(dict);
  var bootSessionHint = typeof pf.cachedSession === 'function' ? pf.cachedSession() : undefined;
  var state = {
    route: pf.boot.route || 'home',
    user: bootSessionHint || null,
    sessionReady: bootSessionHint !== undefined,
    view: 'wall',
    format: 'url',
    images: [],
    albums: [],
    albumId: Number(new URLSearchParams(location.search).get('album_id')) || 0,
    total: 0,
  };

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    });
    var list = kids == null ? [] : (Array.isArray(kids) ? kids : [kids]);
    list.forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }

  function tr(key, a, b) {
    return t(key).replace('{n}', a == null ? '' : a).replace('{size}', a == null ? '' : a).replace('{ttl}', b == null ? '' : b);
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('editorialToast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2000);
  }

  function fmtBytes(b) {
    if (!b || b <= 0) return '0 B';
    var kb = 1024, mb = kb * 1024, gb = mb * 1024;
    if (b < kb) return Math.round(b) + ' B';
    if (b < mb) return (b / kb).toFixed(1) + ' KB';
    if (b < gb) return (b / mb).toFixed(1) + ' MB';
    var g = (b / gb).toFixed(b >= 10 * gb ? 0 : 1).replace(/\.0$/, '');
    return g + ' GB';
  }

  function fmtTTL(ttl) {
    if (!ttl || ttl === '0s' || ttl === '0') return t('permDays');
    var m = /^(\d+)h/.exec(ttl);
    var zh = pf.locale().toLowerCase().indexOf('zh') === 0;
    if (m) return zh ? (Math.round(Number(m[1]) / 24) + ' 天') : (Math.round(Number(m[1]) / 24) + ' days');
    return ttl;
  }

  function editorialIsDark() {
    var ls = null;
    try { ls = localStorage.getItem('theme'); } catch (e) { /* ignore */ }
    if (ls === 'dark') return true;
    if (ls === 'light') return false;
    if (ls === 'system') return pf.theme() === 'dark';
    return false;
  }

  // BEGIN shared account menu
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
  // END shared account menu

  // BEGIN shared gallery pager
  // No DOM dependency. Older Kit v1 servers use the same implementation
  // bundled by sync-skin-menus.mjs in the standalone skin packages.
  function galleryModel(list) {
    function pageSize(size) {
      return Number.isInteger(size) && size > 0 && size <= 100 ? size : 20;
    }

    function query(filters, size, page) {
      var params = { page_size: pageSize(size) };
      Object.keys(filters || {}).sort().forEach(function (key) {
        if (key === 'page' || key === 'page_size') return;
        var value = filters[key];
        if (Array.isArray(value)) value = value.join(',');
        if (value !== undefined && value !== null && value !== '') params[key] = value;
      });
      var filterKey = JSON.stringify(params);
      params.page = Number.isInteger(page) && page > 0 ? page : 1;
      return { params: params, filterKey: filterKey, scope: JSON.stringify(params) };
    }

    function pageCount(data, size) {
      return Math.max(1, data.total_pages || Math.ceil(data.total / pageSize(size)) || 1);
    }

    function createLoader(size) {
      var ticket = 0, filterKey;
      return function (filters, target) {
        var id = ++ticket;
        var request = query(filters, size, target);
        if (filterKey && filterKey !== request.filterKey) request = query(filters, size, 1);
        filterKey = request.filterKey;

        function fetchPage(q) {
          return list(q.params).then(function (data) {
            if (id !== ticket) return null;
            var pages = pageCount(data, size);
            if (q.params.page > pages) return fetchPage(query(q.params, size, pages));
            return { data: data, page: q.params.page, pages: pages, scope: q.scope };
          }, function (err) {
            if (id !== ticket) return null;
            throw err;
          });
        }
        return fetchPage(request);
      };
    }

    return { query: query, pageCount: pageCount, createLoader: createLoader };
  }

  // Shared by standalone Kit v1 packages. The skin owns the grid and filters.
  var stopGalleryUpdates;
  function galleryPager(host, size, render, clearSelection) {
    var model = pf.gallery || galleryModel(function (params) { return pf.api('/images', { params: params }); });
    var fetchPage = model.createLoader(size);
    if (stopGalleryUpdates) stopGalleryUpdates();
    if (pf.gallery) {
      stopGalleryUpdates = pf.gallery.onChange(function (kind) {
        if (host.isConnected) load(kind === 'upload' ? 1 : page, false);
      });
    }
    var zh = /^zh/i.test(pf.locale());
    var bar = document.createElement('nav');
    bar.setAttribute('aria-label', zh ? '图库分页' : 'Gallery pages');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;margin:28px 0';
    var page = 1, pages = 1, filters = {}, retry = null;
    function button(action, text, click) {
      var el = document.createElement('button');
      el.type = 'button';
      el.dataset.galleryPage = action;
      el.textContent = text;
      el.style.cssText = 'background:transparent;color:inherit;font:inherit;border:1px solid currentColor;border-radius:6px;padding:8px 14px;cursor:pointer';
      el.onclick = click;
      bar.appendChild(el);
      return el;
    }
    var prev = button('prev', zh ? '上一页' : 'Previous', function () { load(page - 1, true); });
    var label = document.createElement('span');
    label.setAttribute('aria-live', 'polite');
    bar.appendChild(label);
    var next = button('next', zh ? '下一页' : 'Next', function () { load(retry || page + 1, true); });
    function load(target, scroll) {
      prev.disabled = next.disabled = true;
      if (clearSelection) clearSelection();
      host.replaceChildren();
      host.setAttribute('aria-busy', 'true');
      fetchPage(filters, target).then(function (result) {
        if (!result || !host.isConnected) return;
        page = result.page;
        pages = result.pages;
        render(result.data);
        retry = null;
        next.textContent = zh ? '下一页' : 'Next';
        label.textContent = page + ' / ' + pages;
        if (pages > 1) host.after(bar);
        else bar.remove();
        if (scroll) host.scrollIntoView({ block: 'start' });
        ready();
      }).catch(function () {
        if (!host.isConnected) return;
        label.textContent = zh ? '加载失败' : 'Load failed';
        host.after(bar);
        next.textContent = zh ? '重试' : 'Retry';
        retry = target;
        ready();
      });
      function ready() {
        host.setAttribute('aria-busy', 'false');
        prev.disabled = page <= 1;
        next.disabled = !retry && page >= pages;
        prev.style.opacity = prev.disabled ? '0.45' : '1';
        next.style.opacity = next.disabled ? '0.45' : '1';
      }
    }
    return function (params) {
      filters = params || {};
      var url = new URL(location.href);
      if (filters.album_id) url.searchParams.set('album_id', filters.album_id);
      else url.searchParams.delete('album_id');
      if (url.href !== location.href) history.replaceState(history.state, '', url);
      load(1, false);
    };
  }
  // END shared gallery pager

  function updateChrome() {
    var isDark = editorialIsDark();
    document.documentElement.classList.toggle('dark', isDark);
    try { document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'; } catch (e) {}
    var brand = document.getElementById('brand');
    if (typeof pf.renderBrand === 'function') pf.renderBrand(brand, { uppercase: true });
    else brand.textContent = (pf.boot.app_name || 'PicFast').toUpperCase();
    document.getElementById('themeBtn').textContent = pf.locale().toLowerCase().indexOf('zh') === 0 ? (isDark ? '夜间' : '日间') : (isDark ? 'Night' : 'Day');
    document.getElementById('langBtn').textContent = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'EN' : '中';
    var nav = document.getElementById('nav');
    nav.innerHTML = '';
    nav.appendChild(h('a', { href: '/', text: t('navHome'), class: state.route === 'home' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/gallery', text: t('navGallery'), class: state.route === 'gallery' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/upload', text: t('navUpload'), class: state.route === 'upload' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/albums', text: t('navAlbums'), class: state.route === 'albums' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/tags', text: t('navTags'), class: state.route === 'tags' ? 'active' : '' }));
    if (typeof pf.renderHeaderLinks === 'function') pf.renderHeaderLinks(nav);
    renderAccountMenu(state.user);
  }

  document.getElementById('themeBtn').addEventListener('click', function () {
    pf.setTheme(editorialIsDark() ? 'light' : 'dark');
  });
  document.getElementById('langBtn').addEventListener('click', function () {
    pf.setLocale(pf.locale().toLowerCase().indexOf('zh') === 0 ? 'en-US' : 'zh-CN');
  });
  pf.onThemeChange(function () { updateChrome(); });
  pf.onLocaleChange(function () {
    updateChrome();
    dispatchEditorialRoute();
  });

  function linkLabel(fmt) {
    if (fmt === 'url') return t('copyUrl');
    if (fmt === 'markdown') return t('copyMd');
    if (fmt === 'html') return t('copyHtml');
    return t('copyBb');
  }

  function formatSwitcher(current, onPick) {
    return h('div', { class: 'editorial-formats' }, ['url', 'markdown', 'html', 'bbcode'].map(function (f) {
      return h('button', {
        type: 'button', class: 'editorial-fmt' + (current === f ? ' active' : ''), text: linkLabel(f),
        onclick: onPick.bind(null, f),
      });
    }));
  }

  // ---------------- Home ----------------

  function renderHome() {
    pf.session().then(function (u) { state.user = u; state.sessionReady = true; updateChrome(); });
    if (pf.boot.allow_guest_upload === false) {
      location.replace('/login');
      return;
    }
    updateChrome();
    var app = document.getElementById('app');
    app.innerHTML = '';
    var stageHost = h('div');
    var input = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    input.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(input.files || []);
      if (fs.length) startUpload(fs);
      input.value = '';
    });

    var drop = h('div', { class: 'editorial-drop' }, [
      h('span', { class: 'editorial-eyebrow', text: 'NO. 001 · ' + t('colLabel') }),
      h('div', { class: 'serif-title', style: 'font-size:30px', text: t('drop') }),
      h('p', { class: 'editorial-muted', style: 'margin-bottom:26px', text: t('limitNote').replace('{size}', fmtBytes(pf.boot.guest_capacity_bytes || 0)).replace('{ttl}', fmtTTL(pf.boot.guest_image_ttl)) }),
      h('span', { class: 'gold-btn', text: t('browse') }),
    ]);
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('drag'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      drop.classList.remove('drag');
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
      if (fs.length) startUpload(fs);
    });

    app.appendChild(h('div', { class: 'editorial-hero' }, [
      h('div', null, [
        h('span', { class: 'editorial-eyebrow', text: t('eyebrow') }),
        h('h1', { class: 'editorial-display' }, [t('titleA'), h('br'), h('em', { text: t('titleB') })]),
        h('p', { class: 'editorial-lead', text: t('lead') }),
        h('div', { style: 'display:flex;gap:28px;align-items:center' }, [
          h('a', { class: 'gold-btn', href: '/gallery', text: t('viewWall') }),
        ]),
      ]),
      h('div', null, [drop, input]),
    ]));
    app.appendChild(stageHost);

    var items = [];

    function startUpload(files) {
      files.forEach(function (f) {
        items.push({ file: f, url: URL.createObjectURL(f), progress: 0, status: 'uploading', result: null });
      });
      drawStage();
      var map = new Map();
      files.forEach(function (f, i) { map.set(i + 1, items.length - files.length + i); });
      pf.upload(files, {
        concurrency: 3, retries: 1,
        onProgress: function (item, pct) { patch(map.get(item.id), { progress: pct }); },
        onFileDone: function (res, item) { patch(map.get(item.id), { progress: 100, status: 'done', result: res }); },
        onFileError: function (err, item) { patch(map.get(item.id), { status: 'error', error: err.message }); },
      });

      function patch(idx, p) {
        if (idx == null || !items[idx]) return;
        Object.keys(p).forEach(function (k) { items[idx][k] = p[k]; });
        drawStage();
      }
    }

    function drawStage() {
      stageHost.innerHTML = '';
      if (!items.length) return;
      var doneCount = items.filter(function (i) { return i.status === 'done'; }).length;
      var outer = h('div', { style: 'margin-top:72px' }, [
        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--line-strong);padding-bottom:16px;margin-bottom:32px' }, [
          h('span', { class: 'editorial-eyebrow', style: 'margin:0', text: t('colLabel') + ' · ' + doneCount + '/' + items.length }),
          h('button', { class: 'text-btn', type: 'button', text: t('again') + ' →', onclick: function () { items = []; stageHost.innerHTML = ''; } }),
        ]),
      ]);

      items.forEach(function (it, idx) {
        var src = it.result ? pf.imageSrc(it.result) : it.url;
        var card = h('div', { class: 'editorial-card', style: 'margin-bottom:36px' });
        var grid = h('div', { style: 'display:grid;grid-template-columns:1.15fr 1fr;gap:36px;align-items:center' });
        if (window.innerWidth < 860) grid.style.gridTemplateColumns = '1fr';
        grid.appendChild(h('div', { class: 'editorial-img-frame' }, [
          h('img', {
            src: src,
            style: 'filter: grayscale(' + (it.status === 'done' ? 0 : Math.max(0, (100 - it.progress) * 1.1)) + '%) blur(' + (it.status === 'done' ? 0 : 3) + 'px)',
          }),
        ]));
        var right = h('div');
        if (it.status === 'uploading') {
          right.appendChild(h('div', { style: 'font-family:var(--serif);font-size:68px;color:var(--gold);font-style:italic', text: String(it.progress) }));
          right.appendChild(h('div', { class: 'editorial-muted', text: '… %' }));
        } else if (it.status === 'done' && it.result) {
          var linkInp = h('input', { readonly: 'readonly', value: pf.link(it.result, state.format) });
          right.appendChild(h('span', { class: 'editorial-eyebrow', text: 'NO. ' + String(idx + 1).padStart(3, '0') + ' · ' + it.result.key }));
          right.appendChild(h('h3', { class: 'serif-title', text: it.file.name }));
          right.appendChild(h('p', { class: 'editorial-muted', text: it.result.width + ' × ' + it.result.height + ' · ' + fmtBytes(it.result.size_bytes) }));
          right.appendChild(h('hr', { class: 'fine-rule' }));
          right.appendChild(formatSwitcher(state.format, function (f) { state.format = f; drawStage(); }));
          right.appendChild(h('div', { class: 'editorial-input-row' }, [
            linkInp,
            h('button', { class: 'gold-btn', type: 'button', text: t('copy'), onclick: function () { pf.copy(it.result, state.format).then(function () { toast(t('copied')); }); } }),
          ]));
        } else {
          right.appendChild(h('p', { class: 'editorial-muted', text: it.error || t('sizeLimit') }));
        }
        grid.appendChild(right);
        card.appendChild(grid);
        outer.appendChild(card);
      });
      stageHost.appendChild(outer);
    }

    state._homeStart = startUpload;
  }

  // ---------------- Gallery ----------------

  function renderGallery() {
    updateChrome();
    pf.session().then(function (u) {
      state.user = u; state.sessionReady = true;
      updateChrome();
      var app = document.getElementById('app');
      app.innerHTML = '';
      if (!u) {
        app.appendChild(h('div', { class: 'editorial-card', style: 'max-width:560px;margin:70px auto;text-align:center' }, [
          h('span', { class: 'editorial-eyebrow', text: t('membersOnlyEyebrow') }),
          h('h2', { class: 'serif-title', text: t('needLogin') }),
          h('div', { style: 'margin-top:26px' }, [h('a', { class: 'gold-btn', href: '/login', text: t('goLogin') })]),
        ]));
        return;
      }

      var gridHost = h('div');
      var albumHost = h('div', { class: 'album-links' });
      var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
      fileInput.addEventListener('change', function () {
        var fs = Array.prototype.slice.call(fileInput.files || []);
        if (fs.length) galleryUpload(fs);
        fileInput.value = '';
      });

      var viewBtns = h('div', { style: 'display:flex;gap:18px' }, [
        h('button', { class: 'text-btn', style: state.view === 'wall' ? 'color:var(--gold)' : '', type: 'button', text: t('wallView'), onclick: function () { state.view = 'wall'; renderGallery(); } }),
        h('span', { style: 'opacity:.3', text: '/' }),
        h('button', { class: 'text-btn', style: state.view === 'cinema' ? 'color:var(--gold)' : '', type: 'button', text: t('cinemaView'), onclick: function () { state.view = 'cinema'; renderGallery(); } }),
      ]);

      var countLabel = h('div', { class: 'editorial-muted', style: 'margin-bottom:10px', text: t('worksCount').replace('{n}', String(state.total)) });
      app.appendChild(h('div', { class: 'masthead' }, [
        h('div', null, [
          h('span', { class: 'editorial-eyebrow', text: t('eyebrow') }),
          h('h1', { class: 'masthead-title', text: t('collection') }),
        ]),
        h('div', { class: 'masthead-side' }, [
          countLabel,
          viewBtns,
        ]),
      ]));
      app.appendChild(albumHost);
      app.appendChild(h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin:0 0 28px;padding:14px 18px;border:1px solid var(--line);background:var(--panel)' }, [
        h('p', { class: 'editorial-muted', style: 'margin:0;font-size:12px', text: t('dropHint') }),
        h('button', { class: 'gold-btn', type: 'button', style: 'margin:0', text: t('uploadBtn'), onclick: function () { fileInput.click(); } }),
      ]));
      app.appendChild(fileInput);
      app.appendChild(gridHost);

      pf.api('/albums', { params: { page: 1, page_size: 50 } }).then(function (d) {
        state.albums = (d && d.items) || [];
        albumHost.innerHTML = '';
        albumHost.appendChild(h('button', { class: state.albumId === 0 ? 'active' : '', type: 'button', text: t('albumAll'), onclick: function () { state.albumId = 0; renderGallery(); } }));
        state.albums.forEach(function (a) {
          albumHost.appendChild(h('button', { class: state.albumId === a.id ? 'active' : '', type: 'button', text: a.name, onclick: function () { state.albumId = a.id; renderGallery(); } }));
        });
      }).catch(function () {});

      galleryPager(gridHost, 48, function (d) {
        state.images = d.items || [];
        state.total = d.total || state.images.length;
        countLabel.textContent = t('worksCount').replace('{n}', String(state.total));
        drawPlates();
      })({ album_id: state.albumId || undefined });

      function drawPlates() {
        gridHost.innerHTML = '';
        if (!state.images.length) {
          gridHost.appendChild(h('p', { class: 'center-pad editorial-lead', text: t('empty') }));
          return;
        }
        var grid = h('div', { class: 'plates-grid' + (state.view === 'cinema' ? ' cinema' : '') });
        state.images.forEach(function (img, i) {
          var num = String(i + 1).padStart(3, '0');
          var plate = h('div', { class: 'plate' + (i === 0 && state.view === 'wall' ? ' editorial-lead' : '') }, [
            h('div', { class: 'plate-frame' }, [
              h('img', { src: pf.thumbSrc(img), loading: 'lazy', width: img.width, height: img.height, alt: img.origin_name }),
            ]),
            h('div', { class: 'plate-caption' }, [
              h('span', { class: 'plate-no', text: 'No. ' + num }),
              h('span', { class: 'plate-name', text: img.origin_name }),
            ]),
          ]);
          plate.addEventListener('click', function () { openRoom(i); });
          grid.appendChild(plate);
        });
        gridHost.appendChild(grid);
      }

      function galleryUpload(files) {
        pf.upload(files, {
          concurrency: 3, retries: 1,
          onFileDone: function () { if (!pf.gallery) renderGallery(); },
          onFileError: function (err) { toast(err.message); },
        });
        toast('…');
      }
      state._galleryUpload = galleryUpload;
    });
  }

  function openRoom(startIdx) {
    var root = document.getElementById('viewerRoot');
    var idx = startIdx;
    var fmt = state.format;

    function draw() {
      var img = state.images[idx];
      root.innerHTML = '';
      var linkInp = h('input', { readonly: 'readonly', value: pf.link(img, fmt) });
      var label = h('div', { class: 'room-label' }, [
        h('span', { class: 'editorial-eyebrow', text: 'PLATE No. ' + String(idx + 1).padStart(3, '0') }),
        h('h2', { class: 'serif-title', text: img.origin_name }),
        h('p', { class: 'editorial-muted', text: img.width + ' × ' + img.height + ' px · ' + fmtBytes(img.size_bytes) }),
        h('hr', { class: 'fine-rule' }),
        formatSwitcher(fmt, function (f) { fmt = f; draw(); }),
        h('div', { class: 'editorial-input-row' }, [
          linkInp,
          h('button', { class: 'room-nav-btn', type: 'button', text: t('copy'), onclick: function () { pf.copy(img, fmt).then(function () { toast(t('copied')); }); } }),
        ]),
        h('div', { style: 'margin-top:auto;padding-top:40px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px' }, [
          h('button', {
            class: 'room-nav-btn', type: 'button', text: t('del'),
            onclick: function () {
              if (!window.confirm(t('confirmDel'))) return;
              pf.images.remove(img.key).then(function () {
                root.innerHTML = '';
                if (!pf.gallery || state.route !== 'gallery') renderGallery();
              });
            },
          }),
          h('button', { class: 'room-nav-btn', type: 'button', text: t('close') + ' [ESC]', onclick: function () { root.innerHTML = ''; } }),
        ]),
      ]);
      var stage = h('div', { class: 'room-stage' }, [
        h('img', { src: pf.imageSrc(img) }),
        h('button', { class: 'room-arrow left', type: 'button', text: '←', onclick: function () { idx = (idx - 1 + state.images.length) % state.images.length; draw(); } }),
        h('button', { class: 'room-arrow right', type: 'button', text: '→', onclick: function () { idx = (idx + 1) % state.images.length; draw(); } }),
      ]);
      root.appendChild(h('div', { class: 'room-mask' }, [stage, label]));
    }
    draw();
  }

  document.addEventListener('paste', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    var fs = [];
    var list = e.clipboardData && e.clipboardData.items;
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === 'file' && list[i].type.indexOf('image/') === 0) {
        var f = list[i].getAsFile();
        if (f) fs.push(f);
      }
    }
    if (!fs.length) return;
    e.preventDefault();
    if (state._editorialDrop) state._editorialDrop(fs);
    else if (state._homeStart) state._homeStart(fs);
  });

  document.addEventListener('dragover', function (e) {
    if (state.route !== 'home' && state.route !== 'image') e.preventDefault();
  });
  document.addEventListener('drop', function (e) {
    if (state.route === 'home' || state.route === 'image') return;
    e.preventDefault();
    var fs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
    if (fs.length && state._editorialDrop) state._editorialDrop(fs);
  });

  document.addEventListener('keydown', function (e) {
    var root = document.getElementById('viewerRoot');
    if (!root || !root.firstChild) return;
    if (e.key === 'Escape') { root.innerHTML = ''; return; }
    if (e.key === 'ArrowLeft') {
      var l = root.querySelector('.room-arrow.left');
      if (l) l.click();
    }
    if (e.key === 'ArrowRight') {
      var r = root.querySelector('.room-arrow.right');
      if (r) r.click();
    }
  });

  // ---------- Albums / Tags / Upload / Image detail ----------

  function inStyles(extra) {
    return 'background:transparent;border:none;border-bottom:1px solid var(--line-strong);color:var(--text);padding:10px 2px;font-size:14px;outline:none;' + (extra || '');
  }

  function editorialMemberGuard(onReady) {
    pf.session().then(function (u) {
      state.user = u; state.sessionReady = true;
      updateChrome();
      if (!u) {
        var app = document.getElementById('app');
        app.innerHTML = '';
        app.appendChild(h('div', { class: 'editorial-card', style: 'max-width:560px;margin:70px auto;text-align:center' }, [
          h('span', { class: 'editorial-eyebrow', text: t('membersOnlyEyebrow') }),
          h('h2', { class: 'serif-title', text: t('needLogin') }),
          h('div', { style: 'margin-top:26px' }, [h('a', { class: 'gold-btn', href: '/login', text: t('goLogin') })]),
        ]));
        return;
      }
      onReady();
    });
  }

  function editorialPlate(img, list, idx) {
    var plate = h('div', { class: 'plate' }, [
      h('div', { class: 'plate-frame' }, [h('img', { src: pf.thumbSrc(img), loading: 'lazy' })]),
      h('div', { class: 'plate-caption' }, [
        h('span', { class: 'plate-no', text: 'No. ' + String(idx + 1).padStart(3, '0') }),
        h('span', { class: 'plate-name', text: img.origin_name }),
      ]),
    ]);
    plate.addEventListener('click', function () { state.images = list; openRoom(idx); });
    return plate;
  }

  function renderAlbumsEditorial() {
    editorialMemberGuard(function () {
      var app = document.getElementById('app');
      var root = h('div');
      app.innerHTML = '';
      app.appendChild(root);

      function drawList() {
        state._editorialDrop = null;
        root.innerHTML = '';
        var grid = h('div', { class: 'plates-grid' });
        var formBox = null;
        var newBtn = h('button', { class: 'gold-btn', type: 'button', text: t('newExhibition'), onclick: function () { openForm(null); } });

        function openForm(editing) {
          if (formBox && formBox.parentNode) {
            formBox.parentNode.removeChild(formBox);
            formBox = null;
            if (!editing) return;
          } else if (!editing && formBox) {
            formBox.parentNode.removeChild(formBox);
            formBox = null;
            return;
          }
          var nameIn = h('input', { value: editing ? editing.name : '', placeholder: t('albumNamePh'), style: inStyles('width:100%;margin-bottom:14px') });
          var introIn = h('input', { value: editing ? (editing.intro || '') : '', placeholder: t('albumIntroPh'), style: inStyles('width:100%;margin-bottom:20px') });
          formBox = h('div', { class: 'editorial-card', style: 'margin:0 0 32px' }, [
            h('span', { class: 'editorial-eyebrow', text: t('labelEyebrow') }),
            nameIn, introIn,
            h('div', { style: 'display:flex;gap:20px' }, [
              h('button', {
                class: 'gold-btn', type: 'button', text: t('saveExhibition'),
                onclick: function () {
                  if (!nameIn.value.trim()) return;
                  var body = { name: nameIn.value.trim(), intro: introIn.value.trim() };
                  var req = editing ? pf.api('/albums/' + editing.id, { method: 'PUT', body: body }) : pf.api('/albums', { method: 'POST', body: body });
                  req.then(function () { drawList(); }).catch(function (e) { toast(e.message); });
                },
              }),
              h('button', { class: 'text-btn', type: 'button', text: t('cancelEdit'), onclick: function () { formBox.parentNode.removeChild(formBox); formBox = null; } }),
            ]),
          ]);
          newBtn.parentNode.insertAdjacentElement('afterend', formBox);
        }

        root.appendChild(h('div', { class: 'masthead' }, [
          h('div', null, [
            h('span', { class: 'editorial-eyebrow', text: t('exhibitionsEyebrow') }),
            h('h1', { class: 'masthead-title', text: t('navAlbums') }),
          ]),
          newBtn,
        ]));
        root.appendChild(h('div', { style: 'height:22px' }));
        root.appendChild(grid);

        pf.api('/albums', { params: { page: 1, page_size: 100 } }).then(function (d) {
          var albums = (d && d.items) || [];
          state.albums = albums;
          grid.innerHTML = '';
          if (!albums.length) {
            grid.appendChild(h('p', { class: 'editorial-lead center-pad', text: t('empty') }));
            return;
          }
          albums.forEach(function (a, i) {
            var inner = [
              h('div', { style: 'height:220px;display:flex;align-items:center;justify-content:center;font-family:var(--serif);font-size:44px;color:var(--gold)', text: String(i + 1) }),
            ];
            var card = h('div', { class: 'plate' }, [
              h('div', { class: 'plate-frame', style: 'cursor:pointer' }, inner),
              h('div', { class: 'plate-caption' }, [
                h('span', { class: 'plate-no', text: 'COLUMN ' + String(i + 1).padStart(2, '0') }),
                h('span', { class: 'plate-name', text: a.name }),
              ]),
              h('p', { class: 'editorial-muted', style: 'margin:8px 0 0;font-size:12px', text: (a.intro || '') + ' · ' + t('worksLabel').replace('{n}', a.image_num || 0) }),
              h('div', { style: 'display:flex;gap:20px;margin-top:12px' }, [
                h('button', { class: 'text-btn', style: 'color:var(--gold)', type: 'button', text: t('viewLabel'), onclick: function () { openAlbum(a); } }),
                h('button', { class: 'text-btn', type: 'button', text: t('editLabel'), onclick: function () { openForm(a); } }),
                h('button', {
                  class: 'text-btn', type: 'button', text: pf.locale().toLowerCase().indexOf('zh') === 0 ? '删除' : 'Remove',
                  onclick: function () {
                    if (!window.confirm(t('confirmDelExh'))) return;
                    pf.api('/albums/' + a.id, { method: 'DELETE' }).then(function () { drawList(); }).catch(function (e) { toast(e.message); });
                  },
                }),
              ]),
            ]);
            card.querySelector('.plate-frame').addEventListener('click', function () { openAlbum(a); });
            grid.appendChild(card);
          });
        });
      }

      function openAlbum(a) {
        root.innerHTML = '';
        var grid = h('div', { class: 'plates-grid' });
        var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
        function uploadWorks(fs) {
          if (!fs.length) return;
          toast('…');
          pf.upload(fs, {
            concurrency: 3, retries: 1, albumId: a.id,
            onFileDone: function () { loadImgs(); },
            onFileError: function (e) { toast(e.message); },
          });
        }
        fileInput.addEventListener('change', function () { uploadWorks(Array.prototype.slice.call(fileInput.files || [])); fileInput.value = ''; });

        root.appendChild(h('div', { class: 'masthead' }, [
          h('div', null, [
            h('button', { class: 'text-btn', style: 'padding-left:0;margin-bottom:14px', type: 'button', text: '← ' + t('backExhibitions'), onclick: function () { drawList(); } }),
            h('h1', { class: 'masthead-title', text: a.name }),
            h('p', { class: 'editorial-muted', style: 'margin:10px 0 0', text: (a.intro || '') + ' · ' + t('worksLabel').replace('{n}', a.image_num || 0) }),
          ]),
          h('div', null, [
            h('button', { class: 'gold-btn', type: 'button', text: t('addWorks'), onclick: function () { fileInput.click(); } }),
            fileInput,
          ]),
        ]));
        root.appendChild(grid);

        function loadImgs() {
          pf.api('/images', { params: { page: 1, page_size: 60, album_id: a.id } }).then(function (d) {
            var items = (d && d.items) || [];
            grid.innerHTML = '';
            if (!items.length) grid.appendChild(h('p', { class: 'editorial-lead center-pad', text: t('empty') }));
            items.forEach(function (im, i) { grid.appendChild(editorialPlate(im, items, i)); });
          });
        }
        state._editorialDrop = uploadWorks;
        loadImgs();
      }

      drawList();
    });
  }

  function renderTagsEditorial() {
    editorialMemberGuard(function () {
      var app = document.getElementById('app');
      app.innerHTML = '';
      var links = h('div', { class: 'album-links', style: 'margin-bottom:36px' });
      var grid = h('div', { class: 'plates-grid' });
      var tagIn = h('input', { class: 'editorial-tag-input', placeholder: t('newTagPh'), style: inStyles('width:210px;margin:0;max-width:100%') });

      app.appendChild(h('div', { class: 'masthead' }, [
        h('div', null, [
          h('span', { class: 'editorial-eyebrow', text: t('tagsEyebrow') }),
          h('h1', { class: 'masthead-title', text: t('tagsIndexTitle') }),
        ]),
        h('div', { class: 'editorial-tag-form' }, [
          tagIn,
          h('button', { class: 'gold-btn', type: 'button', style: 'margin:0', text: t('addTagBtn'), onclick: submitTag }),
        ]),
      ]));
      app.appendChild(links);
      app.appendChild(grid);

      function submitTag() {
        if (!tagIn.value.trim()) return;
        pf.api('/tags', { method: 'POST', body: { name: tagIn.value.trim(), type: 'user' } }).then(function () { tagIn.value = ''; loadTags(); }).catch(function (e) { toast(e.message); });
      }
      tagIn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submitTag(); }
      });

      function loadImgs(params) {
        pf.api('/images', { params: Object.assign({ page: 1, page_size: 48 }, params || {}) }).then(function (d) {
          var items = (d && d.items) || [];
          grid.innerHTML = '';
          if (!items.length) grid.appendChild(h('p', { class: 'editorial-lead center-pad', text: t('empty') }));
          items.forEach(function (im, i) { grid.appendChild(editorialPlate(im, items, i)); });
        });
      }

      function loadTags(activeId) {
        pf.api('/tags').then(function (tags) {
          var list = Array.isArray(tags) ? tags : [];
          links.innerHTML = '';
          links.appendChild(h('button', { class: activeId == null ? 'active' : '', type: 'button', text: t('allTagsLabel'), onclick: function () { loadTags(null); loadImgs({}); } }));
          list.forEach(function (tag) {
            links.appendChild(h('button', {
              class: activeId === tag.id ? 'active' : '', type: 'button', text: tag.name,
              onclick: function () { loadTags(tag.id); loadImgs({ tag_ids: String(tag.id) }); },
            }));
          });
          if (!list.length) links.appendChild(h('span', { class: 'editorial-muted', text: t('noTags') }));
        });
      }
      loadTags(null);
      loadImgs({});
      state._editorialDrop = function (fs) {
        pf.upload(fs, { concurrency: 3, retries: 1, onFileDone: function () { loadImgs({}); }, onFileError: function (e) { toast(e.message); } });
      };
    });
  }

  function renderUploadEditorial() {
    var app = document.getElementById('app');
    app.innerHTML = '';
    var selStyle = 'background:var(--panel);color:var(--text);border:1px solid var(--line-strong);padding:9px 12px;font-size:12px;margin-right:12px';
    var albumSel = h('select', { style: selStyle }, [h('option', { value: '', text: t('noAlbumPick') })]);
    var permSel = h('select', { style: selStyle }, [
      h('option', { value: '1', text: t('permPub') }), h('option', { value: '0', text: t('permPriv') }),
    ]);
    pf.api('/albums', { params: { page: 1, page_size: 100 } }).then(function (d) {
      ((d && d.items) || []).forEach(function (a) { albumSel.appendChild(h('option', { value: String(a.id), text: a.name })); });
    }).catch(function () {});

    var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    var drop = h('div', { class: 'editorial-drop' }, [
      h('span', { class: 'editorial-eyebrow', text: t('intakeFrameEyebrow') }),
      h('div', { class: 'serif-title', style: 'font-size:28px', text: t('drop') }),
      h('span', { class: 'gold-btn', text: t('browse') }),
    ]);
    var resultHost = h('div', { style: 'margin-top:48px' });

    drop.addEventListener('click', function () { fileInput.click(); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('drag'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation(); drop.classList.remove('drag');
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
      if (fs.length) start(fs);
    });
    fileInput.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(fileInput.files || []);
      if (fs.length) start(fs);
      fileInput.value = '';
    });

    app.appendChild(h('span', { class: 'editorial-eyebrow', text: t('acqEyebrow') }));
    app.appendChild(h('h1', { class: 'masthead-title', text: t('uploadHallTitle') }));
    app.appendChild(h('p', { class: 'editorial-lead', style: 'margin-top:16px', text: t('uploadHallSub') }));
    app.appendChild(h('div', { style: 'margin-bottom:28px' }, [albumSel, permSel]));
    app.appendChild(drop);
    app.appendChild(fileInput);
    app.appendChild(resultHost);

    var items = [];
    function start(files) {
      var base = items.length;
      files.forEach(function (f) { items.push({ file: f, url: URL.createObjectURL(f), progress: 0, status: 'uploading', result: null }); });
      draw();
      var map = new Map();
      files.forEach(function (f, i) { map.set(i + 1, base + i); });
      pf.upload(files, {
        concurrency: 3, retries: 1,
        albumId: albumSel.value ? Number(albumSel.value) : undefined,
        permission: Number(permSel.value),
        onProgress: function (it, p) { items[map.get(it.id)].progress = p; draw(); },
        onFileDone: function (res, it) { var en = items[map.get(it.id)]; en.status = 'done'; en.progress = 100; en.result = res; draw(); },
        onFileError: function (err, it) { var en = items[map.get(it.id)]; en.status = 'error'; en.error = err.message; draw(); },
      });
    }

    function draw() {
      resultHost.innerHTML = '';
      if (!items.length) return;
      resultHost.appendChild(h('hr', { class: 'fine-rule' }));
      resultHost.appendChild(h('span', { class: 'editorial-eyebrow', text: t('acquisitionDone') }));
      items.forEach(function (it) {
        var card = h('div', { class: 'editorial-card', style: 'margin-bottom:24px' });
        var row = h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:32px;align-items:center' });
        if (window.innerWidth < 860) row.style.gridTemplateColumns = '1fr';
        row.appendChild(h('div', { class: 'editorial-img-frame' }, [
          h('img', { src: it.result ? pf.imageSrc(it.result) : it.url, style: 'filter:grayscale(' + (it.status === 'done' ? 0 : (100 - it.progress)) + '%) blur(' + (it.status === 'done' ? 0 : 3) + 'px)' }),
        ]));
        var col = h('div');
        if (it.status === 'done' && it.result) {
          var linkIn = h('input', { readonly: 'readonly', value: pf.link(it.result, state.format) });
          col.appendChild(h('h3', { class: 'serif-title', text: it.file.name }));
          col.appendChild(h('p', { class: 'editorial-muted', text: it.result.width + ' × ' + it.result.height }));
          col.appendChild(formatSwitcher(state.format, function (f) { state.format = f; draw(); }));
          col.appendChild(h('div', { class: 'editorial-input-row' }, [
            linkIn,
            h('button', { class: 'gold-btn', type: 'button', text: t('copy'), onclick: function () { pf.copy(it.result, state.format).then(function () { toast(t('copied')); }); } }),
          ]));
        } else {
          col.appendChild(h('p', { class: 'editorial-muted', text: it.status === 'error' ? it.error : (it.progress + '%') }));
        }
        row.appendChild(col);
        card.appendChild(row);
        resultHost.appendChild(card);
      });
    }
    state._editorialDrop = start;
  }

  function renderImageEditorial() {
    var app = document.getElementById('app');
    app.innerHTML = '';
    var key = decodeURIComponent(location.pathname.replace(/^\/images\//, '').replace(/\/$/, ''));
    pf.api('/public/images/' + encodeURIComponent(key)).then(function (img) {
      var fmt = 'url';
      var linkIn = h('input', { readonly: 'readonly', value: pf.link(img, fmt) });
      var grid = h('div', { style: 'display:grid;grid-template-columns:1.3fr 0.8fr;gap:44px;align-items:center;margin-top:24px' });
      if (window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';
      grid.appendChild(h('div', { class: 'editorial-img-frame' }, [h('img', { src: pf.imageSrc(img) })]));
      var label = h('div', { class: 'editorial-card' }, [
        h('span', { class: 'editorial-eyebrow', text: 'NO. ' + img.key }),
        h('h1', { class: 'serif-title', text: img.origin_name }),
        h('p', { class: 'editorial-muted', text: img.width + ' × ' + img.height + ' · ' + fmtBytes(img.size_bytes) }),
        h('hr', { class: 'fine-rule' }),
        formatSwitcher(fmt, function (f) { fmt = f; linkIn.value = pf.link(img, fmt); }),
        h('div', { class: 'editorial-input-row' }, [
          linkIn,
          h('button', { class: 'gold-btn', type: 'button', text: t('copy'), onclick: function () { pf.copy(img, fmt).then(function () { toast(t('copied')); }); } }),
        ]),
        h('div', { style: 'margin-top:24px' }, [h('a', { class: 'text-btn', href: '/gallery', text: '← ' + t('backToHall') })]),
      ]);
      label.querySelectorAll('.editorial-fmt').forEach(function (b, i) {
        b.addEventListener('click', function () { label.querySelectorAll('.editorial-fmt').forEach(function (x, j) { x.classList.toggle('active', j === i); }); });
      });
      grid.appendChild(label);
      app.appendChild(grid);
    }).catch(function () {
      app.innerHTML = '';
      app.appendChild(h('div', { class: 'editorial-card center-pad', style: 'margin-top:60px' }, [
        h('p', { class: 'serif-title', text: t('notFoundWork') }),
        h('a', { class: 'gold-btn', href: '/gallery', text: t('backToHall') }),
      ]));
    });
  }

  function dispatchEditorialRoute() {
    state._editorialDrop = null;
    if (state.route === 'gallery') { state._editorialDrop = function (fs) { if (state._galleryUpload) state._galleryUpload(fs); }; renderGallery(); }
    else if (state.route === 'albums') renderAlbumsEditorial();
    else if (state.route === 'tags') renderTagsEditorial();
    else if (state.route === 'upload') renderUploadEditorial();
    else if (state.route === 'image') renderImageEditorial();
    else renderHome();
  }

  pf.session().then(function (u) { state.user = u; state.sessionReady = true; updateChrome(); });
  updateChrome();
  dispatchEditorialRoute();
  function renderSiteFooter() {
    if (pf && typeof pf.renderFooter === 'function') pf.renderFooter(document.getElementById('siteFooter'));
  }

  renderSiteFooter();
  pf.onLocaleChange(renderSiteFooter);
})();
