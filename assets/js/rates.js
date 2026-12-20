/* Kardeşler Gold — canlı altın ve döviz
   Ana kaynak: Truncgil Finans (ücretsiz, anahtarsız, CORS açık).
   Yedek: gold-api.com (ons) + open.er-api.com (USD/TRY) ile gram altın yaklaşık hesabı.
   Son başarılı veri localStorage'da saklanır; bağlantı yoksa o gösterilir. */
(() => {
  "use strict";

  const SOURCE = "https://finans.truncgil.com/today.json";
  const REFRESH_MS = 60_000;
  const CACHE_KEY = "kg-rates-v1";

  const GOLD = [
    { k: "gram-altin",        name: "Gram altın",        sub: "24 ayar, 1 gram", key: true },
    { k: "ceyrek-altin",      name: "Çeyrek altın",      sub: "1,75 gram" , key: true },
    { k: "yarim-altin",       name: "Yarım altın",       sub: "3,50 gram" },
    { k: "tam-altin",         name: "Tam altın",         sub: "7,00 gram" },
    { k: "cumhuriyet-altini", name: "Cumhuriyet altını", sub: "7,20 gram" },
    { k: "ata-altin",         name: "Ata altın" },
    { k: "22-ayar-bilezik",   name: "22 ayar bilezik",   sub: "gram" },
    { k: "18-ayar-altin",     name: "18 ayar altın",     sub: "gram" },
    { k: "14-ayar-altin",     name: "14 ayar altın",     sub: "gram" },
    { k: "gram-has-altin",    name: "Has altın",         sub: "995, gram" },
    { k: "ikibucuk-altin",    name: "İkibuçuk altın" },
    { k: "besli-altin",       name: "Beşli altın" },
    { k: "gumus",             name: "Gümüş",             sub: "gram" },
    { k: "ons",               name: "Ons altın",         sub: "dolar", usd: true },
  ];
  const FX = [
    { k: "USD", name: "Amerikan doları", sub: "USD", key: true },
    { k: "EUR", name: "Euro",            sub: "EUR", key: true },
    { k: "GBP", name: "İngiliz sterlini", sub: "GBP" },
    { k: "CHF", name: "İsviçre frangı",   sub: "CHF" },
    { k: "SAR", name: "Suudi riyali",     sub: "SAR" },
    { k: "AED", name: "BAE dirhemi",      sub: "AED" },
    { k: "JPY", name: "Japon yeni",       sub: "JPY" },
    { k: "RUB", name: "Rus rublesi",      sub: "RUB" },
  ];
  const TICKER = [
    ["gram-altin", "Gram"], ["ceyrek-altin", "Çeyrek"], ["yarim-altin", "Yarım"], ["tam-altin", "Tam"],
    ["cumhuriyet-altini", "Cumhuriyet"], ["22-ayar-bilezik", "22 ayar"], ["ons", "Ons"],
    ["USD", "Dolar"], ["EUR", "Euro"], ["GBP", "Sterlin"], ["gumus", "Gümüş"],
  ];
  const CALC = [
    ["gram-altin", "Gram altın (24 ayar)", "gram"],
    ["ceyrek-altin", "Çeyrek altın", "adet"],
    ["yarim-altin", "Yarım altın", "adet"],
    ["tam-altin", "Tam altın", "adet"],
    ["cumhuriyet-altini", "Cumhuriyet altını", "adet"],
    ["ata-altin", "Ata altın", "adet"],
    ["22-ayar-bilezik", "22 ayar bilezik", "gram"],
    ["18-ayar-altin", "18 ayar altın", "gram"],
    ["14-ayar-altin", "14 ayar altın", "gram"],
    ["USD", "Dolar", "adet"],
    ["EUR", "Euro", "adet"],
  ];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- Biçimleme ---------- */
  // "6.039,03" / "$3.652,55" / "%-1,05" → sayı
  const num = (v) => {
    if (v == null) return NaN;
    if (typeof v === "number") return v;
    const s = String(v).replace(/[^\d,.\-]/g, "").replace(/\./g, "").replace(",", ".");
    return parseFloat(s);
  };
  const fmt = (n, small) => {
    if (!isFinite(n)) return "—";
    const d = small ? 4 : n >= 1000 ? 2 : n >= 10 ? 2 : 4;
    return new Intl.NumberFormat("tr-TR", { minimumFractionDigits: d === 4 && n < 1 ? 4 : 2, maximumFractionDigits: d }).format(n);
  };
  const money = (n, usd) => (usd ? "$" : "") + fmt(n);
  const chgText = (c) => {
    if (!isFinite(c)) return { t: "", cls: "" };
    if (Math.abs(c) < 0.005) return { t: "● %0,00", cls: "flat" };
    const arrow = c > 0 ? "▲" : "▼";
    return { t: `${arrow} %${fmt(Math.abs(c)).replace(/0+$/, "").replace(/,$/, ",0")}`, cls: c > 0 ? "up" : "down" };
  };
  const timeText = (d) => d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

  /* ---------- Veri ---------- */
  function normalizeTruncgil(j) {
    const out = {};
    for (const [k, v] of Object.entries(j)) {
      if (!v || typeof v !== "object") continue;
      out[k] = { buy: num(v["Alış"]), sell: num(v["Satış"]), chg: num(v["Değişim"]) };
    }
    const d = j.Update_Date ? new Date(j.Update_Date.replace(" ", "T") + "+03:00") : new Date();
    return { data: out, at: isNaN(d) ? Date.now() : d.getTime(), approx: false };
  }

  async function fetchJSON(url, ms = 9000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  async function fromFallback() {
    const [g, fx] = await Promise.all([
      fetchJSON("https://api.gold-api.com/price/XAU"),
      fetchJSON("https://open.er-api.com/v6/latest/USD"),
    ]);
    const usdtry = fx.rates.TRY, eurtry = usdtry / fx.rates.EUR, gbptry = usdtry / fx.rates.GBP;
    const ons = g.price, gram = (ons * usdtry) / 31.1035;
    const row = (v) => ({ buy: v, sell: v, chg: NaN });
    return {
      data: {
        "gram-altin": row(gram), "gram-has-altin": row(gram * 0.995), ons: row(ons),
        USD: row(usdtry), EUR: row(eurtry), GBP: row(gbptry),
      },
      at: Date.now(), approx: true,
    };
  }

  async function load() {
    try {
      const j = await fetchJSON(SOURCE + "?t=" + Math.floor(Date.now() / 60000));
      return normalizeTruncgil(j);
    } catch (e) {
      try { return await fromFallback(); } catch (e2) { return null; }
    }
  }

  /* ---------- Çizim ---------- */
  let state = null;
  let prev = {};

  function rowHTML(item, d) {
    const r = d[item.k];
    if (!r) return "";
    const c = chgText(r.chg);
    return `<tr class="${item.key ? "is-key" : ""}" data-row="${item.k}">
      <td><span class="name">${item.name}${item.sub ? `<small>${item.sub}</small>` : ""}</span></td>
      <td>${money(r.buy, item.usd)}</td>
      <td class="sell">${money(r.sell, item.usd)}<span class="chg chg--in ${c.cls}">${c.t}</span></td>
      <td class="col-chg"><span class="chg ${c.cls}">${c.t}</span></td>
    </tr>`;
  }

  function skeleton(tbody, n) {
    tbody.innerHTML = Array.from({ length: n }, () => '<tr class="skel"><td>.</td><td>.</td><td>.</td><td class="col-chg">.</td></tr>').join("");
  }

  function render(s, fresh) {
    const d = s.data;
    $("#rows-altin").innerHTML = GOLD.map((i) => rowHTML(i, d)).join("");
    $("#rows-doviz").innerHTML = FX.map((i) => rowHTML(i, d)).join("");

    // tekil alanlar
    $$("[data-k]").forEach((el) => {
      const r = d[el.dataset.k];
      if (!r) { el.textContent = "—"; return; }
      if (el.dataset.f === "chg") {
        const c = chgText(r.chg); el.textContent = c.t; el.className = "chg " + c.cls; return;
      }
      const v = r[el.dataset.f];
      const txt = money(v, el.dataset.k === "ons");
      if (el.textContent !== txt) {
        el.textContent = txt;
        if (fresh && prev[el.dataset.k] !== undefined) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
      }
    });

    // şerit (kesintisiz akış için iki kez)
    const items = TICKER.filter(([k]) => d[k]).map(([k, label]) => {
      const r = d[k]; const c = chgText(r.chg);
      return `<span class="ticker__item">${label} <b>${money(r.sell, k === "ons")}</b> <span class="chg ${c.cls}">${c.t}</span></span>`;
    }).join("");
    $("#ticker").innerHTML = items + `<span aria-hidden="true" style="display:contents">${items}</span>`;

    const at = new Date(s.at);
    $$("[data-updated]").forEach((el) => (el.textContent = timeText(at)));
    $$(".live").forEach((el) => el.classList.toggle("is-stale", !fresh || s.approx));

    const note = $("#note");
    if (s.approx) {
      note.classList.add("is-warn");
      note.innerHTML = 'Ana veri kaynağına şu an ulaşılamadı; gram altın ons ve dolar kurundan <b>yaklaşık</b> hesaplandı. Kesin fiyat için arayın: <a href="tel:+903723238887">0372 323 88 87</a>';
    } else if (!fresh) {
      note.classList.add("is-warn");
      note.innerHTML = `İnternet bağlantısı yok; ${at.toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} tarihli son fiyatlar gösteriliyor.`;
    } else {
      note.classList.remove("is-warn");
      note.innerHTML = 'Fiyatlar piyasa verisidir, bilgi amaçlıdır. Mağaza alış ve satış fiyatı için bizi arayın: <a href="tel:+903723238887">0372 323 88 87</a>';
    }

    prev = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.sell]));
    calc();
  }

  async function refresh() {
    const s = await load();
    if (s) {
      state = s;
      if (!s.approx) try { localStorage.setItem(CACHE_KEY, JSON.stringify(s)); } catch (e) {}
      render(s, true);
    } else if (!state) {
      $("#ticker").innerHTML = '<span class="ticker__item">Piyasa verisine ulaşılamadı. Fiyat için: 0372 323 88 87</span>';
      $("#rows-altin").innerHTML = '<tr><td colspan="4">Fiyatlar şu an yüklenemedi. Biraz sonra tekrar deneyin ya da bizi arayın.</td></tr>';
    }
  }

  /* ---------- Hesaplayıcı ---------- */
  const cType = $("#c-type"), cQty = $("#c-qty");
  cType.innerHTML = CALC.map(([k, label]) => `<option value="${k}">${label}</option>`).join("");
  function calc() {
    if (!state) return;
    const [k, label, unit] = CALC.find((c) => c[0] === cType.value) || CALC[0];
    const q = Math.max(0, num(cQty.value.replace(".", ",")) || 0);
    const r = state.data[k];
    if (!r || !isFinite(r.buy)) { $("#c-val").textContent = "—"; $("#c-sub").textContent = "Bu cins için şu an veri yok."; return; }
    $("#c-val").textContent = fmt(q * r.buy) + " ₺";
    $("#c-sub").textContent = `${fmt(q).replace(/,00$/, "")} ${unit} ${label.toLowerCase()} × ${fmt(r.buy)} ₺`;
  }
  cType.addEventListener("change", calc);
  cQty.addEventListener("input", calc);
  cType.addEventListener("change", () => { cQty.step = CALC.find((c) => c[0] === cType.value)[2] === "adet" ? "1" : "0.5"; });

  /* ---------- Sekmeler ---------- */
  const tabs = $$('[role="tab"]');
  function select(tab) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on;
    });
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(t));
    t.addEventListener("keydown", (e) => {
      const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!n) return;
      const next = tabs[(i + n + tabs.length) % tabs.length]; select(next); next.focus();
    });
  });

  /* ---------- Menü ve başlık ---------- */
  const burger = $("#burger"), nav = $("#nav");
  burger.addEventListener("click", () => {
    const open = burger.getAttribute("aria-expanded") !== "true";
    burger.setAttribute("aria-expanded", open);
    burger.setAttribute("aria-label", open ? "Menüyü kapat" : "Menüyü aç");
    nav.classList.toggle("is-open", open);
    document.body.classList.toggle("menu-acik", open);
  });
  const closeMenu = () => {
    burger.setAttribute("aria-expanded", "false"); burger.setAttribute("aria-label", "Menüyü aç");
    nav.classList.remove("is-open"); document.body.classList.remove("menu-acik");
  };
  addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("is-open")) { closeMenu(); burger.focus(); } });
  matchMedia("(min-width: 900px)").addEventListener("change", (e) => { if (e.matches) closeMenu(); });
  nav.addEventListener("click", (e) => {
    /* Bir başlığa ya da menünün boş alanına dokununca menü kapanır */
    closeMenu();
  });
  const bar = $("#bar");
  const onScroll = () => bar.classList.toggle("is-solid", scrollY > 40);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  $("#yil").textContent = new Date().getFullYear();

  /* ---------- Başlat ---------- */
  skeleton($("#rows-altin"), 8); skeleton($("#rows-doviz"), 6);
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (cached && cached.data) { state = cached; render(cached, false); }
  } catch (e) {}
  refresh();
  let timer = setInterval(refresh, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    clearInterval(timer);
    if (!document.hidden) { refresh(); timer = setInterval(refresh, REFRESH_MS); }
  });
})();
