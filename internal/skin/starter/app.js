(function () {
  'use strict';

  // PicFastKit is already injected by the server in <head>; never load it twice.
  var pf = window.PicFastKit;
  var root = document.getElementById('app');

  // Apply site accent color (third-party skins do not receive custom_css).
  if (pf.boot.accent_color) {
    document.documentElement.style.setProperty('--accent', pf.boot.accent_color);
  }

  var t = pf.messages({
    'zh-CN': {
      navHome: '首页', navGallery: '图库', navUpload: '上传', navAlbums: '相册', navTags: '标签',
      dropHint: '拖拽或点击选择图片，或直接粘贴图片', pick: '选择图片',
      empty: '这里还没有内容', cancel: '取消', copy: '复制链接',
      prev: '上一页', next: '下一页', search: '搜索文件名', login: '去登录',
      delete: '删除', confirmDelete: '确认删除这张图片？', create: '新建', name: '名称',
      publicLabel: '公开', privateLabel: '私有', strategyDefault: '默认存储策略'
    },
    'en-US': {
      navHome: 'Home', navGallery: 'Gallery', navUpload: 'Upload', navAlbums: 'Albums', navTags: 'Tags',
      dropHint: 'Drop, paste, or click to choose images', pick: 'Choose images',
      empty: 'Nothing here yet', cancel: 'Cancel', copy: 'Copy link',
      prev: 'Previous', next: 'Next', search: 'Search filename', login: 'Sign in',
      delete: 'Delete', confirmDelete: 'Delete this image?', create: 'Create', name: 'Name',
      publicLabel: 'Public', privateLabel: 'Private', strategyDefault: 'Default strategy'
    }
  });

  // Safe DOM builder: text always goes through textContent, events through DOM
  // properties. Avoids innerHTML XSS and CSP-blocked inline event attributes.
  function el(tag, attrs) {
    var node = document.createElement(tag);
    var children = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k.indexOf('on') === 0 && typeof v === 'function') {
          node['on' + k.slice(2).toLowerCase()] = v;
        } else if (k === 'class') {
          node.className = v;
        } else if (k === 'text') {
          node.textContent = String(v);
        } else {
          node.setAttribute(k, v);
        }
      });
    }
    children.flat().forEach(function (c) {
      if (c == null || c === false) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function fmtBytes(n) {
    if (!n) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    return (n / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + units[i];
  }

  function renderShell(content) {
    clear(root);
    var route = pf.boot.route;
    function navLink(href, label, active) {
      return el('a', { href: href, class: active ? 'active' : '', text: label });
    }
    var dark = pf.theme() === 'dark';
    var brand = el('a', { class: 'brand', href: '/' });
    if (typeof pf.renderBrand === 'function') pf.renderBrand(brand);
    else brand.textContent = pf.boot.app_name || 'PicFast';
    root.appendChild(el('header', { class: 'topbar' },
      brand,
      el('nav', { class: 'nav' },
        navLink('/', t('navHome'), route === 'home'),
        navLink('/gallery', t('navGallery'), route === 'gallery'),
        navLink('/upload', t('navUpload'), route === 'upload'),
        navLink('/albums', t('navAlbums'), route === 'albums'),
        navLink('/tags', t('navTags'), route === 'tags'),
        el('button', {
          text: dark ? 'Light' : 'Dark',
          onclick: function () { pf.setTheme(dark ? 'light' : 'dark'); render(); }
        }),
        el('button', {
          text: pf.locale(),
          onclick: function () {
            pf.setLocale(pf.locale().indexOf('zh') === 0 ? 'en-US' : 'zh-CN');
          }
        })
      )
    ));
    if (typeof pf.renderHeaderLinks === 'function') pf.renderHeaderLinks(root.querySelector('.nav'));
    root.appendChild(el('main', { class: 'wrap' }, content));
    var footer = el('footer');
    root.appendChild(footer);
    if (typeof pf.renderFooter === 'function') pf.renderFooter(footer);
  }

  // Upload dropzone with per-file progress and cancellation.
  // getOptions() is called at upload start so option controls stay live.
  function mountUploader(container, getOptions, onAllDone) {
    var listBox = el('div', { class: 'list' });
    var input = el('input', { type: 'file', accept: 'image/*', multiple: '', style: 'display:none' });
    var zone = el('div', { class: 'dropzone' },
      el('p', { text: t('dropHint') }),
      el('button', { text: t('pick') })
    );

    function start(files) {
      if (!files || !files.length) return;
      var opts = getOptions ? getOptions() : {};
      var rows = new Map();

      function rowFor(item) {
        if (rows.has(item.id)) return rows.get(item.id);
        var bar = el('div', { style: 'width:0%' });
        var row = el('div', { class: 'card' },
          el('div', { class: 'row', style: 'margin:0 0 6px;justify-content:space-between' },
            el('span', { text: item.name + ' (' + fmtBytes(item.size) + ')' }),
            el('button', {
              class: 'btn-danger', text: t('cancel'),
              onclick: function () { handle.cancel(item.id); }
            })
          ),
          el('div', { class: 'progress' }, bar)
        );
        rows.set(item.id, row);
        listBox.appendChild(row);
        return row;
      }

      var handle = pf.upload(files, {
        concurrency: 3,
        retries: 1,
        albumId: opts.albumId,
        strategyId: opts.strategyId,
        permission: opts.permission,
        onProgress: function (item, pct) {
          var bar = rowFor(item).querySelector('.progress > div');
          if (bar) bar.style.width = pct + '%';
        },
        onFileDone: function (res, item) {
          var row = rowFor(item);
          clear(row);
          row.appendChild(el('span', { text: item.name + ' ✓ ' }));
          row.appendChild(el('button', {
            text: t('copy'),
            onclick: function () { pf.copy(res, 'markdown'); }
          }));
        },
        onFileError: function (err, item) {
          if (err && err.cancelled) return; // cancelled status already visible
          var row = rowFor(item);
          clear(row);
          row.appendChild(el('span', { class: 'error', text: item.name + ': ' + err.message }));
        }
      });
      handle.items.forEach(function (it) { rowFor(it); });
      handle.done.then(function () { if (onAllDone) onAllDone(); });
    }

    container.appendChild(zone);
    container.appendChild(input);
    container.appendChild(listBox);

    zone.onclick = function () { input.click(); };
    input.onchange = function () { start(input.files); input.value = ''; };
    zone.ondragover = function (e) { e.preventDefault(); zone.classList.add('over'); };
    zone.ondragleave = function () { zone.classList.remove('over'); };
    zone.ondrop = function (e) {
      e.preventDefault();
      zone.classList.remove('over');
      if (e.dataTransfer && e.dataTransfer.files) start(e.dataTransfer.files);
    };
    document.addEventListener('paste', function (e) {
      if (!document.body.contains(zone)) return;
      var files = [];
      if (e.clipboardData && e.clipboardData.items) {
        Array.prototype.forEach.call(e.clipboardData.items, function (ci) {
          if (ci.type && ci.type.indexOf('image/') === 0) {
            var f = ci.getAsFile();
            if (f) files.push(f);
          }
        });
      }
      if (files.length) start(files);
    });
  }

  function requireMember() {
    return pf.session().then(function (u) {
      if (!u) {
        window.location.replace('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        return null;
      }
      return u;
    });
  }

  function renderHome() {
    var box = el('div');
    var customContent = el('div');
    if (typeof pf.renderHomeContent === 'function') pf.renderHomeContent(customContent, { showHero: false });
    renderShell([
      el('div', { class: 'hero' },
        el('h1', { text: (typeof pf.content === 'function' && pf.content('title')) || pf.boot.app_name || 'PicFast' }),
        el('p', { class: 'muted', text: (typeof pf.content === 'function' && pf.content('subtitle')) || pf.boot.site_description || '' })
      ),
      customContent,
      box
    ]);
    if (pf.boot.allow_guest_upload) {
      mountUploader(box, null, null);
      return;
    }
    pf.session().then(function (u) {
      window.location.replace(u ? '/gallery' : '/login');
    });
  }

  function renderGallery() {
    requireMember().then(function (u) {
      if (!u) return;
      var params = new URLSearchParams(window.location.search);
      var page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
      var albumId = params.get('album_id') ? Number(params.get('album_id')) : undefined;
      var tagId = params.get('tag_ids') ? Number(params.get('tag_ids').split(',')[0]) : undefined;
      var keyword = params.get('keyword') || '';

      function pageHref(p) {
        var q = new URLSearchParams(params);
        q.set('page', String(p));
        return '/gallery?' + q.toString();
      }

      var listBox = el('div', { class: 'grid' });
      var pager = el('div', { class: 'row' });
      var keywordInput = el('input', { placeholder: t('search') });

      function load() {
        pf.images.list({
          page: page, page_size: 24, album_id: albumId,
          tag_ids: tagId ? [tagId] : undefined,
          keyword: keyword || undefined
        }).then(function (res) {
          clear(listBox);
          if (!res.items.length) listBox.appendChild(el('p', { class: 'muted', text: t('empty') }));
          res.items.forEach(function (img) {
            var thumb = pf.thumbSrc(img);
            listBox.appendChild(el('div', { class: 'tile' },
              el('a', { href: '/images/' + encodeURIComponent(img.key) },
                el('img', { src: thumb, alt: img.origin_name, loading: 'lazy' })
              ),
              el('div', { class: 'tile-body' },
                el('div', { text: img.origin_name }),
                el('div', { class: 'row', style: 'margin:6px 0 0' },
                  el('button', { text: t('copy'), onclick: function () { pf.copy(img, 'markdown'); } }),
                  el('button', {
                    class: 'btn-danger', text: t('delete'),
                    onclick: function () {
                      if (!window.confirm(t('confirmDelete'))) return;
                      pf.images.remove(img.key).then(load).catch(function (e) { alert(e.message); });
                    }
                  })
                )
              )
            ));
          });
          clear(pager);
          if (res.page > 1) pager.appendChild(el('a', { href: pageHref(res.page - 1), text: t('prev') }));
          if (res.page < res.total_pages) pager.appendChild(el('a', { href: pageHref(res.page + 1), text: t('next') }));
        }).catch(function (e) {
          clear(listBox);
          listBox.appendChild(el('p', { class: 'error', text: e.message }));
        });
      }

      renderShell([
        el('div', { class: 'row', style: 'justify-content:space-between' },
          el('h2', { text: t('navGallery') }),
          el('div', { class: 'row', style: 'margin:0' },
            keywordInput,
            el('button', {
              text: t('search'),
              onclick: function () {
                var q = new URLSearchParams(params);
                if (keywordInput.value) q.set('keyword', keywordInput.value);
                else q.delete('keyword');
                q.delete('page');
                window.location.href = '/gallery?' + q.toString();
              }
            })
          )
        ),
        el('div', { id: 'uploader-slot' }),
        listBox,
        pager
      ]);
      mountUploader(document.getElementById('uploader-slot'), function () {
        return { albumId: albumId };
      }, load);
      load();
    });
  }

  function renderUpload() {
    requireMember().then(function (u) {
      if (!u) return;
      var perm = 1;
      var strategyId;
      var strategySelect = el('select', {
        onchange: function (e) { strategyId = e.target.value ? Number(e.target.value) : undefined; }
      }, el('option', { value: '', text: t('strategyDefault') }));
      pf.strategies.list().then(function (list) {
        list.forEach(function (s) {
          strategySelect.appendChild(el('option', { value: String(s.id), text: s.name }));
        });
      }).catch(function () {});

      renderShell([
        el('h2', { text: t('navUpload') }),
        el('div', { class: 'row' },
          strategySelect,
          el('button', { text: t('publicLabel'), onclick: function () { perm = 1; } }),
          el('button', { text: t('privateLabel'), onclick: function () { perm = 0; } })
        ),
        el('div', { id: 'upload-slot' })
      ]);
      mountUploader(document.getElementById('upload-slot'), function () {
        return { strategyId: strategyId, permission: perm };
      }, null);
    });
  }

  function renderAlbums() {
    requireMember().then(function (u) {
      if (!u) return;
      var list = el('div', { class: 'list' });
      var nameInput = el('input', { placeholder: t('name') });
      function load() {
        pf.albums.list({ page: 1, page_size: 100 }).then(function (res) {
          clear(list);
          res.items.forEach(function (a) {
            list.appendChild(el('div', { class: 'card row', style: 'justify-content:space-between' },
              el('a', { href: '/gallery?album_id=' + a.id, text: a.name + ' (' + a.image_num + ')' }),
              el('button', {
                class: 'btn-danger', text: t('delete'),
                onclick: function () { pf.albums.remove(a.id).then(load).catch(function (e) { alert(e.message); }); }
              })
            ));
          });
        }).catch(function (e) { alert(e.message); });
      }
      renderShell([
        el('h2', { text: t('navAlbums') }),
        el('div', { class: 'row' },
          nameInput,
          el('button', {
            class: 'btn-primary', text: t('create'),
            onclick: function () {
              if (!nameInput.value.trim()) return;
              pf.albums.create({ name: nameInput.value.trim() }).then(function () {
                nameInput.value = '';
                load();
              });
            }
          })
        ),
        list
      ]);
      load();
    });
  }

  function renderTags() {
    requireMember().then(function (u) {
      if (!u) return;
      var list = el('div', { class: 'list' });
      var nameInput = el('input', { placeholder: t('name') });
      function load() {
        pf.tags.list().then(function (tags) {
          clear(list);
          tags.forEach(function (tag) {
            list.appendChild(el('div', { class: 'card' },
              el('a', { href: '/gallery?tag_ids=' + tag.id, text: '# ' + tag.name })
            ));
          });
        }).catch(function (e) { alert(e.message); });
      }
      renderShell([
        el('h2', { text: t('navTags') }),
        el('div', { class: 'row' },
          nameInput,
          el('button', {
            class: 'btn-primary', text: t('create'),
            onclick: function () {
              if (!nameInput.value.trim()) return;
              pf.tags.create({ name: nameInput.value.trim() }).then(function () {
                nameInput.value = '';
                load();
              });
            }
          })
        ),
        list
      ]);
      load();
    });
  }

  function renderImage() {
    var key = decodeURIComponent(window.location.pathname.replace(/^\/images\//, '').replace(/\/$/, ''));
    pf.images.get(key).catch(function () { return pf.images.publicGet(key); }).then(function (img) {
      var url = pf.imageSrc(img);
      var shareUrl = pf.link(img, 'url');
      renderShell([el('div', { class: 'detail' },
        el('div', { class: 'card' }, el('img', { src: url, alt: img.origin_name })),
        el('div', { class: 'card' },
          el('h3', { text: img.origin_name }),
          el('p', { class: 'muted', text: img.width + ' × ' + img.height + ' · ' + fmtBytes(img.size_bytes) }),
          el('div', { class: 'row' },
            el('button', { text: t('copy'), onclick: function () { pf.copy(img, 'url'); } }),
            el('button', { text: 'Markdown', onclick: function () { pf.copy(img, 'markdown'); } })
          ),
          el('div', { class: 'row' }, el('a', { href: shareUrl, target: '_blank', rel: 'noreferrer', text: shareUrl }))
        )
      )]);
    }).catch(function (e) {
      renderShell([el('p', { class: 'error', text: e.message })]);
    });
  }

  function render() {
    switch (pf.boot.route) {
      case 'home': return renderHome();
      case 'gallery': return renderGallery();
      case 'upload': return renderUpload();
      case 'albums': return renderAlbums();
      case 'tags': return renderTags();
      case 'image': return renderImage();
      default: window.location.replace('/');
    }
  }

  pf.onLocaleChange(function () { render(); });
  render();
})();
