// Ramazan imsakiyesi (mobil/imsakiye.js; kullanıcı isteği 12-12-2026): Diyanet günlerindeki Ramazan günleri, cihazda birikmesi,
// sekmenin ne zaman görüneceği ve üstteki kart (Ramazan'a kaç gün; iftara / imsaka kalan süre).
import { test, expect } from '@playwright/test';
import { ramazanGunleri, imsakiyeBirlestir, imsakiyeAktif, imsakiyeDurumu } from '../../mobil/imsakiye.js';
import { VAKIT } from '../yardimci/tv.js';

// test verisi: 26.10.2026'dan itibaren 30 gün Ramazan 1448, sonra Şevval
const RAMAZAN = VAKIT.days.map((d, i) => (i >= 3 && i < 33 ? { ...d, hijri: `${i - 2}.9.1448` } : i >= 33 ? { ...d, hijri: `${i - 32}.10.1448` } : d));
const an = (s) => new Date(s).getTime();

test('Diyanet günlerinden sadece Ramazan günleri, tarih sırasıyla, kaçıncı gün olduğu', () => {
  const g = ramazanGunleri(RAMAZAN);
  expect(g.length).toBe(Math.min(30, VAKIT.days.length - 3));
  expect(g[0]).toMatchObject({ ymd: '2026-10-26', gun: 1, yil: '1448' });
  expect(g[2]).toMatchObject({ ymd: '2026-10-28', gun: 3 });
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
  expect(imsakiyeBirlestir(null, [])).toEqual({ yil: '', gunler: [] });
});

test('sekme: bugün veya ileride Ramazan günü varken görünür (Bayram günü kalkar)', () => {
  const v = imsakiyeBirlestir(null, ramazanGunleri(RAMAZAN));
  const son = v.gunler[v.gunler.length - 1].ymd;
  expect(imsakiyeAktif(v, '2026-10-01')).toBe(true);                        // Ramazan'dan önce
  expect(imsakiyeAktif(v, son)).toBe(true);                                 // son gün
  expect(imsakiyeAktif(v, '2026-12-31')).toBe(false);                       // bittikten sonra
  expect(imsakiyeAktif({ yil: '', gunler: [] }, '2026-10-28')).toBe(false);
});

test('üstteki kart: Ramazan’a kaç gün; Ramazan’da imsaka / iftara kalan süre; iftardan sonra ertesi günün imsakı', () => {
  const v = imsakiyeBirlestir(null, ramazanGunleri(RAMAZAN));
  expect(imsakiyeDurumu(v, an('2026-10-20T12:00:00+02:00'), '2026-10-20')).toMatchObject({ tur: 'once', gun: 6 });
  // 28-10: İmsak 05:34, Akşam 17:27; 29-10 İmsak 05:35
  expect(imsakiyeDurumu(v, an('2026-10-28T04:00:00+01:00'), '2026-10-28')).toEqual({ tur: 'imsak', gun: 3, kalan: 94 * 60000 });
  expect(imsakiyeDurumu(v, an('2026-10-28T16:00:00+01:00'), '2026-10-28')).toEqual({ tur: 'iftar', gun: 3, kalan: 87 * 60000 });
  expect(imsakiyeDurumu(v, an('2026-10-28T21:00:00+01:00'), '2026-10-28')).toEqual({ tur: 'imsak', gun: 3, kalan: (8 * 60 + 35) * 60000 });   // 21:00 → 29-10 05:35
  expect(imsakiyeDurumu({ yil: '', gunler: [] }, 0, '2026-10-28')).toBe(null);
});
