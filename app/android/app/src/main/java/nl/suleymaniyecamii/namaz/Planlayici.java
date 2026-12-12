package nl.suleymaniyecamii.namaz;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.text.SpannableString;
import android.text.style.StyleSpan;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Planı telefonda uygular; uygulama kapalıyken alarmlarla (VakitAlici) çalışır:
 *  - bildirim panelinde vakit tablosu ve sıradaki vakte geri sayım; vakte 30 dk kala üst çubuktaki
 *    cami simgesinde kalan dakika (kullanıcı isteği, 07-11-2026); diğer zamanlar üst çubukta simge yok
 *    (kullanıcı isteği, 19-11-2026: vakit girince simge kalkar),
 *  - namaz vakti bildirimleri (bir vakit için tek bildirim: "X dk kala"nın yerini "vakit girdi" alır),
 *  - namaz vaktinde sessize alma ve süre bitince eski haline döndürme.
 * Her çalıştırmada bir sonraki olay için tek bir alarm kurulur.
 */
final class Planlayici {

    private static final String DEPO = "cami";
    private static final String K_PLAN = "plan";
    private static final String K_SON = "sonIslenen";
    private static final String K_SESSIZ = "sessizDurum";
    /** Son sessize alma denemesi ve sonucu (Ayarlar'da gösterilir; kullanıcı isteği, 08-11-2026: "sessize almadı, kontrol et"). */
    private static final String K_SESSIZ_SON = "sessizSon";
    /** Panel açıkken vakit bildirimi ayrı gelmez: panel bir kez sesli uyarır ve üst satırında bu süre gösterir. */
    private static final String K_UYARI = "uyari";
    static final long UYARI_SURE = 15 * 60_000L;

    static final String KANAL_VAKIT = PlanMantigi.KANAL_VAKIT;
    static final String KANAL_SAYAC = PlanMantigi.KANAL_SAYAC;
    static final String KANAL_TABLO = PlanMantigi.KANAL_TABLO;
    private static final String ESKI_KANAL_SAYAC = "sayac";
    static final String KANAL_SESSIZ = "sessiz";
    private static final int ID_SAYAC = 1;
    /** Eskiden sessizken duran "Telefon sessizde" notu; artık gösterilmez (kullanıcı isteği, 23-11-2026), kalmışsa silinir. */
    private static final int ID_SESSIZ = 2;
    /** SessizServis'in (kısa ön plan hizmeti) bildirimi; genelde hiç görünmez. */
    static final int ID_SERVIS = 3;
    private static final int ID_BILDIRIM = 10;
    // her tür kendi grubunda: Android tabloyu ve vakit bildirimini tek bir "2 bildirim" grubunda toplamasın
    private static final String GRUP_PANEL = "nl.suleymaniyecamii.namaz.panel";
    private static final String GRUP_VAKIT = "nl.suleymaniyecamii.namaz.vakit";

    private Planlayici() {}

    private static SharedPreferences depo(Context c) {
        return c.getSharedPreferences(DEPO, Context.MODE_PRIVATE);
    }

    /** Yeni plan kaydedilince geriye bakılan süre: tam alarm izni yoksa Android alarmı birkaç dakika geciktirebilir. */
    private static final long GECIKME_PAYI = 5 * 60_000L;

    static synchronized void planKaydet(Context c, String json) {
        // yeni plan: geçmişteki olaylar tekrar işlenmesin. Ama gecikmiş (henüz çalmamış) alarmın vakti son 5 dk içindeyse
        // kaybolmasın: uygulama tam o sırada açılınca bildirim gelmiyordu (24-11-2026 hata ayıklama).
        long simdi = System.currentTimeMillis();
        long eski = depo(c).getLong(K_SON, simdi);
        long son = Math.min(simdi, Math.max(eski, simdi - GECIKME_PAYI));
        depo(c).edit().putString(K_PLAN, json).putLong(K_SON, son).commit();
        calistir(c);
    }

    /** Telefona kaydedilen plan (widget'lar da kullanır); uygulama hiç açılmadıysa null. */
    static JSONObject plan(Context c) {
        return planOku(depo(c));
    }

