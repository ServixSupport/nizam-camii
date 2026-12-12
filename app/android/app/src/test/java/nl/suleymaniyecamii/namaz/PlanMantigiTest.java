package nl.suleymaniyecamii.namaz;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.json.JSONObject;
import org.junit.Test;

public class PlanMantigiTest {

    private static final long DK = 60_000L;
    private static final long T = 1_800_000_000_000L;   // herhangi bir an

    private static JSONObject plan(boolean sayac) throws Exception {
        return new JSONObject(
            "{\"sayac\":" + sayac + "," +
            "\"vakitler\":[{\"an\":" + (T + 30 * DK) + ",\"vakit\":\"Maghrib\",\"baslik\":\"Maghrib · 17:27\"}," +
            "{\"an\":" + (T + 120 * DK) + ",\"vakit\":\"Isha\",\"baslik\":\"Isha · 18:57\"}]," +
            "\"bildirimler\":[{\"an\":" + (T + 15 * DK) + ",\"etiket\":\"m\",\"baslik\":\"15 dk kala\"}," +
            "{\"an\":" + (T + 30 * DK) + ",\"etiket\":\"m\",\"baslik\":\"girdi\"}]," +
            "\"sessiz\":[{\"bas\":" + (T + 30 * DK) + ",\"bit\":" + (T + 60 * DK) + "}]}"
        );
    }

    @Test
    public void kanal_sesSecimineGore() {
        assertEquals("vakit_ezan_1", PlanMantigi.kanal("ezan-1"));
        assertEquals("vakit_ezan_7", PlanMantigi.kanal("ezan-7"));
        assertEquals("vakit", PlanMantigi.kanal("ezan-kisa"));
        assertEquals("vakit", PlanMantigi.kanal(""));
        assertEquals("vakit", PlanMantigi.kanal(null));
        assertEquals("vakit", PlanMantigi.kanal("telefon"));
        assertEquals("vakit", PlanMantigi.kanal("bilinmeyen"));
    }

    @Test
    public void titresimEki_varsayilanTitresimli() throws Exception {
        assertEquals("_t", PlanMantigi.titresimEki(null));
        assertEquals("_t", PlanMantigi.titresimEki(new JSONObject()));
        assertEquals("_t", PlanMantigi.titresimEki(new JSONObject().put("titresim", true)));
        assertEquals("_n", PlanMantigi.titresimEki(new JSONObject().put("titresim", false)));
    }

    @Test
    public void vaktiGelenBildirim_sadeceAraliktakiler_ayniEtikettenSonuncusu() throws Exception {
        JSONObject p = plan(true);
        assertEquals(0, PlanMantigi.vaktiGelenBildirimler(p, T, T + 10 * DK).size());
        List<JSONObject> l = PlanMantigi.vaktiGelenBildirimler(p, T, T + 15 * DK);
        assertEquals(1, l.size());
        assertEquals("15 dk kala", l.get(0).getString("baslik"));
        // ikisi birden gecikmişse sadece "girdi"
        l = PlanMantigi.vaktiGelenBildirimler(p, T, T + 31 * DK);
        assertEquals(1, l.size());
        assertEquals("girdi", l.get(0).getString("baslik"));
        // 10 dakikadan geç: gösterilmez
        assertEquals(0, PlanMantigi.vaktiGelenBildirimler(p, T + 16 * DK, T + 41 * DK).size());
        // önceden işlenmiş olan tekrar gösterilmez
        assertEquals(0, PlanMantigi.vaktiGelenBildirimler(p, T + 30 * DK, T + 31 * DK).size());
    }

    @Test
    public void sonrakiVakit_veAlarm() throws Exception {
        JSONObject p = plan(true);
        assertEquals("Maghrib", PlanMantigi.sonrakiVakit(p, T).getString("vakit"));
        assertEquals("Isha", PlanMantigi.sonrakiVakit(p, T + 30 * DK).getString("vakit"));
        assertNull(PlanMantigi.sonrakiVakit(p, T + 200 * DK));
        assertEquals(T + 1 * DK, PlanMantigi.sonrakiAlarm(p, T));                    // simgede 30 → 29 dk
        assertEquals(T + 16 * DK, PlanMantigi.sonrakiAlarm(p, T + 15 * DK));
        assertEquals(T + 60 * DK, PlanMantigi.sonrakiAlarm(p, T + 30 * DK));         // sessiz bitişi
        assertEquals(T + 90 * DK, PlanMantigi.sonrakiAlarm(p, T + 60 * DK));         // Yatsı'ya 30 dk kala simge
        assertEquals(0, PlanMantigi.sonrakiAlarm(plan(false), T + 60 * DK));         // sayaç kapalı: alarm yok
        // ana ekranda widget varsa (19-11-2026) sayaç kapalı da olsa vakitte, ama dakika dakika değil
        assertEquals(T + 120 * DK, PlanMantigi.sonrakiAlarm(plan(false), T + 60 * DK, true));
        assertEquals(T + 120 * DK, PlanMantigi.sonrakiAlarm(plan(false), T + 100 * DK, true));
    }

