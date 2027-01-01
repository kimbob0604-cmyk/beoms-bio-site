// Beom's Bio 배포본의 자물쇠. 암호로 만든 열쇠로 화면 묶음을 풀어 그린다. publish.py 가 올릴 때만 쓴다(이 컴퓨터의 화면은 잠기지 않음).
(() => {
  const PAGE = document.currentScript.dataset.page;
  const net = window.fetch.bind(window), enc = new TextEncoder(), dec = new TextDecoder();
  const bytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  let key = null, map = null, mapAt = 0;
  const open = async (k, rel, b) =>
    new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: enc.encode(rel) }, k, b.slice(12)));
  const load = async (url) => {
    const r = await net(url, { cache: "no-store" });
    if (!r.ok) throw new Error("받지 못함 " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  };
  async function names(fresh) {
    if (!map || fresh || Date.now() - mapAt > 30000) {
      map = JSON.parse(dec.decode(await open(key, "map", await load("map?t=" + Date.now()))));
      mapAt = Date.now();
    }
    return map;
  }
  async function file(rel) { // 원래 경로로 찾는다. 없으면 null
    for (const fresh of [false, true]) {
      const name = (await names(fresh))[rel];
      if (!name) return null;
      try {
        const r = await net("b/" + name);
        if (r.ok) return await open(key, rel, new Uint8Array(await r.arrayBuffer()));
      } catch (e) {
        if (fresh) throw e;
      }
    }
    throw new Error("받지 못함");
  }
  async function unlock() {
    const lock = JSON.parse(dec.decode(await load("lock.json?t=" + Date.now()))), salt = bytes(lock.salt), chk = bytes(lock.check);
    const slot = "bio.key." + lock.salt.slice(0, 8), good = (k) => open(k, "check", chk).then(() => true, () => false);
    try {
      const saved = localStorage.getItem(slot);
      if (saved) {
        const k = await crypto.subtle.importKey("raw", bytes(saved), "AES-GCM", false, ["decrypt"]);
        if (await good(k)) return k;
      }
    } catch (e) { /* 저장 안 되는 브라우저 */ }
    return new Promise((done) => {
      const box = document.createElement("div");
      box.innerHTML = `<form style="max-width:320px;margin:22vh auto 0;padding:24px;font-family:'Pretendard Variable',-apple-system,sans-serif">
        <h1 style="font-size:20px;margin:0 0 6px">Beom's Bio</h1><p style="font-size:14px;margin:0 0 14px">암호를 넣으면 이 기기에 기억합니다.</p>
        <input type="password" autocomplete="current-password" aria-label="암호" style="width:100%;box-sizing:border-box;font-size:16px;padding:11px;border:1px solid #9AA4B2;border-radius:8px;background:#fff;color:#111">
        <button style="width:100%;margin-top:10px;font-size:16px;padding:11px;border:0;border-radius:8px;background:#15181D;color:#fff">열기</button>
        <p role="status" style="font-size:14px;min-height:20px"></p></form>`;
      document.body.appendChild(box);
      const input = box.querySelector("input"), say = box.querySelector("[role=status]");
      input.focus();
      box.querySelector("form").onsubmit = async (ev) => {
        ev.preventDefault();
        say.textContent = "확인 중";
        const base = await crypto.subtle.importKey("raw", enc.encode(input.value.trim()), "PBKDF2", false, ["deriveBits"]);
        const raw = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: lock.iter }, base, 256);
        const k = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
        if (!(await good(k))) return void (say.textContent = "암호가 맞지 않습니다.");
        try {
          localStorage.setItem(slot, btoa(String.fromCharCode(...new Uint8Array(raw))));
        } catch (e) { /* 이번만 */ }
        box.remove();
        done(k);
      };
    });
  }
  // 화면 코드는 고치지 않는다: data/ 를 받는 것만 가로채 잠긴 파일로 바꾼다. 여기 없는 것(장중 시세)은 공개된 범스보드에서 읽는다
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const m = /^(?:\.\/)?(data\/[^?#]+)(\?[^#]*)?$/.exec(url);
    if (!m) return net(input, init);
    const b = await file(m[1]);
    return b ? new Response(b, { status: 200, headers: { "Content-Type": "application/json" } }) : net("../beoms-dashboard/" + m[1] + (m[2] || ""), init);
  };
  document.addEventListener("click", (e) => { // PDF 도 잠겨 있으므로 풀어서 연다. 새 창은 누른 순간에 열어야 막히지 않는다
    const a = e.target.closest && e.target.closest("a[href]"), rel = a && a.getAttribute("href");
    if (!rel || !/^reports\/[\w.-]+\.pdf$/.test(rel)) return;
    e.preventDefault();
    const w = window.open("", "_blank");
    file(rel).then((b) => {
      const u = URL.createObjectURL(new Blob([b], { type: "application/pdf" }));
      if (w) w.location = u;
      else location.href = u;
    }).catch(() => {
      if (w) w.close();
      alert("리포트를 열지 못했습니다.");
    });
  });
  (async () => {
    try {
      key = await unlock();
      const p = JSON.parse(dec.decode(await file("page/" + PAGE)));
      document.title = p.title.replace(/&middot;/g, " ");
      document.body.innerHTML = p.body;
      for (const c of p.code) {
        const s = document.createElement("script");
        s.textContent = c;
        document.body.appendChild(s);
      }
    } catch (e) {
      const d = document.createElement("p");
      d.style.cssText = "margin:22vh auto 0;max-width:320px;font-size:15px";
      d.textContent = "화면을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요. (" + e.message + ")";
      document.body.replaceChildren(d);
    }
  })();
})();
