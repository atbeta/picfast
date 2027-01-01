(function () {
  'use strict';

  var BOOT = (typeof window !== 'undefined' && window.__PF_BOOT__) || {};
  var ACCESS_KEY = 'token';
  var REFRESH_KEY = 'refresh_token';
  var THEME_KEY = 'theme';
  var LANG_KEY = 'language';
  var COPY_FORMAT_KEY = 'pf_copy_format';
  var SESSION_HINT_KEY = 'pf_session_hint';
  var API_BASE = '/api/v1';

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try {
      if (val == null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, val);
    } catch (e) { /* ignore storage quota / disabled storage */ }
  }

  function ssGet(key) {
    try { return window.sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function ssSet(key, val) {
    try {
      if (val == null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, val);
    } catch (e) { /* ignore disabled storage */ }
  }

  function getToken() { return lsGet(ACCESS_KEY); }

  var refreshPromise = null;

  function refreshTokens() {
    if (refreshPromise) return refreshPromise;
    var refreshToken = lsGet(REFRESH_KEY);
    var init = {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
    };
    refreshPromise = fetch(API_BASE + '/auth/refresh', init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok || body.status === false || !body.data || !body.data.access_token) {
          lsSet(ACCESS_KEY, null);
          sessionCache = null;
          sessionCacheValid = false;
          sessionCacheAt = 0;
          clearSessionHint();
          throw new Error((body && body.message) || 'session refresh failed');
        }
        lsSet(ACCESS_KEY, body.data.access_token);
        if (body.data.refresh_token) lsSet(REFRESH_KEY, body.data.refresh_token);
        return body.data.access_token;
      });
    }).finally(function () {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  function isNoRefreshPath(path) {
    return /^(\/auth\/login|\/auth\/register|\/auth\/refresh)/.test(path);
  }

  function buildURL(path, params) {
    var url = path;
    if (path.indexOf('http://') !== 0 && path.indexOf('https://') !== 0 && path.indexOf('/api/') !== 0) {
      url = API_BASE + (path.charAt(0) === '/' ? path : '/' + path);
    }
    if (params) {
      var qs = new URLSearchParams();
      Object.keys(params).forEach(function (k) {
        var v = params[k];
        if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
      });
      var s = qs.toString();
      if (s) url += (url.indexOf('?') >= 0 ? '&' : '?') + s;
    }
    return url;
  }

  function apiError(message, status, body) {
    var err = new Error(message || ('HTTP ' + status));
    err.status = status;
    err.body = body;
    return err;
  }

  function api(path, opts) {
    opts = opts || {};
    var method = (opts.method || 'GET').toUpperCase();
    var headers = Object.assign({}, opts.headers || {});
    var token = getToken();
    if (token && !headers.Authorization) headers.Authorization = 'Bearer ' + token;

    var body = opts.body;
    if (body !== undefined && body !== null && typeof FormData !== 'undefined' && !(body instanceof FormData) && typeof body !== 'string') {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      body = JSON.stringify(body);
    }

    var url = buildURL(path, opts.params);
    return fetch(url, {
      method: method,
      headers: headers,
      body: body,
      credentials: 'same-origin',
    }).then(function (res) {
      if (res.status === 401 && !opts._retry && !isNoRefreshPath(path)) {
        return refreshTokens().then(function () {
          var retryOpts = Object.assign({}, opts, { _retry: true });
          return api(path, retryOpts);
        }).catch(function () {
          return res.text().then(function (t) {
            var b = {};
            try { b = JSON.parse(t); } catch (e) { /* keep empty */ }
            throw apiError(b.message || 'unauthorized', 401, b);
          });
        });
      }
      return res.text().then(function (t) {
        var parsed = {};
        if (t) {
          try { parsed = JSON.parse(t); } catch (e) { parsed = t; }
        }
        if (!res.ok || (parsed && typeof parsed === 'object' && parsed.status === false)) {
          var msg = (parsed && parsed.message) || ('HTTP ' + res.status);
          throw apiError(msg, res.status, parsed);
        }
        if (parsed && typeof parsed === 'object' && 'data' in parsed && 'status' in parsed) {
          return parsed.data;
        }
        return parsed;
      });
    });
  }

  var sessionCache = null;
  var sessionCacheAt = 0;
  var sessionCacheValid = false;

  function sessionSig() {
    var t = getToken();
    return t ? ('t:' + String(t).slice(-24)) : 'guest';
  }

  function writeSessionHint(u) {
    ssSet(SESSION_HINT_KEY, JSON.stringify({ sig: sessionSig(), u: u || null }));
  }

  function clearSessionHint() {
    ssSet(SESSION_HINT_KEY, null);
  }

  function cachedSession() {
    var raw = ssGet(SESSION_HINT_KEY);
    if (!raw) return undefined;
    try {
      var hint = JSON.parse(raw);
      if (!hint || hint.sig !== sessionSig()) return undefined;
      return hint.u || null;
    } catch (e) {
      return undefined;
    }
  }

  function session(force) {
    if (!force && sessionCacheValid && Date.now() - sessionCacheAt < 3000) return Promise.resolve(sessionCache);
    return api('/users/me').then(function (u) {
      sessionCache = u || null;
      sessionCacheAt = Date.now();
      sessionCacheValid = true;
      writeSessionHint(sessionCache);
      return sessionCache;
    }).catch(function (err) {
      var unauth = err && (err.status === 401 || err.status === 403);
      sessionCache = null;
      sessionCacheAt = Date.now();
      sessionCacheValid = !!unauth;
      if (unauth) writeSessionHint(null);
      return null;
    });
  }

  function localURL(raw) {
    if (!raw || typeof raw !== 'string') return '';
    if (!/^https?:\/\//i.test(raw)) return raw;
    try {
      var u = new URL(raw);
      var origin = (window.location && window.location.origin) || '';
      if (origin && u.origin === origin) return u.pathname + u.search;
      if (/^\/(i|t)\//.test(u.pathname)) return u.pathname + u.search;
      return raw;
    } catch (e) {
      return raw;
    }
  }

  function imageSrc(x) {
    if (!x) return '';
    if (typeof x === 'string') return localURL(x);
    var raw = (x.links && x.links.url) || x.url || '';
    return localURL(raw);
  }

  function thumbSrc(x) {
    if (!x) return '';
    if (typeof x === 'string') return localURL(x);
    var raw = x.thumbnail_url || (x.links && x.links.thumbnail_url) || (x.links && x.links.url) || x.url || '';
    return localURL(raw);
  }

  function refreshSession() {
    return session(true);
  }

  function cancelledError() {
    var err = apiError('upload cancelled', 0, null);
    err.cancelled = true;
    return err;
  }

  function uploadSingle(item, opts, attempt, retriedAuth) {
    if (item._cancelled) {
      item.status = 'cancelled';
      return Promise.reject(cancelledError());
    }
    item.status = 'uploading';
    return session().then(function (u) {
      if (item._cancelled) throw cancelledError();
      var endpoint = opts.endpoint || (u ? '/images' : '/upload');
      var url = buildURL(endpoint);
      return new Promise(function (resolve, reject) {
        if (item._cancelled) { reject(cancelledError()); return; }
        var xhr = new XMLHttpRequest();
        item._xhr = xhr;
        xhr.open('POST', url, true);
        xhr.withCredentials = true;
        xhr.timeout = 5 * 60 * 1000;
        var token = getToken();
        if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && e.total > 0) {
            item.progress = Math.round((e.loaded * 100) / e.total);
            if (opts.onProgress) opts.onProgress(item, item.progress);
          }
        };
        xhr.onload = function () {
          item._xhr = null;
          var body = {};
          try { body = JSON.parse(xhr.responseText); } catch (e) { /* ignore */ }
          if (xhr.status >= 200 && xhr.status < 300 && body.status !== false) {
            resolve(body.data);
          } else {
            reject(apiError(body.message || ('HTTP ' + xhr.status), xhr.status, body));
          }
        };
        xhr.onerror = function () { item._xhr = null; reject(apiError('network error', 0)); };
        xhr.ontimeout = function () { item._xhr = null; reject(apiError('upload timed out', 0)); };
        xhr.onabort = function () { item._xhr = null; reject(cancelledError()); };

        var fd = new FormData();
        fd.append('file', item.file);
        if (opts.albumId != null && opts.albumId !== '') fd.append('album_id', String(opts.albumId));
        if (opts.strategyId != null && opts.strategyId !== '') fd.append('strategy_id', String(opts.strategyId));
        if (opts.permission != null && opts.permission !== '') fd.append('permission', String(opts.permission));
        if (opts.expiresIn) fd.append('expires_in', String(opts.expiresIn));
        xhr.send(fd);
      });
    }).then(function (result) {
      if (item._cancelled) throw cancelledError();
      item.status = 'done';
      item.progress = 100;
      item.result = result;
      if (opts.onFileDone) opts.onFileDone(result, item);
      return result;
    }).catch(function (err) {
      if (item._cancelled || (err && err.cancelled)) {
        var cerr = cancelledError();
        item.status = 'cancelled';
        item.error = cerr;
        if (opts.onFileError) opts.onFileError(cerr, item);
        throw cerr;
      }
      var maxAttempts = (opts.retries == null ? 1 : opts.retries) + 1;
      var nextAttempt = attempt + 1;
      if (err.status === 401 && !retriedAuth) {
        return refreshTokens().then(function () {
          return uploadSingle(item, opts, attempt, true);
        }).catch(function (retryErr) {
          if (!item._cancelled) {
            item.status = 'error';
            item.error = err;
            if (opts.onFileError) opts.onFileError(err, item);
          }
          throw retryErr && retryErr.cancelled ? retryErr : err;
        });
      }
      var canRetry = nextAttempt < maxAttempts && (err.status === 0 || err.status === 429 || err.status >= 500);
      if (canRetry) {
        return new Promise(function (r) { setTimeout(r, 500 * nextAttempt); }).then(function () {
          return uploadSingle(item, opts, nextAttempt, retriedAuth);
        });
      }
      item.status = 'error';
      item.error = err;
      if (opts.onFileError) opts.onFileError(err, item);
      throw err;
    });
  }

  function normalizeFiles(files) {
    if (!files) return [];
    if (typeof File !== 'undefined' && files instanceof File) return [files];
    return Array.prototype.slice.call(files);
  }

  function upload(files, opts) {
    opts = opts || {};
    var concurrency = Math.max(1, Math.min(10, opts.concurrency || 3));
    var items = [];
    var results = [];
    var active = 0;
    var cursor = 0;
    var waiters = [];
    var notified = 0;

    var handle = {
      items: items,
      results: results,
      add: function (more) {
        pumpAdd(normalizeFiles(more));
        return handle;
      },
      cancel: function (id) {
        items.forEach(function (it) {
          if (id != null && it.id !== id) return;
          if (it.status !== 'pending' && it.status !== 'uploading') return;
          it._cancelled = true;
          if (it.status === 'pending') it.status = 'cancelled';
          if (it._xhr) {
            try { it._xhr.abort(); } catch (e) { /* ignore */ }
          }
        });
        flushIfIdle();
      },
      get done() {
        if (isIdle()) return Promise.resolve(results.slice());
        return new Promise(function (resolve) { waiters.push(resolve); });
      },
      then: function (onFulfilled, onRejected) {
        return handle.done.then(onFulfilled, onRejected);
      },
    };

    function isIdle() {
      if (active !== 0) return false;
      for (var i = cursor; i < items.length; i++) {
        if (!items[i]._cancelled && items[i].status === 'pending') return false;
      }
      return true;
    }

    function flushIfIdle() {
      if (!isIdle()) return;
      if (results.length > notified) {
        notified = results.length;
        galleryChanged('upload');
      }
      var ws = waiters.splice(0);
      ws.forEach(function (w) { w(results.slice()); });
    }

    function pumpAdd(list) {
      list.forEach(function (f) {
        items.push({
          id: items.length + 1,
          file: f,
          name: (f && f.name) || 'file',
          size: (f && f.size) || 0,
          progress: 0,
          status: 'pending',
          result: null,
          error: null,
        });
      });
      pump();
    }

    function pump() {
      while (active < concurrency && cursor < items.length) {
        var item = items[cursor++];
        if (item._cancelled || item.status !== 'pending') continue;
        active++;
        uploadSingle(item, opts, 0).then(function (res) {
          results.push(res);
        }).catch(function () { /* recorded on item and via onFileError */ }).finally(function () {
          active--;
          pump();
          flushIfIdle();
        });
      }
      flushIfIdle();
    }

    pumpAdd(normalizeFiles(files));
    return handle;
  }

  function link(image, format) {
    var links = image && typeof image === 'object' && image.links ? image.links : null;
    var url = links ? links.url : (typeof image === 'string' ? image : (image && image.url) || '');
    var name = (image && image.origin_name) || (image && image.name) || '';
    var fmt = format || lsGet(COPY_FORMAT_KEY) || 'url';
    switch (fmt) {
      case 'markdown': return (links && links.markdown) || '![' + name + '](' + url + ')';
      case 'html': return (links && links.html) || '<img src="' + url + '" alt="" />';
      case 'bbcode': return (links && links.bbcode) || '[img]' + url + '[/img]';
      case 'url': return url;
      default:
        if (fmt.indexOf('{url}') >= 0) {
          return fmt.replace(/\{url\}/g, url).replace(/\{name\}/g, name);
        }
        return url;
    }
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function copy(image, format) {
    if (format && format.indexOf('{') < 0) lsSet(COPY_FORMAT_KEY, format);
    return copyToClipboard(link(image, format));
  }

  var themeListeners = [];
  var mediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function preferredTheme() {
    return lsGet(THEME_KEY) || BOOT.mode || 'system';
  }

  function resolvedTheme() {
    var pref = preferredTheme();
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return mediaQuery && mediaQuery.matches ? 'dark' : 'light';
  }

  function applyTheme() {
    var resolved = resolvedTheme();
    if (document.documentElement) document.documentElement.classList.toggle('dark', resolved === 'dark');
    themeListeners.forEach(function (cb) { cb(resolved, preferredTheme()); });
  }

  if (mediaQuery && mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', function () {
      if (preferredTheme() === 'system') applyTheme();
    });
  }
  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY) applyTheme();
    if (e.key === LANG_KEY) localeListeners.forEach(function (cb) { cb(locale()); });
  });

  var localeListeners = [];

  function locale() {
    return lsGet(LANG_KEY) || BOOT.locale || navigator.language || 'en-US';
  }

  function lookupMessage(dict, key, lng) {
    if (!dict) return undefined;
    var candidates = [lng];
    if (lng.indexOf('-') > 0) candidates.push(lng.split('-')[0]);
    candidates.push('en-US', 'zh-CN');
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      var target = c;
      if (dict[target] == null) {
        var keys = Object.keys(dict);
        for (var j = 0; j < keys.length; j++) {
          if (keys[j].toLowerCase() === c.toLowerCase()) target = keys[j];
        }
      }
      if (dict[target] && Object.prototype.hasOwnProperty.call(dict[target], key)) {
        return dict[target][key];
      }
    }
    return undefined;
  }

  function messages(dict) {
    return function t(key, fallback) {
      var v = lookupMessage(dict, key, locale());
      return v !== undefined ? v : (fallback !== undefined ? fallback : key);
    };
  }

  function localizedContent(value) {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value !== 'object') return '';
    var current = locale();
    var prefix = current.split('-')[0];
    var candidates = [current, prefix, 'en-US', 'zh-CN', 'default'];
    for (var i = 0; i < candidates.length; i++) {
      var key = candidates[i];
      if (key && typeof value[key] === 'string' && value[key].trim()) return value[key];
    }
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j++) {
      if (keys[j].split('-')[0] === prefix && String(value[keys[j]] || '').trim()) return value[keys[j]];
    }
    return '';
  }

  function content(key) {
    return localizedContent(BOOT.home && BOOT.home[key]);
  }

  function renderHomeContent(container, options) {
    if (!container) return null;
    options = options || {};
    while (container.firstChild) container.removeChild(container.firstChild);
    container.classList.add('pf-kit-home-content');
    var announcement = content('announcement');
    if (announcement) {
      var href = safeFooterHref(BOOT.home.announcement_url);
      var note = footerEl(href ? 'a' : 'div', 'pf-kit-home-announcement', announcement);
      if (href) note.href = href;
      note.style.display = 'block';
      note.style.marginBottom = '18px';
      note.style.padding = '10px 14px';
      note.style.border = '1px solid var(--line, currentColor)';
      note.style.borderRadius = 'var(--pf-radius, 10px)';
      note.style.textAlign = 'center';
      note.style.color = 'inherit';
      note.style.textDecoration = 'none';
      container.appendChild(note);
    }
    var eyebrow = content('eyebrow');
    var title = content('title');
    var subtitle = content('subtitle');
    if (options.showHero !== false && (eyebrow || title || subtitle)) {
      var hero = footerEl('section', 'pf-kit-home-hero');
      hero.style.textAlign = 'center';
      hero.style.margin = '0 0 24px';
      if (eyebrow) {
        var eyebrowEl = footerEl('p', 'pf-kit-home-eyebrow', eyebrow);
        eyebrowEl.style.fontSize = '12px';
        eyebrowEl.style.letterSpacing = '0.08em';
        hero.appendChild(eyebrowEl);
      }
      if (title) {
        var titleEl = footerEl('h1', 'pf-kit-home-title', title);
        titleEl.style.margin = '6px 0';
        hero.appendChild(titleEl);
      }
      if (subtitle) {
        var subtitleEl = footerEl('p', 'pf-kit-home-subtitle', subtitle);
        subtitleEl.style.opacity = '0.76';
        hero.appendChild(subtitleEl);
      }
      container.appendChild(hero);
    }
    var blocks = Array.isArray(BOOT.home && BOOT.home.blocks) ? BOOT.home.blocks : [];
    if (blocks.length > 0) {
      var grid = footerEl('section', 'pf-kit-home-blocks');
      grid.style.display = 'grid';
      grid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(210px, 1fr))';
      grid.style.gap = '12px';
      grid.style.margin = '24px 0';
      blocks.forEach(function (block) {
        if (!block || !String(block.title || '').trim()) return;
        var card = footerEl('article', 'pf-kit-home-block');
        card.style.padding = '16px';
        card.style.border = '1px solid var(--line, currentColor)';
        card.style.borderRadius = 'var(--pf-radius, 12px)';
        card.appendChild(footerEl('h2', 'pf-kit-home-block-title', block.title));
        if (block.body) card.appendChild(footerEl('p', 'pf-kit-home-block-body', block.body));
        var blockHref = safeFooterHref(block.link_url);
        if (block.link_label && blockHref) {
          var link = footerEl('a', 'pf-kit-home-block-link', block.link_label);
          link.href = blockHref;
          link.style.color = 'inherit';
          card.appendChild(link);
        }
        grid.appendChild(card);
      });
      container.appendChild(grid);
    }
    return container;
  }

  var brandBindings = [];
  var brandThemeBound = false;

  function paintBrand(binding) {
    var container = binding.container;
    var options = binding.options;
    while (container.firstChild) container.removeChild(container.firstChild);
    if (container.classList && container.classList.add) container.classList.add('pf-kit-brand-host');
    container.style.display = 'inline-flex';
    container.style.alignItems = 'center';
    container.style.gap = options.gap || '0.55em';
    container.style.minWidth = '0';

    var name = String(BOOT.app_name || 'PicFast').trim() || 'PicFast';
    var favicon = String(BOOT.favicon_url || '').trim() || '/favicon-default.svg';
    var lightLogo = String(BOOT.logo_url || '').trim() || favicon;
    var logo = resolvedTheme() === 'dark' ? (String(BOOT.logo_dark_url || '').trim() || lightLogo) : lightLogo;
    var showName = BOOT.show_site_name !== false && options.showName !== false;
    if (options.showLogo !== false) {
      var image = footerEl('img', options.imageClass || 'pf-kit-brand-logo');
      image.src = logo;
      image.alt = showName ? '' : String(BOOT.logo_alt || '').trim() || name;
      image.style.display = 'block';
      image.style.height = options.logoHeight || '1.8em';
      image.style.width = 'auto';
      image.style.maxWidth = options.maxLogoWidth || '180px';
      image.style.objectFit = 'contain';
      image.style.flexShrink = '0';
      image.onerror = function () {
        if (image.src.indexOf('/favicon-default.svg') >= 0) return;
        image.onerror = null;
        image.src = '/favicon-default.svg';
      };
      container.appendChild(image);
    }
    if (showName) {
      var text = options.uppercase ? name.toUpperCase() : name;
      var label = footerEl('span', options.nameClass || 'pf-kit-brand-name', text);
      label.style.minWidth = '0';
      container.appendChild(label);
    }
  }

  function renderBrand(container, options) {
    if (!container) return null;
    brandBindings = brandBindings.filter(function (binding) {
      return binding.container === container || binding.container.isConnected;
    });
    var existing = brandBindings.find(function (binding) { return binding.container === container; });
    if (existing) existing.options = options || {};
    else {
      brandBindings.push({ container: container, options: options || {} });
      existing = brandBindings[brandBindings.length - 1];
    }
    paintBrand(existing);
    if (!brandThemeBound) {
      brandThemeBound = true;
      themeListeners.push(function () {
        brandBindings = brandBindings.filter(function (binding) { return binding.container.isConnected; });
        brandBindings.forEach(paintBrand);
      });
    }
    return container;
  }

  var footerVersionPromise = null;

  function loadFooterVersion() {
    if (footerVersionPromise) return footerVersionPromise;
    footerVersionPromise = fetch(API_BASE + '/version', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (b) { return (b && b.data) || {}; })
      .catch(function () { return {}; });
    return footerVersionPromise;
  }

  function safeFooterHref(raw) {
    if (!raw || typeof raw !== 'string') return null;
    var s = raw.trim();
    if (!s) return null;
    if (s.charAt(0) === '/') return s;
    if (/^https?:\/\//i.test(s) || /^mailto:/i.test(s)) return s;
    return null;
  }

  function renderHeaderLinks(container, options) {
    if (!container) return null;
    options = options || {};
    if (container.querySelectorAll) {
      container.querySelectorAll('[data-pf-header-link="true"]').forEach(function (node) { node.remove(); });
    }
    var items = Array.isArray(BOOT.header_links) ? BOOT.header_links : [];
    items.forEach(function (item) {
      if (!item || !String(item.label || '').trim()) return;
      var href = safeFooterHref(item.url);
      if (!href) return;
      var link = footerEl('a', options.linkClass || 'pf-kit-header-link', item.label);
      link.setAttribute('data-pf-header-link', 'true');
      link.href = href;
      if (/^https?:\/\//i.test(href)) {
        link.target = '_blank';
        link.rel = 'noreferrer';
      }
      container.appendChild(link);
    });
    return container;
  }

  function footerEl(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  // Renders admin-configured site footer fields safely with textContent only.
  function renderFooter(container, options) {
    if (!container) return null;
    options = options || {};
    while (container.firstChild) container.removeChild(container.firstChild);
    if (container.classList && container.classList.add) container.classList.add('pf-kit-footer-host');

    var wrap = footerEl('div', 'pf-kit-footer');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '6px';
    wrap.style.width = '100%';
    wrap.style.textAlign = 'center';
    wrap.style.fontSize = '12px';
    wrap.style.lineHeight = '1.6';

    var items = Array.isArray(BOOT.footer_links) && BOOT.footer_links.length > 0
      ? BOOT.footer_links.map(function (item) { return { text: item.label, link: item.url }; })
      : [
          { text: BOOT.footer_text_1, link: BOOT.footer_link_1 },
          { text: BOOT.footer_text_2, link: BOOT.footer_link_2 },
        ];
    var linksRow = footerEl('div', 'pf-kit-footer-links');
    linksRow.style.display = 'flex';
    linksRow.style.flexWrap = 'wrap';
    linksRow.style.alignItems = 'center';
    linksRow.style.justifyContent = 'center';
    linksRow.style.gap = '16px';
    var linkCount = 0;
    items.forEach(function (it) {
      if (!it.text || !String(it.text).trim()) return;
      linkCount++;
      var href = safeFooterHref(it.link);
      if (href) {
        var a = footerEl('a', 'pf-kit-footer-link', it.text);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noreferrer';
        a.style.color = 'inherit';
        a.style.textDecoration = 'none';
        a.style.opacity = '0.92';
        linksRow.appendChild(a);
      } else {
        linksRow.appendChild(footerEl('span', 'pf-kit-footer-text', it.text));
      }
    });
    if (linkCount > 0) wrap.appendChild(linksRow);

    var showDesc = options.showDescription !== false;
    var desc = BOOT.site_description ? String(BOOT.site_description).trim() : '';
    var copyright = BOOT.copyright_text ? String(BOOT.copyright_text).trim() : '';
    var showPowered = BOOT.show_powered_by !== false;
    if ((showDesc && desc) || copyright || showPowered) {
      var metaRow = footerEl('div', 'pf-kit-footer-meta');
      metaRow.style.display = 'flex';
      metaRow.style.flexWrap = 'wrap';
      metaRow.style.alignItems = 'center';
      metaRow.style.justifyContent = 'center';
      metaRow.style.gap = '14px';
      metaRow.style.opacity = '0.86';
      if (copyright) metaRow.appendChild(footerEl('span', 'pf-kit-footer-copyright', copyright));
      if (showDesc && desc) {
        metaRow.appendChild(footerEl('span', 'pf-kit-footer-desc', desc));
      }
      if (showDesc && desc && showPowered) {
        var sep = footerEl('span', 'pf-kit-footer-sep', '·');
        sep.style.opacity = '0.55';
        metaRow.appendChild(sep);
      }
      if (showPowered) {
        var powered = footerEl('span', 'pf-powered-by');
        powered.style.whiteSpace = 'nowrap';
        if (document.createTextNode) powered.appendChild(document.createTextNode('Powered by '));
        else powered.textContent = 'Powered by ';
        var gh = footerEl('a', 'pf-powered-by-link', 'PicFast');
        gh.href = 'https://github.com/atbeta/picfast';
        gh.target = '_blank';
        gh.rel = 'noreferrer';
        gh.style.color = 'inherit';
        gh.style.textDecoration = 'none';
        powered.appendChild(gh);
        var verSpan = footerEl('span', 'pf-powered-by-version', '');
        powered.appendChild(verSpan);
        metaRow.appendChild(powered);
        loadFooterVersion().then(function (info) {
          if (!info) return;
          if (info.github_url && safeFooterHref(info.github_url)) gh.href = safeFooterHref(info.github_url);
          if (info.version) verSpan.textContent = ' ' + info.version;
        });
      }
      wrap.appendChild(metaRow);
    }
    container.appendChild(wrap);
    return container;
  }

  // BEGIN shared gallery model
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
  // END shared gallery model

  var galleryListeners = [];
  function galleryChanged(kind) {
    galleryListeners.slice().forEach(function (listener) {
      // A rendering error must never turn a successful write into a retry.
      try { listener(kind); } catch (err) { console.error(err); }
    });
  }

  function imageMutation(kind, promise) {
    return promise.then(function (result) {
      if (kind !== 'batchRemove' || result.deleted > 0) galleryChanged(kind);
      return result;
    });
  }

  var images = {
    list: function (params) {
      var p = Object.assign({}, params || {});
      if (Array.isArray(p.tag_ids)) p.tag_ids = p.tag_ids.join(',');
      return api('/images', { params: p });
    },
    get: function (key) {
      return api('/images/' + encodeURIComponent(key));
    },
    publicGet: function (key) {
      return api('/public/images/' + encodeURIComponent(key));
    },
    update: function (key, patch) {
      return imageMutation('update', api('/images/' + encodeURIComponent(key), { method: 'PATCH', body: patch || {} }));
    },
    remove: function (key) {
      return imageMutation('remove', api('/images/' + encodeURIComponent(key), { method: 'DELETE' }));
    },
    batchMove: function (keys, albumId) {
      return imageMutation('batchMove', api('/images/batch-move', { method: 'POST', body: { keys: keys, album_id: albumId } }));
    },
    batchRemove: function (keys) {
      return imageMutation('batchRemove', api('/images/batch-delete', { method: 'POST', body: { keys: keys } }));
    },
  };

  var gallery = Object.assign(galleryModel(images.list), {
    onChange: function (listener) {
      galleryListeners.push(listener);
      return function () {
        galleryListeners = galleryListeners.filter(function (fn) { return fn !== listener; });
      };
    },
  });

  var albums = {
    list: function (params) {
      return api('/albums', { params: params || {} });
    },
    create: function (data) {
      return api('/albums', { method: 'POST', body: data || {} });
    },
    update: function (id, data) {
      return api('/albums/' + encodeURIComponent(id), { method: 'PUT', body: data || {} });
    },
    remove: function (id) {
      return api('/albums/' + encodeURIComponent(id), { method: 'DELETE' });
    },
  };

  var tags = {
    list: function () {
      return api('/tags');
    },
    create: function (data) {
      return api('/tags', { method: 'POST', body: data || {} });
    },
    forImage: function (imageId) {
      return api('/images/' + encodeURIComponent(imageId) + '/tags');
    },
    addToImage: function (imageId, tagId) {
      return api('/images/' + encodeURIComponent(imageId) + '/tags', { method: 'POST', body: { tag_id: tagId } });
    },
    removeFromImage: function (imageId, tagId) {
      return api('/images/' + encodeURIComponent(imageId) + '/tags/' + encodeURIComponent(tagId), { method: 'DELETE' });
    },
  };

  var strategies = {
    list: function () {
      return api('/strategies');
    },
  };

  var kit = {
    version: 1,
    boot: BOOT,
    api: api,
    session: session,
    refreshSession: refreshSession,
    cachedSession: cachedSession,
    upload: upload,
    link: link,
    copy: copy,
    copyText: copyToClipboard,
    content: content,
    renderHomeContent: renderHomeContent,
    renderBrand: renderBrand,
    renderHeaderLinks: renderHeaderLinks,
    renderFooter: renderFooter,
    localURL: localURL,
    imageSrc: imageSrc,
    thumbSrc: thumbSrc,
    images: images,
    gallery: gallery,
    albums: albums,
    tags: tags,
    strategies: strategies,
    theme: function () { return resolvedTheme(); },
    themePreference: preferredTheme,
    setTheme: function (mode) {
      lsSet(THEME_KEY, mode || 'system');
      applyTheme();
    },
    onThemeChange: function (cb) {
      themeListeners.push(cb);
      return function () {
        themeListeners = themeListeners.filter(function (fn) { return fn !== cb; });
      };
    },
    locale: locale,
    setLocale: function (lng) {
      lsSet(LANG_KEY, lng);
      localeListeners.forEach(function (cb) { cb(lng); });
    },
    onLocaleChange: function (cb) {
      localeListeners.push(cb);
      return function () {
        localeListeners = localeListeners.filter(function (fn) { return fn !== cb; });
      };
    },
    messages: messages,
    logout: function () {
      sessionCache = null;
      sessionCacheValid = false;
      sessionCacheAt = 0;
      return api('/auth/logout', { method: 'POST' }).catch(function () { /* best effort */ }).finally(function () {
        lsSet(ACCESS_KEY, null);
        lsSet(REFRESH_KEY, null);
        clearSessionHint();
        window.location.assign('/');
      });
    },
  };

  applyTheme();
  window.PicFastKit = kit;
})();