    @Test
    public void sessiz_sadeceBaslangicGecilinceBaslar() throws Exception {
        JSONObject p = plan(false);
        assertNull(PlanMantigi.aktifSessiz(p, T + 29 * DK));
        JSONObject d = PlanMantigi.aktifSessiz(p, T + 30 * DK);
        assertTrue(PlanMantigi.yeniBasladi(d, T + 29 * DK, T + 30 * DK));
        // dönemin ortasında açıldı (son = şimdi): birden susmaz
        assertFalse(PlanMantigi.yeniBasladi(PlanMantigi.aktifSessiz(p, T + 40 * DK), T + 40 * DK, T + 41 * DK));
        assertNull(PlanMantigi.aktifSessiz(p, T + 60 * DK));
    }

    @Test
    public void simge_vakte30DakikaKalaDakikaGosterir_herDakikaGuncellenir() throws Exception {
        long an = T + 120 * DK;                                         // Yatsı
        assertEquals(0, PlanMantigi.simgeDakikasi(an, an - 31 * DK));
        assertEquals(30, PlanMantigi.simgeDakikasi(an, an - 30 * DK));
        assertEquals(30, PlanMantigi.simgeDakikasi(an, an - 29 * DK - 1));
        assertEquals(1, PlanMantigi.simgeDakikasi(an, an - 1));
        assertEquals(0, PlanMantigi.simgeDakikasi(an, an));
        JSONObject p = plan(true);
        // Akşam (T+30) geçti, sıradaki Yatsı: önce pencere başlangıcı, sonra her dakika
        assertEquals(an - 30 * DK, PlanMantigi.sonrakiAlarm(p, T + 61 * DK));
        assertEquals(an - 29 * DK, PlanMantigi.sonrakiAlarm(p, an - 30 * DK));
        assertEquals(an - 9 * DK, PlanMantigi.sonrakiAlarm(p, an - 9 * DK - 30_000));
        assertEquals(an, PlanMantigi.sonrakiAlarm(p, an - 30_000));
    }

    @Test
    public void sessizDegisimi_sadeceBaslarkenVeBiterken_onPlanHizmetiGerekir() throws Exception {
        // Android 17: zil ayarı sadece ön plan hizmetiyle değişir (SessizServis); gereksiz yere başlatılmasın
        JSONObject p = plan(false);                                     // sessiz: T+30 … T+60
        assertFalse(PlanMantigi.sessizDegisimi(p, false, T, T + 29 * DK));
        assertTrue(PlanMantigi.sessizDegisimi(p, false, T + 29 * DK, T + 30 * DK));     // başlıyor
        assertFalse(PlanMantigi.sessizDegisimi(p, true, T + 30 * DK, T + 45 * DK));     // sürüyor
        assertFalse(PlanMantigi.sessizDegisimi(p, false, T + 40 * DK, T + 45 * DK));    // ortasında açıldı: dokunulmaz
        assertTrue(PlanMantigi.sessizDegisimi(p, true, T + 59 * DK, T + 60 * DK));      // bitiyor: eski haline
        assertFalse(PlanMantigi.sessizDegisimi(p, false, T + 59 * DK, T + 60 * DK));    // zaten sessizdeydi (durum yok)
    }

    @Test
    public void panelKanali_simgeSadeceVaktenOnceki30Dakikada() {
        // kullanıcı isteği (19-11-2026): vakit girince üst çubuktaki cami simgesi kalkar
        assertEquals("vakitler", PlanMantigi.panelKanali(false, null, 30));
        assertEquals("vakitler", PlanMantigi.panelKanali(false, null, 1));
        assertEquals("vakitler_sakin", PlanMantigi.panelKanali(false, null, 0));
        // vakit girince bir kez sesli (vakit veya ezan kanalı), SES_SURE sonra sessizce simgesiz kanala
        assertEquals("vakit_ezan_3", PlanMantigi.panelKanali(true, "vakit_ezan_3", 0));
        assertEquals("vakit", PlanMantigi.panelKanali(true, "vakit", 0));
        assertTrue(PlanMantigi.SES_SURE > 30_000L);                       // en uzun ezan kaydı 30 sn
    }

    @Test
    public void tabloGunu_vaktiIcerenGun() throws Exception {
        JSONObject p = new JSONObject("{\"gunler\":[{\"ymd\":\"a\",\"vakitler\":[{\"an\":1},{\"an\":2}]},"
            + "{\"ymd\":\"b\",\"vakitler\":[{\"an\":3}]}]}");
        assertEquals("b", PlanMantigi.tabloGunu(p, 3).getString("ymd"));
        assertEquals("a", PlanMantigi.tabloGunu(p, 2).getString("ymd"));
        assertNull(PlanMantigi.tabloGunu(p, 9));
    }
}
