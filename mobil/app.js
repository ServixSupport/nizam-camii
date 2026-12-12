// Nizam Camii — mobil uygulama (Faz A: Ana ekran, Ayarlar; Faaliyetler/Programlar boş ekran).
// Vakitler SADECE /api/vakit'ten (parametresiz). Diyanet'e tarayıcıdan gidilmez (CLAUDE.md kural 2).
// Metinler her zaman textContent ile yazılır.
import {
  VAKITLER, amsParcalar, amsGun, gunEkle, diyanetAnahtari, diyanetGunu, aladhanGunu, aladhanAdresi,
  gunOlaylari, anDurumu, geriSayim, hicriYazi, kerahatDurumu, vakitSonu, AMS, KERAHAT_DK, KERAHAT_SECENEK,
} from './zaman.js';
import { METIN, DILLER, VARSAYILAN_DIL, ARAPCA } from './metin.js';
import { ekranlar } from './ekranlar.js';
import { bildirimler } from './bildirim.js';
import { gizlilikCiz } from './gizlilik.js';
import { yerelMi, platform, cami, apiAdresi, onizleme, SUNUCU } from './yerel.js';
import { yerelPlan, PLAN_GUN } from './yerel-plan.js';
import { yerelAyarlar } from './yerel-ayar.js';
import { gokFazi, gokYayCiz, zumrutCiz } from './tema-ciz.js';
import { temaOnizleme } from './tema-onizleme.js';
import { VURGULAR, tema1Oku, tema1Uygula, vurguSec, fotoSakla, fotoSil } from './tema1.js';
import { ramazanGunleri, imsakiyeBirlestir, imsakiyeOku, imsakiyeYaz, imsakiyeAktif, imsakiyeCiz, imsakiyeSayac } from './imsakiye.js';

// TV'nin anahtarları (vakitler, nizam-tema, nizam-sayac) kullanılmaz; hepsi "nzm." ile başlar.
const DEPO = { dil: 'nzm.dil', tema: 'nzm.tema', stil: 'nzm.stil', vakit: 'nzm.vakit', aladhan: 'nzm.aladhan', icerik: 'nzm.icerik', kerahat: 'nzm.kerahat' };
const SEKMELER = ['ana', 'imsakiye', 'faaliyetler', 'programlar', 'ayarlar', 'bildirimler', 'hatirlatma', 'sessiz', 'gizlilik'];
const BOS_ICERIK = { guncelleme: null, faaliyetler: [], programlar: [] };
const ICERIK_ARALIK = 2 * 60 * 1000;      // içerik en fazla 2 dakikada bir istenir (CDN de 2 dk tutar)
const SVGNS = 'http://www.w3.org/2000/svg';

const $ = (s, k = document) => k.querySelector(s);
const $$ = (s, k = document) => [...k.querySelectorAll(s)];
const oku = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const yaz = (k, v) => { try { localStorage.setItem(k, v); } catch { /* dolu veya kapalı */ } };
const jsonOku = (k) => { try { return JSON.parse(oku(k) || 'null'); } catch { return null; } };
const pad = (n) => String(n).padStart(2, '0');

// ---------------- durum ----------------
const durum = {
  dil: (() => { const d = oku(DEPO.dil); return METIN[d] ? d : VARSAYILAN_DIL; })(),
  // tasarım: 'liste' (Tema 1: yeşil desenli bant ve büyük vakit listesi), 'klasik' (Tema 2: kemer),
  // 'cini' (Tema 3, 09-11-2026: caminin fotoğrafı, karolu sayaç, oklu tarih). Kullanıcı isteği (11-11-2026): Tema 3 varsayılan; seçmeyenler de bunu görür.
  // 20-11-2026: Tema 2 (kemer) yerine 'gok' (gökyüzü, güneş yayı); 'zumrut' Tema 4. Eski 'klasik' kaydı Tema 2'ye geçer.
  // 12-12-2026 (kullanıcı isteği): yeşil desenli 'liste' kalktı (kaydı Tema 1'e döner); 'zumrut' artık Tema 3 (koyu, sistem renkleri).
  stil: onizleme || (() => { const s = oku(DEPO.stil); return s === 'klasik' ? 'gok' : ['gok', 'zumrut'].includes(s) ? s : 'cini'; })(),
  // kerahat süresi (dk; Ayarlar → Vakitler, 23-11-2026): güneş doğduktan sonra ve Akşam'dan önce
  kerahat: (() => { const n = Number(oku(DEPO.kerahat)); return KERAHAT_SECENEK.includes(n) ? n : KERAHAT_DK; })(),
  diyanet: new Map(),      // 'GG.AA.YYYY' → gün
  imsakiye: imsakiyeOku(), // Ramazan günleri (imsakiye.js)
  aladhan: new Map(),      // 'YYYY-MM-DD' → gün
  veriVar: false,
  hata: false,
  sonGetirme: 0,
  gun: null,               // ekrandaki Amsterdam günü
  olay: { dun: [], bugun: [], yarin: [] },
  icerik: BOS_ICERIK,
  icerikAlindi: 0,
};
const L = () => METIN[durum.dil];

// ---------------- veri ----------------
function diyanetYukle(days) {
  // 7 vaktin hepsi okunamayan gün "yok" sayılır: o gün Aladhan yedeği kullanılır (24-11-2026)
  const tam = (x) => { try { return gunOlaylari(diyanetGunu(x), '2026-01-15').length === VAKITLER.length; } catch { return false; } };
  durum.diyanet = new Map(days.filter((x) => x && x.date && tam(x)).map((x) => [x.date, x]));
  // Ramazan imsakiyesi (12-12-2026): Diyanet günlerindeki Ramazan günleri cihazda birikir
  durum.imsakiye = imsakiyeBirlestir(imsakiyeOku(), ramazanGunleri([...durum.diyanet.values()]));
  if (durum.imsakiye.gunler.length) imsakiyeYaz(durum.imsakiye);
}
function gunVerisi(ymd) {
  const x = durum.diyanet.get(diyanetAnahtari(ymd));
  if (x) return diyanetGunu(x);
  const a = durum.aladhan.get(ymd);
  return a ? aladhanGunu(a) : null;
}

(function depodanYukle() {
  const v = jsonOku(DEPO.vakit);
  if (v && Array.isArray(v.days)) diyanetYukle(v.days);
  const ic = jsonOku(DEPO.icerik);
  if (ic && ic.icerik && Array.isArray(ic.icerik.faaliyetler) && Array.isArray(ic.icerik.programlar)) { durum.icerik = ic.icerik; durum.icerikAlindi = ic.alindi || 0; }
  const a = jsonOku(DEPO.aladhan);
  if (a && typeof a === 'object') for (const [k, d] of Object.entries(a)) durum.aladhan.set(k, d);
})();

