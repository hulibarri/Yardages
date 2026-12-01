/* Rat Lab Cloud Save
   Saves this app's data (chosen localStorage keys) to the private repo hulibarri/Rat-lab-saves.
   The GitHub key lives only on this device (localStorage 'ratlab.cloud.key'), shared by every
   Rat Lab app opened from the same place. Never put a key in this file. */
(function () {
  const REPO = 'hulibarri/Rat-lab-saves', KK = 'ratlab.cloud.key';

  window.RLCloud = function (cfg) {
    // cfg: { file, name, match(key)=>bool, ignore:[RegExp], box:'elementId', btn:'class', primary:'class', toast(msg) }
    const P = 'ratlab.cloud.' + cfg.file + '.';
    let sha = null, timer = null, busy = false, err = '';
    const g = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const s = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
    const key = () => g(KK) || '';
    const tell = m => (cfg.toast ? cfg.toast(m) : alert(m));
    const b64e = t => btoa(unescape(encodeURIComponent(t)));
    const b64d = t => decodeURIComponent(escape(atob(t.replace(/\s/g, ''))));
    const fmt = t => new Date(t).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });

    function snap() {
      const o = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && cfg.match(k)) o[k] = localStorage.getItem(k); }
      return o;
    }
    function hash(o) {
      let t = JSON.stringify(Object.keys(o).sort().map(k => {
        let v = o[k] || ''; (cfg.ignore || []).forEach(r => { v = v.replace(r, ''); }); return [k, v];
      }));
      let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) | 0;
      return String(h);
    }
    const dirty = () => hash(snap()) !== g(P + 'h');
    const synced = () => !!g(P + 'at');

    function gh(path, opt) {
      opt = opt || {};
      return fetch('https://api.github.com/repos/' + REPO + path, Object.assign({ cache: 'no-store' }, opt, {
        headers: { Authorization: 'Bearer ' + key(), Accept: 'application/vnd.github+json' }
      }));
    }
    const emsg = st => st === 401 ? 'Key expired or wrong. Paste a new one.'
      : (st === 404 || st === 403) ? "This key can't reach Rat-lab-saves."
      : 'Offline or GitHub busy. Will retry.';

    async function get() {
      const r = await gh('/contents/' + cfg.file);
      if (r.status === 404) { const t = await gh(''); if (!t.ok) throw t.status; sha = null; return null; }
      if (!r.ok) throw r.status;
      const j = await r.json(); sha = j.sha;
      return JSON.parse(b64d(j.content));
    }
    async function put(retry) {
      const data = snap(), now = Date.now();
      const body = JSON.stringify(Object.assign({
        message: cfg.name + ' save ' + new Date(now).toISOString(),
        content: b64e(JSON.stringify({ app: cfg.name, savedAt: now, data }))
      }, sha ? { sha } : {}));
      const r = await gh('/contents/' + cfg.file, { method: 'PUT', body, keepalive: body.length < 60000 });
      if ((r.status === 409 || r.status === 422) && !retry) { await get(); return put(true); }
      if (!r.ok) throw r.status;
      sha = (await r.json()).content.sha;
      s(P + 'h', hash(data)); s(P + 'at', String(now));
    }
    function soon() { if (!key()) return; clearTimeout(timer); timer = setTimeout(sync, 15000); }
    async function sync() {
      clearTimeout(timer); timer = null;
      if (!key() || busy) return; busy = true;
      try { if (sha === null) await get(); await put(); err = ''; }
      catch (e) { err = emsg(e); if (typeof e !== 'number' || e >= 500) soon(); }
      busy = false; ui();
    }
    function apply(r) {
      Object.keys(snap()).forEach(k => s(k, null));
      Object.entries(r.data || {}).forEach(([k, v]) => s(k, v));
      s(P + 'h', hash(r.data || {})); s(P + 'at', String(r.savedAt));
      location.reload();
    }
    function offerLoad(r) {
      return confirm(`Found a ${cfg.name} cloud save from ${fmt(r.savedAt)}. Load it onto this phone?\n\nCancel = keep this phone's data and replace the cloud copy.`);
    }
    async function pull() {
      if (!key()) return ui();
      try {
        const r = await get(); err = '';
        if (r && !synced()) { if (offerLoad(r)) return apply(r); return sync(); }
        if (r && !dirty() && r.savedAt > +(g(P + 'at') || 0)) return apply(r);
        if (!r || dirty()) return sync();
      } catch (e) { err = emsg(e); }
      ui();
    }
    async function connect(k) {
      k = (k || '').trim();
      if (!/^(github_pat_|ghp_)/.test(k)) { tell("That doesn't look like a GitHub key"); return; }
      s(KK, k); tell('Checking key…');
      try {
        const r = await get(); err = '';
        if (r && offerLoad(r)) return apply(r);
        await sync(); tell('Cloud save connected ✓');
      } catch (e) { s(KK, null); tell(emsg(e)); }
      ui();
    }
    async function loadNow() {
      try { const r = await get(); if (!r) { tell('No cloud save yet'); return; }
        if (confirm("Replace this phone's data with the cloud copy from " + fmt(r.savedAt) + '?')) apply(r);
      } catch (e) { tell(emsg(e)); }
    }
    function ui() {
      const box = document.getElementById(cfg.box); if (!box) return;
      const b = cfg.btn || '', pr = cfg.primary || '', at = +(g(P + 'at') || 0);
      if (!key()) {
        box.innerHTML = `<p class="hint" style="margin-top:0">Saves your data to your private Rat-lab-saves repo on GitHub, so nothing is lost if Safari clears or you switch phones. Copy your key, then tap Paste key.</p>
          <button class="${b} ${pr}" data-rlc="paste" style="width:100%;margin-top:10px">Paste key</button>
          <div style="display:flex;gap:8px;margin-top:10px"><input data-rlc="in" type="password" autocomplete="off" placeholder="or paste it here" style="flex:1;min-width:0;padding:12px;border-radius:12px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font-size:16px"><button class="${b}" data-rlc="typed">Save</button></div>`;
      } else {
        box.innerHTML = `<p class="hint" style="margin-top:0">${err ? `<span style="color:#ef6b6b">⚠ ${err}</span>` : `✓ Connected${at ? ' · last saved ' + fmt(at) : ''}`}</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px"><button class="${b}" data-rlc="now">Save now</button><button class="${b}" data-rlc="load">Load from cloud</button></div>
          <button data-rlc="off" style="background:none;border:0;color:inherit;opacity:.6;font-size:14px;margin-top:10px;padding:4px">Remove key from this phone</button>`;
      }
    }
    document.addEventListener('click', ev => {
      const t = ev.target.closest('[data-rlc]'); if (!t || t.tagName === 'INPUT') return;
      const a = t.dataset.rlc, box = document.getElementById(cfg.box);
      if (a === 'paste') (navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText() : Promise.reject())
        .then(connect).catch(() => tell('Paste into the box below instead'));
      if (a === 'typed') connect(box.querySelector('[data-rlc=in]').value);
      if (a === 'now') sync().then(() => tell(err || 'Saved to cloud'));
      if (a === 'load') loadNow();
      if (a === 'off' && confirm('Remove the key from this phone? Your cloud save stays on GitHub.')) { s(KK, null); ui(); }
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && key() && (timer || dirty())) sync(); });
    return { soon, sync, pull, ui };
  };
})();