    private static JSONObject planOku(SharedPreferences p) {
        String s = p.getString(K_PLAN, null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    /**
     * Alarm (veya açılış, saat değişimi) geldi. Sessize alma başlıyor veya bitiyorsa kısa bir ön plan hizmetiyle
     * çalıştırılır: Android 17'den beri arka plandaki uygulama zil ayarını değiştiremez (SessizServis).
     * Hizmet başlatılamazsa (ör. "Alarmlar ve hatırlatıcılar" izni yok) eskisi gibi doğrudan.
     */
    static void alarmGeldi(Context c) {
        if (sessizDegisecek(c) && SessizServis.baslat(c)) return;
        calistir(c);
    }

    private static synchronized boolean sessizDegisecek(Context c) {
        SharedPreferences p = depo(c);
        JSONObject plan = planOku(p);
        if (plan == null) return false;
        long simdi = System.currentTimeMillis() + 1000;
        return PlanMantigi.sessizDegisimi(plan, p.contains(K_SESSIZ), p.getLong(K_SON, simdi), simdi);
    }

    /** SessizServis'in bildirimi: sessiz, ertelenmiş (hizmet birkaç ms sürer; Android 12+ göstermez). */
    static android.app.Notification servisBildirimi(Context c) {
        JSONObject plan = planOku(depo(c));
        kanallar(c, plan);
        JSONObject ad = plan == null ? null : plan.optJSONObject("kanallar");
        return new NotificationCompat.Builder(c, KANAL_SESSIZ)
            .setSmallIcon(R.drawable.ic_stat_sessiz)
            .setColor(ContextCompat.getColor(c, R.color.cami_lacivert))
            .setContentTitle(adi(ad, "sessiz", c.getString(R.string.kanal_sessiz)))
            .setSilent(true)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
            .setContentIntent(acilis(c))
            .build();
    }

    /** Vakti gelenleri uygula, geri sayımı güncelle, sonraki alarmı kur. */
    static synchronized void calistir(Context c) {
        SharedPreferences p = depo(c);
        JSONObject plan = planOku(p);
        // alarm birkaç ms erken uyanırsa vakit kaçmasın
        long simdi = System.currentTimeMillis() + 1000;
        long son = p.getLong(K_SON, simdi);
        if (plan == null) return;
        kanallar(c, plan);

        // tek bildirim (kullanıcı isteği, 07-11-2026): panel açıksa vakit bildirimi panelin kendisidir
        boolean panel = panelAcik(c, plan);
        JSONObject yeniUyari = null;
        for (JSONObject b : PlanMantigi.vaktiGelenBildirimler(plan, son, simdi)) {
            if (panel) yeniUyari = b;
            else bildirimGoster(c, b.optString("etiket"), b.optString("baslik"), b.optString("govde"), b.optString("ses"));
        }
        if (yeniUyari != null) p.edit().putString(K_UYARI, yeniUyari.toString()).apply();
        sessizIsle(c, plan, son, simdi);
        sayacGoster(c, plan, simdi, yeniUyari != null);
        // ana ekran widget'ları (19-11-2026): her vakitte sıradakine geçer
        boolean widget = VakitWidget.varMi(c);
        if (widget) VakitWidget.hepsiniGuncelle(c, plan, simdi);
        long alarm = PlanMantigi.sonrakiAlarm(plan, simdi, widget);
        // panel vakit girince sesli uyardı: ezan bitince sessizce yenilensin (üst çubuktaki simge kalkar)
        if (yeniUyari != null) {
            long sessizce = simdi + PlanMantigi.SES_SURE;
            if (alarm == 0 || sessizce < alarm) alarm = sessizce;
        }
        JSONObject u = uyari(p, simdi);
        if (u != null) {
            long bitis = u.optLong("an") + UYARI_SURE;               // uyarı yazısı panelden kalksın
            if (alarm == 0 || bitis < alarm) alarm = bitis;
        }
        alarmKur(c, alarm);
        p.edit().putLong(K_SON, Math.max(son, simdi)).apply();
    }

    // ---------------- bildirim kanalları ----------------
    static void kanallar(Context c, JSONObject plan) {
        if (Build.VERSION.SDK_INT < 26) return;
        JSONObject ad = plan == null ? null : plan.optJSONObject("kanallar");
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        // vakit bildirimleri: titreşim ayarı kanalın kendisinde (kullanıcı isteği, 12-12-2026); kullanılmayan ekin kanalları silinir
        String ek = PlanMantigi.titresimEki(plan), eskiEk = "_t".equals(ek) ? "_n" : "_t";
        boolean titret = "_t".equals(ek);
        NotificationChannel vakit = new NotificationChannel(KANAL_VAKIT + ek, adi(ad, "vakit", c.getString(R.string.kanal_vakit)), NotificationManager.IMPORTANCE_HIGH);
        vakit.enableVibration(titret);
        nm.deleteNotificationChannel(KANAL_VAKIT);                // 12-12-2026'dan önceki kanal (eksiz)
        nm.deleteNotificationChannel(KANAL_VAKIT + eskiEk);
        // normal önem (sessiz bildirimlerin simgesi üst çubukta gizlenebiliyor) ama ses ve titreşim yok
        NotificationChannel sayac = new NotificationChannel(KANAL_SAYAC, adi(ad, "sayac", c.getString(R.string.kanal_sayac)), NotificationManager.IMPORTANCE_DEFAULT);
        sayac.setShowBadge(false);
        sayac.setSound(null, null);
        sayac.enableVibration(false);
        nm.deleteNotificationChannel(ESKI_KANAL_SAYAC);
        // vakte 30 dakikadan fazla varken: en düşük önem, üst çubukta simge yok (kullanıcı isteği, 19-11-2026; 22-11-2026'da düşük önem denendi, geri alındı)
        nm.deleteNotificationChannel(PlanMantigi.DENEME_KANAL_TABLO);
        NotificationChannel tablo = new NotificationChannel(KANAL_TABLO, adi(ad, "tablo", c.getString(R.string.kanal_tablo)), NotificationManager.IMPORTANCE_MIN);
        tablo.setShowBadge(false);
        tablo.setSound(null, null);
        tablo.enableVibration(false);
        nm.createNotificationChannel(tablo);
        NotificationChannel sessiz = new NotificationChannel(KANAL_SESSIZ, adi(ad, "sessiz", c.getString(R.string.kanal_sessiz)), NotificationManager.IMPORTANCE_LOW);
        sessiz.setShowBadge(false);
        // aynı kimlikle yeniden oluşturmak sadece adı günceller (kullanıcının seçtiği ses vb. korunur)
        nm.createNotificationChannel(vakit);
        nm.createNotificationChannel(sayac);
        nm.createNotificationChannel(sessiz);
        // vakit girince ezan (kullanıcı isteği, 08-11-2026): her kayıt (res/raw/ezan_1, ezan_2 …) kendi kanalında.
        // Bildirim kalkınca (dokununca, kaydırınca veya panel sessizce yenilenince) ezan da durur.
        nm.deleteNotificationChannel("vakit_ezan_kisa");      // 1.1'in ilk denemelerindeki kanallar
        nm.deleteNotificationChannel("vakit_ezan_uzun");
        String vakitAdi = vakit.getName().toString();
        for (int n = 1; sesVar(c, "ezan-" + n); n++) {
            String k = PlanMantigi.kanal("ezan-" + n);
            nm.deleteNotificationChannel(k);
            nm.deleteNotificationChannel(k + eskiEk);
            nm.createNotificationChannel(ezanKanali(c, n, vakitAdi + " (Ezan " + n + ")", ek));
        }
    }

    /** Bu ezan kaydı uygulamanın içinde mi? */
    private static boolean sesVar(Context c, String ses) {
        return c.getResources().getIdentifier(ses.replace('-', '_'), "raw", c.getPackageName()) != 0;
    }

    /** Sesin kanalı (titreşim ekiyle); kayıt uygulamada yoksa telefonun sesi (olmayan kanala gönderilen bildirim hiç görünmez). */
    private static String kanalIcin(Context c, JSONObject plan, String ses) {
        String k = PlanMantigi.kanal(ses);
        return (k.equals(KANAL_VAKIT) || sesVar(c, ses) ? k : KANAL_VAKIT) + PlanMantigi.titresimEki(plan);
    }

    /** "ezan-N" kaydının adresi; uygulamada yoksa null. */
    static Uri ezanAdresi(Context c, String ses) {
        return sesVar(c, ses) ? Uri.parse("android.resource://" + c.getPackageName() + "/raw/" + ses.replace('-', '_')) : null;
    }

    private static NotificationChannel ezanKanali(Context c, int n, String ad, String ek) {
        NotificationChannel k = new NotificationChannel(PlanMantigi.kanal("ezan-" + n) + ek, ad, NotificationManager.IMPORTANCE_HIGH);
        Uri ses = ezanAdresi(c, "ezan-" + n);
        k.setSound(ses, new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build());
        k.enableVibration("_t".equals(ek));
        return k;
    }

    private static String adi(JSONObject ad, String k, String yedek) {
        String s = ad == null ? null : ad.optString(k, null);
        return s == null || s.isEmpty() ? yedek : s;
    }

    /** Son vakit uyarısı, hâlâ gösterilecekse (UYARI_SURE içinde). */
    private static JSONObject uyari(SharedPreferences p, long simdi) {
        try {
            String s = p.getString(K_UYARI, null);
            if (s == null) return null;
            JSONObject u = new JSONObject(s);
            long an = u.optLong("an");
            return an <= simdi && simdi - an < UYARI_SURE ? u : null;
        } catch (JSONException e) {
            return null;
        }
    }

    static PendingIntent acilis(Context c) {
        Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean bildirimIzni(Context c) {
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    // ---------------- namaz vakti bildirimi ----------------
    /**
     * Aynı etiket (aynı vakit) birbirinin yerini alır: "15 dk kala"nın yerine "vakit girdi" (yine ses çıkar).
     * ses: "ezan-1" … ise o ezanın kanalından (kanalIcin), yoksa telefonun bildirim sesi.
     */
    @SuppressWarnings("MissingPermission")
    static void bildirimGoster(Context c, String etiket, String baslik, String govde, String ses) {
        if (!bildirimIzni(c)) return;
        JSONObject plan = planOku(depo(c));
        kanallar(c, plan);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, kanalIcin(c, plan, ses))
            .setSmallIcon(R.drawable.ic_stat_cami)
            .setColor(ContextCompat.getColor(c, R.color.cami_lacivert))
            .setContentTitle(baslik)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setGroup(GRUP_VAKIT)
            .setContentIntent(acilis(c));
        if (govde != null && !govde.isEmpty()) b.setContentText(govde);
        // önceki vakitlerin bildirimleri kalkar: bildirim listesinde sadece en son vakit durur
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            if (s.getId() == ID_BILDIRIM && s.getTag() != null && !s.getTag().equals(etiket)) nm.cancel(s.getTag(), ID_BILDIRIM);
        }
        NotificationManagerCompat.from(c).notify(etiket, ID_BILDIRIM, b.build());
    }

    // ---------------- bildirim panelindeki vakit tablosu ----------------
    private static final int[] AD = { R.id.v0_ad, R.id.v1_ad, R.id.v2_ad, R.id.v3_ad, R.id.v4_ad, R.id.v5_ad, R.id.v6_ad };
    private static final int[] SAAT = { R.id.v0_saat, R.id.v1_saat, R.id.v2_saat, R.id.v3_saat, R.id.v4_saat, R.id.v5_saat, R.id.v6_saat };

    /** Panel açıksa sessiz notu ayrıca gösterilmez: tablonun üst satırında durur. */
    private static boolean panelAcik(Context c, JSONObject plan) {
        return plan.optBoolean("sayac") && bildirimIzni(c);
    }

    @SuppressWarnings("MissingPermission")
    private static void sayacGoster(Context c, JSONObject plan, long simdi, boolean uyar) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        JSONObject v = panelAcik(c, plan) ? PlanMantigi.sonrakiVakit(plan, simdi) : null;
        if (v == null) {
            nm.cancel(ID_SAYAC);
            return;
        }
        long an = v.optLong("an");
        JSONObject gun = PlanMantigi.tabloGunu(plan, an);
        // vakit uyarısı (vakit girdi / X dk kala): 15 dk boyunca üst satırda; ilk gönderimde sesli
        JSONObject u = uyari(depo(c), simdi);
        String uyariYazi = u == null ? null : u.optString("baslik");
        // kapalı ve açık halde aynı düzen (üst satır, çizgi, 7 sütun: ad + saat); açık hali daha büyük yazılı
        RemoteViews kucuk = tablo(c, plan, v, gun, simdi, R.layout.bildirim_vakitler_kucuk, uyariYazi);
        RemoteViews buyuk = tablo(c, plan, v, gun, simdi, R.layout.bildirim_vakitler, uyariYazi);
        // panel açıkken ayrı vakit bildirimleri kalmasın (deneme bildirimi hariç)
        NotificationManager nmx = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        for (StatusBarNotification s : nmx.getActiveNotifications()) {
            if (s.getId() == ID_BILDIRIM && s.getTag() != null && !"deneme".equals(s.getTag())) nmx.cancel(s.getTag(), ID_BILDIRIM);
        }
        boolean sesli = uyar && u != null;
        // vakte 30 dk kala: üst çubuktaki cami simgesinin içinde kalan dakika; diğer zamanlar üst çubukta simge yok
        int dk = PlanMantigi.simgeDakikasi(an, simdi);
        // sesli uyarı vakit bildiriminin sesiyle (ezan seçildiyse ezan); sonraki sessiz yenileme sesi durdurur
        String kanal = PlanMantigi.panelKanali(sesli, sesli ? kanalIcin(c, plan, u.optString("ses")) : null, dk);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, kanal)
            .setColor(ContextCompat.getColor(c, R.color.cami_yesil))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(kucuk)
            .setCustomBigContentView(buyuk)
            // kilit ekranı, açılır bildirim ve erişilebilirlik için düz yazı da
            .setContentTitle(sesli ? u.optString("baslik") : v.optString("baslik"))
            .setContentText(sesli ? u.optString("govde") : plan.optString("sayacAlt"))
            .setShowWhen(false)
            .setOngoing(true)
            .setOnlyAlertOnce(!sesli)
            .setSilent(!sesli)
            .setPriority(sesli ? NotificationCompat.PRIORITY_HIGH : dk > 0 ? NotificationCompat.PRIORITY_DEFAULT : NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setGroup(GRUP_PANEL)
            .setSortKey("0")
            .setContentIntent(acilis(c));
        if (dk > 0) b.setSmallIcon(IconCompat.createWithBitmap(CamiSimgesi.ciz(dk)));
        else b.setSmallIcon(R.drawable.ic_stat_cami);
        // en düşük önemde Android bildirimi tek satıra katlar (tablo görünmez): o satırda sıradaki vakte kalan süre,
        // sistemin kendi geri sayımıyla (her dakika yenilemeye gerek yok; kullanıcı isteği, 22-11-2026)
        if (!sesli && dk <= 0 && Build.VERSION.SDK_INT >= 24) {
            b.setShowWhen(true).setWhen(an).setUsesChronometer(true).setChronometerCountDown(true);
        }
        nm.notify(ID_SAYAC, b.build());
    }

    /** Tablo: üst satırda hicri tarih ve "Öğle'ye 1:23:45"; altta günün 7 vakti, sıradaki kırmızı. Sessize alma yazılmaz (23-11-2026). */
    private static RemoteViews tablo(Context c, JSONObject plan, JSONObject v, JSONObject gun, long simdi, int duzen, String uyariYazi) {
        long an = v.optLong("an");
        RemoteViews rv = new RemoteViews(c.getPackageName(), duzen);
        String sol = gun == null ? "" : gun.optString("hicri");
        if (uyariYazi != null && !uyariYazi.isEmpty()) sol = uyariYazi;
        rv.setTextViewText(R.id.ust_sol, sol);
        JSONObject kalan = plan.optJSONObject("kalanKisa");
        rv.setTextViewText(R.id.kalan_etiket, kalan == null ? "" : kalan.optString(v.optString("vakit")));
        rv.setChronometer(R.id.kalan_sayac, SystemClock.elapsedRealtime() + (an - System.currentTimeMillis()), null, true);
        if (Build.VERSION.SDK_INT >= 24) rv.setChronometerCountDown(R.id.kalan_sayac, true);
        JSONArray liste = gun == null ? null : gun.optJSONArray("vakitler");
        // renk (kullanıcının örneği, 12-12-2026): beyaz veya siyah zemin; şeffaf = sistemin bildirim rengi (eskisi gibi)
        String renk = plan.optString("panelRenk", "saydam");
        boolean beyaz = "beyaz".equals(renk), siyah = "siyah".equals(renk);
        int vurgu = ContextCompat.getColor(c, siyah ? R.color.cami_kirmizi_acik : R.color.cami_kirmizi);
        if (beyaz || siyah) {
            int yazi = beyaz ? 0xFF1A1A1A : 0xFFFFFFFF, ikinci = beyaz ? 0xFF5F6368 : 0xFFBDC1C6;
            rv.setInt(R.id.tablo_kok, "setBackgroundResource", beyaz ? R.drawable.bildirim_zemin_beyaz : R.drawable.bildirim_zemin_siyah);
            int p = Math.round(10 * c.getResources().getDisplayMetrics().density);
            rv.setViewPadding(R.id.tablo_kok, p, p, p, p);
            rv.setTextColor(R.id.ust_sol, ikinci);
            rv.setTextColor(R.id.kalan_etiket, yazi);
            rv.setTextColor(R.id.kalan_sayac, yazi);
            rv.setInt(R.id.cizgi, "setColorFilter", yazi);
            for (int i = 0; i < SAAT.length; i++) {
                rv.setTextColor(SAAT[i], yazi);
                rv.setTextColor(AD[i], ikinci);
            }
        }
        for (int i = 0; i < SAAT.length; i++) {
            JSONObject x = liste == null ? null : liste.optJSONObject(i);
            boolean sirada = x != null && x.optLong("an") == an;
            rv.setTextViewText(SAAT[i], x == null ? "" : sirada ? kalin(x.optString("saat")) : x.optString("saat"));
            rv.setTextViewText(AD[i], x == null ? "" : sirada ? kalin(x.optString("ad")) : x.optString("ad"));
            if (sirada) {
                rv.setTextColor(SAAT[i], vurgu);
                rv.setTextColor(AD[i], vurgu);
            }
        }
        return rv;
    }

    /** Sıradaki vakit tabloda kalın (ve kırmızı). */
    private static CharSequence kalin(String s) {
        SpannableString k = new SpannableString(s);
        k.setSpan(new StyleSpan(Typeface.BOLD), 0, s.length(), 0);
        return k;
    }

    // ---------------- sessize alma ----------------
    private static void sessizIsle(Context c, JSONObject plan, long son, long simdi) {
        SharedPreferences p = depo(c);
        JSONObject durum = null;
        try {
            String s = p.getString(K_SESSIZ, null);
            if (s != null) durum = new JSONObject(s);
        } catch (JSONException e) {
            durum = null;
        }
        JSONObject donem = PlanMantigi.aktifSessiz(plan, simdi);
        if (durum != null) {
            // bizim başlattığımız dönem: bitti mi veya ayar kapatıldı mı?
            if (donem == null) {
                sessizBitir(c, durum);
                p.edit().remove(K_SESSIZ).apply();
            } else if (donem.optLong("bit") != durum.optLong("bit")) {
                try {
                    durum.put("bit", donem.optLong("bit"));
                } catch (JSONException e) { /* */ }
                p.edit().putString(K_SESSIZ, durum.toString()).apply();
            }
            return;
        }
        if (donem != null && PlanMantigi.yeniBasladi(donem, son, simdi)) {
            JSONObject yeni = sessizBaslat(c, plan.optString("sessizMod", "sessiz"));
            sessizSonYaz(c, donem.optLong("bas"), yeni.optString("sonuc"));
            if (!yeni.has("kurulan")) return;
            try {
                yeni.put("bit", donem.optLong("bit"));
            } catch (JSONException e) { /* */ }
            p.edit().putString(K_SESSIZ, yeni.toString()).apply();
            // sessize alındı diye bildirim yok (kullanıcı isteği, 23-11-2026)
        }
    }

    /**
     * Telefonu sessize (veya titreşime) alır; zaten sessizse dokunmaz.
     * Döner: { sonuc, eski?, kurulan? }; "kurulan" sadece telefonun ayarı değiştiyse vardır.
     * sonuc: sessiz | titresim | titresimIzinYok | zatenSessiz | zatenTitresim | rahatsizEtmeyin | izinYok
     */
    private static JSONObject sessizBaslat(Context c, String mod) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        JSONObject d = new JSONObject();
        int eski = am.getRingerMode();
        if (eski == AudioManager.RINGER_MODE_SILENT) return sonuc(d, "zatenSessiz");
        // kullanıcı zaten "Rahatsız Etmeyin"deyse (veya bir mod açıksa) dokunma
        if (nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL) return sonuc(d, "rahatsizEtmeyin");
        int hedef = "titresim".equals(mod) ? AudioManager.RINGER_MODE_VIBRATE : AudioManager.RINGER_MODE_SILENT;
        // "Rahatsız Etmeyin" erişimi yoksa sessiz yapılamaz: titreşim
        boolean izinYok = hedef == AudioManager.RINGER_MODE_SILENT && !nm.isNotificationPolicyAccessGranted();
        if (izinYok) hedef = AudioManager.RINGER_MODE_VIBRATE;
        if (eski == hedef) return sonuc(d, "zatenTitresim");
        try {
            am.setRingerMode(hedef);
        } catch (SecurityException e) {
            if (hedef != AudioManager.RINGER_MODE_SILENT) return sonuc(d, "izinYok");
            try {
                am.setRingerMode(AudioManager.RINGER_MODE_VIBRATE);
                izinYok = true;
            } catch (SecurityException e2) {
                return sonuc(d, "izinYok");
            }
        }
        int kurulan = am.getRingerMode();
        if (kurulan == eski) return sonuc(d, "izinYok");          // telefon (üretici) değişikliği kabul etmedi
        try {
            d.put("eski", eski);
            d.put("kurulan", kurulan);
        } catch (JSONException e) { /* */ }
        return sonuc(d, kurulan == AudioManager.RINGER_MODE_SILENT ? "sessiz" : izinYok ? "titresimIzinYok" : "titresim");
    }

