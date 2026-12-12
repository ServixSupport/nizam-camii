// Faz D — bildirimler (uygulama): ayrı sayfa (#bildirimler; 19-11-2026'dan beri her vakit kendi satırında) ve ana ekrandaki ziller.
// /api/bildirim/* gerçek fonksiyonlar (sahte Upstash/QStash); tarayıcının push servisi taklit.
import { test, expect, devices } from '@playwright/test';
import { mobilAc } from '../yardimci/mobil.js';
import { bildirimKur } from '../yardimci/bildirim-tarayici.js';
import { mockla } from '../yardimci/tv.js';

const ZAMAN = '2026-10-28T10:00:00.500+01:00';
const zil = (page, ad) => page.locator(`.vakitler li[data-key="${ad}"] .v-zil`);
// her vakit kendi satırında: anahtar ve (vakitten önce) dakika seçimi
const giris = (page, ad) => page.locator('#b-giris-liste').getByRole('switch', { name: `Melding bij begin gebedstijd: ${ad}` });
const once = (page, ad) => page.locator('#b-once-liste').getByRole('switch', { name: `Herinner me vooraf: ${ad}` });
const onceDk = (page, ad) => page.locator('#b-once-liste').getByRole('combobox', { name: `${ad}: Herinner me vooraf` });
const acik = (page, liste) => page.locator(`${liste} .b-vsatir:not(.kapali) .b-vsatir-ad`).allTextContents();

test('sunucu kurulmamışsa bildirim grubu, sayfaların içeriği ve ziller hiç görünmez; kerahat "Diğer ayarlar"da', async ({ page }) => {
  await bildirimKur(page, { zaman: ZAMAN, aktif: false });
  await mobilAc(page, { zaman: ZAMAN });
  await expect(page.locator('.v-zil:visible')).toHaveCount(0);
  await page.goto('/mobil/#ayarlar');
  await expect(page.locator('#s-ayarlar h1')).toBeVisible();
  await expect(page.locator('#bildirim-ayar')).toBeHidden();
  await expect(page.locator('#b-once-ayar')).toBeHidden();
  await expect(page.locator('#diger-ayar h2')).toHaveText('OVERIGE INSTELLINGEN');
  await expect(page.locator('#kerahat-sure')).toBeVisible();
  await page.goto('/mobil/#bildirimler');
  await expect(page.locator('#b-giris-liste')).toBeHidden();
});

