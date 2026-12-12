// Ramazan imsakiyesi (mobil/imsakiye.js; kullanıcı isteği 12-12-2026): Diyanet günlerindeki Ramazan günleri, cihazda birikmesi,
// sekmenin ne zaman görüneceği ve üstteki kart (Ramazan'a kaç gün; iftara / imsaka kalan süre).
import { test, expect } from '@playwright/test';
import { ramazanGunleri, bayramGunu, bayramTarihi, imsakiyeBirlestir, imsakiyeAktif, imsakiyeDurumu } from '../../mobil/imsakiye.js';
import { VAKIT } from '../yardimci/tv.js';

// test verisi: 24.10–22.11.2026 Ramazan 1448 (30 gün), 23.11 Şevval'in 1'i (Ramazan Bayramı)
const RAMAZAN = VAKIT.days.map((d, i) => (i >= 1 && i <= 30 ? { ...d, hijri: `${i}.9.1448` } : i === 31 ? { ...d, hijri: '1.10.1448' } : d));
const an = (s) => new Date(s).getTime();

test('Diyanet günlerinden sadece Ramazan günleri, tarih sırasıyla, kaçıncı gün olduğu', () => {
  const g = ramazanGunleri(RAMAZAN);
  expect(g.length).toBe(30);                                                // Diyanet'in 30 günü: Ramazan girince ayın tamamı
  expect(g[0]).toMatchObject({ ymd: '2026-10-24', gun: 1, yil: '1448' });
  expect(g[29]).toMatchObject({ ymd: '2026-11-22', gun: 30 });
  expect(bayramGunu(RAMAZAN)).toBe('2026-11-23');
  expect(bayramGunu(VAKIT.days)).toBe(null);
  expect(ramazanGunleri(VAKIT.days)).toEqual([]);                          // Ramazan yok
  expect(ramazanGunleri([{ date: '01.01.2027' }, null, {}])).toEqual([]);  // bozuk veri
});

test('cihazda birikir: geçmiş günler kalır, yeni veri eskinin yerine geçer, yeni yılın Ramazan’ı gelince eskisi atılır', () => {
  const hepsi = ramazanGunleri(RAMAZAN);
  const ilk = imsakiyeBirlestir({ yil: '', gunler: [] }, hepsi.slice(0, 10));
  const sonra = imsakiyeBirlestir(ilk, hepsi.slice(5, 20));                // pencere kaydı: ilk 5 gün artık gelmiyor
  expect(sonra.gunler.map((x) => x.gun)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  expect(imsakiyeBirlestir(sonra, [])).toBe(sonra);                         // Ramazan bitince liste kalır
  const yeniYil = imsakiyeBirlestir(sonra, [{ ...hepsi[0], ymd: '2027-02-08', yil: '1449' }]);
  expect(yeniYil).toMatchObject({ yil: '1449', gunler: [{ ymd: '2027-02-08' }] });
  expect(imsakiyeBirlestir(null, [])).toEqual({ yil: '', gunler: [], bayram: null });
});

test('sekme: sadece Ramazan’da görünür (ilk günden son güne; kullanıcı isteği 12-12-2026); Bayram günü kalkar', () => {
  const v = imsakiyeBirlestir(null, ramazanGunleri(RAMAZAN), bayramGunu(RAMAZAN));
  expect(imsakiyeAktif(v, '2026-10-23')).toBe(false);                       // Ramazan'dan önceki gün
  expect(imsakiyeAktif(v, '2026-10-24')).toBe(true);                        // ilk gün
  expect(imsakiyeAktif(v, '2026-11-22')).toBe(true);                        // son gün
  expect(imsakiyeAktif(v, '2026-11-23')).toBe(false);                       // Bayram
  expect(imsakiyeAktif({ yil: '', gunler: [] }, '2026-10-28')).toBe(false);
});

test('üstteki kart: Ramazan’a kaç gün; Ramazan’da imsaka / iftara kalan süre; iftardan sonra ertesi günün imsakı', () => {
  const v = imsakiyeBirlestir(null, ramazanGunleri(RAMAZAN));
  expect(imsakiyeDurumu(v, an('2026-10-20T12:00:00+02:00'), '2026-10-20')).toMatchObject({ tur: 'once', gun: 4 });
  // 28-10: İmsak 05:34, Akşam 17:27; 29-10 İmsak 05:35
  expect(imsakiyeDurumu(v, an('2026-10-28T04:00:00+01:00'), '2026-10-28')).toEqual({ tur: 'imsak', gun: 5, kalan: 94 * 60000 });
  expect(imsakiyeDurumu(v, an('2026-10-28T16:00:00+01:00'), '2026-10-28')).toEqual({ tur: 'iftar', gun: 5, kalan: 87 * 60000 });
  expect(imsakiyeDurumu(v, an('2026-10-28T21:00:00+01:00'), '2026-10-28')).toEqual({ tur: 'imsak', gun: 5, kalan: (8 * 60 + 35) * 60000 });   // 21:00 → 29-10 05:35
  expect(imsakiyeDurumu({ yil: '', gunler: [] }, 0, '2026-10-28')).toBe(null);
});

test('Bayram günü: Diyanet’in Şevval 1’i; o gün henüz yoksa Ramazan’ın 30. gününden sonraki gün; 29. günde bilinmez', () => {
  const g = ramazanGunleri(RAMAZAN);
  expect(bayramTarihi(imsakiyeBirlestir(null, g, '2026-11-23'))).toBe('2026-11-23');
  expect(bayramTarihi(imsakiyeBirlestir(null, g))).toBe('2026-11-23');                   // 30. günden sonra
  expect(bayramTarihi(imsakiyeBirlestir(null, g.slice(0, 29)))).toBe(null);               // 29 gün: belli değil
  const eski = imsakiyeBirlestir(null, g, '2026-11-23');
  expect(imsakiyeBirlestir(eski, g.slice(25)).bayram).toBe('2026-11-23');                 // saklı kalır
});