    private static JSONObject sonuc(JSONObject d, String s) {
        try {
            d.put("sonuc", s);
        } catch (JSONException e) { /* */ }
        return d;
    }

    private static void sessizSonYaz(Context c, long an, String sonuc) {
        JSONObject o = new JSONObject();
        try {
            o.put("an", an);
            o.put("sonuc", sonuc);
        } catch (JSONException e) { /* */ }
        depo(c).edit().putString(K_SESSIZ_SON, o.toString()).apply();
    }

    /** Son sessize alma denemesi: { an, sonuc } veya null. */
    static JSONObject sessizSon(Context c) {
        try {
            String s = depo(c).getString(K_SESSIZ_SON, null);
            return s == null ? null : new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    /** Eski haline döndürür; kullanıcı bu arada sesi kendisi değiştirdiyse dokunmaz. */
    private static void sessizBitir(Context c, JSONObject durum) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        if (am.getRingerMode() == durum.optInt("kurulan", -1)) {
            try {
                am.setRingerMode(durum.optInt("eski", AudioManager.RINGER_MODE_NORMAL));
            } catch (SecurityException e) { /* izin geri alındı */ }
        }
        NotificationManagerCompat.from(c).cancel(ID_SESSIZ);
    }

    // ---------------- alarm ----------------
    static boolean tamAlarmVar(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am.canScheduleExactAlarms();
    }

    private static void alarmKur(Context c, long an) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(
            c, 0, new Intent(c, VakitAlici.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        if (an <= 0) {
            am.cancel(pi);
            return;
        }
        if (tamAlarmVar(c)) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, an, pi);
        } else {
            // izin yoksa: telefon uykudaysa birkaç dakika gecikebilir
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, an, pi);
        }
    }
}