// 12-12-2026 (kullanıcı isteği): genel aç/kapa yok; namaz vakti bildirimleri ve vakitten önce bildirimleri ayrı sayfalarda
test('iki ayrı sayfa, genel anahtar yok; başta hiçbir vakit açık değil; sayfa açılınca izin İSTENMEZ', async ({ page }) => {
  const b = await bildirimKur(page, { zaman: ZAMAN });
  await mobilAc(page, { zaman: ZAMAN, adres: '/mobil/#ayarlar' });
  await expect(page.locator('#bildirim-ayar h2')).toHaveText('MELDINGEN EN GELUID');
  await expect(page.locator('#b-git')).toContainText('Meldingen voor gebedstijden');
  await expect(page.locator('#b-git-alt')).toHaveText('Uit');
  await expect(page.locator('#b-once-git')).toContainText('Herinneringen vóór gebedstijd');
  await expect(page.locator('#b-once-git-alt')).toHaveText('Uit');
  await page.locator('#b-git').click();
  await expect(page).toHaveURL(/#bildirimler$/);
  await expect(page.locator('#s-bildirimler h1')).toHaveText('Meldingen voor gebedstijden');
  await expect(page.locator('.menu-oge[data-sekme="ayarlar"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('switch', { name: 'Meldingen voor gebedstijden' })).toHaveCount(0);
  await expect(page.locator('#b-giris-liste .b-vsatir')).toHaveCount(7);
  expect(await acik(page, '#b-giris-liste')).toEqual([]);
  await expect(page.locator('#b-giris-liste .b-sesdegis')).toHaveCount(0); // tarayıcıda ses seçilemez
  await expect(page.locator('#b-giris-ad .ipucu')).toBeHidden();
  await page.locator('#s-bildirimler .geri').click();
  await page.locator('#b-once-git').click();
  await expect(page).toHaveURL(/#hatirlatma$/);
  await expect(page.locator('#s-hatirlatma h1')).toHaveText('Herinneringen vóór gebedstijd');
  await expect(page.locator('#b-once-liste .b-vsatir')).toHaveCount(7);
  expect(await acik(page, '#b-once-liste')).toEqual([]);
  await expect(onceDk(page, 'Imsak')).toBeHidden();                         // kapalı vaktin dakikası görünmez
  expect(await page.evaluate(() => window.__test.izinSorulan)).toBe(0);
  expect(b.istekler.filter((i) => i.yol === '/api/bildirim/abone')).toHaveLength(0);
});

test('ilk vakit açılınca izin bir kez, abonelik sunucuda (sadece o vakit); değişince sunucu güncellenir; son vakit kapanınca silinir', async ({ page }) => {
  const b = await bildirimKur(page, { zaman: ZAMAN });
  await mobilAc(page, { zaman: ZAMAN, adres: '/mobil/#bildirimler' });
  await giris(page, 'Maghrib').click();
  await expect(giris(page, 'Maghrib')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.bildirim')).toHaveText('Meldingen staan aan');
  expect(await page.evaluate(() => window.__test)).toMatchObject({ izinSorulan: 1, aboneOlunan: 1 });
  expect(await acik(page, '#b-giris-liste')).toEqual(['Maghrib']);       // eski/varsayılan seçimler açılmaz
  expect(b.kayitlar()).toEqual([expect.objectContaining({ abonelik: b.abonelik, dil: 'nl', vakitler: ['Maghrib'], onceVakitler: [], giris: true })]);
  expect(b.ortam._.kuyrukta.length).toBeGreaterThan(0);                    // bugün + yarın zamanlandı

  // her vakit ayrı; hemen değil, kısa bir beklemeden sonra tek istekle
  await giris(page, 'Imsak').click();
  await giris(page, 'Isha').click();
  await page.evaluate(() => { location.hash = '#hatirlatma'; });
  await once(page, 'Fadjr').click();
  await onceDk(page, 'Fadjr').selectOption('5');
  await page.clock.runFor(600);
  await expect.poll(() => b.kayitlar()[0]).toMatchObject({ giris: true, vakitler: ['Imsak', 'Maghrib', 'Isha'], onceVakitler: ['Fajr'] });
  expect(b.kayitlar()[0].onceDk).toMatchObject({ Fajr: 5, Maghrib: 15 });
  expect(b.istekler.filter((i) => i.yol === '/api/bildirim/abone')).toHaveLength(2);

  // Ayarlar'daki satırlarda özet; dil Ayarlar'da (açılır liste)
  await page.locator('#s-hatirlatma .geri').click();
  await expect(page).toHaveURL(/#ayarlar$/);
  await expect(page.locator('#b-git-alt')).toHaveText('Aan · 3 gebedstijden');
  await expect(page.locator('#b-once-git-alt')).toHaveText('Aan · 1 gebedstijd');
  await page.locator('#dil-secim').selectOption('tr');
  await page.clock.runFor(600);
  await expect.poll(() => b.kayitlar()[0].dil).toBe('tr');
  await expect(page.locator('#b-git-alt')).toHaveText('Açık · 3 vakit');
  await page.locator('#dil-secim').selectOption('nl');

  // bütün vakitler kapanınca bildirimler kapanır, abonelik silinir
  await page.evaluate(() => { location.hash = '#hatirlatma'; });
  await once(page, 'Fadjr').click();
  await page.evaluate(() => { location.hash = '#bildirimler'; });
  for (const ad of ['Imsak', 'Maghrib']) await giris(page, ad).click();
  await page.clock.runFor(600);
  expect(await page.evaluate(() => window.__test.aboneliktenCikilan || 0)).toBe(0);
  await giris(page, 'Isha').click();
  await expect.poll(() => b.kayitlar()).toEqual([]);
  expect(await page.evaluate(() => window.__test.aboneliktenCikilan)).toBe(1);
  await expect(page.locator('.bildirim')).toHaveText('Meldingen staan uit');
  expect(await acik(page, '#b-giris-liste')).toEqual([]);
});

test('ana ekrandaki ziller: kapalıyken dokununca sadece o vakit açılır (izin); açıkken açılıp kapanır; son zil kapanınca kapanır', async ({ page }) => {
  const b = await bildirimKur(page, { zaman: ZAMAN });
  await mobilAc(page, { zaman: ZAMAN });
  await expect(page.locator('.v-zil:visible')).toHaveCount(7);
  await expect(zil(page, 'Isha')).toHaveAttribute('aria-label', 'Melding voor Isha uit');
  await zil(page, 'Imsak').click();                                         // izin penceresi → sadece İmsak açılır
  await expect(zil(page, 'Imsak')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => b.kayitlar()[0] && b.kayitlar()[0].vakitler).toEqual(['Imsak']);
  expect(b.kayitlar()[0].onceVakitler).toEqual(['Imsak']);
  expect(await page.evaluate(() => window.__test.izinSorulan)).toBe(1);
  await expect(zil(page, 'Sunrise')).toHaveAttribute('aria-pressed', 'false');

  await zil(page, 'Isha').click();
  await expect(zil(page, 'Isha')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.bildirim')).toHaveText('Melding voor Isha aan');
  await page.clock.runFor(600);
  await expect.poll(() => b.kayitlar()[0].vakitler).toEqual(['Imsak', 'Isha']);
  await zil(page, 'Isha').click();
  await expect(zil(page, 'Isha')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.bildirim')).toHaveText('Melding voor Isha uit');
  // ana ekran yine kaymaz, Isha menünün üstünde
  const isha = await page.locator('li[data-key="Isha"]').boundingBox();
  const menu = await page.locator('.menu').boundingBox();
  expect(isha.y + isha.height).toBeLessThanOrEqual(menu.y + 1);
  await zil(page, 'Imsak').click();                                         // son açık vakit: bildirimler kapanır
  await expect.poll(() => b.kayitlar()).toEqual([]);
  await expect(zil(page, 'Imsak')).toHaveAttribute('aria-pressed', 'false');
});

test('izin verilmezse açıklama çıkar, vakit kapalı kalır', async ({ page }) => {
  const b = await bildirimKur(page, { zaman: ZAMAN, izinCevabi: 'denied' });
  await mobilAc(page, { zaman: ZAMAN, adres: '/mobil/#bildirimler' });
  await giris(page, 'Maghrib').click();
  await expect(page.locator('#b-mesaj')).toHaveText('Meldingen zijn niet toegestaan. Je kunt ze aanzetten in de instellingen van je telefoon.');
  await expect(giris(page, 'Maghrib')).toHaveAttribute('aria-checked', 'false');
  expect(b.kayitlar()).toEqual([]);
});

test('izin sonradan telefonun ayarlarından kaldırıldıysa: açılışta kapalı görünür', async ({ page }) => {
  await bildirimKur(page, { zaman: ZAMAN });
  await mobilAc(page, { zaman: ZAMAN, adres: '/mobil/#bildirimler' });
  await giris(page, 'Maghrib').click();
  await expect(giris(page, 'Maghrib')).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => sessionStorage.setItem('__izin', 'denied'));
  await page.reload();
  await expect(giris(page, 'Maghrib')).toHaveAttribute('aria-checked', 'false');
});

test('iPhone, Safari\'de (ana ekranda değil): açıklama gösterilir, izin sorulmaz', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await bildirimKur(page, { zaman: ZAMAN, destek: false });
  await mockla(page);
  await page.goto('/mobil/');
  await expect(page.locator('.v-zil:visible')).toHaveCount(7);
  await page.locator('.vakitler li[data-key="Maghrib"] .v-zil').click();    // zil → bildirim sayfasındaki açıklamaya gider
  await expect(page).toHaveURL(/#bildirimler$/);
  await expect(page.locator('#b-mesaj')).toContainText('Op de iPhone werken meldingen alleen als de app op het beginscherm staat');
  await expect(giris(page, 'Maghrib')).toHaveAttribute('aria-checked', 'false');
  await context.close();
});

test('ziller varken vakit satırlarında yazılar üst üste binmez, kısalmaz (telefon ve tablet, üç dil)', async ({ page }) => {
  await bildirimKur(page, { zaman: ZAMAN, onceden: true });
  await mobilAc(page, { zaman: ZAMAN, depo: { 'nzm.bildirim': JSON.stringify({ aan: true, once: 15, giris: true, vakitler: ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] }) } });
  for (const [w, h] of [[360, 640], [390, 844], [820, 1180], [1024, 768], [1133, 744], [1180, 820], [1366, 1024]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const dil of ['nl', 'tr', 'en']) {
      await page.evaluate((d) => localStorage.setItem('nzm.dil', d), dil);
      await page.reload();
      await expect(page.locator('.v-zil[aria-pressed="true"]')).toHaveCount(5);
      await page.evaluate(() => document.fonts.ready);
      const sorunlar = await page.evaluate(() => [...document.querySelectorAll('.vakitler li')].flatMap((li) => {
        const r = (s) => li.querySelector(s).getBoundingClientRect();
        const ad = li.querySelector('.v-ad');
        const [satir, a, saat, zil] = [li.getBoundingClientRect(), r('.v-ad'), r('.v-saat'), r('.v-zil svg')];
        const s = [];
        if (ad.scrollWidth > ad.clientWidth + 1) s.push('ad kısaldı');
        if (a.right > saat.left - 2) s.push('ad saate değiyor');
        if (saat.right > zil.left - 2) s.push('saat zile değiyor');
        if (zil.right > satir.right - 2) s.push('zil taşıyor');
        return s.map((x) => `${li.dataset.key}: ${x}`);
      }));
      expect(sorunlar, `${w}×${h} ${dil}`).toEqual([]);
    }
  }
});

test('deneme bildirimi düğmesi yok (kullanıcı isteği, 20-11-2026)', async ({ page }) => {
  await bildirimKur(page, { zaman: ZAMAN });
  await mobilAc(page, { zaman: ZAMAN, adres: '/mobil/#bildirimler' });
  await giris(page, 'Maghrib').click();
  await expect(giris(page, 'Maghrib')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Testmelding sturen' })).toHaveCount(0);
});

test('eski kayıtlar: "vakit girince" veya "önce" kapalıysa o bölümde hiçbir vakit açık değil (19-11-2026)', async ({ page }) => {
  await bildirimKur(page, { zaman: ZAMAN });
  await mobilAc(page, { zaman: ZAMAN, adres: '/mobil/#bildirimler', depo: { 'nzm.bildirim': JSON.stringify({ aan: false, once: 0, giris: false, vakitler: ['Maghrib'], onceVakitler: ['Isha'] }) } });
  expect(await acik(page, '#b-giris-liste')).toEqual([]);
  expect(await acik(page, '#b-once-liste')).toEqual([]);
  await page.evaluate(() => { location.hash = '#hatirlatma'; });
  await once(page, 'Isha').click();
  await expect(onceDk(page, 'Isha')).toHaveValue('15');                    // eski "kapalı" (0) yerine 15 dk
});
