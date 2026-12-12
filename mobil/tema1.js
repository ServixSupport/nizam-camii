// Tema 1 (cini): arka plan ve vurgu rengi seçilebilir (kullanıcı isteği, 12-12-2026).
// Arka plan: caminin fotoğrafı (standart) veya telefondan seçilen fotoğraf (küçültülüp cihazda saklanır, sunucuya gitmez;
// 12-12-2026: hazır renkli zeminler kullanıcı isteğiyle kalktı). Vurgu: sıradaki vakit, saat kapsülü, tarih, menü. Değerler CSS değişkeni olarak <html>'e yazılır (app.css).
const DEPO = { zemin: 'nzm.t1zemin', foto: 'nzm.t1foto', vurgu: 'nzm.t1vurgu' };

/** 'foto' caminin fotoğrafı (standart), 'kendi' telefondan seçilen fotoğraf */
export const ZEMINLER = ['foto', 'kendi'];

/** Vurgu renkleri: ana renk, koyu (yazı, çizgi), daha koyu (geçiş sonu), açık (fotoğraf üstünde yazı). */
export const VURGULAR = {
  kirmizi: ['#D13027', '#B3261E', '#A8201A', '#FF7B70'],     // logonun kırmızısı (varsayılan)
  turuncu: ['#E8741E', '#C25A12', '#B04F0E', '#FFA05C'],
  altin: ['#C9961A', '#A87A10', '#946A0C', '#F2C75C'],
  yesil: ['#2E8B4A', '#23703A', '#1E6233', '#6FD08E'],
  turkuaz: ['#14919B', '#0E7880', '#0B6A71', '#5FD3DC'],
  mavi: ['#2F6FD6', '#2459B3', '#1F4E9E', '#7FAAF0'],
  mor: ['#7B4BC4', '#643AA6', '#573293', '#B59AF0'],
};

const oku = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const yaz = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };

export function tema1Oku() {
  const foto = oku(DEPO.foto);
  let zemin = oku(DEPO.zemin);
  if (!ZEMINLER.includes(zemin) || (zemin === 'kendi' && !foto)) zemin = 'foto';
  const vurgu = VURGULAR[oku(DEPO.vurgu)] ? oku(DEPO.vurgu) : 'kirmizi';
  return { zemin, foto: foto && foto.startsWith('data:image/') ? foto : null, vurgu };
}

/** CSS değişkenleri <html>'e (sadece Tema 1 kullanır; diğer temalarda etkisiz). */
export function tema1Uygula(kok, a) {
  const st = kok.style;
  if (a.zemin === 'kendi' && a.foto) st.setProperty('--t1Zemin', `url("${a.foto}") center / cover no-repeat`);
  else st.removeProperty('--t1Zemin');
  const [ana, koyu, koyu2, acik] = VURGULAR[a.vurgu] || VURGULAR.kirmizi;
  if (a.vurgu === 'kirmizi') {
    for (const k of ['--t1a', '--t1aKoyu', '--t1aKoyu2', '--t1aAcik']) st.removeProperty(k);
  } else {
    st.setProperty('--t1a', ana); st.setProperty('--t1aKoyu', koyu); st.setProperty('--t1aKoyu2', koyu2); st.setProperty('--t1aAcik', acik);
  }
}

export const zeminSec = (z) => yaz(DEPO.zemin, z);
/** Standart resme dön: seçilen fotoğraf da silinir (yer kaplamasın) */
export const fotoSil = () => { yaz(DEPO.foto, null); yaz(DEPO.zemin, null); };
export const vurguSec = (v) => yaz(DEPO.vurgu, v);

/**
 * Telefondan seçilen resim: en uzun kenar 1400 px, JPEG; cihazda saklanır.
 * @returns {Promise<boolean>} saklanabildi mi (yer yoksa false)
 */
export async function fotoSakla(dosya) {
  const adres = URL.createObjectURL(dosya);
  try {
    const img = new Image();
    img.src = adres;
    await img.decode();
    const olcek = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * olcek));
    c.height = Math.max(1, Math.round(img.naturalHeight * olcek));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    for (const kalite of [0.82, 0.7, 0.55]) {
      if (yaz(DEPO.foto, c.toDataURL('image/jpeg', kalite))) return yaz(DEPO.zemin, 'kendi');
    }
    return false;
  } finally {
    URL.revokeObjectURL(adres);
  }
}
