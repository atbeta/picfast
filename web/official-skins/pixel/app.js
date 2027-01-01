(function () {
  'use strict';

  var pf = window.PicFastKit;
  function fmtBytes(b) {
    if (!b || b <= 0) return '0 B';
    var kb = 1024, mb = kb * 1024, gb = mb * 1024;
    if (b < kb) return Math.round(b) + ' B';
    if (b < mb) return (b / kb).toFixed(1) + ' KB';
    if (b < gb) return (b / mb).toFixed(1) + ' MB';
    var g = (b / gb).toFixed(b >= 10 * gb ? 0 : 1).replace(/\.0$/, '');
    return g + ' GB';
  }
  if (!pf) return;

  var dict = {
    'zh-CN': {
      navHome: '开始游戏',
      navGallery: '图库卡带',
      navUpload: '上传',
      navAlbums: '关卡',
      navTags: '成就',
      navSettings: '设置',
      navAdmin: '管理后台',
      navLogout: '退出登录',
      navRegister: '注册',
      navLogin: '登录',
      badge: '游客模式已开启',
      titleA: '按下开始，',
      titleB: '像素加载！',
      lead: '把照片投进这台街机。缩略图以 8-bit 像素登场，悬停或键盘聚焦即可还原高清。',
      dropTitle: '插入图片卡带',
      dropSub: '点击选图 / 拖拽 / Ctrl+V 粘贴',
      browse: '选择卡带',
      galleryTitle: '图库卡带',
      galleryLead: '悬停或聚焦还原高清，点击查看原图。',
      searchPh: '搜索卡带…',
      allAlbums: '全部关卡',
      uploadHere: '新卡带',
      copy: '复制链接',
      copied: '链接已复制！',
      copyAll: '复制全部链接',
      again: '再玩一局',
      sizeErr: '文件超过大小限制',
      uploadErr: '上传失败，请重试',
      resultsTitle: '关卡完成！',
      empty: '还没有卡带。按下开始，上传第一张图片！',
      needLoginTitle: '玩家，请登录',
      needLoginSub: '登录后读取你的图库、关卡与上传存档。',
      goLogin: '登录续关',
      selected: '已选 {n} 张',
      copySel: '复制所选链接',
      clearSel: '取消选择',
      close: '关闭',
      confirmDel: '确定删除这张卡带吗？',
      del: '删除',
      albumsTitle: '关卡选择',
      albumsSub: '把图片卡带装进不同关卡。',
      newAlbum: '+ 新建关卡',
      albumNamePh: '关卡名称',
      albumIntroPh: '关卡说明（可选）',
      createBtn: '创建',
      editBtn: '改名',
      saveBtn: '保存',
      cancelBtn: '取消',
      backAlbums: '← 返回关卡',
      uploadToAlbum: '上传到此关',
      imageCount: '{n} 张卡带',
      confirmDelAlbum: '确定删除这个关卡吗？',
      tagsTitle: '成就图鉴',
      newTagPh: '新成就名称',
      tagBookBadge: '成就图鉴',
      badgePrivate: '私人存档',
      badgeCollection: '卡带收藏',
      badgeAlbums: '关卡选择',
      badgeUpload: '上传挑战',
      uploadingToast: '上传中…',
      addTag: '解锁成就',
      tagEmpty: '还没有成就，先创建一个吧！',
      tagHint: '选择成就，查看关联卡带',
      uploadPageTitle: '上传挑战',
      permPublic: '公开',
      permPrivate: '私有',
      noAlbumOpt: '不归入关卡',
      resultsLabel: '已完成卡带',
      backGallery: '返回卡带',
      detailNotFound: '卡带不存在或没有访问权限',
    },
    'en-US': {
      navHome: 'Start Game',
      navGallery: 'Cartridges',
      navUpload: 'Upload',
      navAlbums: 'Levels',
      navTags: 'Achievements',
      navSettings: 'Settings',
      navAdmin: 'Admin Console',
      navLogout: 'Sign out',
      navRegister: 'Sign up',
      navLogin: 'Sign in',
      badge: 'GUEST MODE READY',
      titleA: 'Press start,',
      titleB: 'pixels load!',
      lead: 'Insert photographs into this arcade. Thumbnails arrive in 8-bit form; hover or focus to reveal full detail.',
      dropTitle: 'Insert image cartridge',
      dropSub: 'Click to pick / drag & drop / Ctrl+V paste',
      browse: 'Choose cartridge',
      galleryTitle: 'Cartridge Library',
      galleryLead: 'Hover or focus for full resolution. Click to open the original.',
      searchPh: 'Search cartridges…',
      allAlbums: 'All levels',
      uploadHere: 'New cartridge',
      copy: 'Copy link',
      copied: 'Link copied!',
      copyAll: 'Copy all links',
      again: 'Play again',
      sizeErr: 'File exceeds the size limit.',
      uploadErr: 'Upload failed. Try again!',
      resultsTitle: 'Level complete!',
      empty: 'No cartridges yet. Press start and upload your first image!',
      needLoginTitle: 'Player login required',
      needLoginSub: 'Sign in to load your library, levels and upload saves.',
      goLogin: 'Continue',
      selected: '{n} selected',
      copySel: 'Copy selected',
      clearSel: 'Clear selection',
      close: 'Close',
      confirmDel: 'Delete this cartridge?',
      del: 'Delete',
      albumsTitle: 'Level Select',
      albumsSub: 'Organize image cartridges into levels.',
      newAlbum: '+ New level',
      albumNamePh: 'Level name',
      albumIntroPh: 'Level briefing (optional)',
      createBtn: 'Create',
      editBtn: 'Rename',
      saveBtn: 'Save',
      cancelBtn: 'Cancel',
      backAlbums: '← Back to levels',
      uploadToAlbum: 'Upload to level',
      imageCount: '{n} cartridges',
      confirmDelAlbum: 'Delete this level?',
      tagsTitle: 'Achievements',
      newTagPh: 'New achievement',
      tagBookBadge: 'ACHIEVEMENTS',
      badgePrivate: 'PRIVATE SAVE',
      badgeCollection: 'CARTRIDGE COLLECTION',
      badgeAlbums: 'LEVEL SELECT',
      badgeUpload: 'UPLOAD CHALLENGE',
      uploadingToast: 'Uploading…',
      addTag: 'Unlock achievement',
      tagEmpty: 'No achievements yet — unlock your first one!',
      tagHint: 'Pick an achievement to see linked cartridges',
      uploadPageTitle: 'Upload Challenge',
      permPublic: 'Public',
      permPrivate: 'Private',
      noAlbumOpt: 'No level',
      resultsLabel: 'Completed cartridges',
      backGallery: 'Back to cartridges',
      detailNotFound: 'Cartridge not found or access denied',
    },
  };

  var t = pf.messages(dict);
  var bootSessionHint = typeof pf.cachedSession === 'function' ? pf.cachedSession() : undefined;
  var state = {
    route: pf.boot.route || 'home',
    user: bootSessionHint || null,
    sessionReady: bootSessionHint !== undefined,
    format: 'url',
    images: [],
    albums: [],
    albumId: Number(new URLSearchParams(location.search).get('album_id')) || 0,
    keyword: '',
    selected: {},
    selectedCount: 0,
    guestResults: [],
    uploadingPlaceholders: [],
    homeHost: null,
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

  function pixelImage(img) {
    var node = h('img', {
      class: 'pixel-thumbnail', src: pf.thumbSrc(img), loading: 'lazy', alt: img.origin_name,
      width: img.width, height: img.height, tabindex: '0',
    });
    node.addEventListener('load', function () {
      if (node.dataset.pixelReady === '1') return;
      try {
        var canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        var ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(node, 0, 0, 32, 32);
        node.dataset.originalSrc = node.getAttribute('src');
        node.dataset.pixelSrc = canvas.toDataURL('image/png');
        node.dataset.pixelReady = '1';
        node.src = node.dataset.pixelSrc;
      } catch (e) {
        node.dataset.pixelReady = '1';
      }
    });
    function showFull() { if (node.dataset.originalSrc) node.src = node.dataset.originalSrc; }
    function showPixel() { if (node.dataset.pixelSrc) node.src = node.dataset.pixelSrc; }
    node.addEventListener('mouseenter', showFull);
    node.addEventListener('mouseleave', showPixel);
    node.addEventListener('focus', showFull);
    node.addEventListener('blur', showPixel);
    return node;
  }

  function tr(key, n) {
    return t(key).replace('{n}', String(n == null ? '' : n));
  }

  function toast(msg) {
    var box = document.getElementById('toastRoot');
    var node = h('div', { class: 'toast-pixel', text: msg });
    box.appendChild(node);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2400);
  }

  var confettiColors = ['#f72585', '#ffe66d', '#4cc9f0', '#80ed99', '#b5179e', '#ff6b35'];
  function confetti() {
    var layer = document.getElementById('confettiLayer');
    for (var i = 0; i < 44; i++) {
      var p = h('span', { class: 'confetti-piece' });
      var size = 8 + Math.random() * 8;
      p.style.left = (Math.random() * 100) + 'vw';
      p.style.width = size + 'px';
      p.style.height = (size * (Math.random() > 0.5 ? 0.5 : 1)) + 'px';
      p.style.background = confettiColors[i % confettiColors.length];
      p.style.animationDelay = (Math.random() * 0.25) + 's';
      layer.appendChild(p);
    }
    setTimeout(function () { layer.innerHTML = ''; }, 2300);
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

  function buildNav() {
    var nav = document.getElementById('nav');
    nav.innerHTML = '';
    nav.appendChild(h('a', { href: '/', text: t('navHome'), class: state.route === 'home' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/gallery', text: t('navGallery'), class: state.route === 'gallery' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/upload', text: t('navUpload'), class: state.route === 'upload' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/albums', text: t('navAlbums'), class: state.route === 'albums' ? 'active' : '' }));
    nav.appendChild(h('a', { href: '/tags', text: t('navTags'), class: state.route === 'tags' ? 'active' : '' }));
    renderAccountMenu(state.user);
  }

  function updateChrome() {
    var brand = document.getElementById('brand');
    if (typeof pf.renderBrand === 'function') pf.renderBrand(brand);
    else brand.textContent = 'PF//' + (pf.boot.app_name || 'PicFast');
    document.getElementById('langBtn').textContent = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'EN' : '中';
    document.getElementById('themeBtn').textContent = pf.theme() === 'dark' ? '☀' : '☾';
    buildNav();
    if (typeof pf.renderHeaderLinks === 'function') pf.renderHeaderLinks(document.getElementById('nav'));
  }

  document.getElementById('langBtn').addEventListener('click', function () {
    pf.setLocale(pf.locale().toLowerCase().indexOf('zh') === 0 ? 'en-US' : 'zh-CN');
  });
  document.getElementById('themeBtn').addEventListener('click', function () {
    pf.setTheme(pf.theme() === 'dark' ? 'light' : 'dark');
  });
  pf.onThemeChange(function () { updateChrome(); });
  pf.onLocaleChange(function () {
    updateChrome();
    dispatchRoute();
  });

  // Global upload helper with per-batch mapping
  function runUpload(files, opts, hooks) {
    var limit = (pf.boot && pf.boot.guest_capacity_bytes) || 0;
    opts = opts || {};
    if (limit > 0 && state.route === 'home') {
      for (var i = 0; i < files.length; i++) {
        if (files[i].size > limit) {
          files[i]._rejected = true;
        }
      }
    }
    var map = new Map();
    var validFiles = [];
    files.forEach(function (f) {
      if (f._rejected) {
        hooks.onError(f, t('sizeErr'));
      } else {
        validFiles.push(f);
      }
    });
    if (!validFiles.length) return;
    validFiles.forEach(function (f, idx) { map.set(idx + 1, f); });

    pf.upload(validFiles, {
      concurrency: 3,
      retries: 1,
      strategyId: opts.strategyId,
      albumId: opts.albumId,
      permission: opts.permission,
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
        if (f && hooks.onError) hooks.onError(f, err.message || t('uploadErr'));
      },
    });
  }

  // ---------------- Home ----------------

  function renderHome() {
    pf.session().then(function (u) {
      state.user = u; state.sessionReady = true;
      updateChrome();
    });

    if (pf.boot.allow_guest_upload === false) {
      location.replace('/login');
      return;
    }

    var app = document.getElementById('app');
    app.innerHTML = '';
    var resultHost = h('div');

    var input = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (files.length) startGuest(files);
      input.value = '';
    });

    var dz = h('div', { class: 'drop-card' }, [
      h('div', { class: 'drop-icon', text: '↥' }),
      h('div', { style: 'font-size:22px;font-weight:900', text: t('dropTitle') }),
      h('div', { class: 'pixel-sub', style: 'margin:6px 0 18px;font-size:14px', text: t('dropSub') }),
      h('button', { class: 'btn-pixel', type: 'button', text: t('browse') }),
    ]);
    dz.addEventListener('click', function () { input.click(); });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('drag'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dz.classList.remove('drag');
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
      if (fs.length) startGuest(fs);
    });

    var guestBadge = h('span', { class: 'cartridge', text: t('badge') });
    var guestCapPill = h('span', { class: 'cartridge alt', style: 'margin:0', text: fmtBytes(pf.boot.guest_capacity_bytes) + ' MAX' });
    pf.session().then(function (u) {
      if (u) { guestBadge.style.display = 'none'; guestCapPill.style.display = 'none'; }
    }).catch(function () {});
    var heroLeft = h('div', null, [
      guestBadge,
      h('h1', { class: 'pixel-title' }, [t('titleA'), h('br'), h('span', { class: 'hl', text: t('titleB') })]),
      h('p', { class: 'pixel-sub', text: t('lead') }),
      h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, [
        h('a', { href: '/gallery', class: 'btn-pixel pink', text: t('navGallery') + ' →' }),
        guestCapPill,
      ]),
    ]);

    app.appendChild(h('div', { class: 'pixel-hero' }, [heroLeft, h('div', null, [dz, input])]));
    app.appendChild(resultHost);

    function startGuest(files) {
      var rows = files.map(function (f) {
        return { file: f, url: URL.createObjectURL(f), progress: 0, status: 'uploading', result: null, error: '' };
      });
      state.guestResults = state.guestResults.concat(rows);
      renderGuestResults();
      runUpload(files, {}, {
        onProgress: function (f, pct) { updateRow(f, { progress: pct }); },
        onDone: function (f, res) { updateRow(f, { progress: 100, status: 'done', result: res }); confetti(); },
        onError: function (f, msg) { updateRow(f, { status: 'error', error: msg }); },
      });

      function updateRow(file, patch) {
        state.guestResults.forEach(function (r) {
          if (r.file === file) Object.keys(patch).forEach(function (k) { r[k] = patch[k]; });
        });
        renderGuestResults();
      }
    }

    function renderGuestResults() {
      resultHost.innerHTML = '';
      if (!state.guestResults.length) return;
      var wrap = h('div', { style: 'margin-top:40px' });
      var head = h('div', { class: 'gallery-bar' }, [
        h('h2', { style: 'margin:0;font-size:24px;font-weight:900', text: t('resultsTitle') + ' (' + state.guestResults.filter(function (r) { return r.status === 'done'; }).length + ')' }),
        h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, [
          h('button', {
            class: 'btn-pixel mint', type: 'button', text: t('copyAll'),
            onclick: function () {
              var done = state.guestResults.filter(function (r) { return r.status === 'done'; });
              pf.copyText(done.map(function (r) { return pf.link(r.result, state.format); }).join('\n')).then(function () { toast(t('copied')); });
            },
          }),
          h('button', { class: 'btn-pixel secondary', type: 'button', text: t('again'), onclick: function () { state.guestResults = []; renderHome(); } }),
        ]),
      ]);
      wrap.appendChild(head);

      var fmts = h('div', { class: 'fmt-pills', style: 'margin-bottom:18px' }, ['url', 'markdown', 'html', 'bbcode'].map(function (fmt) {
        return h('button', {
          class: 'fmt-chip' + (state.format === fmt ? ' active' : ''), type: 'button', text: fmt.toUpperCase(),
          onclick: function () { state.format = fmt; renderGuestResults(); },
        });
      }));
      wrap.appendChild(fmts);

      var grid = h('div', { class: 'results-grid' });
      state.guestResults.forEach(function (r) {
        var imgSrc = r.result ? pf.imageSrc(r.result) : r.url;
        var preview = h('div', { class: 'preview-box' }, [
          h('img', {
            src: imgSrc,
            style: 'filter: blur(' + (r.status === 'done' ? 0 : Math.max(2, (100 - r.progress) * 0.14)) + 'px)',
          }),
        ]);
        var cardKids = [preview, h('div', { style: 'margin-top:12px;font-size:14px;font-weight:900;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: r.file.name })];
        if (r.status === 'uploading') {
          cardKids.push(h('div', { class: 'progress-track', style: 'margin-top:12px' }, [h('div', { class: 'progress-fill', style: 'width:' + r.progress + '%' })]));
          cardKids.push(h('div', { style: 'font-size:12px;color:var(--muted);margin-top:6px', text: r.progress + '%' }));
        } else if (r.status === 'error') {
          cardKids.push(h('div', { style: 'font-size:12px;color:#ff6b6b;margin-top:10px', text: r.error || t('uploadErr') }));
        } else {
          var inp = h('input', { value: pf.link(r.result, state.format), readonly: 'readonly' });
          cardKids.push(h('div', { class: 'link-strip' }, [
            inp,
            h('button', {
              class: 'btn-pixel', type: 'button', text: t('copy'),
              onclick: function () {
                pf.copy(r.result, state.format).then(function () {
                  inp.value = pf.link(r.result, state.format);
                  toast(t('copied'));
                });
              },
            }),
          ]));
        }
        grid.appendChild(h('div', { class: 'pixel-card' }, cardKids));
      });
      wrap.appendChild(grid);
      resultHost.appendChild(wrap);
    }

    state._pasteHome = startGuest;
  }

  // ---------------- Gallery ----------------

  function clearGallerySelection() {
    state.selected = {};
    state.selectedCount = 0;
    updateDock();
  }

  function loadGallery() {
    clearGallerySelection();
    pf.session().then(function (u) {
      state.user = u; state.sessionReady = true;
      updateChrome();
      var app = document.getElementById('app');
      app.innerHTML = '';
      if (!u) {
        app.appendChild(h('div', { class: 'pixel-card', style: 'max-width:520px;margin:60px auto;text-align:center;padding:40px' }, [
          h('div', { class: 'cartridge', text: t('badgePrivate') }),
          h('h1', { style: 'font-size:30px;font-weight:900;margin:6px 0 12px', text: t('needLoginTitle') }),
          h('p', { class: 'pixel-sub', style: 'margin:0 auto 22px', text: t('needLoginSub') }),
          h('a', { href: '/login', class: 'btn-pixel', text: t('goLogin') }),
        ]));
        return;
      }

      var grid = h('div', { class: 'pixel-grid' });
      var chipsBox = h('div', { class: 'album-chips' });
      var searchInput = h('input', {
        placeholder: t('searchPh'), value: state.keyword,
      });
      searchInput.style.cssText = 'width:230px;height:40px;border:2.5px solid var(--line);border-radius:999px;background:var(--card);color:var(--ink);padding:0 16px;font-family:inherit;font-weight:700;font-size:13px';
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { state.keyword = searchInput.value.trim(); loadGallery(); }
      });

      var uploadBtn = h('button', {
        class: 'btn-pixel pink', type: 'button', text: '+ ' + t('uploadHere'),
        onclick: function () { fileInput.click(); },
      });
      var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
      fileInput.addEventListener('change', function () {
        var fs = Array.prototype.slice.call(fileInput.files || []);
        if (fs.length) galleryUpload(fs);
        fileInput.value = '';
      });

      app.appendChild(h('div', { class: 'gallery-bar' }, [
        h('div', null, [
          h('span', { class: 'cartridge alt', text: t('badgeCollection') }),
          h('h1', { class: 'pixel-title', style: 'font-size:38px;margin-bottom:6px', text: t('galleryTitle') }),
          h('p', { class: 'pixel-sub', style: 'margin:0', text: t('galleryLead') }),
        ]),
        h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, [searchInput, uploadBtn]),
      ]));
      app.appendChild(chipsBox);
      app.appendChild(grid);
      fileInput.style.display = 'none';
      app.appendChild(fileInput);

      function renderChips() {
        chipsBox.innerHTML = '';
        chipsBox.appendChild(h('button', {
          class: 'btn-pixel ' + (state.albumId === 0 ? 'chip-color-0' : 'secondary'),
          style: 'padding:7px 15px;font-size:12px',
          type: 'button',
          text: t('allAlbums'),
          onclick: function () { state.albumId = 0; loadGallery(); },
        }));
        state.albums.forEach(function (a, i) {
          chipsBox.appendChild(h('button', {
            class: 'btn-pixel ' + (state.albumId === a.id ? 'chip-color-' + (i % 5) : 'secondary'),
            style: 'padding:7px 15px;font-size:12px',
            type: 'button',
            text: a.name,
            onclick: function () { state.albumId = a.id; loadGallery(); },
          }));
        });
      }

      pf.api('/albums', { params: { page: 1, page_size: 50 } }).then(function (d) {
        state.albums = (d && d.items) || [];
        renderChips();
      }).catch(function () {});

      galleryPager(grid, 48, function (d) {
        state.images = d.items || [];
        renderGrid();
      }, clearGallerySelection)({ album_id: state.albumId || undefined, keyword: state.keyword || undefined });

      state.renderGalleryGrid = renderGrid;
      function renderGrid() {
        grid.innerHTML = '';
        if (!state.images.length) {
          grid.appendChild(h('div', { class: 'pixel-card', style: 'grid-column:1/-1;text-align:center;padding:60px 20px' }, [
            h('div', { style: 'font-size:42px;margin-bottom:10px', text: '✦' }),
            h('div', { text: t('empty') }),
          ]));
          return;
        }
        state.images.forEach(function (img) {
          var thumb = h('div', { class: 'cartridge-thumb' }, [
            pixelImage(img),
          ]);
          var badge = h('button', {
            class: 'sel-badge' + (state.selected[img.key] ? ' on' : ''), type: 'button',
            text: state.selected[img.key] ? '✓' : '',
            onclick: function (e) {
              e.stopPropagation();
              if (state.selected[img.key]) delete state.selected[img.key];
              else state.selected[img.key] = img;
              state.selectedCount = Object.keys(state.selected).length;
              renderGrid();
              updateDock();
            },
          });
          var copyBtn = h('button', {
            class: 'btn-pixel hover-copy', type: 'button', text: state.format.toUpperCase(),
            onclick: function (e) {
              e.stopPropagation();
              pf.copy(img, state.format).then(function () { toast(t('copied')); });
            },
          });
          var card = h('div', { class: 'cartridge-card' }, [
            badge, thumb,
            h('div', { class: 'cartridge-name', text: img.origin_name }),
            h('div', { class: 'cartridge-meta', text: img.width + '×' + img.height }),
            copyBtn,
          ]);
          card.addEventListener('click', function () { openModal(img); });
          grid.appendChild(card);
        });
      }

      updateDock();
    });
  }

  function updateDock() {
    var old = document.getElementById('selDock');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var keys = Object.keys(state.selected);
    if (!keys.length || state.route !== 'gallery') return;

    var dock = h('div', { id: 'selDock', class: 'dock' }, [
      h('strong', { style: 'font-size:13px', text: tr('selected', keys.length) }),
      (function () {
        var b = h('button', { class: 'btn-pixel mint', type: 'button', text: t('copySel') });
        b.addEventListener('click', function () {
          var arr = Object.keys(state.selected).map(function (k) { return state.selected[k]; });
          pf.copyText(arr.map(function (im) { return pf.link(im, state.format); }).join('\n')).then(function () { toast(t('copied')); });
        });
        return b;
      })(),
      h('button', { class: 'btn-pixel secondary', type: 'button', text: t('clearSel'), onclick: function () { clearGallerySelection(); state.renderGalleryGrid(); } }),
    ]);
    document.body.appendChild(dock);
  }

  function galleryUpload(files) {
    runUpload(files, {}, {
      onProgress: function () {},
      onDone: function (f, res) {
        confetti();
        toast(pf.locale().toLowerCase().indexOf('zh') === 0 ? '上传好啦！' : 'Uploaded!');
        if (!pf.gallery && state.route === 'gallery') {
          loadGallery();
        }
      },
      onError: function (f, msg) { toast(msg || t('uploadErr')); },
    });
  }

  function openModal(img) {
    var root = document.getElementById('modalRoot');
    root.innerHTML = '';
    var curIdx = state.images.indexOf(img);
    if (curIdx < 0) curIdx = 0;

    function draw(idx) {
      curIdx = idx;
      var item = state.images[idx];
      var fmts = h('div', { class: 'fmt-pills', style: 'margin:14px 0' }, ['url', 'markdown', 'html', 'bbcode'].map(function (f) {
        return h('button', {
          class: 'fmt-chip' + (state.format === f ? ' active' : ''), type: 'button', text: f.toUpperCase(),
          onclick: function () { state.format = f; draw(curIdx); },
        });
      }));
      var inp = h('input', { value: pf.link(item, state.format), readonly: 'readonly', style: 'flex:1' });
      var box = h('div', { class: 'modal-card', onclick: function (e) { e.stopPropagation(); } }, [
        h('img', { src: pf.imageSrc(item) }),
        h('div', { style: 'margin-top:14px;font-weight:900;font-size:16px', text: item.origin_name }),
        fmts,
        h('div', { class: 'link-strip' }, [
          inp,
          h('button', { class: 'btn-pixel', type: 'button', text: t('copy'), onclick: function () { pf.copy(item, state.format).then(function () { toast(t('copied')); }); } }),
        ]),
        h('div', { style: 'display:flex;justify-content:space-between;margin-top:16px;flex-wrap:wrap;gap:8px' }, [
          h('div', { style: 'display:flex;gap:8px' }, [
            h('button', { class: 'btn-pixel secondary', type: 'button', text: '←', onclick: function () { draw((curIdx - 1 + state.images.length) % state.images.length); } }),
            h('button', { class: 'btn-pixel secondary', type: 'button', text: '→', onclick: function () { draw((curIdx + 1) % state.images.length); } }),
          ]),
          h('div', { style: 'display:flex;gap:8px' }, [
            h('button', {
              class: 'btn-pixel danger', type: 'button', text: t('del'),
              onclick: function () {
                if (!window.confirm(t('confirmDel'))) return;
                pf.images.remove(item.key).then(function () {
                  root.innerHTML = '';
                  if (!pf.gallery || state.route !== 'gallery') loadGallery();
                });
              },
            }),
            h('button', { class: 'btn-pixel secondary', type: 'button', text: t('close'), onclick: function () { root.innerHTML = ''; } }),
          ]),
        ]),
      ]);
      var mask = h('div', { class: 'modal-mask', onclick: function () { root.innerHTML = ''; } }, [box]);
      root.innerHTML = '';
      root.appendChild(mask);
    }
    draw(curIdx);
  }

  // Global keyboard & paste handlers bound once
  document.addEventListener('paste', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    var fs = [];
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && items[i].type.indexOf('image/') === 0) {
        var f = items[i].getAsFile();
        if (f) fs.push(f);
      }
    }
    if (!fs.length) return;
    e.preventDefault();
    if (state._pageUpload) state._pageUpload(fs);
    else if (state._pasteHome) state._pasteHome(fs);
  });

  document.addEventListener('keydown', function (e) {
    var root = document.getElementById('modalRoot');
    if (!root || !root.firstChild) return;
    if (e.key === 'Escape') root.innerHTML = '';
    var cards = root.querySelectorAll('button');
    if (e.key === 'ArrowRight') {
      for (var i = 0; i < cards.length; i++) if (cards[i].textContent === '→') { cards[i].click(); break; }
    }
    if (e.key === 'ArrowLeft') {
      for (var i = 0; i < cards.length; i++) if (cards[i].textContent === '←') { cards[i].click(); break; }
    }
  });

  document.addEventListener('dragover', function (e) {
    if (state.route !== 'home') e.preventDefault();
  });
  document.addEventListener('drop', function (e) {
    if (state.route === 'home' || state.route === 'image') return;
    e.preventDefault();
    var fs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
    if (fs.length && state._pageUpload) state._pageUpload(fs);
  });

  // ---------- Albums / Tags / Upload / Image detail ----------

  function requireMember(onReady) {
    pf.session().then(function (u) {
      state.user = u; state.sessionReady = true;
      updateChrome();
      if (!u) {
        var app = document.getElementById('app');
        app.innerHTML = '';
        app.appendChild(h('div', { class: 'pixel-card', style: 'max-width:520px;margin:60px auto;text-align:center;padding:40px' }, [
          h('div', { class: 'cartridge', text: t('badgePrivate') }),
          h('h1', { style: 'font-size:30px;font-weight:900;margin:6px 0 12px', text: t('needLoginTitle') }),
          h('p', { class: 'pixel-sub', style: 'margin:0 auto 22px', text: t('needLoginSub') }),
          h('a', { href: '/login', class: 'btn-pixel', text: t('goLogin') }),
        ]));
        return;
      }
      onReady();
    });
  }

  function cartridgeImageCard(img, list, onRemove) {
    var badge = h('button', {
      class: 'sel-badge' + (state.selected[img.key] ? ' on' : ''), type: 'button',
      text: state.selected[img.key] ? '✓' : '',
      onclick: function (e) {
        e.stopPropagation();
        if (state.selected[img.key]) delete state.selected[img.key];
        else state.selected[img.key] = img;
        state.selectedCount = Object.keys(state.selected).length;
        badge.classList.toggle('on', !!state.selected[img.key]);
        badge.textContent = state.selected[img.key] ? '✓' : '';
      },
    });
    var card = h('div', { class: 'cartridge-card' }, [
      badge,
      h('div', { class: 'cartridge-thumb' }, [pixelImage(img)]),
      h('div', { class: 'cartridge-name', text: img.origin_name }),
      h('div', { class: 'cartridge-meta', text: img.width + '×' + img.height }),
      h('button', {
        class: 'btn-pixel hover-copy', type: 'button', text: t('copy'),
        onclick: function (e) { e.stopPropagation(); pf.copy(img, state.format).then(function () { toast(t('copied')); }); },
      }),
    ]);
    card.addEventListener('click', function () {
      state.images = list;
      openModal(img);
    });
    return card;
  }

  function renderAlbumsPixel() {
    requireMember(function () {
      var app = document.getElementById('app');
      var root = h('div');
      app.innerHTML = '';
      app.appendChild(root);
      var currentAlbum = null;

      function drawList() {
        currentAlbum = null;
        root.innerHTML = '';
        var listBox = h('div', { class: 'pixel-grid', style: 'margin-top:24px' }, [h('div', { class: 'pixel-loading', text: '…' })]);
        var formCard = null;

        var addBtn = h('button', {
          class: 'btn-pixel mint', type: 'button', text: t('newAlbum'),
          onclick: function () { toggleForm(null); },
        });

        function toggleForm(editing) {
          if (formCard && formCard.parentNode) { formCard.parentNode.removeChild(formCard); formCard = null; if (!editing) return; }
          else if (!editing && formCard) { formCard.parentNode.removeChild(formCard); formCard = null; return; }
          var nameIn = h('input', { value: editing ? editing.name : '', placeholder: t('albumNamePh'), style: 'width:100%;height:44px;border:2.5px solid var(--line);border-radius:14px;padding:0 14px;background:var(--paper);color:var(--ink);margin-bottom:10px' });
          var introIn = h('input', { value: editing ? (editing.intro || '') : '', placeholder: t('albumIntroPh'), style: 'width:100%;height:44px;border:2.5px solid var(--line);border-radius:14px;padding:0 14px;background:var(--paper);color:var(--ink);margin-bottom:14px' });
          formCard = h('div', { class: 'pixel-card', style: 'margin-top:18px' }, [
            nameIn, introIn,
            h('div', { style: 'display:flex;gap:10px' }, [
              h('button', {
                class: 'btn-pixel', type: 'button', text: t('saveBtn'),
                onclick: function () {
                  if (!nameIn.value.trim()) return;
                  var body = { name: nameIn.value.trim(), intro: introIn.value.trim() };
                  var req = editing
                    ? pf.api('/albums/' + editing.id, { method: 'PUT', body: body })
                    : pf.api('/albums', { method: 'POST', body: body });
                  req.then(function () { drawList(); }).catch(function (e) { toast(e.message); });
                },
              }),
              h('button', { class: 'btn-pixel secondary', type: 'button', text: t('cancelBtn'), onclick: function () { formCard.parentNode.removeChild(formCard); formCard = null; } }),
            ]),
          ]);
          addBtn.parentNode.insertAdjacentElement('afterend', formCard);
        }

        root.appendChild(h('div', { class: 'gallery-bar' }, [
          h('div', null, [
            h('span', { class: 'cartridge', text: t('badgeAlbums') }),
            h('h1', { class: 'pixel-title', style: 'font-size:38px;margin-bottom:6px', text: t('albumsTitle') }),
            h('p', { class: 'pixel-sub', style: 'margin:0', text: t('albumsSub') }),
          ]),
          addBtn,
        ]));
        root.appendChild(listBox);

        pf.api('/albums', { params: { page: 1, page_size: 100 } }).then(function (d) {
          var albums = (d && d.items) || [];
          state.albums = albums;
          listBox.innerHTML = '';
          if (!albums.length) {
            listBox.appendChild(h('div', { class: 'pixel-card', style: 'grid-column:1/-1;text-align:center;padding:50px', text: t('empty') }));
            return;
          }
          albums.forEach(function (a) {
            var cover = h('div', { class: 'cartridge-thumb' }, [
              a.cover_md5 ? h('img', { src: '/t/' + a.cover_md5 + '.png', loading: 'lazy' }) : h('div', { style: 'font-size:42px;text-align:center;padding-top:60px;color:#1f1b38', text: '✦' }),
            ]);
            var card = h('div', { class: 'cartridge-card', style: 'cursor:default' }, [
              cover,
              h('div', { class: 'cartridge-name', text: a.name }),
              h('div', { class: 'cartridge-meta', text: tr('imageCount', a.image_num || 0) }),
              h('div', { style: 'display:flex;gap:8px;margin:10px 4px 4px;flex-wrap:wrap' }, [
                h('button', { class: 'btn-pixel', style: 'padding:5px 12px;font-size:12px', type: 'button', text: pf.locale().toLowerCase().indexOf('zh') === 0 ? '打开' : 'Open', onclick: function () { openAlbum(a); } }),
                h('button', { class: 'btn-pixel secondary', style: 'padding:5px 12px;font-size:12px', type: 'button', text: t('editBtn'), onclick: function () { toggleForm(a); } }),
                h('button', {
                  class: 'btn-pixel danger', style: 'padding:5px 12px;font-size:12px', type: 'button', text: t('del'),
                  onclick: function () {
                    if (!window.confirm(t('confirmDelAlbum'))) return;
                    pf.api('/albums/' + a.id, { method: 'DELETE' }).then(function () { drawList(); }).catch(function (e) { toast(e.message); });
                  },
                }),
              ]),
            ]);
            card.querySelector('.cartridge-thumb').style.cursor = 'pointer';
            card.querySelector('.cartridge-thumb').addEventListener('click', function () { openAlbum(a); });
            listBox.appendChild(card);
          });
        });
      }

      function openAlbum(a) {
        currentAlbum = a;
        state._pageUpload = function (fs) { uploadInto(fs, a.id); };
        root.innerHTML = '';
        var grid = h('div', { class: 'pixel-grid', style: 'margin-top:24px' });
        var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
        fileInput.addEventListener('change', function () {
          var fs = Array.prototype.slice.call(fileInput.files || []);
          if (fs.length) uploadInto(fs, a.id);
          fileInput.value = '';
        });
        root.appendChild(h('div', { class: 'gallery-bar' }, [
          h('div', null, [
            h('button', { class: 'btn-pixel secondary', style: 'margin-bottom:12px', type: 'button', text: t('backAlbums'), onclick: function () { state._pageUpload = null; drawList(); } }),
            h('h1', { class: 'pixel-title', style: 'font-size:36px;margin-bottom:4px', text: a.name }),
            h('p', { class: 'pixel-sub', style: 'margin:0', text: (a.intro || '') + ' ' + tr('imageCount', a.image_num || 0) }),
          ]),
          h('div', { style: 'display:flex;gap:10px' }, [
            h('button', { class: 'btn-pixel pink', type: 'button', text: '+ ' + t('uploadToAlbum'), onclick: function () { fileInput.click(); } }),
            fileInput,
          ]),
        ]));
        root.appendChild(grid);

        function loadImgs() {
          pf.api('/images', { params: { page: 1, page_size: 60, album_id: a.id } }).then(function (d) {
            var items = (d && d.items) || [];
            grid.innerHTML = '';
            if (!items.length) grid.appendChild(h('div', { class: 'pixel-card', style: 'grid-column:1/-1;text-align:center;padding:40px', text: t('empty') }));
            items.forEach(function (im) { grid.appendChild(cartridgeImageCard(im, items)); });
          });
        }

        function uploadInto(fs, albumId) {
          runUpload(fs, { albumId: albumId }, {
            onProgress: function () {},
            onDone: function () { loadImgs(); },
            onError: function (f, msg) { toast(msg); },
          });
          toast(t('uploadingToast'));
        }
        state._pixelAlbumUpload = uploadInto;
        loadImgs();
      }

      state._pixelAlbumUpload = null;
      drawList();
    });
  }

  function renderTagsPixel() {
    requireMember(function () {
      var app = document.getElementById('app');
      app.innerHTML = '';
      var chipsHost = h('div', { class: 'album-chips', style: 'margin-top:22px' });
      var gridHost = h('div', { class: 'pixel-grid', style: 'margin-top:20px' });
      var tagInput = h('input', { placeholder: t('newTagPh'), style: 'height:42px;border:2.5px solid var(--line);border-radius:999px;padding:0 16px;background:var(--card);color:var(--ink)' });

      app.appendChild(h('span', { class: 'cartridge alt', text: t('tagBookBadge') }));
      app.appendChild(h('h1', { class: 'pixel-title', style: 'font-size:38px;margin-bottom:4px', text: t('tagsTitle') }));
      app.appendChild(h('p', { class: 'pixel-sub', text: t('tagHint') }));
      app.appendChild(h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px' }, [
        tagInput,
        h('button', { class: 'btn-pixel mint', type: 'button', text: t('addTag'), onclick: submitTag }),
      ]));
      app.appendChild(chipsHost);
      app.appendChild(gridHost);

      function submitTag() {
        if (!tagInput.value.trim()) return;
        pf.api('/tags', { method: 'POST', body: { name: tagInput.value.trim(), type: 'user' } }).then(function () {
          tagInput.value = '';
          loadTags();
        }).catch(function (e) { toast(e.message); });
      }
      tagInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submitTag(); }
      });

      function showImages(params, titleLabel) {
        pf.api('/images', { params: Object.assign({ page: 1, page_size: 60 }, params) }).then(function (d) {
          var items = (d && d.items) || [];
          gridHost.innerHTML = '';
          if (!items.length) gridHost.appendChild(h('div', { class: 'pixel-card', style: 'grid-column:1/-1;text-align:center;padding:40px', text: t('empty') }));
          items.forEach(function (im) { gridHost.appendChild(cartridgeImageCard(im, items)); });
        });
      }

      function loadTags() {
        pf.api('/tags').then(function (tags) {
          var list = Array.isArray(tags) ? tags : [];
          chipsHost.innerHTML = '';
          chipsHost.appendChild(h('button', { class: 'btn-pixel secondary', style: 'padding:7px 14px;font-size:12px', type: 'button', text: t('allAlbums'), onclick: function () { showImages({}, ''); } }));
          list.forEach(function (tag, i) {
            chipsHost.appendChild(h('button', {
              class: 'btn-pixel chip-color-' + (i % 5), style: 'padding:7px 14px;font-size:12px', type: 'button', text: '# ' + tag.name,
              onclick: function () { showImages({ tag_ids: String(tag.id) }, tag.name); },
            }));
          });
          if (!list.length) chipsHost.appendChild(h('span', { class: 'pixel-muted', style: 'font-size:13px;color:var(--muted)', text: t('tagEmpty') }));
        });
      }
      loadTags();
      showImages({}, '');
      state._pageUpload = function (fs) {
        runUpload(fs, {}, { onProgress: function () {}, onDone: function () { showImages({}, ''); }, onError: function (f, m) { toast(m); } });
      };
    });
  }

  function renderUploadPixel() {
    var app = document.getElementById('app');
    app.innerHTML = '';
    var albumSelect = h('select', { style: 'height:42px;border:2.5px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);padding:0 12px;font-weight:800' }, [h('option', { value: '', text: t('noAlbumOpt') })]);
    var permSelect = h('select', { style: 'height:42px;border:2.5px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);padding:0 12px;font-weight:800' }, [
      h('option', { value: '1', text: t('permPublic') }), h('option', { value: '0', text: t('permPrivate') }),
    ]);
    pf.api('/albums', { params: { page: 1, page_size: 100 } }).then(function (d) {
      ((d && d.items) || []).forEach(function (a) { albumSelect.appendChild(h('option', { value: String(a.id), text: a.name })); });
    }).catch(function () {});

    var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    var dz = h('div', { class: 'drop-card', style: 'margin-top:20px' }, [
      h('div', { class: 'drop-icon', text: '↥' }),
      h('div', { style: 'font-size:22px;font-weight:900', text: t('dropTitle') }),
      h('div', { class: 'pixel-sub', style: 'margin:6px 0 16px;font-size:14px', text: t('dropSub') }),
      h('button', { class: 'btn-pixel', type: 'button', text: t('browse') }),
    ]);
    dz.addEventListener('click', function () { fileInput.click(); });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation();
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []);
      if (fs.length) uploadFiles(fs);
    });
    fileInput.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(fileInput.files || []);
      if (fs.length) uploadFiles(fs);
      fileInput.value = '';
    });

    var resHost = h('div', { style: 'margin-top:32px' });
    app.appendChild(h('span', { class: 'cartridge', text: t('badgeUpload') }));
    app.appendChild(h('h1', { class: 'pixel-title', style: 'font-size:38px', text: t('uploadPageTitle') }));
    app.appendChild(h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, [
      albumSelect, permSelect,
      h('a', { href: '/gallery', class: 'btn-pixel secondary', text: t('backGallery') }),
    ]));
    app.appendChild(dz);
    app.appendChild(fileInput);
    app.appendChild(resHost);

    var rows = [];
    function uploadFiles(fs) {
      var entries = fs.map(function (f) { return { file: f, url: URL.createObjectURL(f), progress: 0, status: 'uploading', result: null, error: '' }; });
      rows = entries.concat(rows);
      drawRes();
      var map = new Map();
      fs.forEach(function (f, i) { map.set(i + 1, entries[i]); });
      pf.upload(fs, {
        concurrency: 3, retries: 1,
        albumId: albumSelect.value ? Number(albumSelect.value) : undefined,
        permission: Number(permSelect.value),
        onProgress: function (it, p) { map.get(it.id).progress = p; drawRes(); },
        onFileDone: function (res, it) { var r = map.get(it.id); r.progress = 100; r.status = 'done'; r.result = res; confetti(); drawRes(); },
        onFileError: function (err, it) { var r = map.get(it.id); r.status = 'error'; r.error = err.message; drawRes(); },
      });
    }

    function drawRes() {
      resHost.innerHTML = '';
      if (!rows.length) return;
      resHost.appendChild(h('h2', { style: 'font-size:22px;font-weight:900;margin-bottom:16px', text: t('resultsLabel') + ' (' + rows.length + ')' }));
      var grid = h('div', { class: 'results-grid' });
      rows.forEach(function (r) {
        var kids = [
          h('div', { class: 'preview-box' }, [h('img', { src: r.result ? pf.imageSrc(r.result) : r.url, style: 'filter:blur(' + (r.status === 'done' ? 0 : 4) + 'px)' })]),
          h('div', { style: 'margin-top:10px;font-size:13px;font-weight:900', text: r.file.name }),
        ];
        if (r.status === 'done') {
          kids.push(h('div', { class: 'link-strip' }, [
            h('input', { value: pf.link(r.result, 'url'), readonly: 'readonly' }),
            h('button', { class: 'btn-pixel', type: 'button', text: t('copy'), onclick: function (e) { pf.copy(r.result, 'url').then(function () { toast(t('copied')); }); } }),
          ]));
        } else if (r.status === 'error') {
          kids.push(h('div', { style: 'color:var(--coral);margin-top:8px;font-size:12px', text: r.error }));
        } else {
          kids.push(h('div', { class: 'progress-track', style: 'margin-top:12px' }, [h('div', { class: 'progress-fill', style: 'width:' + r.progress + '%' })]));
        }
        grid.appendChild(h('div', { class: 'pixel-card' }, kids));
      });
      resHost.appendChild(grid);
    }

    state._pageUpload = uploadFiles;
  }

  function renderImagePixel() {
    var app = document.getElementById('app');
    app.innerHTML = '';
    var key = decodeURIComponent(location.pathname.replace(/^\/images\//, '').replace(/\/$/, ''));
    pf.api('/public/images/' + encodeURIComponent(key)).then(function (img) {
      var fmt = 'url';
      var linkInp = h('input', { readonly: 'readonly', value: pf.link(img, fmt) });
      var fmts = h('div', { class: 'fmt-pills', style: 'margin:16px 0' }, ['url', 'markdown', 'html', 'bbcode'].map(function (f) {
        return h('button', { class: 'fmt-chip' + (f === fmt ? ' active' : ''), type: 'button', text: f.toUpperCase(), onclick: function () { fmt = f; linkInp.value = pf.link(img, fmt); fmts.querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b.textContent === f.toUpperCase()); }); } });
      }));
      var card = h('div', { class: 'pixel-card', style: 'max-width:860px;margin:24px auto;padding:28px' }, [
        h('div', { class: 'preview-box' }, [h('img', { src: pf.imageSrc(img), style: 'max-height:62vh' })]),
        h('h1', { style: 'font-size:24px;font-weight:900;margin:18px 0 6px', text: img.origin_name }),
        h('div', { style: 'color:var(--muted);font-size:13px', text: img.width + '×' + img.height + ' · ' + fmtBytes(img.size_bytes) }),
        fmts,
        h('div', { class: 'link-strip' }, [
          linkInp,
          h('button', { class: 'btn-pixel', type: 'button', text: t('copy'), onclick: function () { pf.copy(img, fmt).then(function () { toast(t('copied')); }); } }),
        ]),
        h('div', { style: 'margin-top:18px' }, [h('a', { class: 'btn-pixel secondary', href: '/gallery', text: t('backGallery') })]),
      ]);
      app.appendChild(card);
    }).catch(function () {
      app.innerHTML = '';
      app.appendChild(h('div', { class: 'pixel-card', style: 'max-width:480px;margin:80px auto;padding:40px;text-align:center' }, [
        h('p', { text: t('detailNotFound') }),
        h('a', { class: 'btn-pixel', href: '/gallery', text: t('backGallery') }),
      ]));
    });
  }

  function dispatchRoute() {
    state._pageUpload = null;
    if (state.route === 'gallery') { state._pageUpload = galleryUpload; loadGallery(); }
    else if (state.route === 'albums') renderAlbumsPixel();
    else if (state.route === 'tags') renderTagsPixel();
    else if (state.route === 'upload') renderUploadPixel();
    else if (state.route === 'image') renderImagePixel();
    else renderHome();
  }

  pf.session().then(function (u) { state.user = u; state.sessionReady = true; updateChrome(); });
  updateChrome();
  dispatchRoute();
  function renderSiteFooter() {
    if (pf && typeof pf.renderFooter === 'function') pf.renderFooter(document.getElementById('siteFooter'));
  }

  renderSiteFooter();
  pf.onLocaleChange(renderSiteFooter);
})();
