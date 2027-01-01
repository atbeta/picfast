(function () {
  'use strict';

  var pf = window.PicFastKit;

  function fmtImageCount(n) {
    n = Number(n) || 0;
    var zh = (pf.locale() || '').toLowerCase().indexOf('zh') === 0;
    return zh ? (n + ' 张图片') : (n + (n === 1 ? ' image' : ' images'));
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
  if (!pf) {
    document.getElementById('app').textContent = 'PicFastKit missing';
    return;
  }

  var dict = {
    'zh-CN': {
      navHome: '染色首页',
      navGallery: '玻璃展廊',
      navAlbums: '相册',
      navSettings: '设置',
      navAdmin: '管理后台',
      navLogout: '退出登录',
      navRegister: '注册',
      navLogin: '登录',
      heroTitle: '每一张照片，都是一块彩色玻璃。',
      heroLead: '把照片拖进来，背景与玻璃色块会跟着它的颜色呼吸。上传完成后一键复制链接。',
      drop: '拖拽、粘贴或点击放入照片',
      browse: '选择图片',
      urlCopied: '已复制到剪贴板',
      copy: '复制',
      copyAll: '复制全部链接',
      again: '再染一批',
      sizeLimit: '文件超过大小限制',
      failed: '上传失败',
      galleryTitle: '玻璃展廊',
      dropAnywhere: '拖拽或粘贴图片到页面任意位置即可染色上传',
      uploadMore: '选择图片上传',
      backHome: '去染色首页',
      empty: '墙上还没有玻璃，先上传一张吧。',
      notLoggedIn: '登录后才能进入展廊',
      goLogin: '去登录',
      loading: '正在装填玻璃…',
      close: '关闭',
      copyMarkdown: '复制 Markdown',
      delete: '删除',
      confirmDelete: '确定删除这张图片吗？',
      navUpload: '染色上传',
      navTags: '标签',
      uploadTitle: '染色工作台',
      uploadLead: '选好策略、相册与权限后拖入照片，玻璃会染上你第一张照片的颜色。',
      strategyLabel: '存储策略',
      albumLabel: '相册',
      permLabel: '可见性',
      publicPerm: '公开',
      privatePerm: '私有',
      defaultOpt: '默认策略',
      noAlbumOpt: '不指定相册',
      openAlbumBtn: '查看图片',
      guestCapLabel: '游客上传容量上限 ',
      albumsTitle: '玻璃相册',
      albumsLead: '把同一色系的片段收进同一扇窗。',
      newAlbumPh: '相册名称',
      introPh: '一句话描述（可选）',
      createAlbum: '新建相册',
      deleteAlbum: '删除相册',
      confirmDeleteAlbum: '删除这个相册？相册内的图片会保留在图库中。',
      tagsTitle: '色彩标签',
      tagsLead: '点击色签，筛出同主题的照片。',
      newTagPh: '新标签名称',
      createTag: '新建标签',
      filterByTag: '标签筛选',
      filterByAlbum: '相册筛选',
      clearFilter: '清除筛选',
      detailNotFound: '这块玻璃不存在，或你没有查看权限。',
      viewOriginal: '查看原图',
      prevImage: '上一张',
      nextImage: '下一张',
      backGallery: '返回展廊',
      saveFailed: '保存失败',
    },
    'en-US': {
      navHome: 'Stained Home',
      navGallery: 'Glass Wall',
      navAlbums: 'Albums',
      navSettings: 'Settings',
      navAdmin: 'Admin Console',
      navLogout: 'Sign out',
      navRegister: 'Sign up',
      navLogin: 'Sign in',
      heroTitle: 'Every photograph is a piece of stained glass.',
      heroLead: 'Drop a photo in — the room and glass panes take on its colors. Copy share links in one click.',
      drop: 'Drop, paste or click to place an image',
      browse: 'Browse images',
      urlCopied: 'Copied to clipboard',
      copy: 'Copy',
      copyAll: 'Copy all links',
      again: 'Stain another batch',
      sizeLimit: 'File exceeds the size limit',
      failed: 'Upload failed',
      galleryTitle: 'Glass Wall',
      dropAnywhere: 'Drop or paste images anywhere on this page to upload',
      uploadMore: 'Pick images',
      backHome: 'Back to stained home',
      empty: 'No glass on the wall yet — upload the first one.',
      notLoggedIn: 'Sign in to enter the gallery',
      goLogin: 'Sign in',
      loading: 'Firing the glass…',
      close: 'Close',
      copyMarkdown: 'Copy Markdown',
      delete: 'Delete',
      confirmDelete: 'Delete this image permanently?',
      navUpload: 'Upload',
      navTags: 'Tags',
      uploadTitle: 'Stain a batch',
      uploadLead: 'Pick a strategy, album and visibility — glass takes on the color of your first photo.',
      strategyLabel: 'Strategy',
      albumLabel: 'Album',
      permLabel: 'Visibility',
      publicPerm: 'Public',
      privatePerm: 'Private',
      defaultOpt: 'Default strategy',
      noAlbumOpt: 'No album',
      openAlbumBtn: 'View images',
      guestCapLabel: 'Guest upload limit ',
      albumsTitle: 'Glass Albums',
      albumsLead: 'Frame related moments behind the same window.',
      newAlbumPh: 'Album name',
      introPh: 'Short description (optional)',
      createAlbum: 'New album',
      deleteAlbum: 'Delete album',
      confirmDeleteAlbum: 'Delete this album? Images inside will be kept in your gallery.',
      tagsTitle: 'Color Tags',
      tagsLead: 'Click a swatch tag to filter matching photos.',
      newTagPh: 'New tag name',
      createTag: 'Create tag',
      filterByTag: 'Tag filter',
      filterByAlbum: 'Album filter',
      clearFilter: 'Clear filter',
      detailNotFound: 'This glass piece was not found or is private.',
      viewOriginal: 'View original',
      prevImage: 'Previous',
      nextImage: 'Next',
      backGallery: 'Back to gallery',
      saveFailed: 'Save failed',
    },
  };

  var t = pf.messages(dict);
  var bootSessionHint = typeof pf.cachedSession === 'function' ? pf.cachedSession() : undefined;
  var state = { items: [], format: 'url', resultEl: null, user: bootSessionHint || null, sessionReady: bootSessionHint !== undefined };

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

  function applyHeader() {
    var brand = document.getElementById('brand');
    if (typeof pf.renderBrand === 'function') pf.renderBrand(brand);
    else brand.textContent = (pf.boot.app_name || 'PicFast');
    document.getElementById('langBtn').textContent = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'EN' : '中';
    var nodes = document.querySelectorAll('[data-i18n]');
    Array.prototype.forEach.call(nodes, function (n) {
      n.textContent = t(n.getAttribute('data-i18n'));
    });
    var cur = currentRoute();
    var links = document.querySelectorAll('.nav a[data-route]');
    Array.prototype.forEach.call(links, function (a) {
      a.classList.toggle('active', a.getAttribute('data-route') === cur);
    });
    if (typeof pf.renderHeaderLinks === 'function') pf.renderHeaderLinks(document.getElementById('nav'));
    renderAccountMenu(state.user);
  }

  function syncAuthLinks(u) {
    state.user = u || null;
    state.sessionReady = true;
    renderAccountMenu(state.user);
  }

  document.getElementById('langBtn').addEventListener('click', function () {
    var next = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'en-US' : 'zh-CN';
    pf.setLocale(next);
  });

  pf.onLocaleChange(function () {
    applyHeader();
    renderCurrentRoute();
  });

  applyHeader();

  function currentRoute() {
    var r = pf.boot && pf.boot.route;
    if (r && ['home', 'gallery', 'upload', 'albums', 'tags', 'image'].indexOf(r) >= 0) return r;
    var p = window.location.pathname;
    if (p.indexOf('/gallery') === 0) return 'gallery';
    if (p.indexOf('/upload') === 0) return 'upload';
    if (p.indexOf('/albums') === 0) return 'albums';
    if (p.indexOf('/tags') === 0) return 'tags';
    if (p.indexOf('/images/') === 0) return 'image';
    return 'home';
  }

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') el.className = attrs[k];
        else if (k === 'text') el.textContent = attrs[k];
        else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), attrs[k]);
        else el.setAttribute(k, attrs[k]);
      });
    }
    var list = children == null ? [] : (Array.isArray(children) ? children : [children]);
    list.forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }

  function extractPalette(file, done) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = 24; c.height = 24;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 24, 24);
        var d = ctx.getImageData(0, 0, 24, 24).data;
        var r = 0, g = 0, b = 0;
        for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        var n = d.length / 4;
        var color = 'rgb(' + Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')';
        document.documentElement.style.setProperty('--accent', color);
        document.getElementById('backdrop').style.backgroundImage = 'url(' + url + ')';
        done(color);
      } catch (e) {
        URL.revokeObjectURL(url);
      }
    };
    img.src = url;
  }

  function uploadBatch(files, onItemUpdate, opts) {
    opts = opts || {};
    var limit = (pf.boot && pf.boot.guest_capacity_bytes) || 0;
    if (limit > 0 && !opts.memberSized) {
      for (var i = 0; i < files.length; i++) {
        if (files[i].size > limit) {
          onItemUpdate(files[i], { status: 'error', error: t('sizeLimit') });
          return { cancel: function () {}, items: [] };
        }
      }
    }
    if (files[0]) extractPalette(files[0], function () {});

    var handle = pf.upload(files, {
      concurrency: 3,
      retries: 1,
      strategyId: opts.strategyId || undefined,
      albumId: opts.albumId || undefined,
      permission: opts.permission != null ? opts.permission : undefined,
      expiresIn: opts.expiresIn || undefined,
      onProgress: function (item, pct) {
        onItemUpdate(item.file, { status: 'uploading', progress: pct });
      },
      onFileDone: function (result, item) {
        onItemUpdate(item.file, { status: 'done', progress: 100, result: result });
      },
      onFileError: function (err, item) {
        if (err && err.cancelled) {
          onItemUpdate(item.file, { status: 'cancelled', progress: 0 });
          return;
        }
        onItemUpdate(item.file, { status: 'error', error: err.message || t('failed') });
      },
    });
    return handle;
  }

  function jewelColor(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4;
      }
      h /= 6;
    }
    s = Math.max(s, 0.62);
    l = Math.min(0.62, Math.max(0.52, l));
    return 'hsl(' + Math.round(h * 360) + ',' + Math.round(s * 100) + '%,' + Math.round(l * 100) + '%)';
  }

  var paletteCache = {};

  function paletteFromUrl(src, cb) {
    if (!src) return;
    src = pf.localURL(src);
    if (paletteCache[src]) { cb(paletteCache[src]); return; }
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = 16; c.height = 16;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 16, 16);
        var d = ctx.getImageData(0, 0, 16, 16).data;
        var r = 0, g = 0, b = 0;
        for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        var n = d.length / 4;
        var col = jewelColor(r / n, g / n, b / n);
        paletteCache[src] = col;
        cb(col);
      } catch (e) { /* tainted canvas or decode error — skip tint */ }
    };
    img.src = src;
  }

  var activePasteHandler = null;

  document.addEventListener('paste', function (e) {
    if (!activePasteHandler) return;
    var files = [];
    var list = e.clipboardData && e.clipboardData.items;
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === 'file' && list[i].type.indexOf('image/') === 0) {
        var f = list[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) { e.preventDefault(); activePasteHandler(files); }
  });

  // ---------------- Home ----------------

  function renderHome() {
    pf.session().then(function (u) {
      syncAuthLinks(u);
    });

    if (pf.boot && pf.boot.allow_guest_upload === false) {
      window.location.replace('/login');
      return;
    }

    var app = document.getElementById('app');
    app.innerHTML = '';
    var listBox = h('div');
    var guestCapLine = null;
    var leftChildren = [
      h('h1', { class: 'display', text: t('heroTitle') }),
      h('p', { class: 'lead', text: t('heroLead') }),
      h('div', { class: 'fmt-row', style: 'margin-top:24px' }, [
        h('a', { class: 'btn', href: '/gallery', text: t('galleryTitle') }),
      ]),
    ];
    if (pf.boot && pf.boot.guest_capacity_bytes) {
      guestCapLine = h('p', { class: 'lead', style: 'font-size:12px;margin-top:20px' }, [
        t('guestCapLabel') + fmtBytes(pf.boot.guest_capacity_bytes),
      ]);
      leftChildren.push(guestCapLine);
      pf.session().then(function (u) { if (u && guestCapLine) guestCapLine.style.display = 'none'; }).catch(function () {});
    }

    var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
    var dz = h('div', { class: 'dropzone' }, [
      h('div', { style: 'font-size:38px;font-weight:800', text: '◩' }),
      h('div', { text: t('drop') }),
      h('button', { class: 'btn secondary', type: 'button', text: t('browse') }),
    ]);
    dz.addEventListener('click', function () { fileInput.click(); });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('drag'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dz.classList.remove('drag');
      var files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
      if (files.length) startHome(files);
    });
    fileInput.addEventListener('change', function () {
      var files = Array.prototype.slice.call(fileInput.files || []);
      if (files.length) startHome(files);
      fileInput.value = '';
    });

    var heroLeft = h('div', { class: 'pane pane-accent' }, leftChildren);
    var heroRight = h('div', { class: 'pane' }, [dz, fileInput]);
    app.appendChild(h('div', { class: 'hero' }, [heroLeft, heroRight]));
    app.appendChild(listBox);

    activePasteHandler = function (files) { startHome(files); };

    function startHome(files) {
      var entries = files.map(function (f) {
        var preview = URL.createObjectURL(f);
        return { file: f, url: preview, status: 'uploading', progress: 0, result: null, error: null };
      });
      listBox.innerHTML = '';
      renderResults();

      uploadBatch(files, function (file, patch) {
        entries.forEach(function (en) {
          if (en.file === file) Object.keys(patch).forEach(function (k) { en[k] = patch[k]; });
        });
        renderResults();
      });

      function renderResults() {
        listBox.innerHTML = '';
        var done = entries.filter(function (e) { return e.status === 'done'; });

        if (entries.length === 1) {
          var only = entries[0];
          var previewImg = h('img', { class: 'preview-img', src: only.result ? pf.imageSrc(only.result) : only.url });
          if (only.status !== 'done') {
            previewImg.style.filter = 'blur(' + Math.max(2, (100 - only.progress) * 0.25) + 'px) saturate(1.6)';
          }
          var pane = h('div', { class: 'pane', style: 'grid-column: 1 / -1' }, [
            previewImg,
            h('p', { class: 'lead', style: 'margin:12px 0 0' }, [
              only.status === 'uploading' ? (only.progress + '%') : (only.error || t('copy')),
            ]),
          ]);
          if (only.status === 'done' && only.result) {
            var linkInput = h('input', { class: 'link-input', readonly: 'readonly', value: pf.link(only.result, state.format) });
            var fmtRow = h('div', { class: 'fmt-row' }, ['url', 'markdown', 'html', 'bbcode'].map(function (fmt) {
              var b = h('button', {
                class: 'fmt-btn' + (state.format === fmt ? ' active' : ''),
                type: 'button',
                text: fmt.toUpperCase(),
              });
              b.addEventListener('click', function () {
                state.format = fmt;
                linkInput.value = pf.link(only.result, fmt);
                renderResults();
              });
              return b;
            }));
            var actions = h('div', { style: 'display:flex;gap:12px;margin-top:12px;flex-wrap:wrap' }, [
              (function () {
                var b = h('button', { class: 'btn', type: 'button', text: t('copy') });
                b.addEventListener('click', function () { pf.copy(only.result, state.format).then(function () { b.textContent = '✓ ' + t('urlCopied'); }); });
                return b;
              })(),
              (function () {
                var b = h('button', { class: 'btn secondary', type: 'button', text: t('again') });
                b.addEventListener('click', function () { renderHome(); });
                return b;
              })(),
            ]);
            pane.appendChild(h('div', { style: 'margin-top:18px' }, [fmtRow, linkInput, actions]));
          }
          if (only.status === 'error') {
            pane.appendChild(h('button', { class: 'btn', style: 'margin-top:12px', type: 'button', text: t('again'), onclick: function () { renderHome(); } }));
          }
          listBox.appendChild(pane);
          return;
        }

        var multiBox = h('div', { class: 'pane', style: 'grid-column: 1 / -1' });
        multiBox.appendChild(h('div', { style: 'display:flex;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:10px' }, [
          h('strong', { text: done.length + ' / ' + entries.length }),
          (function () {
            var b = h('button', { class: 'btn', type: 'button', text: t('copyAll') });
            b.addEventListener('click', function () {
              pf.copyText(done.map(function (e) { return pf.link(e.result, state.format); }).join('\n')).then(function () {
                b.textContent = '✓';
              });
            });
            return b;
          })(),
        ]));
        entries.forEach(function (en) {
          var row = h('div', { class: 'result-row' }, [
            h('img', { src: en.url }),
            h('div', { style: 'flex:1;min-width:0' }, [
              h('div', { text: en.file.name, style: 'font-size:13px;overflow:hidden;text-overflow:ellipsis' }),
              h('div', { text: en.status === 'error' ? en.error : (en.status === 'done' ? '' : en.progress + '%'), style: 'color:' + (en.status === 'error' ? '#ff9aa8' : '#b7b0d6'), fontSize: '12px' }),
            ]),
          ]);
          if (en.status === 'done') {
            var cb = h('button', { class: 'btn secondary', type: 'button', text: t('copy') });
            cb.addEventListener('click', function () { pf.copy(en.result, state.format); });
            row.appendChild(cb);
          }
          multiBox.appendChild(row);
        });
        listBox.appendChild(h('div', { style: 'margin-top:28px' }, [multiBox]));
      }
    }
  }

  // ---------------- Gallery ----------------

  function thumbOf(img) {
    return pf.thumbSrc(img);
  }

  function urlOf(img) {
    return pf.imageSrc(img);
  }

  function loginPrompt(app) {
    app.appendChild(h('div', { class: 'pane member-login-cta pane-accent' }, [
      h('h2', { class: 'display', style: 'font-size:28px', text: t('notLoggedIn') }),
      h('a', { class: 'btn', href: '/login', text: t('goLogin') }),
    ]));
  }

  function requireTintMember(renderFn) {
    pf.session().then(function (u) {
      syncAuthLinks(u);
      if (!u) {
        var app = document.getElementById('app');
        app.innerHTML = '';
        loginPrompt(app);
        return;
      }
      renderFn(u);
    });
  }

  function renderGallery() {
    var app = document.getElementById('app');
    requireTintMember(function (u) {
      var params = new URLSearchParams(window.location.search);
      var albumParam = params.get('album_id') || '';
      var tagParam = params.get('tag_ids') || '';
      var filterBox = h('div');

      var wall = h('div', { class: 'masonry' }, [h('div', { class: 'loading', text: t('loading') })]);
      var statusText = h('p', { class: 'lead', text: t('dropAnywhere') });
      var input = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
      var head = h('div', { class: 'pane pane-accent' }, [
        h('div', { class: 'gallery-head' }, [
          h('div', null, [
            h('h1', { class: 'display', style: 'font-size:38px', text: t('galleryTitle') }),
            statusText,
          ]),
          h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, [
            h('button', { class: 'btn', type: 'button', text: t('uploadMore'), onclick: function () { input.click(); } }),
            h('a', { class: 'btn secondary', href: '/upload', text: t('navUpload') }),
          ]),
        ]),
        input,
      ]);
      app.innerHTML = '';
      app.appendChild(head);
      app.appendChild(filterBox);
      app.appendChild(wall);

      function renderFilterBar() {
        filterBox.innerHTML = '';
        if (!albumParam && !tagParam) return;
        var label = albumParam ? (t('filterByAlbum') + ': #' + albumParam) : (t('filterByTag') + ': #' + tagParam);
        if (tagParam) {
          pf.tags.list().then(function (tags) {
            var found = tags.find(function (tg) { return String(tg.id) === String(tagParam.split(',')[0]); });
            var span = filterBox.querySelector('[data-filter-label]');
            if (found && span) span.textContent = t('filterByTag') + ': #' + found.name;
          }).catch(function () {});
        } else if (albumParam) {
          pf.albums.list({ page: 1, page_size: 100 }).then(function (res) {
            var found = (res.items || []).find(function (a) { return String(a.id) === String(albumParam); });
            var span = filterBox.querySelector('[data-filter-label]');
            if (found && span) span.textContent = t('filterByAlbum') + ': ' + found.name;
          }).catch(function () {});
        }
        var labelEl = h('span', { text: label });
        labelEl.setAttribute('data-filter-label', '1');
        filterBox.appendChild(h('div', { class: 'filter-bar' }, [
          labelEl,
          h('a', { class: 'btn secondary', href: '/gallery', text: t('clearFilter') }),
        ]));
      }

      var currentItems = [];
      var reload = galleryPager(wall, 60, function (data) {
        wall.innerHTML = '';
        var items = (data && data.items) || [];
        currentItems = items;
        if (items.length) paletteFromUrl(thumbOf(items[0]), function (col) {
          document.documentElement.style.setProperty('--accent', col);
        });
        if (!items.length) {
          wall.appendChild(h('div', { class: 'loading', text: t('empty') }));
          return;
        }
        items.forEach(function (img) {
          var thumb = thumbOf(img);
          var thumbImg = h('img', { src: thumb, loading: 'lazy', alt: img.origin_name });
          if (img.width > 0 && img.height > 0) {
            thumbImg.setAttribute('width', img.width);
            thumbImg.setAttribute('height', img.height);
          }
          var card = h('div', { class: 'wall-card' }, [
            thumbImg,
            h('div', { class: 'meta', text: img.origin_name }),
          ]);
          paletteFromUrl(thumb, function (col) {
            card.style.borderTop = '6px solid ' + col;
          });
          card.addEventListener('click', function () { openLightbox(img); });
          wall.appendChild(card);
        });
      });
      function loadImages() {
        reload({ album_id: albumParam ? Number(albumParam) : undefined, tag_ids: tagParam || undefined });
      }

      function openLightbox(img) {
        function closeModal() {
          document.removeEventListener('keydown', onKey);
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          if (prevBtn.parentNode) prevBtn.parentNode.removeChild(prevBtn);
          if (nextBtn.parentNode) nextBtn.parentNode.removeChild(nextBtn);
        }
        function onKey(e) {
          if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
          if (e.key === 'ArrowLeft') { step(-1); }
          if (e.key === 'ArrowRight') { step(1); }
        }
        var idx = currentItems.findIndex(function (it) { return it.key === img.key; });
        var imgEl = h('img', { src: urlOf(img), alt: img.origin_name });
        var infoP = h('p', { class: 'lead', text: img.origin_name });
        function step(d) {
          if (currentItems.length < 2 || idx < 0) return;
          idx = (idx + d + currentItems.length) % currentItems.length;
          var nextImg = currentItems[idx];
          imgEl.src = urlOf(nextImg);
          infoP.textContent = nextImg.origin_name + ' · ' + nextImg.width + '×' + nextImg.height;
          paletteFromUrl(thumbOf(nextImg), function (col) { document.documentElement.style.setProperty('--accent', col); });
        }
        var prevBtn = h('button', { class: 'lb-nav lb-prev', type: 'button', text: '‹', 'aria-label': t('prevImage'), onclick: function (e) { e.stopPropagation(); step(-1); } });
        var nextBtn = h('button', { class: 'lb-nav lb-next', type: 'button', text: '›', 'aria-label': t('nextImage'), onclick: function (e) { e.stopPropagation(); step(1); } });

        var box = h('div', { class: 'modal-box', onclick: function (e) { e.stopPropagation(); } }, [
          imgEl,
          infoP,
          h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-top:14px' }, [
            h('button', { class: 'btn', type: 'button', text: t('copy'), onclick: function () { pf.copy(img, 'url'); } }),
            h('button', { class: 'btn secondary', type: 'button', text: t('copyMarkdown'), onclick: function () { pf.copy(img, 'markdown'); } }),
            h('a', { class: 'btn secondary', href: '/images/' + encodeURIComponent(img.key), text: t('detailsLabel') || t('viewOriginal') }),
            h('button', {
              class: 'btn secondary', type: 'button', text: t('delete'), style: 'color:#ff9aa8',
              onclick: function () {
                if (!window.confirm(t('confirmDelete'))) return;
                pf.images.remove(img.key).then(function () {
                  closeModal();
                  if (!pf.gallery) loadImages();
                });
              }
            }),
            h('button', { class: 'btn secondary', type: 'button', text: t('close'), onclick: closeModal }),
          ]),
        ]);
        var overlay = h('div', { class: 'modal-backdrop', onclick: closeModal }, [box]);
        document.body.appendChild(overlay);
        document.body.appendChild(prevBtn);
        document.body.appendChild(nextBtn);
        document.addEventListener('keydown', onKey);
      }

      function handleNewFiles(files) {
        if (!files.length) return;
        statusText.textContent = files.length + ' …';
        uploadBatch(files, function (file, patch) {
          if (!pf.gallery && patch.status === 'done' && patch.result) loadImages();
          if (patch.status === 'error') statusText.textContent = patch.error || t('failed');
        }, { forceMember: true });
      }

      input.addEventListener('change', function () {
        handleNewFiles(Array.prototype.slice.call(input.files || []));
        input.value = '';
      });
      document.addEventListener('drop', function (e) {
        if (!document.body.contains(wall)) return;
        e.preventDefault();
        var files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
        handleNewFiles(files);
      });
      activePasteHandler = function (files) {
        if (document.body.contains(wall)) handleNewFiles(files);
      };

      renderFilterBar();
      loadImages();
    });
  }

  function renderUpload() {
    activePasteHandler = null;
    var app = document.getElementById('app');
    app.innerHTML = '';
    requireTintMember(function () {
      var strategyId = null;
      var albumId = null;
      var permission = 1;
      var strategySel = h('select', { class: 'input-line', onchange: function (e) { strategyId = e.target.value ? Number(e.target.value) : null; } },
        h('option', { value: '', text: t('defaultOpt') }));
      var albumSel = h('select', { class: 'input-line', onchange: function (e) { albumId = e.target.value ? Number(e.target.value) : null; } },
        h('option', { value: '', text: t('noAlbumOpt') }));
      var permSel = h('select', { class: 'input-line', onchange: function (e) { permission = Number(e.target.value); } }, [
        h('option', { value: '1', text: t('publicPerm') }),
        h('option', { value: '0', text: t('privatePerm') }),
      ]);
      pf.strategies.list().then(function (list) {
        (list || []).forEach(function (s) {
          strategySel.appendChild(h('option', { value: String(s.id), text: s.name }));
        });
      }).catch(function () {});
      pf.albums.list({ page: 1, page_size: 100 }).then(function (res) {
        (res.items || []).forEach(function (a) {
          albumSel.appendChild(h('option', { value: String(a.id), text: a.name }));
        });
      }).catch(function () {});

      var listBox = h('div', { style: 'margin-top:20px' });
      var fileInput = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
      var dz = h('div', { class: 'dropzone' }, [
        h('div', { style: 'font-size:38px;font-weight:800', text: '◈' }),
        h('div', { text: t('drop') }),
        h('button', { class: 'btn secondary', type: 'button', text: t('browse') }),
      ]);
      dz.addEventListener('click', function () { fileInput.click(); });
      dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('drag'); });
      dz.addEventListener('dragleave', function () { dz.classList.remove('drag'); });
      dz.addEventListener('drop', function (e) {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.remove('drag');
        var files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return f.type.indexOf('image/') === 0; });
        if (files.length) start(files);
      });
      fileInput.addEventListener('change', function () {
        var files = Array.prototype.slice.call(fileInput.files || []);
        if (files.length) start(files);
        fileInput.value = '';
      });

      function start(files) {
        var entries = files.map(function (f) {
          return { file: f, url: URL.createObjectURL(f), status: 'uploading', progress: 0, result: null, error: null };
        });
        var handle = uploadBatch(files, function (file, patch) {
          entries.forEach(function (en) {
            if (en.file === file) Object.keys(patch).forEach(function (k) { en[k] = patch[k]; });
          });
          draw();
        }, { strategyId: strategyId, albumId: albumId, permission: permission, forceMember: true });

        function draw() {
          listBox.innerHTML = '';
          var pane = h('div', { class: 'pane pane-accent' });
          pane.appendChild(h('div', { style: 'display:flex;justify-content:space-between;margin-bottom:12px;align-items:center' }, [
            h('strong', { text: entries.filter(function (x) { return x.status === 'done'; }).length + ' / ' + entries.length }),
            h('button', { class: 'btn secondary', type: 'button', text: t('again'), onclick: function () { handle.cancel(); renderUpload(); } }),
          ]));
          entries.forEach(function (en) {
            if (en.status === 'cancelled') return;
            var row = h('div', { class: 'result-row' }, [
              h('img', { src: en.url }),
              h('div', { style: 'flex:1;min-width:0' }, [
                h('div', { text: en.file.name, style: 'font-size:13px;overflow:hidden;text-overflow:ellipsis' }),
                h('div', { text: en.status === 'error' ? en.error : (en.status === 'done' ? fmtBytes(en.file.size) : en.progress + '%'), style: 'color:var(--muted);font-size:12px' }),
              ]),
            ]);
            if (en.status === 'done' && en.result) {
              row.appendChild(h('button', { class: 'btn secondary', type: 'button', text: t('copy'), onclick: function () { pf.copy(en.result, state.format); } }));
            }
            pane.appendChild(row);
          });
          listBox.appendChild(pane);
        }
      }

      activePasteHandler = function (files) { start(files); };
      app.appendChild(h('div', { class: 'pane pane-accent' }, [
        h('div', { class: 'page-title-row' }, [
          h('div', null, [
            h('h1', { class: 'display', style: 'font-size:38px', text: t('uploadTitle') }),
            h('p', { class: 'lead', text: t('uploadLead') }),
          ]),
        ]),
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:20px' }, [
          h('div', null, [h('label', { class: 'lead', style: 'font-size:12px;display:block;margin-bottom:6px', text: t('strategyLabel') }), strategySel]),
          h('div', null, [h('label', { class: 'lead', style: 'font-size:12px;display:block;margin-bottom:6px', text: t('albumLabel') }), albumSel]),
          h('div', null, [h('label', { class: 'lead', style: 'font-size:12px;display:block;margin-bottom:6px', text: t('permLabel') }), permSel]),
        ]),
        dz,
        fileInput,
      ]));
      app.appendChild(listBox);
    });
  }

  function renderAlbums() {
    activePasteHandler = null;
    var app = document.getElementById('app');
    app.innerHTML = '';
    requireTintMember(function () {
      var nameIn = h('input', { class: 'input-line', placeholder: t('newAlbumPh') });
      var introIn = h('input', { class: 'input-line', placeholder: t('introPh') });
      var grid = h('div', { class: 'album-grid' });
      function load() {
        pf.albums.list({ page: 1, page_size: 100 }).then(function (res) {
          grid.innerHTML = '';
          var list = (res.items || []);
          if (!list.length) {
            grid.appendChild(h('p', { class: 'lead', text: t('empty') }));
            return;
          }
          pf.images.list({ page: 1, page_size: 100 }).then(function (imgRes) {
            var imgs = (imgRes && imgRes.items) || [];
            list.forEach(function (a) {
              var covers = imgs.filter(function (im) { return im.album_id === a.id; }).slice(0, 4);
              var mosaic = h('div', { class: 'cover-mosaic' },
                covers.length
                  ? covers.map(function (im) { return h('img', { src: thumbOf(im), loading: 'lazy', alt: '' }); })
                  : h('div', { class: 'cover-empty', text: '◩' })
              );
              mosaic.style.gridTemplateRows = covers.length === 1 ? '1fr' : '1fr 1fr';
              if (covers.length === 1) mosaic.firstChild.style.gridColumn = '1 / -1';
              var card = h('div', { class: 'pane pane-accent', style: 'padding:18px' }, [
                mosaic,
                h('a', { href: '/gallery?album_id=' + a.id, text: a.name, style: 'color:var(--ink);font-size:18px;font-weight:800;text-decoration:none' }),
                h('div', { style: 'margin:6px 0 12px;min-height:36px' }, [
                  a.intro ? h('p', { class: 'lead', style: 'font-size:12px;margin:0 0 3px', text: a.intro }) : null,
                  h('p', { class: 'lead', style: 'font-size:12px;margin:0;white-space:nowrap;opacity:0.8', text: fmtImageCount(a.image_num) }),
                ]),
                h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px' }, [
                  h('a', { class: 'btn secondary', style: 'padding:10px 8px;font-size:13px', href: '/gallery?album_id=' + a.id, text: t('openAlbumBtn') }),
                  h('button', {
                    class: 'btn secondary', type: 'button', text: t('deleteAlbum'), style: 'color:#ff9aa8;padding:10px 8px;font-size:13px',
                    onclick: function () {
                      if (!window.confirm(t('confirmDeleteAlbum'))) return;
                      pf.albums.remove(a.id).then(load).catch(function (e) { alert(e.message || t('saveFailed')); });
                    }
                  }),
                ]),
              ]);
              grid.appendChild(card);
            });
          });
        }).catch(function (e) {
          grid.innerHTML = '';
          grid.appendChild(h('div', { class: 'error-banner', text: e.message }));
        });
      }
      var form = h('form', { class: 'pane pane-accent', style: 'padding:20px;margin-bottom:8px' }, [
        h('div', { style: 'display:grid;grid-template-columns:1fr 1.4fr auto;gap:10px' }, [nameIn, introIn,
          h('button', { class: 'btn', type: 'submit', text: t('createAlbum') })]),
      ]);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!nameIn.value.trim()) return;
        pf.albums.create({ name: nameIn.value.trim(), intro: introIn.value.trim() }).then(function () {
          nameIn.value = ''; introIn.value = '';
          load();
        }).catch(function (err) { alert(err.message || t('saveFailed')); });
      });
      app.appendChild(h('div', { class: 'page-title-row' }, [
        h('div', null, [
          h('h1', { class: 'display', style: 'font-size:38px', text: t('albumsTitle') }),
          h('p', { class: 'lead', text: t('albumsLead') }),
        ]),
      ]));
      app.appendChild(form);
      app.appendChild(grid);
      load();
    });
  }

  function renderTags() {
    activePasteHandler = null;
    var app = document.getElementById('app');
    app.innerHTML = '';
    requireTintMember(function () {
      var cloud = h('div', { class: 'tag-cloud' });
      var input = h('input', { class: 'input-line', placeholder: t('newTagPh'), style: 'max-width:320px' });
      function load() {
        pf.tags.list().then(function (tags) {
          cloud.innerHTML = '';
          if (!tags.length) {
            cloud.appendChild(h('p', { class: 'lead', text: t('empty') }));
            return;
          }
          var palette = ['#ff5d73', '#f2a93b', '#2bb8a8', '#7c6cff', '#ec5fa8', '#49b3ff'];
          tags.forEach(function (tg, i) {
            var chip = h('a', { href: '/gallery?tag_ids=' + tg.id, class: 'tag-chip', text: '# ' + tg.name });
            chip.style.borderColor = palette[i % palette.length];
            cloud.appendChild(chip);
          });
        });
      }
      var form = h('form', { class: 'pane pane-accent', style: 'padding:20px;display:flex;gap:10px;flex-wrap:wrap' }, [
        input, h('button', { class: 'btn', type: 'submit', text: t('createTag') }),
      ]);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!input.value.trim()) return;
        pf.tags.create({ name: input.value.trim() }).then(function () {
          input.value = '';
          load();
        }).catch(function (err) { alert(err.message || t('saveFailed')); });
      });
      app.appendChild(h('div', { class: 'page-title-row' }, [
        h('div', null, [
          h('h1', { class: 'display', style: 'font-size:38px', text: t('tagsTitle') }),
          h('p', { class: 'lead', text: t('tagsLead') }),
        ]),
      ]));
      app.appendChild(form);
      app.appendChild(cloud);
      load();
    });
  }

  function renderImage() {
    activePasteHandler = null;
    pf.session().then(function (u) { syncAuthLinks(u); });
    var app = document.getElementById('app');
    app.innerHTML = '';
    var key = decodeURIComponent(window.location.pathname.replace(/^\/images\//, '').replace(/\/$/, ''));
    pf.images.publicGet(key).then(function (img) {
      var fmt = state.format || 'url';
      var linkIn = h('input', { class: 'link-input', readonly: 'readonly', value: pf.link(img, fmt) });
      var fmts = h('div', { class: 'fmt-row' }, ['url', 'markdown', 'html', 'bbcode'].map(function (f) {
        var b = h('button', { class: 'fmt-btn' + (f === fmt ? ' active' : ''), type: 'button', text: f.toUpperCase() });
        b.addEventListener('click', function () {
          fmt = f; state.format = f;
          linkIn.value = pf.link(img, fmt);
          Array.prototype.forEach.call(fmts.querySelectorAll('button'), function (x) { x.classList.toggle('active', x === b); });
        });
        return b;
      }));
      var url = urlOf(img);
      app.appendChild(h('div', { style: 'margin-top:8px' }, [
        h('a', { href: '/gallery', class: 'btn secondary', style: 'display:inline-flex', text: '← ' + t('backGallery') }),
      ]));
      app.appendChild(h('div', { class: 'detail-grid' }, [
        h('div', { class: 'pane pane-accent' }, [h('img', { src: url, alt: img.origin_name, style: 'width:100%;display:block;border-radius:4px' })]),
        h('div', { class: 'pane' }, [
          h('h1', { class: 'display', style: 'font-size:28px;word-break:break-all', text: img.origin_name }),
          h('p', { class: 'lead', text: img.width + ' × ' + img.height + ' · ' + fmtBytes(img.size_bytes) }),
          fmts,
          linkIn,
          h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-top:14px' }, [
            h('button', { class: 'btn', type: 'button', text: t('copy'), onclick: function () { pf.copy(img, fmt); } }),
            h('a', { class: 'btn secondary', href: url, target: '_blank', rel: 'noreferrer', text: t('viewOriginal') }),
          ]),
        ]),
      ]));
    }).catch(function () {
      app.appendChild(h('div', { class: 'pane member-login-cta pane-accent' }, [
        h('p', { class: 'lead', text: t('detailNotFound') }),
        h('a', { class: 'btn', href: '/gallery', text: t('backGallery') }),
      ]));
    });
  }

  function renderCurrentRoute() {
    switch (currentRoute()) {
      case 'gallery': return renderGallery();
      case 'upload': return renderUpload();
      case 'albums': return renderAlbums();
      case 'tags': return renderTags();
      case 'image': return renderImage();
      default: return renderHome();
    }
  }

  renderCurrentRoute();
  function renderSiteFooter() {
    if (pf && typeof pf.renderFooter === 'function') pf.renderFooter(document.getElementById('siteFooter'));
  }

  renderSiteFooter();
  pf.onLocaleChange(renderSiteFooter);
})();