async function vakitGetir() {
  try {
    const r = await fetch(apiAdresi('/api/vakit'), { cache: 'no-store' });     // parametresiz: CDN cache anahtarı aynı kalsın
    const j = await r.json();
    if (j && j.available && Array.isArray(j.days) && j.days.length) {
      diyanetYukle(j.days);
      yaz(DEPO.vakit, JSON.stringify({ alindi: Date.now(), days: j.days }));
      return true;
    }
  } catch { /* internet yok: kayıtlı veriyle devam */ }
  return false;
}

// Aladhan yedeği: sadece Diyanet verisi olmayan gün için (TV ile aynı)
async function eksikleriTamamla(gunler) {
  const eksik = gunler.filter((g) => !durum.diyanet.has(diyanetAnahtari(g)) && !durum.aladhan.has(g));
  await Promise.all(eksik.map(async (g) => {
    try {
      const r = await fetch(aladhanAdresi(g));
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.data && j.data.timings) durum.aladhan.set(g, j.data);
    } catch { /* sessiz */ }
  }));
  if (eksik.length) {
    const sakla = {};                                   // sadece yakın günler saklanır
    for (const [k, d] of durum.aladhan) if (k >= gunEkle(durum.gun || amsGun(Date.now()), -2)) sakla[k] = d;
    yaz(DEPO.aladhan, JSON.stringify(sakla));
  }
}

async function icerikGetir(zorla) {
  if (onizleme) return;                                      // önizleme ağa gitmez: kayıtlı içerik
  if (!zorla && Date.now() - durum.icerikAlindi < ICERIK_ARALIK) return;
  try {
    const r = await fetch(apiAdresi('/api/icerik'), { cache: 'no-cache' });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !Array.isArray(j.faaliyetler) || !Array.isArray(j.programlar)) return;
    durum.icerik = j; durum.icerikAlindi = Date.now();
    yaz(DEPO.icerik, JSON.stringify({ alindi: durum.icerikAlindi, icerik: j }));
    ekranlariCiz();
  } catch { /* internet yok: kayıtlı içerikle devam */ }
}

// Programlar için vakitler: o günün verisi; tabloda veri olmayan günde en yakın günün vakitleri (yaklaşık)
const olaylar = (ymd) => gunOlaylari(gunVerisi(ymd), ymd);
function olaylarYaklasik(ymd) {
  const tam = olaylar(ymd);
  if (tam.length) return tam;
  let en = null, fark = Infinity;
  for (const k of durum.diyanet.keys()) {
    const [g, a, y] = k.split('.');
    const f = Math.abs(Date.UTC(+y, +a - 1, +g) - Date.UTC(...ymd.split('-').map((x, i) => (i === 1 ? +x - 1 : +x))));
    if (f < fark) { fark = f; en = k; }
  }
  return en ? gunOlaylari(diyanetGunu(durum.diyanet.get(en)), ymd) : [];
}

