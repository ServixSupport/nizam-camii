// Ramazan imsakiyesi (kullanıcı isteği, 12-12-2026): menüde ana ekranın yanında; sadece Ramazan boyunca (ilk günden son güne).
// Veri: /api/vakit'in Diyanet günleri (bugünden 30 gün ileri): Ramazan girdiği gün ayın bütün günleri ve Bayram günü elde.
// Yeni Diyanet isteği yok: Diyanet'in hicri tarihi 9. ay (Ramazan) olan günler cihazda saklanır (nzm.imsakiye), geçmiş günler
// de listede kalır; Şevval'in 1'i Ramazan Bayramı. Her yıl kendiliğinden; Bayram günü sekme kalkar.
import { diyanetGunu, gunOlaylari, geriSayim, gunEkle } from './zaman.js';

const DEPO = 'nzm.imsakiye';
const RAMAZAN = 9;
/** Tablodaki vakitler (sırayla); Sabah (Fajr) imsakiyede yok, Diyanet'in imsakiyesindeki gibi */
const SUTUNLAR = ['Imsak', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

const ymdYap = (tarih) => { const [g, a, y] = String(tarih).split('.'); return `${y}-${String(a).padStart(2, '0')}-${String(g).padStart(2, '0')}`; };

/** Diyanet günlerinden Ramazan günleri, tarihe göre: [{ ymd, ham, gun (Ramazan'ın kaçıncı günü), yil (hicri) }] */
export function ramazanGunleri(gunler) {
  const out = [];
  for (const x of gunler) {
    if (!x || !x.date) continue;
    const h = diyanetGunu(x).hicri;
    if (h.ay === RAMAZAN && +h.gun > 0) out.push({ ymd: ymdYap(x.date), ham: x, gun: +h.gun, yil: String(h.yil) });
  }
  return out.sort((a, b) => a.ymd.localeCompare(b.ymd));
}

/** Ramazan Bayramı: Diyanet günlerinde Şevval'in 1'i (yoksa null) */
export function bayramGunu(gunler) {
  for (const x of gunler) {
    if (!x || !x.date) continue;
    const h = diyanetGunu(x).hicri;
    if (h.ay === RAMAZAN + 1 && +h.gun === 1) return ymdYap(x.date);
  }
  return null;
}

/** Saklı listeyle birleştirir (aynı hicri yıl); yeni yılın Ramazan'ı gelince eskisi atılır. Yeni veri eskisinin yerine geçer. */
export function imsakiyeBirlestir(eski, yeni, bayram = null) {
  const temiz = eski && Array.isArray(eski.gunler) ? eski : { yil: '', gunler: [], bayram: null };
  if (!yeni.length) return bayram && temiz.gunler.length && !temiz.bayram ? { ...temiz, bayram } : temiz;
  const yil = yeni[yeni.length - 1].yil;
  const ayniYil = temiz.yil === yil;
  const harita = new Map((ayniYil ? temiz.gunler : []).map((g) => [g.ymd, g]));
  for (const g of yeni) harita.set(g.ymd, g);
  return { yil, gunler: [...harita.values()].sort((a, b) => a.ymd.localeCompare(b.ymd)), bayram: bayram || (ayniYil ? temiz.bayram || null : null) };
}

/** Bayram günü: Diyanet'in Şevval 1'i; o gün henüz yoksa Ramazan'ın 30. gününden sonraki gün (Ramazan en çok 30 gün). */
export function bayramTarihi(v) {
  if (v.bayram) return v.bayram;
  const son = v.gunler[v.gunler.length - 1];
  return son && son.gun === 30 ? gunEkle(son.ymd, 1) : null;
}

export function imsakiyeOku() {
  try {
    const v = JSON.parse(localStorage.getItem(DEPO) || 'null');
    return v && Array.isArray(v.gunler) ? v : { yil: '', gunler: [] };
  } catch { return { yil: '', gunler: [] }; }
}
export function imsakiyeYaz(v) { try { localStorage.setItem(DEPO, JSON.stringify(v)); } catch { /* dolu veya kapalı */ } }

/** Sekme görünsün mü: bugün Ramazan (ilk günden son güne; kullanıcı isteği 12-12-2026: Ramazan girince). Bayram günü kalkar. */
export const imsakiyeAktif = (v, bugun) => v.gunler.some((g) => g.ymd === bugun);

const gunFarki = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/** Üstteki kart: Ramazan'a kaç gün; Ramazan'da kaçıncı gün ve iftara / imsaka kalan süre (her saniye). */
export function imsakiyeDurumu(v, simdi, bugun) {
  if (!v.gunler.length) return null;
  const ilk = v.gunler[0];
  if (bugun < ilk.ymd) return { tur: 'once', gun: gunFarki(bugun, ilk.ymd), ilk };
  const i = v.gunler.findIndex((g) => g.ymd === bugun);
  if (i < 0) return null;
  const olay = (g) => Object.fromEntries(gunOlaylari(diyanetGunu(g.ham), g.ymd).map((e) => [e.key, e.ms]));
  const o = olay(v.gunler[i]);
  if (simdi < o.Imsak) return { tur: 'imsak', gun: v.gunler[i].gun, kalan: o.Imsak - simdi };
  if (simdi < o.Maghrib) return { tur: 'iftar', gun: v.gunler[i].gun, kalan: o.Maghrib - simdi };
  const yarin = v.gunler[i + 1];
  return yarin ? { tur: 'imsak', gun: v.gunler[i].gun, kalan: olay(yarin).Imsak - simdi } : { tur: 'bitti', gun: v.gunler[i].gun };
}

const h = (etiket, ozellik = {}, ...cocuk) => {
  const e = document.createElement(etiket);
  for (const [k, x] of Object.entries(ozellik)) { if (k === 'metin') e.textContent = x; else e.setAttribute(k, x); }
  e.append(...cocuk.filter(Boolean));
  return e;
};

let _imza = '';
/**
 * Sayfayı çizer (veri, dil veya gün değişince; her saniye sadece sayaç: imsakiyeSayac).
 * @param {HTMLElement} kap  #imsakiye-icerik
 * @param {object} o  { v, bugun, L, locale }
 */
export function imsakiyeCiz(kap, { v, bugun, L, locale }) {
  const imza = JSON.stringify([v.yil, v.gunler.length, v.gunler.length && v.gunler[v.gunler.length - 1].ymd, bayramTarihi(v), bugun, locale]);
  if (imza === _imza && kap.children.length) return;
  _imza = imza;
  if (!v.gunler.length) { kap.replaceChildren(h('p', { class: 'im-bos', metin: L.imsakiyeYok })); return; }
  const tarih = (ymd, secenek) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...secenek }).format(new Date(`${ymd}T12:00:00Z`)).replace('.', '');
  const ilk = v.gunler[0];
  const yil = new Date(`${ilk.ymd}T12:00:00Z`).getUTCFullYear();
  const satirlar = v.gunler.map((g) => {
    const o = Object.fromEntries(gunOlaylari(diyanetGunu(g.ham), g.ymd).map((e) => [e.key, e.saat]));
    return h('tr', { class: g.ymd === bugun ? 'bugun' : '', 'data-ymd': g.ymd },
      h('th', { scope: 'row' }, h('b', { metin: String(g.gun) }), h('span', { metin: `${tarih(g.ymd, { day: 'numeric', month: 'short' })} ${tarih(g.ymd, { weekday: 'short' })}` })),
      ...SUTUNLAR.map((k) => h('td', { class: k === 'Imsak' || k === 'Maghrib' ? 'vurgulu' : '', metin: o[k] || '–' })));
  });
  // Ramazan Bayramı (Diyanet'in Şevval 1'i): tablonun en altında
  const bayram = bayramTarihi(v);
  if (bayram) {
    satirlar.push(h('tr', { class: 'bayram' }, h('td', { colspan: String(SUTUNLAR.length + 1),
      metin: L.bayramGunu(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${bayram}T12:00:00Z`))) })));
  }
  kap.replaceChildren(
    h('p', { class: 'im-alt', metin: `${v.yil} · ${yil} · Amsterdam` }),
    h('div', { class: 'im-kart', id: 'im-kart', role: 'status' }),
    h('div', { class: 'im-tablo-kap' },
      h('table', { class: 'im-tablo' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col', metin: L.imsakiyeGun }), ...L.imsakiyeSutun.map((s) => h('th', { scope: 'col', metin: s })))),
        h('tbody', {}, ...satirlar))),
    h('p', { class: 'im-not', metin: L.source }),
  );
}

/** Üstteki kartın yazısı (her saniye). */
export function imsakiyeSayac(kap, { v, simdi, bugun, L, locale }) {
  const kart = kap.querySelector('#im-kart');
  if (!kart) return;
  const d = imsakiyeDurumu(v, simdi, bugun);
  let ust = '', alt = '', sayi = '';
  if (d && d.tur === 'once') {
    ust = L.ramazanaKalan(d.gun);
    alt = L.ramazanBasi(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d.ilk.ymd}T12:00:00Z`)));
  } else if (d && (d.tur === 'imsak' || d.tur === 'iftar')) {
    ust = L.ramazanGunu(d.gun);
    alt = d.tur === 'iftar' ? L.iftaraKalan : L.imsakaKalan;
    sayi = geriSayim(d.kalan);
  } else if (d) {
    ust = L.ramazanGunu(d.gun);
  }
  const bayram = bayramTarihi(v);
  const bayramYazi = bayram ? L.bayramGunu(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${bayram}T12:00:00Z`))) : '';
  const imza = `${ust}|${alt}|${sayi}|${bayramYazi}`;
  if (kart.dataset.imza === imza) return;
  kart.dataset.imza = imza;
  // Ramazan'dan önce alt satır tarih (büyük harf değil); Ramazan'da "İftara kalan" + sayaç
  kart.replaceChildren(...[h('span', { class: 'im-ust', metin: ust }),
    alt ? h('span', { class: sayi ? 'im-etiket' : 'im-tarih', metin: alt }) : null,
    sayi ? h('span', { class: 'im-sayac', metin: sayi }) : null,
    bayramYazi ? h('span', { class: 'im-bayram', metin: bayramYazi }) : null].filter(Boolean));
}
