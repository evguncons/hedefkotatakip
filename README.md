# Hedef AVM - Şube Gecikme Tahsilat Takip Sistemi

Mağazalara gecikme aramaları yaptırılır; her şubenin **gecikme tahsilatının gecikmiş bakiyeye oranı** (`Yapılan Tahsilat / Gecikmiş Bakiye × 100`) bu sistemde takip edilir. Şubeler yalnızca kendi oranlarını ve sıralarını görür, TL tutarları gösterilmez.

## Özellikler

- **Şube girişi:** Şube adını ve şifresini seçen personel yalnızca kendi tahsilat oranını, ilerleme çubuğunu ve şubeler arasındaki sırasını görür.
- **Yönetici paneli:**
  - Tüm şubelerin tahsilat oranları, son giriş zamanları ve günlük ilerleme geçmişi.
  - Şube giriş logları (Google Sheets'te `GİRİŞ_LOGLARI` sayfası).
  - Google Sheets bağlantısı: veriler bağlı dosyadan kendiliğinden okunur, elle yükleme yoktur.
  - Şube şifrelerini ve yönetici şifresini değiştirme.

## Google Sheets bağlantısı

Veriler "Taksit Analiz Kümülasyonu" taslağındaki Google Sheets dosyasından okunur. Bağlantı, yönetici panelinin **Sheets** bölümüne bir kez yapıştırılır. Depo herkese açık olduğu için bağlantı kodda değil, Apps Script'in Script Properties alanında (`SOURCE_SPREADSHEET_ID`) tutulur. Dosya, web uygulamasını çalıştıran Google hesabının erişimine açık olmalıdır.

`Sonuç` sayfasından okunanlar:

| Alan | Kaynak |
|---|---|
| Dönem | A1 başlığı, ör. `ARALIK 2026 GECİKME TAHSİL HEDEFİ` (zorunlu) |
| Şube | İlk sütun (`GENEL TOPLAM` satırı atlanır) |
| Gecikmiş bakiye | `Gecikmiş Bakiye` |
| Tahsilat | `YAPILAN TAHSİLAT` |

- Sheets her şube girişinde ve panel açıkken dakikada bir okunur. Sistem dosyaya yazmaz, yalnızca okur.
- Tutarlar değiştiyse sistem tablosundaki dönem sayfası ve günlük geçmiş güncellenir. Geçmişte her günün son durumu kalır; değişiklik, sistem onu ilk okuduğu günün kaydına girer.
- Bir hücre okunamazsa (ör. `#REF!`) son sağlam veri gösterilmeye devam eder ve panelde uyarı çıkar.
- Yeni aya geçmek için A1 başlığını değiştirmek yeterlidir; önceki dönem panelde kalır.

## Proje yapısı

- `index.html`: Arayüz. Streamlit (`app (3).py`) bu dosyayı gösterir.
- `apps-script/Code.gs`, `apps-script/appsscript.json`: Google Apps Script backend'i (bağlı Sheets'i okur, web uygulaması olarak API sunar).
- `.clasp.json`: Apps Script proje kimliği (`hedef kota takip`).
- `.github/workflows/apps-script-deploy.yml`: Otomatik Apps Script güncellemesi.

## Apps Script otomatik güncelleme

`main` dalına `apps-script/` altında bir değişiklik push edildiğinde GitHub Actions:

1. `clasp push --force` ile kodu Apps Script projesine gönderir,
2. `clasp redeploy` ile yeni bir sürüm oluşturup mevcut web uygulaması dağıtımını günceller. `/exec` adresi değişmez, `index.html` içindeki `API_URL` aynı kalır.

Kurulum (bir kez): GitHub deposunda **Settings → Secrets and variables → Actions** altında `CLASPRC_JSON` adlı bir gizli anahtar oluşturup içine `clasp login` sonrası oluşan `~/.clasprc.json` dosyasının içeriğini yapıştırın. Workflow, **Actions** sekmesinden elle de çalıştırılabilir.

Yerelden elle güncellemek için:

```bash
clasp push --force
clasp redeploy AKfycbwgob1veFjUG7lI7f4NB6FxO94dGepdH64CYiCJdZLdfaj_hFCj7fZQ8s1s0pJqA3eH --description "elle güncelleme"
```

## Şifreler

Depo herkese açık olduğu için şifreler kodda tutulmaz:

- Yönetici şifresi Google Sheets'teki `SİSTEM_AYARLAR` sayfasının `ADMIN_PASSWORD` satırındadır. Satır yoksa Apps Script **Proje Ayarları → Script Properties** altındaki `ADMIN_PASSWORD` değeri kullanılır.
- Şube şifreleri aynı sayfada, şube adlarının yanındadır. Yeni kurulumda rastgele üretilir.

## Arayüz derlemesi

Arayüz sınıflarını veya Tailwind temasını değiştirdikten sonra `npm ci` ve `npm run build` çalıştırın. Derleme, CSS'yi `index.html` içine yazar.

Şube ve dönem listeleri 60 saniye önbellekte kalır. Şube şifresi kaydetme veya Sheets'ten yeni veri gelmesi listeyi yeniler.
