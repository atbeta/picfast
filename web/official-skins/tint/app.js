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
    },
    'en-US': {
      navHome: 'Stained Home',
      navGallery: 'Glass Wall',
      navAlbums: 'Albums',
      navSettings: 'Settings',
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
    },
  };

  var t = pf.messages(dict);
  var state = { items: [], format: 'url', resultEl: null };

  function applyHeader() {
    var name = (pf.boot && pf.boot.app_name) || 'PicFast';
    document.getElementById('brand').textContent = name;
    document.title = name;
    document.getElementById('langBtn').textContent = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'EN' : '中';
    var nodes = document.querySelectorAll('[data-i18n]');
    Array.prototype.forEach.call(nodes, function (n) {
      n.textContent = t(n.getAttribute('data-i18n'));
    });
  }

  document.getElementById('langBtn').addEventListener('click', function () {
    var next = pf.locale().toLowerCase().indexOf('zh') === 0 ? 'en-US' : 'zh-CN';
    pf.setLocale(next);
  });

  pf.onLocaleChange(function () {
    applyHeader();
    if (currentRoute() === 'gallery') renderGallery();
    else renderHome();
  });

  applyHeader();

  function currentRoute() {
    if (pf.boot && pf.boot.route === 'gallery') return 'gallery';
    return window.location.pathname.indexOf('/gallery') === 0 ? 'gallery' : 'home';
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

  function uploadBatch(files, onItemUpdate) {
    var limit = (pf.boot && pf.boot.guest_capacity_bytes) || 0;
    if (limit > 0) {
      for (var i = 0; i < files.length; i++) {
        if (files[i].size > limit) {
          onItemUpdate(files[i], { status: 'error', error: t('sizeLimit') });
          return;
        }
      }
    }
    if (files[0]) extractPalette(files[0], function () {});

    pf.upload(files, {
      concurrency: 3,
      retries: 1,
      onProgress: function (item, pct) {
        onItemUpdate(item.file, { status: 'uploading', progress: pct });
      },
      onFileDone: function (result, item) {
        onItemUpdate(item.file, { status: 'done', progress: 100, result: result });
      },
      onFileError: function (err, item) {
        onItemUpdate(item.file, { status: 'error', error: err.message || t('failed') });
      },
    });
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
      document.getElementById('settingsLink').hidden = !u;
      document.getElementById('loginLink').hidden = !!u;
    });

    if (pf.boot && pf.boot.allow_guest_upload === false) {
      window.location.replace('/login');
      return;
    }

    var app = document.getElementById('app');
    app.innerHTML = '';
    var listBox = h('div');
    var leftChildren = [
      h('h1', { class: 'display', text: t('heroTitle') }),
      h('p', { class: 'lead', text: t('heroLead') }),
      h('div', { class: 'fmt-row', style: 'margin-top:24px' }, [
        h('a', { class: 'btn', href: '/gallery', text: t('galleryTitle') }),
      ]),
    ];
    if (pf.boot && pf.boot.guest_capacity_bytes) {
      leftChildren.push(h('p', { class: 'lead', style: 'font-size:12px;margin-top:20px' }, [
        fmtBytes(pf.boot.guest_capacity_bytes),
      ]));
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
          var previewImg = h('img', { class: 'preview-img', src: (only.result && only.result.links && only.result.links.url) || only.url });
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

  function renderGallery() {
    var app = document.getElementById('app');
    pf.session().then(function (u) {
      document.getElementById('settingsLink').hidden = !u;
      document.getElementById('loginLink').hidden = !!u;
      app.innerHTML = '';
      if (!u) {
        app.appendChild(h('div', { class: 'pane', style: 'max-width:480px;margin:80px auto;text-align:center' }, [
          h('h2', { text: t('notLoggedIn') }),
          h('div', { style: 'margin-top:20px' }, [h('a', { class: 'btn', href: '/login', text: t('goLogin') })]),
        ]));
        return;
      }

      var wall = h('div', { class: 'masonry' }, [h('div', { class: 'loading', text: t('loading') })]);
      var statusText = h('p', { class: 'lead', text: t('dropAnywhere') });
      var input = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple', style: 'display:none' });
      var head = h('div', { class: 'pane' }, [
        h('div', { class: 'gallery-head' }, [
          h('div', null, [
            h('h1', { class: 'display', style: 'font-size:38px', text: t('galleryTitle') }),
            statusText,
          ]),
          h('div', { style: 'display:flex;gap:10px' }, [
            (function () {
              var b = h('button', { class: 'btn', type: 'button', text: t('uploadMore') });
              b.addEventListener('click', function () { input.click(); });
              return b;
            })(),
            h('a', { class: 'btn secondary', href: '/', text: t('backHome') }),
          ]),
        ]),
        input,
      ]);
      app.appendChild(head);
      app.appendChild(wall);

      function loadImages() {
        pf.api('/images', { params: { page: 1, page_size: 40 } }).then(function (data) {
          wall.innerHTML = '';
          var items = (data && data.items) || [];
          if (!items.length) {
            wall.appendChild(h('div', { class: 'loading', text: t('empty') }));
            return;
          }
          items.forEach(function (img, idx) {
            var borderColors = ['#e0455a', '#f2a93b', '#2bb8a8', '#5b62e6'];
            var card = h('div', { class: 'wall-card', style: 'border-top:8px solid ' + borderColors[idx % 4] }, [
              h('img', { src: (img.links && img.links.thumbnail_url) || img.thumbnail_url || img.url, loading: 'lazy' }),
              h('div', { class: 'meta', text: img.origin_name }),
            ]);
            card.addEventListener('click', function () { openLightbox(img); });
            wall.appendChild(card);
          });
        }).catch(function () {
          wall.innerHTML = '';
          wall.appendChild(h('div', { class: 'error-banner', text: 'Failed to load images' }));
        });
      }

      function openLightbox(img) {
        var closeModal;
        var box = h('div', { class: 'modal-box', onclick: function (e) { e.stopPropagation(); } }, [
          h('img', { src: img.links && img.links.url ? img.links.url : img.url }),
          h('p', { class: 'lead', text: img.origin_name + ' · ' + img.width + '×' + img.height }),
          h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-top:14px' }, [
            (function () {
              var b = h('button', { class: 'btn', type: 'button', text: t('copy') });
              b.addEventListener('click', function () { pf.copy(img, 'url'); });
              return b;
            })(),
            (function () {
              var b = h('button', { class: 'btn secondary', type: 'button', text: t('copyMarkdown') });
              b.addEventListener('click', function () { pf.copy(img, 'markdown'); });
              return b;
            })(),
            (function () {
              var b = h('button', { class: 'btn secondary', type: 'button', text: t('delete'), style: 'color:#ff9aa8' });
              b.addEventListener('click', function () {
                if (!window.confirm(t('confirmDelete'))) return;
                pf.api('/images/' + encodeURIComponent(img.key), { method: 'DELETE' }).then(function () {
                  document.body.removeChild(overlay);
                  loadImages();
                });
              });
              return b;
            })(),
            (function () {
              var b = h('button', { class: 'btn secondary', type: 'button', text: t('close') });
              b.addEventListener('click', function () { document.body.removeChild(overlay); });
              return b;
            })(),
          ]),
        ]);
        var overlay = h('div', { class: 'modal-backdrop', onclick: closeModal = function () { document.body.removeChild(overlay); } }, [box]);
        document.body.appendChild(overlay);
      }

      function handleNewFiles(files) {
        if (!files.length) return;
        statusText.textContent = files.length + ' …';
        uploadBatch(files, function (file, patch) {
          if (patch.status === 'done' && patch.result) {
            loadImages();
          }
          if (patch.status === 'error') {
            statusText.textContent = patch.error || t('failed');
          }
        });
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

      loadImages();
    });
  }

  if (currentRoute() === 'gallery') renderGallery();
  else renderHome();
})();
