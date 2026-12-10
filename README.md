# Hedef AVM - Şube Gecikme Tahsilat Takip Sistemi

Mağazalara gecikme aramaları yaptırılır; her şubenin **gecikme tahsilatının kotaya oranı** (`Gecikme Tahsilat Toplam / kota × 100`) bu sistemde takip edilir. Şubeler yalnızca kendi oranlarını ve sıralarını görür, TL tutarları gösterilmez.

## Özellikler

- **Şube girişi:** Şube adını ve şifresini seçen personel yalnızca kendi tahsilat oranını, ilerleme çubuğunu ve şubeler arasındaki sırasını görür.
- **Yönetici paneli:**
  - Tüm şubelerin tahsilat oranları, son giriş zamanları ve günlük ilerleme geçmişi.
  - Şube giriş logları (Google Sheets'te `GİRİŞ_LOGLARI` sayfası).
  - Excel / CSV yükleme: dosya, seçili dönemin sayfasına (ör. `ARALIK 2026`) yazılır ve oranlar hesaplanır.
  - Şube şifrelerini ve yönetici şifresini değiştirme.

## Excel formatı

| Mağaza Adı | kota | Gecikme Tahsilat Toplam |
|---|---|---|
| PAŞABAHÇE | 2012000 | 35537 |

Yönetici panelindeki "Örnek şablonu indir" düğmesi bu şablonu verir. Eski `Net Peşinat Toplam` başlıklı dosyalar ve sayfalar da okunmaya devam eder.

## Proje yapısı

- `index.html`: Arayüz. Streamlit (`app (3).py`) bu dosyayı gösterir.
- `apps-script/Code.gs`, `apps-script/appsscript.json`: Google Apps Script backend'i (Sheets'e yazar, web uygulaması olarak API sunar).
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

Şube ve dönem listeleri 60 saniye önbellekte kalır. Uygulama içinden veri yükleme veya şube şifresi kaydetme listeyi yeniler; doğrudan Google Sheets'te yapılan değişiklikler bir dakika içinde görünür.
