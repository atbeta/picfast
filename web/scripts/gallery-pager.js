// Shared by standalone Kit v1 packages. The skin owns the grid and filters.
function galleryPager(host, size, render) {
  var zh = /^zh/i.test(pf.locale());
  var bar = document.createElement('nav');
  bar.setAttribute('aria-label', zh ? '图库分页' : 'Gallery pages');
  bar.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;margin:28px 0';
  var page = 1, pages = 1, request = 0, filters = {}, retry = null;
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
    var ticket = ++request;
    prev.disabled = next.disabled = true;
    pf.api('/images', { params: Object.assign({}, filters, { page: target, page_size: size }) }).then(function (data) {
      if (ticket !== request || !host.isConnected) return;
      pages = Math.max(1, data.total_pages || Math.ceil(data.total / size) || 1);
      if (target > pages) return load(pages, scroll);
      page = target;
      render(data);
      retry = null;
      next.textContent = zh ? '下一页' : 'Next';
      label.textContent = page + ' / ' + pages;
      if (pages > 1) host.after(bar);
      else bar.remove();
      if (scroll) host.scrollIntoView({ block: 'start' });
    }).catch(function () {
      if (ticket !== request || !host.isConnected) return;
      label.textContent = zh ? '加载失败' : 'Load failed';
      host.after(bar);
      next.textContent = zh ? '重试' : 'Retry';
      retry = target;
    }).finally(function () {
      if (ticket !== request) return;
      prev.disabled = page <= 1;
      next.disabled = !retry && page >= pages;
      prev.style.opacity = prev.disabled ? '0.45' : '1';
      next.style.opacity = next.disabled ? '0.45' : '1';
    });
  }
  return function (params) {
    filters = params || {};
    load(1, false);
  };
}
