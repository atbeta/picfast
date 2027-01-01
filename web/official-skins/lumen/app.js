(function () {
  'use strict';

  var pf = window.PicFastKit;
  if (!pf) return;

  var dict = {
    'zh-CN': {
      navHome: '00 收片',
      navUpload: '04 批量收片',
      navGallery: '01 观片台',
      navAlbums: '02 相册',
      navTags: '03 标签',
      navSettings: '设置',
      emptyAlbums: '还没有相册。在右上角点击「+ 新建相册」开始整理照片。',
      navAdmin: '管理后台',
      navLogout: '退出登录',
      navRegister: '注册',
      navLogin: '登录',
      homeTag: 'OPTICAL BENCH / 00',
      galleryTag: 'LIGHT TABLE / 01',
      homeEyebrow: 'SPECIMEN INTAKE · 光学收片台',
      homeTitle: '给光线一个精确的容器。',
      homeSub: '拖拽、粘贴或点击左侧收片区域放入照片。四角套准线之内，像素会随字节抵达而变得清晰。',
      pickBtn: '选择文件',
      maxLabel: 'MAX',
      colQueued: '队列',
      colDone: '完成',
      copy: '复制',
      copied: '已复制',
      newBatch: '清空台板',
      dims: '尺寸',
      size: '字节',
      fmt: '格式',
      key: '键值',
      hash: 'MD5',
      galleryTitle: '观片台',
      searchPh: '过滤文件名…',
      cmdTitle: '命令或文件名…',
      needLogin: '需要登录后才能进入观片台。',
      goLogin: '前往登录',
      empty: '观片台上没有底片。拖拽或粘贴照片即可放入。',
      openGallery: '打开观片台',
      hudBtn: 'HUD',
      close: '关闭',
      backGallery: '返回观片台',
      copiedStatus: '链接已复制到剪贴板',
      cmdDensity1: '视图 1 · 小样密集网格',
      cmdDensity2: '视图 2 · 标准网格',
      cmdDensity3: '视图 3 · 双列宽幕',
      cmdTheme: '切换亮色 / 暗色模式',
      cmdFmt: '复制格式设为',
      noCmd: '没有匹配的结果',
      albumsTitle: '相册索引',
      newAlbumBtn: '新建相册',
      namePh: '相册名称',
      introPh: '简介（可选）',
      createBtn: '创建',
      saveBtn: '保存',
      cancelBtn: '取消',
      openBtn: '打开',
      editBtn: '编辑',
      backAlbums: '← 返回索引',
      uploadToAlbum: '上传到此相册',
      platesUnit: '张',
      tagsTitle: '标签矩阵',
      tagPh: '新标签名',
      addTagBtn: '添加标签',
      allTagsLabel: '全部图片',
      themeLight: '浅色',
      themeDark: '深色',
      uploadBtnLabel: '+ 上传',
      allAlbumsOpt: '全部相册',
      hkCmd: '命令',
      hkDensity: '网格',
      hkCopy: '复制链接',
      hkHud: '信息面板',
      addedToast: '已加入 · ',
      uploadingToast: '上传中…',
      authEyebrow: '需要登录',
      emptyEyebrow: '空台',
      colId: 'ID',
      colName: '名称',
      colIntro: '简介',
      colCount: '数量',
      noTagLabel: '暂无标签',
      uploadTitle: '批量收片台',
      permLabel: '权限',
      permPub: '公开',
      permPriv: '私有',
      noAlbumSel: '不指定相册',
      uploadedCount: '已入台',
      queueCol: '队列',
      doneCol: '完成',
      cmdsSection: '操作指令',
      filesSection: '图片（回车查看大图）',
    },
    'en-US': {
      navHome: '00 INTAKE',
      navUpload: '04 BATCH INTAKE',
      navGallery: '01 LIGHT TABLE',
      navAlbums: '02 ALBUMS',
      navTags: '03 TAGS',
      navSettings: 'Settings',
      emptyAlbums: 'No albums yet. Use "+ New album" in the top right to organize your photos.',
      navAdmin: 'Admin Console',
      navLogout: 'Sign out',
      navRegister: 'Sign up',
      navLogin: 'Sign in',
      homeTag: 'OPTICAL BENCH / 00',
      galleryTag: 'LIGHT TABLE / 01',
      homeEyebrow: 'SPECIMEN INTAKE · OPTICAL BENCH',
      homeTitle: 'A precision vessel for light.',
      homeSub: 'Drop, paste or click the stage to place a photograph. Pixels sharpen as bytes arrive inside the reticle.',
      pickBtn: 'Select files',
      maxLabel: 'MAX',
      colQueued: 'QUEUED',
      colDone: 'DONE',
      copy: 'COPY',
      copied: 'COPIED',
      newBatch: 'Clear bench',
      dims: 'DIMENSIONS',
      size: 'BYTES',
      fmt: 'FORMAT',
      key: 'KEY',
      hash: 'MD5',
      galleryTitle: 'Light Table',
      searchPh: 'Filter filenames…',
      cmdTitle: 'Command or filename…',
      needLogin: 'Authentication required for the light table.',
      goLogin: 'Sign in',
      empty: 'No plates on the bench. Drop or paste an image to place one.',
      openGallery: 'Open light table',
      hudBtn: 'HUD',
      close: 'Close',
      backGallery: 'Back to light table',
      copiedStatus: 'Link copied to clipboard',
      cmdDensity1: 'View 1 · Contact sheet',
      cmdDensity2: 'View 2 · Standard grid',
      cmdDensity3: 'View 3 · Wide plates',
      cmdTheme: 'Toggle light / dark mode',
      cmdFmt: 'Copy format:',
      noCmd: 'No matching commands',
      albumsTitle: 'Album Index',
      newAlbumBtn: 'New album',
      namePh: 'Album name',
      introPh: 'Intro (optional)',
      createBtn: 'Create',
      saveBtn: 'Save',
      cancelBtn: 'Cancel',
      openBtn: 'OPEN',
      editBtn: 'EDIT',
      backAlbums: '← Back to index',
      uploadToAlbum: 'Upload to album',
      platesUnit: 'plates',
      tagsTitle: 'Tag Matrix',
      tagPh: 'New tag name',
      addTagBtn: 'Add tag',
      allTagsLabel: 'All images',
      themeLight: 'LIGHT',
      themeDark: 'DARK',
      uploadBtnLabel: '+ UPLOAD',
      allAlbumsOpt: 'ALL ALBUMS',
      hkCmd: 'Command',
      hkDensity: 'Grid',
      hkCopy: 'Copy link',
      hkHud: 'Info HUD',
      addedToast: 'ADDED · ',
      uploadingToast: 'UPLOADING…',
      authEyebrow: 'AUTH REQUIRED',
      emptyEyebrow: 'EMPTY',
      colId: 'ID',
      colName: 'NAME',
      colIntro: 'INTRO',
      colCount: 'COUNT',
      noTagLabel: 'No tags yet',
      uploadTitle: 'Batch Intake',
      permLabel: 'PERMISSION',
      permPub: 'PUBLIC',
      permPriv: 'PRIVATE',
      noAlbumSel: 'No album',
      uploadedCount: 'ON BENCH',
      queueCol: 'QUEUED',
      doneCol: 'DONE',
      cmdsSection: 'COMMANDS',
      filesSection: 'IMAGES (Enter to view)',
    },
  };

  var t = pf.messages(dict);
  var route = pf.boot.route || 'home';
  var bootSessionHint = typeof pf.cachedSession === 'function' ? pf.cachedSession() : undefined;
  var state = {
    user: bootSessionHint || null,
    sessionReady: bootSessionHint !== undefined,
    images: [],
    albums: [],
    albumId: Number(new URLSearchParams(location.search).get('album_id')) || 0,
    keyword: '',
    density: Number(localStorage.getItem('lumen_density')) || 2,
    format: localStorage.getItem('pf_copy_format') || 'url',
    queue: [],
    hudOn: true,
    lbIndex: 0,
    cmdOpen: false,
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

  function fmtBytes(b) {
    if (!b || b <= 0) return '0 B';
    var kb = 1024, mb = kb * 1024, gb = mb * 1024;
    if (b < kb) return b + ' B';
    if (b < mb) return (b / kb).toFixed(1) + ' KB';
    if (b < gb) return (b / mb).toFixed(1) + ' MB';
    var g = (b / gb).toFixed(b >= 10 * gb ? 0 : 1).replace(/\.0$/, '');
    return g + ' GB';
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('lToast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 1800);
  }

  function corners(always) {
    return ['tl', 'tr', 'bl', 'br'].map(function (pos) {
      return h('i', { class: 'rc ' + pos + (always ? '' : '') });
    });
  }

  function reticleWrap(cls, kids, always) {
    return h('div', { class: 'reticle ' + cls + (always ? ' always' : '') }, corners(always).concat(kids || []));
  }

  function fmtBar(current, onPick) {
    return h('div', { class: 'seg-bar' }, ['url', 'markdown', 'html', 'bbcode'].map(function (f) {
      var label = f === 'markdown' ? 'MD' : f.toUpperCase();
      return h('button', {
        type: 'button', class: current === f ? 'active' : '', text: label,
        onclick: function (e) { e.stopPropagation(); onPick(f); },
      });
    }));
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
    var appName = (pf.boot.app_name || 'PicFast').trim() || 'PicFast';
    var brand = document.getElementById('brand');
    if (typeof pf.renderBrand === 'function') pf.renderBrand(brand, { uppercase: true });
    else brand.textContent = appName.toUpperCase();
    var tagMap = { gallery: t('galleryTag'), image: 'SPECIMEN', home: t('homeTag'), albums: 'ALBUMS / 02', tags: 'TAGS / 03', upload: 'INTAKE / 04' };
    document.getElementById('routeTag').textContent = tagMap[route] || 'BENCH';
    document.getElementById('langBtn').textContent = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'EN' : '中';
    document.getElementById('themeBtn').textContent = pf.theme() === 'dark' ? t('themeDark') : t('themeLight');
    var statusLeft = document.getElementById('statusLeft');
    if (statusLeft) statusLeft.textContent = appName + ' · SKIN API v1';
    var statusHints = document.getElementById('statusHints');
    if (statusHints) {
      var hint = '⌘K ' + t('hkCmd');
      if (route === 'gallery') hint += '  ·  [1–3] ' + t('hkDensity');
      else if (route === 'home') hint += '  ·  [C] ' + t('hkCopy');
      else if (route === 'image') hint += '  ·  [I] ' + t('hkHud');
      statusHints.textContent = hint;
    }
    var nav = document.getElementById('nav');
    nav.innerHTML = '';
    nav.appendChild(h('a', { href: '/', text: t('navHome'), class: route === 'home' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/gallery', text: t('navGallery'), class: route === 'gallery' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/albums', text: t('navAlbums'), class: route === 'albums' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/tags', text: t('navTags'), class: route === 'tags' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/upload', text: t('navUpload'), class: route === 'upload' ? 'active' : '' }));
    if (typeof pf.renderHeaderLinks === 'function') pf.renderHeaderLinks(nav);
    renderAccountMenu(state.user);
  }

  document.getElementById('langBtn').addEventListener('click', function () {
    pf.setLocale(pf.locale().toLowerCase().indexOf('zh') === 0 ? 'en-US' : 'zh-CN');
  });
  document.getElementById('themeBtn').addEventListener('click', function () {
    pf.setTheme(pf.theme() === 'dark' ? 'light' : 'dark');
  });
  document.getElementById('cmdBtn').addEventListener('click', openCommand);
  pf.onThemeChange(function () { updateChrome(); });
  pf.onLocaleChange(function () { location.reload(); });

  function updateTopProgress() {
    var bar = document.getElementById('topProgress');
    var active = state.queue.filter(function (q) { return q.status === 'uploading'; });
    if (!active.length) {
      bar.style.opacity = '0';
      setTimeout(function () { if (!state.queue.some(function (q) { return q.status === 'uploading'; })) bar.style.width = '0%'; }, 400);
      return;
    }
    var sum = active.reduce(function (s, q) { return s + q.progress; }, 0);
    bar.style.opacity = '1';
    bar.style.width = Math.max(4, Math.round(sum / active.length)) + '%';
  }

  function runBatch(files, opts, hooks) {
    var map = new Map();
    files.forEach(function (f, i) { map.set(i + 1, f); });
    return pf.upload(files, {
      concurrency: 3,
      retries: 1,
      strategyId: opts && opts.strategyId,
      albumId: opts && opts.albumId,
      permission: opts && opts.permission,
      onProgress: function (item, pct) {
        var f = map.get(item.id);
        if (f && hooks.onProgress) hooks.onProgress(f, pct);
      },
      onFileDone: function (res, item) {
        var f = map.get(item.id);
        if (f && hooks.onDone) hooks.onDone(f, res);
      },
      onFileError: function (err, item) {
        var f = map.get(item.id);
        if (f && hooks.onError) hooks.onError(f, err.message || 'Upload failed');
      },
    });
  }

  // ---------------- Home ----------------

  function renderHome() {
    pf.session().then(function (u) { state.user = u; state.sessionReady = true; updateChrome(); });
    updateChrome();
    var app = document.getElementById('app');
    app.innerHTML = '';
    var items = [];
    var lastResult = null;
    var lastFormat = state.format;

    var input = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    input.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(input.files || []);
      if (fs.length) addFiles(fs);
      input.value = '';
    });

    var stage = h('div', { class: 'bench-panel bench-stage' });
    var panel = h('div', { class: 'bench-panel', style: 'padding:26px' });
    app.appendChild(h('div', { class: 'bench-grid' }, [stage, panel]));
    app.appendChild(input);

    state._homeStart = addFiles;

    function addFiles(files) {
      files.forEach(function (f) {
        items.push({ file: f, url: URL.createObjectURL(f), progress: 0, status: 'uploading', result: null });
        state.queue.push({ file: f, progress: 0, status: 'uploading' });
      });
      updateTopProgress();
      draw();

      var map = new Map();
      files.forEach(function (f, i) { map.set(i + 1, f); });
      pf.upload(files, {
        concurrency: 3, retries: 1,
        onProgress: function (item, pct) {
          var f = map.get(item.id);
          items.forEach(function (it) { if (it.file === f) it.progress = pct; });
          state.queue.forEach(function (q) { if (q.file === f) q.progress = pct; });
          updateTopProgress();
          draw();
        },
        onFileDone: function (res, item) {
          var f = map.get(item.id);
          items.forEach(function (it) { if (it.file === f) { it.result = res; it.status = 'done'; it.progress = 100; lastResult = res; } });
          state.queue.forEach(function (q) { if (q.file === f) { q.progress = 100; q.status = 'done'; } });
          updateTopProgress();
          draw();
        },
        onFileError: function (err, item) {
          var f = map.get(item.id);
          items.forEach(function (it) { if (it.file === f) { it.status = 'error'; it.error = err.message; } });
          state.queue.forEach(function (q) { if (q.file === f) q.status = 'error'; });
          updateTopProgress();
          draw();
        },
      });
    }

    function draw() {
      stage.innerHTML = '';
      panel.innerHTML = '';

      var first = items[0];
      if (!first) {
        var empty = reticleWrap('stage-inner', [
          h('div', { class: 'drop-empty' }, [
            h('div', { class: 'drop-cross' }),
            h('div', { class: 'l-eyebrow', text: t('homeEyebrow') }),
            h('p', { class: 'l-sub', style: 'margin:10px 0 0;font-family:var(--mono);font-size:11px;letter-spacing:0.1em', text: pf.locale().toLowerCase().indexOf('zh') === 0 ? '拖拽 · 粘贴 · 点击放入照片' : 'DROP · PASTE · CLICK TO PLACE' }),
            h('div', { class: 'mono', style: 'font-size:10px;color:var(--dim);margin-top:14px', text: t('maxLabel') + ' ' + fmtBytes(pf.boot.guest_capacity_bytes || 0) }),
          ]),
        ], true);
        stage.appendChild(empty);
        stage.onclick = function () { input.click(); };
      } else {
        stage.onclick = null;
        var single = items.length === 1 ? first : null;
        if (single) {
          var img = h('img', {
            src: single.result ? pf.imageSrc(single.result) : single.url,
            style: 'filter: blur(' + (single.status === 'done' ? 0 : Math.max(0.5, (100 - single.progress) * 0.18)) + 'px) saturate(' + (single.status === 'done' ? 1 : 0.5) + ');',
          });
          var wrap = reticleWrap('stage-img-wrap', [
            img,
            h('span', { class: 'stage-corner-hud hud-tl', text: single.result ? (single.result.width + '×' + single.result.height) : 'PREVIEW' }),
            h('span', { class: 'stage-corner-hud hud-tr', text: fmtBytes(single.file.size) }),
            h('span', { class: 'stage-corner-hud hud-bl', text: single.status === 'uploading' ? 'TRANSFERRING' : single.status === 'done' ? 'VERIFIED' : 'ERROR' }),
            h('span', { class: 'stage-corner-hud hud-br', text: single.progress.toFixed(0) + '.0%' }),
          ], true);
          stage.appendChild(wrap);
        } else {
          var grid = h('div', { class: 'q-queue' });
          items.slice(-8).forEach(function (it) {
            grid.appendChild(h('div', { class: 'q-row' }, [
              h('img', { src: pf.imageSrc(it) }),
              h('div', { class: 'q-bar' }, [h('div', { style: 'width:' + it.progress + '%' })]),
              h('span', { text: it.file.name, style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }),
              h('span', { text: it.progress + '%' }),
            ]));
          });
          stage.appendChild(h('div', { class: 'stage-inner' }, [grid]));
        }
      }

      // Right instrument panel
      var doneCount = items.filter(function (it) { return it.status === 'done'; }).length;
      panel.appendChild(h('div', { class: 'l-eyebrow', text: t('homeEyebrow') }));
      panel.appendChild(h('h1', { class: 'l-title', text: t('homeTitle') }));
      panel.appendChild(h('p', { class: 'l-sub', text: t('homeSub') }));

      panel.appendChild(h('table', { class: 'spec-table' }, [
        h('tbody', null, [
          h('tr', null, [h('td', { text: t('colQueued') }), h('td', { text: String(items.length).padStart(2, '0') })]),
          h('tr', null, [h('td', { text: t('colDone') }), h('td', { text: String(doneCount).padStart(2, '0') })]),
          h('tr', null, [h('td', { text: t('maxLabel') }), h('td', { text: fmtBytes(pf.boot.guest_capacity_bytes || 0) })]),
        ]),
      ]));

      if (lastResult) {
        var r = lastResult;
        panel.appendChild(h('div', { style: 'margin-top:22px' }, [
          h('table', { class: 'spec-table' }, [
            h('tbody', null, [
              h('tr', null, [h('td', { text: t('key') }), h('td', { text: r.key })]),
              h('tr', null, [h('td', { text: t('dims') }), h('td', { text: r.width + ' × ' + r.height })]),
              h('tr', null, [h('td', { text: t('size') }), h('td', { text: fmtBytes(r.size_bytes) })]),
              h('tr', null, [h('td', { text: t('hash') }), h('td', { text: (r.md5 || '').slice(0, 12) + '…' })]),
            ]),
          ]),
        ]));
        panel.appendChild(h('div', { style: 'margin-top:18px' }, [fmtBar(lastFormat, function (f) { lastFormat = f; state.format = f; draw(); })]));
        panel.appendChild(h('div', { class: 'l-copy-row' }, [
          h('input', { readonly: 'readonly', value: pf.link(r, lastFormat), id: 'homeLinkInput' }),
          h('button', { class: 'l-btn primary', type: 'button', text: t('copy') + ' [C]', onclick: function () { copyLast(); } }),
        ]));
      }

      panel.appendChild(h('div', { style: 'display:flex;gap:8px;margin-top:20px;flex-wrap:wrap' }, [
        h('button', { class: 'l-btn', type: 'button', text: t('pickBtn'), onclick: function () { input.click(); } }),
        items.length ? h('button', { class: 'l-btn', type: 'button', text: t('newBatch'), onclick: function () { items = []; lastResult = null; draw(); } }) : null,
        h('a', { class: 'l-btn', href: '/gallery', text: t('openGallery') + ' →' }),
      ]));
    }

    function copyLast() {
      if (!lastResult) return;
      pf.copy(lastResult, lastFormat).then(function () { toast(t('copied') + ' · ' + lastFormat.toUpperCase()); });
    }
    state._homeCopy = copyLast;
    draw();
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
        app.appendChild(h('div', { class: 'bench-panel', style: 'max-width:480px;margin:60px auto;padding:36px' }, [
          h('div', { class: 'l-eyebrow', text: t('authEyebrow') }),
          h('h2', { class: 'l-title', text: t('needLogin') }),
          h('a', { class: 'l-btn primary', href: '/login', text: t('goLogin') }),
        ]));
        return;
      }

      var gridHost = h('div');
      var searchInput = h('input', { class: 'l-input', id: 'lumenSearch', placeholder: t('searchPh'), value: state.keyword, style: 'width:210px' });
      var debounce = null;
      searchInput.addEventListener('input', function () {
        clearTimeout(debounce);
        debounce = setTimeout(function () { state.keyword = searchInput.value.trim(); fetchImages(); }, 240);
      });

      var albumSelect = h('select', { class: 'l-input' }, [h('option', { value: '0', text: t('allAlbumsOpt') })]);
      albumSelect.addEventListener('change', function () { state.albumId = Number(albumSelect.value); fetchImages(); });

      var densityBtns = h('div', { class: 'seg-bar' }, [1, 2, 3].map(function (d) {
        return h('button', { type: 'button', class: state.density === d ? 'active' : '', text: String(d), id: 'densBtn' + d, onclick: function () { setDensity(d); } });
      }));

      var pickInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
      pickInput.addEventListener('change', function () {
        var fs = Array.prototype.slice.call(pickInput.files || []);
        if (fs.length) galleryUpload(fs);
        pickInput.value = '';
      });

      app.appendChild(h('div', { class: 'g-toolbar' }, [
        h('div', { class: 'g-left' }, [searchInput, albumSelect]),
        h('div', { class: 'g-right' }, [
          densityBtns,
          h('button', { class: 'l-btn primary', type: 'button', text: t('uploadBtnLabel'), onclick: function () { pickInput.click(); } }),
          pickInput,
        ]),
      ]));
      app.appendChild(gridHost);
      state._renderGrid = drawGrid;
      state._galleryUpload = galleryUpload;

      pf.api('/albums', { params: { page: 1, page_size: 50 } }).then(function (d) {
        state.albums = (d && d.items) || [];
        state.albums.forEach(function (a) { albumSelect.appendChild(h('option', { value: String(a.id), text: a.name })); });
        albumSelect.value = String(state.albumId);
      }).catch(function () {});

      function setDensity(d) {
        state.density = d;
        localStorage.setItem('lumen_density', String(d));
        [1, 2, 3].forEach(function (k) {
          var b = document.getElementById('densBtn' + k);
          if (b) b.classList.toggle('active', k === d);
        });
        drawGrid();
      }
      state._setDensity = setDensity;

      var reload = galleryPager(gridHost, 60, function (d) {
        state.images = d.items || [];
        drawGrid();
      });
      function fetchImages() {
        reload({ album_id: state.albumId || undefined, keyword: state.keyword || undefined });
      }

      function drawGrid() {
        gridHost.innerHTML = '';
        if (!state.images.length) {
          gridHost.appendChild(h('div', { class: 'bench-panel', style: 'padding:80px 20px;text-align:center;color:var(--dim)' }, [
            h('div', { class: 'l-eyebrow', text: t('emptyEyebrow') }),
            h('p', { class: 'l-sub', style: 'margin-top:12px', text: t('empty') }),
          ]));
          return;
        }
        var grid = h('div', { class: 'grid-d' + state.density });
        state.images.forEach(function (img, i) {
          var cell = h('div', { class: 'cell d' + state.density }, [
            reticleWrap('cell-img', [
              h('img', { src: pf.thumbSrc(img), loading: 'lazy' }),
              h('button', {
                class: 'quick-copy', type: 'button', text: t('copy') + ' ' + state.format.toUpperCase(),
                onclick: function (e) {
                  e.stopPropagation();
                  pf.copy(img, state.format).then(function () { toast(t('copied') + ' · ' + state.format.toUpperCase()); });
                },
              }),
            ], false),
            h('div', { class: 'cell-meta' }, [
              h('span', { text: state.density === 1 ? img.key : img.origin_name }),
              h('span', { text: img.width + '×' + img.height }),
            ]),
          ]);
          cell.addEventListener('click', function () { openLightbox(i); });
          grid.appendChild(cell);
        });
        gridHost.appendChild(grid);
      }

      function galleryUpload(files) {
        files.forEach(function (f) {
          state.queue.push({ file: f, progress: 0, status: 'uploading' });
        });
        updateTopProgress();
        runBatch(files, {}, {
          onProgress: function (f, pct) {
            state.queue.forEach(function (q) { if (q.file === f) q.progress = pct; });
            updateTopProgress();
          },
          onDone: function (f, res) {
            state.queue.forEach(function (q) { if (q.file === f) { q.progress = 100; q.status = 'done'; } });
            updateTopProgress();
            if (!pf.gallery) fetchImages();
            toast(t('addedToast') + res.key);
          },
          onError: function (f, msg) {
            state.queue.forEach(function (q) { if (q.file === f) q.status = 'error'; });
            updateTopProgress();
            toast(msg);
          },
        });
      }

      fetchImages();
    });
  }

  // ---------------- Image detail (/images/:key) ----------------

  function renderImageDetail() {
    updateChrome();
    var key = decodeURIComponent(location.pathname.replace(/^\/images\//, '').replace(/\/$/, ''));
    var app = document.getElementById('app');
    app.innerHTML = '';
    pf.api('/public/images/' + encodeURIComponent(key)).then(function (img) {
      var fmt = state.format;
      var hud = true;
      var right = h('div', { class: 'bench-panel', style: 'padding:26px' });
      var stageHost = h('div');
      app.appendChild(h('a', { href: '/gallery', class: 'l-btn', style: 'margin-bottom:18px;display:inline-flex', text: '← ' + t('backGallery') }));
      app.appendChild(h('div', { class: 'bench-grid', style: 'margin-top:14px' }, [stageHost, right]));

      function draw() {
        stageHost.innerHTML = '';
        right.innerHTML = '';
        var url = pf.imageSrc(img);
        var wrap = reticleWrap('stage-img-wrap', [
          h('img', { src: url, style: 'max-height:76vh' }),
        ].concat(hud ? [
          h('span', { class: 'stage-corner-hud hud-tl', text: img.width + ' × ' + img.height + ' PX' }),
          h('span', { class: 'stage-corner-hud hud-tr', text: fmtBytes(img.size_bytes) + ' · ' + (img.extension || '').toUpperCase() }),
          h('span', { class: 'stage-corner-hud hud-bl', text: 'KEY ' + img.key }),
          h('span', { class: 'stage-corner-hud hud-br', text: 'MD5 ' + (img.md5 || '').slice(0, 12) }),
        ] : []), true);
        stageHost.appendChild(h('div', { class: 'bench-panel bench-stage', style: 'cursor:default' }, [wrap]));

        right.appendChild(h('div', { class: 'l-eyebrow', text: 'SPECIMEN SHEET' }));
        right.appendChild(h('h1', { class: 'l-title', style: 'font-size:20px;word-break:break-all', text: img.origin_name }));
        right.appendChild(h('table', { class: 'spec-table' }, [
          h('tbody', null, [
            h('tr', null, [h('td', { text: t('dims') }), h('td', { text: img.width + ' × ' + img.height })]),
            h('tr', null, [h('td', { text: t('size') }), h('td', { text: fmtBytes(img.size_bytes) })]),
            h('tr', null, [h('td', { text: t('key') }), h('td', { text: img.key })]),
            h('tr', null, [h('td', { text: t('hash') }), h('td', { text: (img.md5 || '').slice(0, 16) })]),
          ]),
        ]));
        right.appendChild(h('div', { style: 'margin-top:18px' }, [fmtBar(fmt, function (f) { fmt = f; draw(); })]));
        right.appendChild(h('div', { class: 'l-copy-row' }, [
          h('input', { readonly: 'readonly', value: pf.link(img, fmt) }),
          h('button', { class: 'l-btn primary', type: 'button', text: t('copy'), onclick: function () { pf.copy(img, fmt).then(function () { toast(t('copied')); }); } }),
        ]));
        right.appendChild(h('button', { class: 'l-btn', type: 'button', style: 'margin-top:14px', text: t('hudBtn') + ' [I]', onclick: function () { hud = !hud; draw(); } }));
      }
      state._detailHud = function () { hud = !hud; draw(); };
      draw();
    }).catch(function () {
      app.innerHTML = '';
      app.appendChild(h('div', { class: 'bench-panel', style: 'padding:60px;text-align:center' }, [
        h('div', { class: 'l-eyebrow', text: '404 · NOT FOUND' }),
        h('p', { class: 'l-sub', text: t('needLogin') }),
        h('a', { class: 'l-btn', href: '/', text: '← ' + t('navHome') }),
      ]));
    });
  }

  // ---------------- Optical HUD Lightbox ----------------

  function openLightbox(index) {
    state.lbIndex = index;
    var root = document.getElementById('overlayRoot');
    var fmt = state.format;

    function draw() {
      var img = state.images[state.lbIndex];
      if (!img) return;
      root.innerHTML = '';
      var imgWrap = reticleWrap('lb-img-wrap', [
        h('img', { src: pf.imageSrc(img) }),
      ].concat(state.hudOn ? [
        h('span', { class: 'stage-corner-hud hud-tl', text: img.width + ' × ' + img.height + ' PX' }),
        h('span', { class: 'stage-corner-hud hud-tr', text: fmtBytes(img.size_bytes) + ' · ' + (img.extension || '').toUpperCase() }),
        h('span', { class: 'stage-corner-hud hud-bl', text: 'PLATE ' + String(state.lbIndex + 1).padStart(2, '0') + ' / ' + state.images.length }),
        h('span', { class: 'stage-corner-hud hud-br', text: 'KEY ' + img.key }),
      ] : []), state.hudOn);

      var overlay = h('div', { class: 'l-overlay' }, [
        h('div', { class: 'lb-topbar' }, [
          h('div', { class: 'mono', style: 'font-size:11px', text: 'LIGHT TABLE  ·  ' + (state.lbIndex + 1) + ' / ' + state.images.length + '  ·  ' + img.key }),
          h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, [
            fmtBar(fmt, function (f) { fmt = f; draw(); }),
            h('button', { class: 'l-keybtn', type: 'button', text: t('hudBtn') + ' [I]', onclick: function () { state.hudOn = !state.hudOn; draw(); } }),
            h('button', { class: 'l-btn primary', type: 'button', text: t('copy') + ' [C]', onclick: copyCur }),
            h('button', { class: 'l-keybtn', type: 'button', text: 'ESC', onclick: closeLightbox }),
          ]),
        ]),
        h('div', { class: 'lb-stage' }, [
          imgWrap,
          h('button', { class: 'lb-arrow prev', type: 'button', text: '←', onclick: prev }),
          h('button', { class: 'lb-arrow next', type: 'button', text: '→', onclick: next }),
        ]),
        h('div', { class: 'lb-bottom' }, [
          h('span', { text: img.origin_name }),
          h('span', { text: img.width + '×' + img.height + '  ·  ' + fmtBytes(img.size_bytes) + '  ·  [C] COPY  [I] HUD' }),
        ]),
      ]);
      overlay.addEventListener('click', function (e) { if (e.target === overlay) closeLightbox(); });
      root.appendChild(overlay);
    }

    function prev() { state.lbIndex = (state.lbIndex - 1 + state.images.length) % state.images.length; draw(); }
    function next() { state.lbIndex = (state.lbIndex + 1) % state.images.length; draw(); }
    function copyCur() {
      pf.copy(state.images[state.lbIndex], fmt).then(function () { toast(t('copied') + ' · ' + fmt.toUpperCase()); });
    }
    state._lb = { prev: prev, next: next, copy: copyCur, hud: function () { state.hudOn = !state.hudOn; draw(); } };
    draw();
  }

  function closeLightbox() {
    document.getElementById('overlayRoot').innerHTML = '';
    state._lb = null;
  }

  // ---------------- Command Palette ----------------

  function openCommand() {
    if (route !== 'gallery' && route !== 'home') return;
    state.cmdOpen = true;
    var root = document.getElementById('overlayRoot');
    var sel = 0;
    var items = [];

    var input = h('input', { placeholder: t('cmdTitle') });
    var list = h('div', { class: 'cmd-list' });
    var box = h('div', { class: 'cmd-box' }, [
      h('div', { class: 'cmd-input-row' }, [
        h('span', { class: 'mono', style: 'font-size:11px;color:var(--accent)', text: '>' }),
        input,
        h('span', { class: 'l-keybtn', text: 'ESC' }),
      ]),
      list,
    ]);
    var mask = h('div', { class: 'cmd-mask' }, [box]);
    mask.addEventListener('click', function (e) { if (e.target === mask) closeCmd(); });

    function compute() {
      var q = input.value.trim().toLowerCase();
      var cmds = [];
      if (route === 'gallery') {
        cmds = [
          { label: t('cmdDensity1'), k: '1', run: function () { if (state._setDensity) state._setDensity(1); } },
          { label: t('cmdDensity2'), k: '2', run: function () { if (state._setDensity) state._setDensity(2); } },
          { label: t('cmdDensity3'), k: '3', run: function () { if (state._setDensity) state._setDensity(3); } },
        ];
      }
      cmds.push({ label: t('cmdTheme'), k: '◐', run: function () { pf.setTheme(pf.theme() === 'dark' ? 'light' : 'dark'); } });
      ['url', 'markdown', 'html', 'bbcode'].forEach(function (f) {
        cmds.push({
          label: t('cmdFmt') + ' ' + f.toUpperCase(), k: f.toUpperCase(),
          run: function () {
            state.format = f;
            localStorage.setItem('pf_copy_format', f);
            if (state._renderGrid) state._renderGrid();
          },
        });
      });
      items = cmds.filter(function (c) { return !q || c.label.toLowerCase().indexOf(q) >= 0; });
      if (route === 'gallery' && q) {
        var matched = state.images.filter(function (im) {
          return (im.origin_name || '').toLowerCase().indexOf(q) >= 0 || (im.key || '').toLowerCase().indexOf(q) >= 0;
        }).slice(0, 8);
        matched.forEach(function (im) {
          var idx = state.images.indexOf(im);
          items.unshift({ label: im.origin_name, k: im.key, run: function () { openLightbox(idx); } });
        });
      }
      if (sel >= items.length) sel = 0;
      renderList();
    }

    function renderList() {
      list.innerHTML = '';
      if (!items.length) {
        list.appendChild(h('div', { class: 'cmd-item', text: t('noCmd') }));
        return;
      }
      items.forEach(function (it, idx) {
        var row = h('div', {
          class: 'cmd-item' + (idx === sel ? ' active' : ''),
          onclick: function () { runItem(idx); },
          onmouseenter: function () { sel = idx; renderList(); },
        }, [
          h('span', { text: it.label, style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }),
          h('span', { class: 'k', text: it.k }),
        ]);
        list.appendChild(row);
      });
    }

    function runItem(idx) {
      var it = items[idx];
      closeCmd();
      if (it) setTimeout(it.run, 10);
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); renderList(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); renderList(); }
      if (e.key === 'Enter') { e.preventDefault(); runItem(sel); }
      if (e.key === 'Escape') { e.preventDefault(); closeCmd(); }
    });
    input.addEventListener('input', function () { sel = 0; compute(); });

    function closeCmd() {
      state.cmdOpen = false;
      root.innerHTML = '';
    }

    root.innerHTML = '';
    root.appendChild(mask);
    compute();
    input.focus();
  }

  // ---------------- Global shortcuts & upload ----------------

  function collectPasteFiles(e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return [];
    var fs = [];
    var list = e.clipboardData && e.clipboardData.items;
    if (!list) return fs;
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === 'file' && list[i].type.indexOf('image/') === 0) {
        var f = list[i].getAsFile();
        if (f) fs.push(f);
      }
    }
    return fs;
  }

  document.addEventListener('paste', function (e) {
    var fs = collectPasteFiles(e);
    if (!fs.length) return;
    e.preventDefault();
    if (route === 'gallery' && state._galleryUpload) state._galleryUpload(fs);
    else if (route === 'home' && state._homeStart) state._homeStart(fs);
    else if (state._lumenDrop) state._lumenDrop(fs);
  });

  document.addEventListener('dragover', function (e) {
    if (route !== 'image') e.preventDefault();
  });
  document.addEventListener('drop', function (e) {
    if (route === 'image') return;
    e.preventDefault();
    var fs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
    if (!fs.length) return;
    if (route === 'gallery' && state._galleryUpload) state._galleryUpload(fs);
    else if (route === 'home' && state._homeStart) state._homeStart(fs);
    else if (state._lumenDrop) state._lumenDrop(fs);
  });

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target && e.target.isContentEditable;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommand();
      return;
    }
    if (state.cmdOpen) return;

    if (e.key === 'Escape' && state._lb) { closeLightbox(); return; }

    if (state._lb) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); state._lb.prev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); state._lb.next(); }
      else if (e.key.toLowerCase() === 'i' && !e.metaKey && !e.ctrlKey) { state._lb.hud(); }
      else if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey && !typing) { state._lb.copy(); }
      return;
    }

    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === '/' && route === 'gallery') { e.preventDefault(); openCommand(); return; }
    if (route === 'gallery' && (e.key === '1' || e.key === '2' || e.key === '3') && state._setDensity) {
      state._setDensity(Number(e.key));
    }
    if (route === 'home' && e.key.toLowerCase() === 'c' && state._homeCopy) state._homeCopy();
    if (route === 'image' && e.key.toLowerCase() === 'i' && state._detailHud) state._detailHud();
  });

  // ---------- Albums / Tags / Upload routes ----------

  function lumenGuard(onReady) {
    pf.session().then(function (u) {
      state.user = u; state.sessionReady = true;
      updateChrome();
      if (!u) {
        var app = document.getElementById('app');
        app.innerHTML = '';
        app.appendChild(h('div', { class: 'bench-panel', style: 'max-width:480px;margin:60px auto;padding:36px' }, [
          h('div', { class: 'l-eyebrow', text: t('authEyebrow') }),
          h('h2', { class: 'l-title', text: t('needLogin') }),
          h('a', { class: 'l-btn primary', href: '/login', text: t('goLogin') }),
        ]));
        return;
      }
      onReady();
    });
  }

  function lumenCells(items, host) {
    host.innerHTML = '';
    if (!items.length) {
      host.appendChild(h('div', { class: 'bench-panel', style: 'padding:60px 20px;text-align:center;color:var(--dim)' }, [
        h('div', { class: 'l-eyebrow', text: t('emptyEyebrow') }),
        h('p', { class: 'l-sub', style: 'margin:10px 0 0', text: t('empty') }),
      ]));
      return;
    }
    var grid = h('div', { class: 'grid-d2' });
    items.forEach(function (img, i) {
      var cell = h('div', { class: 'cell d2' }, [
        reticleWrap('cell-img', [
          h('img', { src: pf.thumbSrc(img), loading: 'lazy' }),
          h('button', {
            class: 'quick-copy', type: 'button', text: t('copy'),
            onclick: function (e) { e.stopPropagation(); pf.copy(img, state.format).then(function () { toast(t('copied')); }); },
          }),
        ], false),
        h('div', { class: 'cell-meta' }, [
          h('span', { text: img.origin_name }),
          h('span', { text: img.width + '×' + img.height }),
        ]),
      ]);
      cell.addEventListener('click', function () { state.images = items; openLightbox(i); });
      grid.appendChild(cell);
    });
    host.appendChild(grid);
  }

  function renderAlbumsLumen() {
    lumenGuard(function () {
      var app = document.getElementById('app');
      var root = h('div');
      app.innerHTML = '';
      app.appendChild(root);

      function drawTable() {
        state._lumenDrop = null;
        root.innerHTML = '';
        var rowsHost = h('tbody');
        var formHost = h('div');

        root.appendChild(h('div', { class: 'g-toolbar' }, [
          h('div', { class: 'g-left' }, [
            h('span', { class: 'l-eyebrow', text: 'INDEX / ALBUMS' }),
            h('strong', { style: 'font-size:18px;font-weight:600', text: t('albumsTitle') }),
          ]),
          h('div', { class: 'g-right' }, [
            h('button', { class: 'l-btn primary', type: 'button', text: '+ ' + t('newAlbumBtn'), onclick: toggleNewForm }),
          ]),
        ]));
        root.appendChild(formHost);

        var table = h('table', { class: 'spec-table bench-panel', style: 'padding:0 18px;margin-top:8px' }, [
          h('tbody', null, [
            h('tr', null, [
              h('td', { text: t('colId'), style: 'width:10%;text-align:left;color:var(--accent)' }),
              h('td', { text: t('colName'), style: 'width:32%;text-align:left' }),
              h('td', { text: t('colIntro'), style: 'width:34%;text-align:left' }),
              h('td', { text: t('colCount'), style: 'width:10%' }),
              h('td', { text: '', style: 'width:14%' }),
            ]),
          ]),
          rowsHost,
        ]);
        root.appendChild(table);

        function inlineForm(initial, onSubmit, onCancel) {
          formHost.innerHTML = '';
          var nameIn = h('input', { class: 'l-input', placeholder: t('namePh'), value: initial ? initial.name : '', style: 'width:240px' });
          var introIn = h('input', { class: 'l-input', placeholder: t('introPh'), value: initial ? (initial.intro || '') : '', style: 'width:340px' });
          formHost.appendChild(h('div', { class: 'bench-panel', style: 'padding:14px;margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [
            nameIn, introIn,
            h('button', {
              class: 'l-btn primary', type: 'button', text: t('saveBtn'),
              onclick: function () { if (nameIn.value.trim()) onSubmit(nameIn.value.trim(), introIn.value.trim()); },
            }),
            h('button', { class: 'l-btn', type: 'button', text: t('cancelBtn'), onclick: function () { formHost.innerHTML = ''; if (onCancel) onCancel(); } }),
          ]));
        }

        function toggleNewForm() {
          inlineForm(null, function (name, intro) {
            pf.api('/albums', { method: 'POST', body: { name: name, intro: intro } }).then(function () { drawTable(); });
          });
        }

        pf.api('/albums', { params: { page: 1, page_size: 100 } }).then(function (d) {
          var albums = (d && d.items) || [];
          state.albums = albums;
          rowsHost.innerHTML = '';
          albums.forEach(function (a, idx) {
            var actions = h('td', { style: 'text-align:right;white-space:nowrap' }, [
              h('button', { class: 'l-btn', type: 'button', text: t('openBtn'), onclick: function () { openDetail(a); } }),
              h('button', {
                class: 'l-btn', type: 'button', style: 'margin-left:4px', text: t('editBtn'),
                onclick: function () {
                  inlineForm(a, function (name, intro) {
                    pf.api('/albums/' + a.id, { method: 'PUT', body: { name: name, intro: intro } }).then(function () { drawTable(); });
                  });
                },
              }),
              h('button', {
                class: 'l-btn', type: 'button', style: 'margin-left:4px', text: '×',
                onclick: function () {
                  if (!window.confirm(pf.locale().toLowerCase().indexOf('zh') === 0 ? '确定删除该相册吗？（相册内图片会保留在图库中）' : 'Delete this album?')) return;
                  pf.api('/albums/' + a.id, { method: 'DELETE' }).then(function () { drawTable(); });
                },
              }),
            ]);
            rowsHost.appendChild(h('tr', { style: 'cursor:pointer' }, [
              h('td', { text: '#' + String(a.id).padStart(3, '0'), style: 'text-align:left;color:var(--accent)' }),
              h('td', { text: a.name, style: 'text-align:left;color:var(--ink)', onclick: function () { openDetail(a); } }),
              h('td', { text: a.intro || '—', style: 'text-align:left' }),
              h('td', { text: String(a.image_num || 0) }),
              actions,
            ]));
          });
          if (!albums.length) {
            rowsHost.appendChild(h('tr', null, [
              h('td', { colspan: '5', style: 'text-align:center;padding:40px 16px;color:var(--dim);font-size:12px;line-height:1.8', text: t('emptyAlbums') }),
            ]));
          }
        });

        function openDetail(a) {
          state._lumenDrop = function (fs) { uploadTo(fs); };
          root.innerHTML = '';
          var gridHost = h('div', { style: 'margin-top:20px' });
          var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
          fileInput.addEventListener('change', function () {
            uploadTo(Array.prototype.slice.call(fileInput.files || []));
            fileInput.value = '';
          });

          root.appendChild(h('div', { class: 'g-toolbar' }, [
            h('div', { class: 'g-left' }, [
              h('button', { class: 'l-btn', type: 'button', text: t('backAlbums'), onclick: function () { drawTable(); } }),
              h('strong', { style: 'font-size:18px', text: a.name }),
              h('span', { class: 'mono', style: 'font-size:11px;color:var(--dim)', text: (a.image_num || 0) + ' ' + t('platesUnit') }),
            ]),
            h('div', { class: 'g-right' }, [
              h('button', { class: 'l-btn primary', type: 'button', text: '+ ' + t('uploadToAlbum'), onclick: function () { fileInput.click(); } }),
              fileInput,
            ]),
          ]));
          root.appendChild(gridHost);

          function loadImgs() {
            pf.api('/images', { params: { page: 1, page_size: 60, album_id: a.id } }).then(function (d) {
              lumenCells((d && d.items) || [], gridHost);
            });
          }
          function uploadTo(fs) {
            if (!fs.length) return;
            runBatch(fs, { albumId: a.id }, {
              onProgress: function () {},
              onDone: function () { loadImgs(); },
              onError: function (f, msg) { toast(msg); },
            });
            toast(t('uploadingToast'));
          }
          loadImgs();
        }
      }
      drawTable();
    });
  }

  function renderTagsLumen() {
    lumenGuard(function () {
      var app = document.getElementById('app');
      app.innerHTML = '';
      var bar = h('div', { class: 'album-chips', style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:20px' });
      var tagIn = h('input', { class: 'l-input', placeholder: t('tagPh') });
      var gridHost = h('div');

      app.appendChild(h('div', { class: 'g-toolbar' }, [
        h('div', { class: 'g-left' }, [
          h('span', { class: 'l-eyebrow', text: 'INDEX / TAGS' }),
          h('strong', { style: 'font-size:18px', text: t('tagsTitle') }),
        ]),
        h('div', { class: 'g-right' }, [
          tagIn,
          h('button', { class: 'l-btn primary', type: 'button', text: t('addTagBtn'), onclick: submitTag }),
        ]),
      ]));
      app.appendChild(bar);
      app.appendChild(gridHost);

      function submitTag() {
        if (!tagIn.value.trim()) return;
        pf.api('/tags', { method: 'POST', body: { name: tagIn.value.trim(), type: 'user' } }).then(function () { tagIn.value = ''; loadTags(null); }).catch(function (e) { toast(e.message); });
      }
      tagIn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submitTag(); }
      });

      function loadImgs(params) {
        pf.api('/images', { params: Object.assign({ page: 1, page_size: 60 }, params || {}) }).then(function (d) {
          lumenCells((d && d.items) || [], gridHost);
        });
      }

      function loadTags(activeId) {
        pf.api('/tags').then(function (tags) {
          var list = Array.isArray(tags) ? tags : [];
          bar.innerHTML = '';
          bar.appendChild(h('button', {
            class: 'l-btn' + (activeId == null ? ' primary' : ''), type: 'button', text: t('allTagsLabel'),
            onclick: function () { loadTags(null); loadImgs({}); },
          }));
          list.forEach(function (tag) {
            bar.appendChild(h('button', {
              class: 'l-btn' + (activeId === tag.id ? ' primary' : ''), type: 'button', text: '#' + tag.name,
              onclick: function () { loadTags(tag.id); loadImgs({ tag_ids: String(tag.id) }); },
            }));
          });
          if (!list.length) bar.appendChild(h('span', { class: 'mono', style: 'font-size:11px;color:var(--dim)', text: t('noTagLabel') }));
        });
      }
      loadTags(null);
      loadImgs({});
      state._lumenDrop = function (fs) {
        pf.upload(fs, { concurrency: 3, retries: 1, onFileDone: function () { loadImgs({}); } });
      };
    });
  }

  function renderUploadLumen() {
    updateChrome();
    var app = document.getElementById('app');
    app.innerHTML = '';

    var albumSel = h('select', { class: 'l-input' }, [h('option', { value: '', text: t('noAlbumSel') })]);
    var permSel = h('select', { class: 'l-input' }, [
      h('option', { value: '1', text: t('permPub') }), h('option', { value: '0', text: t('permPriv') }),
    ]);
    pf.api('/albums', { params: { page: 1, page_size: 100 } }).then(function (d) {
      ((d && d.items) || []).forEach(function (a) { albumSel.appendChild(h('option', { value: String(a.id), text: a.name })); });
    }).catch(function () {});

    var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    fileInput.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(fileInput.files || []);
      if (fs.length) start(fs);
      fileInput.value = '';
    });
    var stage = h('div', { class: 'bench-panel bench-stage' });
    var panel = h('div', { class: 'bench-panel', style: 'padding:24px' });
    app.appendChild(h('div', { class: 'bench-grid' }, [stage, panel]));
    app.appendChild(fileInput);

    var items = [];
    function start(fs) {
      var base = items.length;
      fs.forEach(function (f) {
        items.push({ file: f, url: URL.createObjectURL(f), progress: 0, status: 'uploading', result: null });
        state.queue.push({ file: f, progress: 0, status: 'uploading' });
      });
      updateTopProgress();
      draw();
      runBatch(fs, { albumId: albumSel.value ? Number(albumSel.value) : undefined, permission: Number(permSel.value) }, {
        onProgress: function (f, pct) {
          items.forEach(function (it) { if (it.file === f) it.progress = pct; });
          state.queue.forEach(function (q) { if (q.file === f) q.progress = pct; });
          updateTopProgress(); draw();
        },
        onDone: function (f, res) {
          items.forEach(function (it) { if (it.file === f) { it.progress = 100; it.status = 'done'; it.result = res; } });
          state.queue.forEach(function (q) { if (q.file === f) { q.progress = 100; q.status = 'done'; } });
          updateTopProgress(); draw();
        },
        onError: function (f, msg) {
          items.forEach(function (it) { if (it.file === f) { it.status = 'error'; it.error = msg; } });
          updateTopProgress(); draw();
        },
      });
    }

    function draw() {
      stage.innerHTML = '';
      panel.innerHTML = '';
      if (!items.length) {
        stage.onclick = function () { inputClick(); };
        stage.appendChild(reticleWrap('stage-inner', [h('div', { class: 'drop-empty' }, [
          h('div', { class: 'drop-cross' }),
          h('div', { class: 'l-eyebrow', text: 'BATCH INTAKE' }),
          h('p', { class: 'l-sub', style: 'margin:10px 0 0', text: t('homeSub') }),
        ])], true));
      } else {
        stage.onclick = null;
        var list = h('div', { style: 'width:100%;display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px' });
        items.slice(-12).forEach(function (it) {
          list.appendChild(h('div', { style: 'position:relative;border:1px solid var(--line);border-radius:4px;overflow:hidden' }, [
            h('img', { src: it.result ? pf.thumbSrc(it.result) : it.url, style: 'width:100%;aspect-ratio:1;object-fit:cover;display:block;filter:blur(' + (it.status === 'done' ? 0 : 4) + 'px)' }),
            h('div', { class: 'mono', style: 'font-size:9px;padding:4px;background:var(--surface)', text: it.progress + '%' }),
          ]));
        });
        stage.appendChild(list);
      }

      panel.appendChild(h('div', { class: 'l-eyebrow', text: 'INTAKE / OPTIONS' }));
      panel.appendChild(h('h1', { class: 'l-title', text: t('uploadTitle') }));
      panel.appendChild(h('div', { style: 'display:flex;flex-direction:column;gap:10px;margin:16px 0' }, [
        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--dim)' }, [h('span', { text: 'ALBUM' }), albumSel]),
        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--dim)' }, [h('span', { text: t('permLabel') }), permSel]),
      ]));
      panel.appendChild(h('table', { class: 'spec-table' }, [
        h('tbody', null, [
          h('tr', null, [h('td', { text: t('queueCol') }), h('td', { text: String(items.length) })]),
          h('tr', null, [h('td', { text: t('doneCol') }), h('td', { text: String(items.filter(function (i) { return i.status === 'done'; }).length) })]),
        ]),
      ]));
      items.filter(function (it) { return it.status === 'done' && it.result; }).slice(-5).forEach(function (it) {
        panel.appendChild(h('div', { class: 'l-copy-row' }, [
          h('input', { readonly: 'readonly', value: it.result.links.url }),
          h('button', { class: 'l-btn primary', type: 'button', text: t('copy'), onclick: function () { pf.copy(it.result, 'url').then(function () { toast(t('copied')); }); } }),
        ]));
      });
      panel.appendChild(h('div', { style: 'display:flex;gap:8px;margin-top:18px' }, [
        h('button', { class: 'l-btn primary', type: 'button', text: t('pickBtn'), onclick: inputClick }),
        h('a', { class: 'l-btn', href: '/gallery', text: '→ ' + t('openGallery') }),
      ]));
      function inputClick() { fileInput.click(); }
    }

    state._lumenDrop = start;
    draw();
  }

  pf.session().then(function (u) { state.user = u; state.sessionReady = true; updateChrome(); });
  updateChrome();
  if (route === 'gallery') renderGallery();
  else if (route === 'image') renderImageDetail();
  else if (route === 'albums') renderAlbumsLumen();
  else if (route === 'tags') renderTagsLumen();
  else if (route === 'upload') renderUploadLumen();
  else renderHome();
  function renderSiteFooter() {
    if (pf && typeof pf.renderFooter === 'function') pf.renderFooter(document.getElementById('siteFooter'));
  }

  renderSiteFooter();
  pf.onLocaleChange(renderSiteFooter);
})();
