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