let _bildirimZamani = 0;
function bildir(metin) {
  let el = $('.bildirim');
  if (!el) { el = document.createElement('div'); el.className = 'bildirim'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = metin; el.classList.add('acik');
  clearTimeout(_bildirimZamani);
  _bildirimZamani = setTimeout(() => el.classList.remove('acik'), 2500);
}

// Faz D: bildirim ayarları ve ana ekrandaki ziller (sunucu hazır değilse hiç görünmez)
// Vakit girince ses (telefonun sesi veya Ezan 1 … 7): mağaza uygulamasında (Android; iPhone 24-11-2026'dan beri), tarayıcıda yok
const bld = bildirimler({ L, dil: () => durum.dil, bildir, kuruluMu: () => kuruluMu(), iosMu: () => iosMu(),
  yerel: cami, planDegisti: planGonderSonra, sesSecimi: yerelMi,
  zilliOnizleme: !!onizleme && window.parent.document.documentElement.classList.contains('zilli') });
// iPhone'da ses açıklaması farklı (en fazla 30 sn, sessiz modda duyulmaz)
if (yerelMi && platform === 'ios') $('#ip-ses').dataset.t = 'notifSesNotIos';
// Mağaza uygulaması: durum çubuğunda geri sayım, sessize alma, kilit ekranı (tarayıcıda yok)
const yerelAyar = yerelMi ? yerelAyarlar({ L, cami, platform, planDegisti: planGonderSonra, bildirimAcik: () => bld.ayar().aan }) : null;

// ---------------- mağaza uygulaması: telefonun kendi zamanlaması ----------------
// Plan (vakitler, bildirimler, sessiz dönemler) telefona verilir; telefon uygulama kapalıyken de uygular.
let _planZaman = 0;
function planGonderSonra() {
  if (!yerelMi) return;
  clearTimeout(_planZaman);
  _planZaman = setTimeout(planGonder, 300);
}
async function planGonder() {
  if (!yerelMi || !durum.veriVar) return;
  const bugun = amsGun(Date.now());
  const gunler = [];
  for (let i = 0; i < PLAN_GUN; i++) {
    const ymd = gunEkle(bugun, i);
    const o = olaylar(ymd);
    const g = gunVerisi(ymd);
    if (o.length) gunler.push({ ymd, olaylar: o, hicri: g && g.hicri ? hicriYazi(g.hicri, durum.dil) : '' });
  }
  const y = yerelAyar.ayar();
  const plan = yerelPlan({ gunler, bildirim: bld.ayar(), sessiz: y.sessiz, sayac: y.sayac, titresim: y.titresim, panelRenk: y.panelRenk, dil: durum.dil, t: L(), simdi: Date.now() });
  try { await cami.planKur({ plan }); } catch { /* telefon eklentisi yanıt vermedi: sonraki açılışta yeniden */ }
}

// Ayarlar → Tema: tam ekran canlı önizleme; Android'de geri tuşu önizlemeyi kapatır
const temaOn = temaOnizleme({ L, mevcut: () => durum.stil, sec: stilSec, telefon: yerelMi && platform === 'android' ? cami : null, geriGuncelle: () => geriGuncelle() });
$('#stil-ac').addEventListener('click', temaOn.ac);

const ekran = ekranlar({
  L, dil: () => durum.dil, icerik: () => durum.icerik, simdi: () => Date.now(),
  tablet: () => tabletMi.matches, olaylar, olaylarYaklasik, bildir, icerikVar: () => durum.icerikAlindi > 0,
  // mağaza uygulamasında takvim ve paylaş telefonun kendi pencereleriyle (WebView indirmez; Android 20-11-2026, iPhone 24-11-2026)
  telefon: yerelMi ? cami : null,
  adres: (yol) => (yerelMi ? SUNUCU : location.origin) + yol,
});

// imsakiye sekmesi: menüde sadece Ramazan yaklaşınca ve Ramazan boyunca; sayfa her dakika, sayaç her saniye
function imsakiyeGuncelle(saniye = false) {
  const bugun = amsGun(Date.now());
  $('.menu-oge[data-sekme="imsakiye"]').hidden = !imsakiyeAktif(durum.imsakiye, bugun);
  if (aktifSekme().sekme !== 'imsakiye') return;
  const kap = $('#imsakiye-icerik');
  const o = { v: durum.imsakiye, bugun, simdi: Date.now(), L: L(), locale: L().locale };
  if (!saniye) {
    const tarihler = [...durum.diyanet.keys()].map((k) => { const [g, a, y] = k.split('.'); return `${y}-${a}-${g}`; }).sort();
    imsakiyeCiz(kap, { ...o, pencereSonu: tarihler[tarihler.length - 1] || bugun });
  }
  imsakiyeSayac(kap, o);
}

function ekranlariCiz(ilk = false) {
  const { sekme, id } = aktifSekme();
  imsakiyeGuncelle();
  if (tabletMi.matches) ekran.kartlariCiz();
  if (sekme === 'faaliyetler') ekran.faaliyetleriCiz(ilk);
  if (sekme === 'faaliyet') ekran.detayCiz(id);
  if (sekme === 'programlar') ekran.programlariCiz(ilk);
}

let _yenileniyor = null;
function yenile() {
  if (onizleme) { olaylariKur(true); ciz(); ekranlariCiz(); return Promise.resolve(); }   // önizleme ağa gitmez: kayıtlı vakitler
  if (_yenileniyor) return _yenileniyor;
  _yenileniyor = (async () => {
    await vakitGetir();
    const bugun = amsGun(Date.now());
    await eksikleriTamamla([bugun, gunEkle(bugun, 1)]);
    durum.sonGetirme = Date.now();
    olaylariKur(true);
    ciz();
    ekranlariCiz();
    planGonderSonra();
  })().finally(() => { _yenileniyor = null; });
  return _yenileniyor;
}

function olaylariKur(zorla) {
  const bugun = amsGun(Date.now());
  if (!zorla && bugun === durum.gun) return;
  if (bugun !== durum.gun) _gunKayma = 0;                    // yeni gün: Tema 3'ün tarihi bugüne döner
  durum.gun = bugun;
  durum.olay = {
    dun: gunOlaylari(gunVerisi(gunEkle(bugun, -1)), gunEkle(bugun, -1)),
    bugun: gunOlaylari(gunVerisi(bugun), bugun),
    yarin: gunOlaylari(gunVerisi(gunEkle(bugun, 1)), gunEkle(bugun, 1)),
  };
  durum.veriVar = durum.olay.bugun.length === VAKITLER.length;
  _tarihImza = '';
}

// ---------------- Ayarlar: açıklamalar "?" düğmesinin arkasında (kullanıcı isteği, 11-11-2026) ----------------
// Dokununca açıklama ayarın altında açılır; tekrar dokununca, Esc ile ya da başka bir "?" açılınca kapanır.
function ipucuKapat(haric) {
  for (const b of $$('.ipucu[aria-expanded="true"]')) {
    if (b === haric) continue;
    b.setAttribute('aria-expanded', 'false');
    $(`#${b.getAttribute('aria-controls')}`).hidden = true;
  }
}
for (const b of $$('.ipucu')) {
  b.addEventListener('click', () => {
    const ac = b.getAttribute('aria-expanded') !== 'true';
    ipucuKapat(b);
    b.setAttribute('aria-expanded', String(ac));
    $(`#${b.getAttribute('aria-controls')}`).hidden = !ac;
  });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') ipucuKapat(null); });

// ---------------- dil ----------------
function metinleriYaz() {
  gizlilikCiz($('#s-gizlilik'), durum.dil);
  const t = L();
  document.documentElement.lang = durum.dil;
  document.title = t.appAd;
  $('link[rel="manifest"]').setAttribute('href', `/mobil/manifest-${durum.dil}.webmanifest`);
  $('meta[name="apple-mobile-web-app-title"]').setAttribute('content', t.appAd);
  for (const el of $$('[data-t]')) el.textContent = t[el.dataset.t];
  if (yerelAyar) yerelAyar.ciz();
  for (const el of $$('[data-t-aria]')) el.setAttribute('aria-label', t[el.dataset.tAria]);
  for (const el of $$('[data-t-alt]')) el.setAttribute('alt', t[el.dataset.tAlt]);
  for (const b of $$('.ipucu')) b.setAttribute('aria-label', `${t.uitleg}: ${$(`#${b.dataset.ipAd}`).textContent}`);

  // dil: açılır liste (kullanıcı isteği, 12-12-2026)
  const dil = $('#dil-secim');
  if (!dil.options.length) {
    dil.append(...DILLER.map(([k, ad]) => Object.assign(document.createElement('option'), { value: k, textContent: ad, lang: k })));
    dil.addEventListener('change', () => dilSec(dil.value));
  }
  dil.value = durum.dil;
  tema1Ciz();
  $('#stil-ad').textContent = t[{ gok: 'stilGok', cini: 'stilCini', zumrut: 'stilZumrut' }[durum.stil]];
  kerahatSecimi();
  document.documentElement.style.setProperty('--t4Sonraki', JSON.stringify(t.t4Sonraki));   // Tema 4: "Sıradaki" rozeti (CSS)
  _tarihImza = ''; _satirImza = ''; _gunImza = '';
  bld.ciz();
}

// ---------------- Tema 1: arka plan ve vurgu rengi (tema1.js; kullanıcı isteği 12-12-2026) ----------------
let t1 = tema1Oku();
tema1Uygula(document.documentElement, t1);
const TIK = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function t1Degisti() { t1 = tema1Oku(); tema1Uygula(document.documentElement, t1); tema1Ciz(); }
function tema1Ciz() {
  const t = L();
  const goster = durum.stil === 'cini';
  $('#t1-zemin-satir').hidden = !goster;
  $('#t1-vurgu-satir').hidden = !goster;
  const renk = $('#t1-renkler');
  if (!renk.children.length) {
    $('#t1-foto-sec').addEventListener('click', () => $('#t1-foto').click());
    $('#t1-foto-kaldir').addEventListener('click', () => { fotoSil(); $('#t1-mesaj').hidden = true; t1Degisti(); });
    $('#t1-foto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      let ok = false;
      try { ok = await fotoSakla(f); } catch { ok = false; }
      const m = $('#t1-mesaj');
      m.hidden = ok; m.textContent = ok ? '' : L().t1FotoHata;
      t1Degisti();
    });
    renk.append(...Object.entries(VURGULAR).map(([k, [ana]]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 't1-renk'; b.dataset.renk = k;
      b.style.setProperty('--r', ana);
      b.addEventListener('click', () => { vurguSec(k); t1Degisti(); });
      return b;
    }));
  }
  const kendi = t1.zemin === 'kendi' && t1.foto;
  $('#t1-onizleme').style.backgroundImage = kendi ? `url("${t1.foto}")` : '';
  $('#t1-foto-kaldir').hidden = !kendi;
  for (const b of renk.children) {
    const secili = t1.vurgu === b.dataset.renk;
    b.setAttribute('aria-pressed', String(secili));
    b.setAttribute('aria-label', t.t1VurguAd[b.dataset.renk]);
    b.innerHTML = secili ? TIK : '';
  }
}

// kerahat süresi seçimi (Ayarlar → Vakitler; kullanıcı isteği 23-11-2026)
function kerahatSecimi() {
  const sec = $('#kerahat-sure');
  if (!sec.options.length) {
    sec.append(...KERAHAT_SECENEK.map((n) => Object.assign(document.createElement('option'), { value: String(n) })));
    sec.addEventListener('change', () => {
      durum.kerahat = Number(sec.value);
      yaz(DEPO.kerahat, sec.value);
      ciz();
    });
  }
  for (const o of sec.options) o.textContent = `${o.value} ${L().notifMin}`;
  sec.value = String(durum.kerahat);
}

function dilSec(k) {
  if (!METIN[k]) return;
  durum.dil = k; yaz(DEPO.dil, k);
  metinleriYaz(); ciz(); ekranlariCiz(); kurulumKartiCiz();
  bld.dilDegisti();
  planGonderSonra();                                          // sayaç ve sessiz notu yeni dilde
}
// telefonun üst çubuğu sayfanın zemin rengini alsın (tema değişince)
// "rgb(31, 78, 140)" → "#1f4e8c" (Android'in renk okuyucusu sadece #RRGGBB anlar; Tema 2'nin gökyüzü renkleri rgb gelir)
const hexRenk = (c) => { const m = String(c).match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/); return m ? '#' + m.slice(1, 4).map((x) => Math.round(+x).toString(16).padStart(2, '0')).join('') : String(c).trim(); };
function durumCubugu() {
  const stil = getComputedStyle(document.documentElement);
  // Tema 2: alt çubuk menünün (gökyüzünün koyu alt rengi), üst çubuk gökyüzünün üst rengi (kullanıcı isteği, 12-12-2026)
  const zemin = hexRenk(stil.getPropertyValue(document.documentElement.dataset.stil === 'gok' ? '--gokAlt' : '--ground'));
  const ust = hexRenk(stil.getPropertyValue('--ustZemin')) || zemin;
  if (ust) $('meta[name="theme-color"]').setAttribute('content', ust);
  // mağaza uygulaması: üst ve alt sistem çubuğu temaya göre (açık temada koyu simgeler, koyu temada açık)
  if (yerelMi) cami.cubuklar({ koyu: ['gok', 'zumrut'].includes(document.documentElement.dataset.stil), zemin }).catch(() => {});
}
function stilSec(k) {
  durum.stil = k; yaz(DEPO.stil, k);
  document.documentElement.dataset.stil = k;
  _gunKayma = 0;
  durumCubugu();
  metinleriYaz(); ciz(); anaSigdir();
  if (yerelMi) yerelAyar.ciz();
}
// Sabit temalar (kullanıcı isteği, 20-11-2026): Otomatik / Açık / Koyu seçimi kaldırıldı; her tema kendi (açık) haliyle.
// Koyu renkler CSS'te duruyor (data-tema="gece"): ileride ayrı, sabit tema olarak kullanılabilir.
function temaUygula() {
  if (document.documentElement.dataset.tema !== 'gunduz') {
    document.documentElement.dataset.tema = 'gunduz';
    durumCubugu();
  }
}

// ---------------- sekmeler ----------------
const ALT_SAYFALAR = ['bildirimler', 'hatirlatma', 'sessiz', 'gizlilik'];     // Ayarlar'ın alt sayfaları: geri tuşu Ayarlar'a döner
function aktifSekme() {
  const ad = decodeURIComponent(location.hash.replace('#', ''));
  const m = ad.match(/^faaliyet\/(f-[a-z0-9]{4,12})$/);
  if (m) return { sekme: 'faaliyet', id: m[1], menu: 'faaliyetler' };
  const sekme = SEKMELER.includes(ad) ? ad : 'ana';
  // namaz vakti bildirimleri (19-11-2026), sessize alma ve gizlilik (20-11-2026) Ayarlar'ın alt sayfaları
  return { sekme, id: null, menu: ALT_SAYFALAR.includes(sekme) ? 'ayarlar' : sekme };
}

// ---------------- Android geri tuşu (kullanıcı isteği, 19-11-2026) ----------------
// Faaliyet detayından listeye, bildirim ayarlarından Ayarlar'a, diğer sekmelerden ana ekrana; ana ekrandayken uygulama kapanır.
// Tema önizlemesi açıkken önizlemeyi kapatır (tema-onizleme.js).
const geriTusu = yerelMi && platform === 'android';
function geriGuncelle() {
  if (!geriTusu) return;
  const acik = !!document.querySelector('dialog[open]') || aktifSekme().sekme !== 'ana';
  cami.geriYakala({ acik }).catch(() => {});
}
if (geriTusu) {
  // capture: önizlemenin dinleyicisinden önce (önizleme açıksa sadece o kapansın)
  document.addEventListener('camiGeri', () => {
    if (document.querySelector('dialog[open]')) return;
    const { sekme } = aktifSekme();
    if (sekme === 'faaliyet') location.hash = '#faaliyetler';
    else if (ALT_SAYFALAR.includes(sekme)) location.hash = '#ayarlar';
    else if (sekme !== 'ana') location.hash = '#ana';
  }, { capture: true });
}
// Ayarlar'ın alt sayfasından dönünce Ayarlar kaldığı yerden devam eder (kullanıcı isteği, 12-12-2026); diğer geçişlerde en üst
let _oncekiSekme = null;
const _kaydirma = {};
function sekmeGoster() {
  const { sekme, menu } = aktifSekme();
  if (_oncekiSekme) _kaydirma[_oncekiSekme] = window.scrollY;
  const geriDonus = sekme === 'ayarlar' && ALT_SAYFALAR.includes(_oncekiSekme);
  _oncekiSekme = sekme;
  _gunKayma = 0;                                             // Tema 3: ana ekrana dönünce bugün
  for (const s of $$('main > .sekme')) s.hidden = s.dataset.sekme !== sekme;
  for (const a of $$('.menu-oge')) {
    if (a.dataset.sekme === menu) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  ekranlariCiz(true);
  window.scrollTo(0, geriDonus ? _kaydirma.ayarlar || 0 : 0);
}

// ---------------- kemer (SVG) ----------------
const YOL = 'M16 348 V200 A190 190 0 0 1 150 18.4 A190 190 0 0 1 284 200 V348';
const IC_YOL = 'M26 348 V202 A180 180 0 0 1 150 28.9 A180 180 0 0 1 274 202 V348';
const OLCU = {
  telefon: { ic: 1, nokta: 2, ilerleme: 3, sus: 1.2, r: 5, rs: 2, halka: 9, halkaS: 2.5, halkaIc: 3.5,
    hale: 20, gunes: 11, gunesS: 2.5, ayHale: 17, ay: 10, ayKes: 8.5, ayDx: 4.5, ayDy: -3.5 },
  tablet: { ic: 0.8, nokta: 1.6, ilerleme: 2.4, sus: 1, r: 4, rs: 1.6, halka: 7.5, halkaS: 2, halkaIc: 3,
    hale: 17, gunes: 9, gunesS: 2, ayHale: 14.5, ay: 8.5, ayKes: 7.2, ayDx: 3.8, ayDy: -3 },
};
const YILDIZLAR = [[88, 96, 1.4, 'nz-tw'], [212, 84, 1.2, 'nz-tw2'], [62, 168, 1, 'nz-tw'], [240, 190, 1.3, 'nz-tw2'], [128, 120, 0.9, 'nz-tw'], [186, 138, 1, 'nz-tw2']];

const svgEl = (ad, attr = {}, ebeveyn) => {
  const e = document.createElementNS(SVGNS, ad);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
  if (ebeveyn) ebeveyn.appendChild(e);
  return e;
};
const tabletMi = matchMedia('(min-width: 768px)');
const K = {};      // kemer elemanları

function kemerKur() {
  const o = tabletMi.matches ? OLCU.tablet : OLCU.telefon;
  const svg = $('.kemer-svg');
  svg.replaceChildren();
  const defs = svgEl('defs', {}, svg);
  const g = svgEl('linearGradient', { id: 'nzGok', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  svgEl('stop', { offset: 0, class: 'k-gok1' }, g);
  svgEl('stop', { offset: 1, class: 'k-gok2' }, g);
  svgEl('path', { d: YOL + ' Z', class: 'k-govde' }, svg);
  const yildiz = svgEl('g', { class: 'k-yildizlar' }, svg);
  for (const [cx, cy, r, c] of YILDIZLAR) svgEl('circle', { cx, cy, r, class: c }, yildiz);
  svgEl('path', { d: IC_YOL, class: 'k-ic', 'stroke-width': o.ic }, svg);
  K.yol = svgEl('path', { d: YOL, pathLength: 1000, class: 'k-noktali', 'stroke-width': o.nokta }, svg);
  K.ilerleme = svgEl('path', { d: YOL, pathLength: 1000, class: 'k-ilerleme', 'stroke-width': o.ilerleme, 'stroke-dasharray': '0 1000' }, svg);
  const sus = svgEl('g', { transform: 'translate(150 70)', class: 'k-sus', 'stroke-width': o.sus }, svg);
  svgEl('rect', { x: -9, y: -9, width: 18, height: 18 }, sus);
  svgEl('rect', { x: -9, y: -9, width: 18, height: 18, transform: 'rotate(45)' }, sus);
  K.noktalar = svgEl('g', {}, svg);
  K.gok = svgEl('g', {}, svg);
  K.o = o;
  K.uzunluk = K.yol.getTotalLength();
  _kemerImza = '';
}
tabletMi.addEventListener('change', () => { kemerKur(); ciz(); ekranlariCiz(); });

function nokta(oran) {
  const p = K.yol.getPointAtLength(Math.min(1, Math.max(0, oran)) * K.uzunluk);
  return { x: +p.x.toFixed(1), y: +p.y.toFixed(1) };
}

let _kemerImza = '';
function kemerCiz(kemer) {
  const o = K.o;
  K.ilerleme.setAttribute('stroke-dasharray', kemer ? `${(kemer.oran * 1000).toFixed(1)} 1000` : '0 1000');
  // noktalar ve gök cismi sadece durum değişince yeniden kurulur; konum her saniye güncellenir
  const imza = kemer ? kemer.mod + kemer.gok + kemer.noktalar.map((n) => n.key + n.durum + n.oran.toFixed(4)).join() : '';
  if (imza !== _kemerImza) {
    _kemerImza = imza;
    K.noktalar.replaceChildren();
    K.gok.replaceChildren();
    if (!kemer) return;
    for (const n of kemer.noktalar) {
      const { x, y } = nokta(n.oran);
      if (n.durum === 'siradaki') {
        svgEl('circle', { cx: x, cy: y, r: o.halka, class: 'k-halka', 'stroke-width': o.halkaS, 'data-key': n.key, 'data-durum': n.durum }, K.noktalar);
        svgEl('circle', { cx: x, cy: y, r: o.halkaIc, class: 'k-halka-ic' }, K.noktalar);
      } else {
        svgEl('circle', { cx: x, cy: y, r: o.r, class: n.durum === 'gecti' ? 'k-gecti' : 'k-gelecek', 'stroke-width': o.rs, 'data-key': n.key, 'data-durum': n.durum }, K.noktalar);
      }
    }
    if (kemer.gok === 'gunes') {
      K.hale = svgEl('circle', { r: o.hale, class: 'k-hale nz-halo' }, K.gok);
      K.cisim = svgEl('circle', { r: o.gunes, class: 'k-gunes', 'stroke-width': o.gunesS, 'data-gok': 'gunes' }, K.gok);
      K.kes = null;
    } else {
      K.hale = svgEl('circle', { r: o.ayHale, class: 'k-ay-hale' }, K.gok);
      K.cisim = svgEl('circle', { r: o.ay, class: 'k-ay', 'data-gok': 'ay' }, K.gok);
      K.kes = svgEl('circle', { r: o.ayKes, class: 'k-ay-kes' }, K.gok);
    }
  }
  if (!kemer) return;
  const { x, y } = nokta(kemer.oran);
  for (const e of [K.hale, K.cisim]) { e.setAttribute('cx', x); e.setAttribute('cy', y); }
  if (K.kes) {
    K.kes.setAttribute('cx', (x + o.ayDx).toFixed(1));
    K.kes.setAttribute('cy', (y + o.ayDy).toFixed(1));
    // hilalin iç rengi, gökyüzü geçişinin o yüksekliğindeki rengi olsun
    K.kes.style.fill = `color-mix(in srgb, var(--sky2) ${Math.round((y / 360) * 100)}%, var(--sky1))`;
  }
}

// ---------------- vakit listesi ----------------
const YILDIZ_IKON = '<svg viewBox="0 0 16 16"><g fill="currentColor"><rect x="3" y="3" width="10" height="10"/><rect x="3" y="3" width="10" height="10" transform="rotate(45 8 8)"/></g></svg>';
let _satirImza = '';
function satirlariCiz(satirlar) {
  const ul = $('.vakitler');
  if (ul.children.length !== VAKITLER.length) {
    ul.replaceChildren(...VAKITLER.map((key, i) => {
      const li = document.createElement('li');
      li.className = 'vakit'; li.dataset.key = key; li.style.animationDelay = `${(0.05 * i).toFixed(2)}s`;
      li.innerHTML = '<span class="v-ikon" aria-hidden="true"></span>'
        + '<span class="v-metin"><span class="v-ad"></span><span class="v-simdi" hidden></span><span class="v-ar" lang="ar" dir="rtl"></span></span>'
        + '<span class="v-saat"></span>'
        + '<button type="button" class="v-zil" hidden></button>';
      li.querySelector('.v-zil').addEventListener('click', () => bld.zil(key));
      return li;
    }));
    bld.ciz();
    ul.classList.add('ilk');
    setTimeout(() => ul.classList.remove('ilk'), 1200);
  }
  const imza = durum.dil + satirlar.map((s) => s.key + s.saat + s.durum + s.simdi).join();
  if (imza === _satirImza) return;
  _satirImza = imza;
  const t = L();
  for (const li of ul.children) {
    const s = satirlar.find((x) => x.key === li.dataset.key);
    li.hidden = !s;
    if (!s) continue;
    li.className = `vakit ${s.durum}${s.simdi ? ' simdi' : ''}`;
    $('.v-ad', li).textContent = t.names[s.key];
    $('.v-ar', li).textContent = ARAPCA[s.key];
    $('.v-saat', li).textContent = s.saat;
    const sm = $('.v-simdi', li);
    sm.hidden = !s.simdi; sm.textContent = t.simdi;
    const ikon = $('.v-ikon', li);
    if (s.durum === 'siradaki') ikon.innerHTML = YILDIZ_IKON;
    else if (s.simdi) ikon.innerHTML = '<span class="v-nokta"></span>';
    else ikon.replaceChildren();
    ikon.style.color = 'var(--coral)';
  }
}

// ---------------- tarih satırı ----------------
let _tarihImza = '';
function tarihCiz(simdi) {
  const imza = durum.dil + durum.gun;
  if (imza === _tarihImza) return;
  _tarihImza = imza;
  const t = L();
  const p = {};
  for (const x of new Intl.DateTimeFormat(t.locale, { timeZone: AMS, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date(simdi))) p[x.type] = x.value;
  $('.miladi').textContent = `${p.weekday} · ${p.day} ${p.month} ${p.year}`.toLocaleUpperCase(t.locale);
  const g = gunVerisi(durum.gun);
  $('.hicri').textContent = g ? hicriYazi(g.hicri, durum.dil) : ' ';
  const k = {};
  for (const x of new Intl.DateTimeFormat(t.locale, { timeZone: AMS, day: 'numeric', month: 'short', year: 'numeric' }).formatToParts(new Date(simdi))) k[x.type] = x.value;
  const miladiKisa = `${k.day} ${String(k.month).replace(/\.$/, '')} ${k.year}`;
  $('.tarih-kisa').textContent = g ? `${hicriYazi(g.hicri, durum.dil)} • ${miladiKisa}` : miladiKisa;
}

// ---------------- Tema 1 ve 3: oklu tarih ----------------
// Oklarla başka günlerin vakitlerine bakılır (eldeki veri kadar); sayaç hep bugünün. Sekme değişince ve yeni günde bugüne döner.
let _gunKayma = 0;
let _gunImza = '';
const gunVar = (kayma) => olaylar(gunEkle(durum.gun, kayma)).length === VAKITLER.length;
function gunGezCiz() {
  const ymd = gunEkle(durum.gun, _gunKayma);
  const imza = durum.dil + ymd + durum.diyanet.size + '/' + durum.aladhan.size;
  if (imza === _gunImza) return;
  _gunImza = imza;
  const t = L();
  const p = {};
  for (const x of new Intl.DateTimeFormat(t.locale, { timeZone: AMS, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date(`${ymd}T12:00:00Z`))) p[x.type] = x.value;
  $('#gun-miladi').textContent = `${p.weekday.charAt(0).toLocaleUpperCase(t.locale)}${p.weekday.slice(1)} ${p.day} ${p.month} ${p.year}`;
  const g = gunVerisi(ymd);
  $('#gun-hicri').textContent = g ? hicriYazi(g.hicri, durum.dil) : ' ';
  $('#gun-onceki').disabled = !gunVar(_gunKayma - 1);
  $('#gun-sonraki').disabled = !gunVar(_gunKayma + 1);
}
for (const [id, adim] of [['#gun-onceki', -1], ['#gun-sonraki', 1]]) {
  $(id).addEventListener('click', () => { _gunKayma += adim; ciz(); });
}
// sayaç karolarda: "1:26:57" → 01 26 57

const cihazAmsterdam = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone === AMS; } catch { return true; } })();

// ---------------- her saniye ----------------
function ciz() {
  const simdi = Date.now();
  olaylariKur(false);
  tarihCiz(simdi);

  gunGezCiz();   // bütün temalarda oklu tarih (20-11-2026)

  const notEl = $('.ams-not');
  if (!cihazAmsterdam) {
    const p = amsParcalar(simdi);
    notEl.hidden = false;
    notEl.textContent = L().amsterdamSaati(`${pad(p.h)}:${pad(p.mi)}`);
  }

  const t = L();
  const mesaj = $('.durum-mesaj');
  if (!durum.veriVar) {
    temaUygula();
    $('.kalan-etiket').textContent = ' ';
    $('.sira-etiket').textContent = t.vaktinCikmasina;
    $('.sayac').textContent = '–:––:––';
    $('.sira-ad').textContent = ' '; $('.sira-saat').textContent = ''; $('.sira-ar').textContent = '';
    $('.vakitler').replaceChildren(); _satirImza = '';
    kemerCiz(null);
    kerahatCiz(simdi, false);
    mesaj.hidden = false;
    mesaj.textContent = durum.hata ? t.hata : t.yukleniyor;
    return;
  }
  mesaj.hidden = true;

  const d = anDurumu(simdi, durum.olay.bugun, durum.olay.yarin, durum.olay.dun);
  temaUygula();
  satirlariCiz(_gunKayma ? olaylar(gunEkle(durum.gun, _gunKayma)).map((e) => ({ ...e, durum: 'gelecek', simdi: false })) : d.satirlar);
  kemerCiz(d.kemer);
  if (d.siradaki) {
    $('.kalan-etiket').textContent = t.kalan(d.siradaki.key);
    $('.sayac').textContent = geriSayim(d.kalan);
    $('.sira-ad').textContent = t.names[d.siradaki.key];
    $('.sira-saat').textContent = d.siradaki.saat;
    $('.sira-ar').textContent = ARAPCA[d.siradaki.key];
  } else {                                                   // eldeki verinin sonu (yarının vakitleri yok)
    $('.kalan-etiket').textContent = ' ';
    $('.sayac').textContent = '–:––:––';
    $('.sira-ad').textContent = ' '; $('.sira-saat').textContent = ''; $('.sira-ar').textContent = '';
  }
  // Tema 1 ve Tema 3 (20-11-2026, örnek resme göre): "Vaktin çıkmasına": sayaç içinde bulunulan vaktin bitişine;
  // İmsak → Sabah namazı "Sabah namazına", Güneş → Öğle "Öğle namazına". Tema 3'te altında sıradaki vakit ve saati.
  const vs = document.documentElement.dataset.stil === 'cini' ? vakitSonu(simdi, durum.olay.bugun, durum.olay.yarin) : null;
  $('.sira-etiket').textContent = vs && vs.tur === 'giris' ? t.namazina(t.names[vs.vakit]) : t.vaktinCikmasina;
  if (vs) $('.sayac').textContent = geriSayim(vs.hedef - simdi);
  kerahatCiz(simdi, true);
  temaCiz(simdi, d, t);
}

// ---------------- Tema 2 (gök) ve Tema 4 (zümrüt): ana ekranın çizimleri (tema-ciz.js; 20-11-2026) ----------------
let _yayImza = '';
function temaCiz(simdi, d, t) {
  const stil = document.documentElement.dataset.stil;
  const o = durum.olay;
  if (stil === 'gok') {
    const faz = gokFazi(simdi, o.bugun);
    if (document.documentElement.dataset.gok !== faz) {
      document.documentElement.dataset.gok = faz;
      durumCubugu();
      setTimeout(durumCubugu, 3200);                             // gökyüzü 3 sn'de geçer: çubuklar son rengi alsın
    }
    $('.gok-saat').textContent = d.siradaki ? t.saatte(d.siradaki.saat) : '';
    const imza = `${durum.dil}${durum.gun}${Math.floor(simdi / 60000)}`;          // güneş yavaş yürür: dakikada bir
    if (imza !== _yayImza) {
      _yayImza = imza;
      gokYayCiz($('.gok-yay'), { bugun: o.bugun, dun: o.dun, yarin: o.yarin, simdi, siradaki: d.siradaki && d.siradaki.key, adlar: t.names });
    }
  } else if (stil === 'zumrut') {
    const hepsi = [...(o.dun || []), ...o.bugun, ...(o.yarin || [])].sort((a, b) => a.ms - b.ms);
    const onceki = hepsi.filter((e) => e.ms <= simdi).pop();
    const sonraki = hepsi.find((e) => e.ms > simdi);
    const p = amsParcalar(simdi);
    zumrutCiz($('.t4'), {
      bugun: o.bugun, simdi, onceki: onceki && onceki.ms, sonraki: sonraki && sonraki.ms, siradaki: d.siradaki && d.siradaki.key,
      simdiAd: onceki ? t.names[onceki.key] : '', saat: `${pad(p.h)}:${pad(p.mi)}`, kalanYazi: d.siradaki ? geriSayim(d.kalan) : '–:––:––',
      simdiEtiket: t.t4Simdi, kalanEtiket: t.kalanSure,
    });
  }
}

// ---------------- Tema 1 (liste) ve Tema 3: kerahat (sadece İkindi vaktinde) ----------------
function kerahatCiz(simdi, veriVar) {
  const k = veriVar ? kerahatDurumu(simdi, durum.olay.bugun, durum.kerahat) : null;   // bütün temalarda (Tema 4: .t4-kerahat; 20-11-2026)
  const yazi = k && (k.tur === 'icinde' ? L().kerahatIcinde : L().kerahatOnce(geriSayim(k.hedef - simdi)));
  for (const el of $$('.kh-cumle, .t4-kerahat')) {
    if (el.hidden !== !k) el.hidden = !k;
    if (!k) continue;
    el.classList.toggle('icinde', k.tur === 'icinde');
    el.textContent = yazi;
  }
}

let _dakika = -1;
function tik() {
  try {
    const onceki = durum.gun;
    ciz();
    const dk = Math.floor(Date.now() / 60000);
    if (dk !== _dakika) { if (_dakika >= 0) ekranlariCiz(); _dakika = dk; }
    if (aktifSekme().sekme === 'imsakiye') imsakiyeGuncelle(true);
    if (onceki && durum.gun !== onceki) yenile();           // gün değişti
  } catch (e) {
    console.error(e);                                        // bir çizim hatası saati durdurmasın
  } finally {
    setTimeout(tik, 1000 - (Date.now() % 1000) + 5);         // saniye başında
  }
}

// ---------------- başlat ----------------
metinleriYaz();
kemerKur();
sekmeGoster();
if (!yerelMi) durumCubugu();                                // tarayıcı çubuğu ilk açılışta da temanın rengi (gece dahil)
window.addEventListener('hashchange', sekmeGoster);
window.addEventListener('hashchange', geriGuncelle);
geriGuncelle();
tik();
yenile().then(() => {
  if (!durum.veriVar) { durum.hata = true; ciz(); }
});
icerikGetir(true);

setInterval(() => { if (document.visibilityState === 'visible') yenile(); }, 60 * 60 * 1000);   // saatte bir (TV gibi)
setInterval(() => { if (!durum.veriVar) yenile().then(() => { durum.hata = !durum.veriVar; ciz(); }); }, 30 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    ciz(); icerikGetir();
    if (Date.now() - durum.sonGetirme > 30 * 60 * 1000) yenile();
    if (yerelAyar) { yerelAyar.izinYenile(); planGonderSonra(); }   // telefonun ayarlarından dönünce (izinler)
  }
});
window.addEventListener('online', () => { yenile(); icerikGetir(true); });
setInterval(() => { if (document.visibilityState === 'visible') icerikGetir(); }, 10 * 60 * 1000);

// ---------------- Faz C: yükleme (PWA) ve yeni sürüm ----------------
let _kurulumOlayi = null;
let _surumGecisi = false;
const kuruluMu = () => yerelMi || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iosMu = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function kurulumKartiCiz() {
  const kart = $('#kurulum');
  const t = L();
  const goster = !kuruluMu() && (!!_kurulumOlayi || iosMu());
  kart.hidden = !goster;
  if (!goster) return;
  $('#kurulum-metin').textContent = _kurulumOlayi ? t.installText : t.installIos;
  $('#kurulum-dugme').hidden = !_kurulumOlayi;
  $('#kurulum-adimlar').hidden = !!_kurulumOlayi;          // iPhone: Apple düğmeye izin vermez, adımlar gösterilir
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); _kurulumOlayi = e; kurulumKartiCiz(); });
window.addEventListener('appinstalled', () => { _kurulumOlayi = null; kurulumKartiCiz(); });
$('#kurulum-dugme').addEventListener('click', async () => {
  if (!_kurulumOlayi) return;
  _kurulumOlayi.prompt();
  try { await _kurulumOlayi.userChoice; } catch { /* */ }
  _kurulumOlayi = null; kurulumKartiCiz();
});
kurulumKartiCiz();
if (!onizleme) bld.hazirla();
if (yerelAyar) { durumCubugu(); yerelAyar.hazirla(); }

