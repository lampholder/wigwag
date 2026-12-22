// The script that runs inside a custom connector macro's sandboxed frame
// (runMacroInSandbox in src/wigwag-app.js). build-wigwag-html.js embeds
// this file's text into the app and allows it by sha256 hash in the
// page's Content-Security-Policy, so it must never contain a closing
// script tag. Its fetch() posts each request to the page and waits for
// the answer; the macro's return value goes back as plain data.
(function () {
  var token = null, pending = new Map(), next = 0;
  function sandboxFetch(url, init) {
    init = init || {};
    var headers = {};
    if (init.headers) {
      if (typeof init.headers.forEach === 'function' && !Array.isArray(init.headers)) init.headers.forEach(function (v, k) { headers[k] = v; });
      else Object.keys(init.headers).forEach(function (k) { headers[k] = init.headers[k]; });
    }
    return new Promise(function (res, rej) {
      var reqId = ++next;
      pending.set(reqId, { res: res, rej: rej });
      parent.postMessage({ token: token, type: 'fetch', reqId: reqId, url: String(url), init: { method: init.method || 'GET', headers: headers, body: init.body != null ? String(init.body) : null } }, '*');
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data || {};
    if (m.type === 'run' && token === null) {
      token = m.token;
      (async function () {
        try {
          var factory = new Function('fetch', 'return (' + m.macroSource + ');');
          var value = await factory(sandboxFetch)(m.id, m.credential);
          parent.postMessage({ token: token, type: 'result', value: value === undefined ? null : JSON.parse(JSON.stringify(value)) }, '*');
        } catch (err) {
          parent.postMessage({ token: token, type: 'error', message: String((err && err.message) || err) }, '*');
        }
      })();
    } else if (m.token === token && (m.type === 'fetch-result' || m.type === 'fetch-error')) {
      var p = pending.get(m.reqId);
      if (!p) return;
      pending.delete(m.reqId);
      if (m.type === 'fetch-error') { p.rej(new Error(m.message)); return; }
      p.res({ ok: m.status >= 200 && m.status < 300, status: m.status, headers: new Headers(m.headers),
        json: function () { return Promise.resolve(JSON.parse(m.body)); }, text: function () { return Promise.resolve(m.body); } });
    }
  });
})();
