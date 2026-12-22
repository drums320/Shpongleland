/* drive.js - Google Drive videos: streamed by default, saved on this device only when the globe is tapped */
(() => {
  const $ = (t, p = {}, ...kids) => { const e = Object.assign(document.createElement(t), p); e.append(...kids); return e; };
  const load = () => { try { return JSON.parse(localStorage.getItem("driveVids")) || []; } catch { return []; } };
  const store = l => localStorage.setItem("driveVids", JSON.stringify(l));
  const dbp = new Promise((ok, no) => { const r = indexedDB.open("drivevids", 1); r.onupgradeneeded = () => r.result.createObjectStore("v"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const db = async (mode, fn) => { const d = await dbp; return new Promise((ok, no) => { const t = d.transaction("v", mode), q = fn(t.objectStore("v")); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
  const apiKey = ask => { let k = localStorage.getItem("driveKey"); if (!k || ask) { k = (prompt("Paste your Google API key", k || "") || "").trim() || k; if (k) localStorage.setItem("driveKey", k); } return k; };
  const API = "https://www.googleapis.com/drive/v3/files";
  const media = id => `${API}/${id}?alt=media&key=${encodeURIComponent(apiKey())}`;
  const get = async url => { const r = await fetch(url); if (!r.ok) throw Error(r.status === 404 ? "Not found. Is it shared as Anyone with the link?" : "Google returned error " + r.status + ". Check your API key."); return r.json(); };

  async function find(link) {
    const folder = link.match(/folders\/([\w-]+)/), file = link.match(/(?:\/d\/|[?&]id=)([\w-]+)/);
    const key = encodeURIComponent(apiKey());
    if (folder) {
      let out = [], page = "";
      do {
        const q = encodeURIComponent(`'${folder[1]}' in parents and mimeType contains 'video/' and trashed=false`);
        const j = await get(`${API}?q=${q}&fields=nextPageToken,files(id,name)&pageSize=1000&key=${key}&pageToken=${page}`);
        out.push(...j.files); page = j.nextPageToken || "";
      } while (page);
      return out;
    }
    if (!file) throw Error("That isn't a Drive link");
    const f = await get(`${API}/${file[1]}?fields=id,name,mimeType&key=${key}`);
    return f.mimeType.startsWith("video/") ? [f] : [];
  }

  document.head.append($("style", { textContent: `
    #dv{position:fixed;inset:0;z-index:95;background:#0b0b0f;overflow-y:auto;padding:calc(10px + env(safe-area-inset-top)) 10px 30px}
    body > #dv{position:fixed;z-index:95} #dv[hidden]{display:none}
    #dv .r{display:flex;gap:8px;margin-bottom:8px;align-items:center} #dv .r b{flex:1}
    #dv textarea{width:100%;background:#1b1b24;color:#fff;border:1px solid #2a2a3a;border-radius:8px;padding:10px;font:16px system-ui}
    #dv .g{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(165px,1fr))}
    #dv .c{position:relative;aspect-ratio:16/9;background:#1b1b24;border-radius:12px;overflow:hidden}
    #dv img,#dv video{width:100%;height:100%;object-fit:cover} #dv video{object-fit:contain;background:#000}
    #dv .c button{position:absolute;top:6px;padding:4px 8px;background:#000b}
    #dv .globe{right:6px;filter:grayscale(1);opacity:.7} #dv .globe.on{filter:none;opacity:1;background:#5b4bff}
    #dv .del{left:6px} #dv .n{position:absolute;left:0;right:0;bottom:0;padding:5px 8px;font-size:11px;background:#000a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
    body.dim #dv img{opacity:.2}` }));

  const box = $("textarea", { rows: 3, placeholder: "Paste Drive video links or a folder link, one per line" });
  const msg = $("div", { className: "r" }), grid = $("div", { className: "g" });
  const add = $("button", { className: "pri", textContent: "Add videos" });
  const pane = $("div", { id: "dv", hidden: true },
    $("div", { className: "r" }, $("b", { textContent: "Drive videos" }), $("button", { textContent: "API key", onclick: () => apiKey(true) }), $("button", { textContent: "Close", onclick: () => { pane.hidden = true; grid.replaceChildren(); } })),
    box, $("div", { className: "r" }, add), msg, grid);
  let urls = [];

  async function paint() {
    const saved = new Set(await db("readonly", s => s.getAllKeys()));
    urls.forEach(URL.revokeObjectURL); urls = [];
    grid.replaceChildren(...load().map(v => {
      const card = $("div", { className: "c" });
      const thumb = $("img", { src: `https://drive.google.com/thumbnail?id=${v.id}&sz=w400`, alt: "Play " + v.name, loading: "lazy" });
      thumb.onclick = async () => {
        const blob = await db("readonly", s => s.get(v.id));
        if (!blob && !apiKey()) return;
        const src = blob ? URL.createObjectURL(blob) : media(v.id);
        if (blob) urls.push(src);
        const vid = $("video", { src, controls: true, muted: true, autoplay: true, playsInline: true });
        vid.onerror = () => msg.textContent = navigator.onLine ? "This video couldn't play. Check its sharing and format." : "You're offline. Only globe videos play.";
        thumb.replaceWith(vid);
      };
      const globe = $("button", { className: "globe" + (saved.has(v.id) ? " on" : ""), textContent: "🌐", title: saved.has(v.id) ? "Remove offline copy" : "Save for offline" });
      globe.onclick = async () => {
        globe.disabled = true;
        try {
          if (saved.has(v.id)) { await db("readwrite", s => s.delete(v.id)); msg.textContent = "Offline copy removed"; }
          else {
            if (!apiKey()) return;
            msg.textContent = "Saving " + v.name + "...";
            const r = await fetch(media(v.id)); if (!r.ok) throw Error("Download failed (" + r.status + ")");
            const blob = await r.blob(); await db("readwrite", s => s.put(blob, v.id));
            msg.textContent = "Saved for offline";
          }
          await paint();
        } catch (e) { msg.textContent = e.message || "Couldn't save. The device may be out of space."; }
        finally { globe.disabled = false; }
      };
      const del = $("button", { className: "del", textContent: "✕", title: "Remove from list", onclick: async () => {
        if (!confirm("Remove this video from the app? It stays in Drive.")) return;
        await db("readwrite", s => s.delete(v.id)); store(load().filter(x => x.id !== v.id)); paint();
      } });
      card.append(thumb, globe, del, $("div", { className: "n", textContent: v.name }));
      return card;
    }));
  }

  add.onclick = async () => {
    const links = box.value.split(/\s+/).filter(Boolean);
    if (!links.length || !apiKey()) return;
    add.disabled = true; msg.textContent = "Adding...";
    const list = load(), failed = []; let n = 0, why = "";
    for (const l of links) {
      try { for (const f of await find(l)) if (!list.some(x => x.id === f.id)) { list.push({ id: f.id, name: f.name }); n++; } }
      catch (e) { failed.push(l); why = e.message; }
    }
    store(list); box.value = failed.join("\n"); add.disabled = false;
    msg.textContent = `Added ${n} video${n === 1 ? "" : "s"}` + (failed.length ? `. ${failed.length} link(s) failed: ${why}` : "");
    paint();
  };

  document.body.append(pane);
  const open = $("button", { textContent: "Drive", title: "Drive videos", onclick: () => { document.querySelectorAll("video").forEach(v => v.pause()); pane.hidden = false; paint(); } });
  document.getElementById("selBtn").before(open);
})();