// Service worker sadece /mobil/ kapsamında; TV sayfası ("/") etkilenmez.
// Yeni sürüm kullanım sırasında kendiliğinden devreye girmez: çubuk çıkar, kullanıcı "Yenile"ye dokunur.
(async () => {
  try {
    if (onizleme || yerelMi || !('serviceWorker' in navigator)) return;            // mağaza uygulaması dosyaları zaten içinde taşır
    const kayit = await navigator.serviceWorker.register('/mobil/sw.js', { scope: '/mobil/' });
    const cubuk = () => {
      if (!kayit.waiting || !navigator.serviceWorker.controller) return;
      $('#surum-cubugu').hidden = false;
      $('#surum-dugme').onclick = () => { _surumGecisi = true; kayit.waiting.postMessage('SURUM_GEC'); };
    };
    cubuk();
    kayit.addEventListener('updatefound', () => {
      const yeni = kayit.installing;
      if (yeni) yeni.addEventListener('statechange', () => { if (yeni.state === 'installed') cubuk(); });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (_surumGecisi) location.reload(); });
    setInterval(() => { if (document.visibilityState === 'visible') kayit.update().catch(() => {}); }, 60 * 60 * 1000);
  } catch { /* service worker yoksa uygulama yine çalışır */ }
})();

// ---------------- Ana ekran kaydırmasız sığsın (telefon) ----------------
// Kullanıcının isteği (25-10-2026): ana ekran kaymasın, Yatsı da ekranda olsun.
// Taşma varsa sadece kemer küçülür (--k, en az %50); tablette bu yapılmaz.
// Ölçü: ana ekranın kendi yüksekliği (main) ile görünen alan. scrollHeight kullanılmaz: gerçek Android'de
// belge içerikten uzun ölçülebiliyor (sistem çubuğu); o zaman kemer boşuna küçülüp sayfa yine kayıyordu.
function bantYuksekligi() {
  const ana = $('.sekme-ana');
  const stil = document.documentElement.dataset.stil;
  if (stil !== 'cini') return;
  const k = $('.kemer').getBoundingClientRect(), a = ana.getBoundingClientRect();
  if (!k.height) return;
  const alt = $('.sol').getBoundingClientRect().bottom;   // Tema 1: fotoğraf tarihin hemen üstünde biter (artan yer fotoğrafta; 20-11-2026)
  ana.style.setProperty('--bant-yuk', `${Math.round(alt - a.top)}px`);
}
function anaSigdir() {
  bantYuksekligi();
  const kemer = $('.kemer');
  const kok = document.documentElement;
  if (tabletMi.matches || aktifSekme().sekme !== 'ana') {
    kemer.style.setProperty('--k', '1');
    kok.classList.remove('kaydirma-yok');
    return;
  }
  const ekran = Math.min(window.innerHeight, kok.clientHeight);
  if (['cini', 'gok', 'zumrut'].includes(kok.dataset.stil)) {   // Tema 1, 2, 3: yükseklikler CSS'te (--ekran)
    kemer.style.setProperty('--k', '1');
    kok.style.setProperty('--ekran', `${ekran}px`);
    // yine de sığmazsa vakit satırları küçülür (en az 40 px): ana ekran aşağı yukarı kaymasın (kullanıcı isteği, 20-11-2026).
    // Kısa telefonda (ör. 360×640, iPhone SE) o da yetmezse "kisa-ekran": Arapça ad yanına, satırlar en az 30 px (24-11-2026)
    const liste = $('.vakitler');
    liste.style.removeProperty('--satir');
    kok.classList.toggle('kisa-ekran', false);
    const satirlar = $$('.vakitler > li:not([hidden])');
    const gereken = () => satirlar[0].offsetHeight - Math.ceil(($('main').offsetHeight - ekran) / satirlar.length);
    if ($('main').offsetHeight > ekran && satirlar.length) {
      let yeni = gereken();
      if (yeni < 40 && Math.max(screen.width, screen.height) < 900) { kok.classList.toggle('kisa-ekran', true); yeni = Math.max(30, gereken()); }   // sadece telefonda
      liste.style.setProperty('--satir', `${Math.max(kok.classList.contains('kisa-ekran') ? 30 : 40, yeni)}px`);
    }
    const sigiyor = $('main').offsetHeight <= ekran + 12;
    kok.classList.toggle('kaydirma-yok', sigiyor);
    if (sigiyor && window.scrollY) window.scrollTo(0, 0);
    return;
  }
  const k = parseFloat(kemer.style.getPropertyValue('--k')) || 1;
  const kemersiz = $('main').offsetHeight - 316 * k;              // kemer dışındaki her şey
  const yeniK = Math.min(1, Math.max(0.5, (ekran - kemersiz - 2) / 316));
  kemer.style.setProperty('--k', yeniK.toFixed(3));
  // sığıyorsa ana ekran hiç kaymasın (gerçek telefonlarda sistem çubuklarından gelen birkaç piksel dahil)
  const sigiyor = kemersiz + 316 * yeniK <= ekran + 12;
  kok.classList.toggle('kaydirma-yok', sigiyor);
  if (sigiyor && window.scrollY) window.scrollTo(0, 0);
}
// yenileyince tarayıcı eski kaydırma yerini geri getirmesin (sekme değişince zaten en üste gidilir)
try { history.scrollRestoration = 'manual'; } catch { /* eski tarayıcı */ }
window.addEventListener('scroll', () => {
  if (window.scrollY && document.documentElement.classList.contains('kaydirma-yok')) window.scrollTo(0, 0);
}, { passive: true });
window.addEventListener('resize', anaSigdir);
if (window.visualViewport) window.visualViewport.addEventListener('resize', anaSigdir);
window.addEventListener('load', () => setTimeout(anaSigdir, 300));
window.addEventListener('hashchange', anaSigdir);
tabletMi.addEventListener('change', anaSigdir);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(anaSigdir);
new MutationObserver(() => anaSigdir()).observe($('.vakitler'), { childList: true });
new MutationObserver(() => anaSigdir()).observe($('.ams-not'), { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(() => anaSigdir()).observe($('.kh-cumle'), { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(() => anaSigdir()).observe($('.t4-kerahat'), { attributes: true, attributeFilter: ['hidden'] });
if (window.ResizeObserver) new ResizeObserver(() => bantYuksekligi()).observe($('.kemer'));
anaSigdir();
