# Cinegy Raporlayıcı

Cinegy Desktop XML yayın kayıtlarını saniyeler içinde ayrıştıran, canlı bağlantıları, sunucu ve programları, stüdyo konuklarını, yakın plan röportajları, M-Muhabir/K-Kameraman kayıtlarını ve 3G/4G/5G kamera kodlarını tek yerel veritabanında toplayıp Excel (`.xlsx`) raporu üreten hafif masaüstü uygulaması.

**Rust + Tauri 2 + SQLite + React + Glisse Liquid Glass** ile geliştirilmiştir. Kurulumsuz tek dosya portable sürüm (~13 MB), Windows Setup (`.exe`) ve kurumsal `.msi` olarak dağıtılabilir.

---

## Ekran Görüntüleri

### Ana Özet Ekranı (Açık Tema ve Alan Grafiği)
Canlı kanal, özel kişi grubu ve yıl filtreleri doğrudan ana ekrandan tek tıkla değiştirilir; Alan, Sütun, Isı Haritası ve Halka grafikleri arasında anında geçiş yapılır.

<p align="center">
  <img src="docs/screenshots/01-ozet-acik.svg" alt="Ana Özet Ekranı - Açık Tema" width="100%" />
</p>

### Koyu Tema ve Aylık Yoğunluk Isı Haritası
Uzun süreli yayın odası kullanımı için göz yormayan koyu tema ve 12 aylık kişi bazlı yoğunluk ısı haritası.

<p align="center">
  <img src="docs/screenshots/02-ozet-koyu-isi-haritasi.svg" alt="Koyu Tema ve Isı Haritası" width="100%" />
</p>

### Sunucu ve Program Analizi
XML açıklamalarındaki `"Sunucu ile Program"` kalıplarından bölüm sayısı, canlı bağlantı ve konuk sayısı ile ortalama yayın süresi otomatik hesaplanır.

<p align="center">
  <img src="docs/screenshots/03-sunucu-programlar.svg" alt="Sunucu ve Program Analizi" width="100%" />
</p>

### Serbest Kişi Grupları
Simultane, Yurt Muhabirleri, Dış Haberler, İstanbul veya dilediğiniz başka bir adla kendi kişi gruplarınızı oluşturup grup bazlı rapor ve Excel çıktısı alabilirsiniz.

<p align="center">
  <img src="docs/screenshots/04-kisi-gruplari.svg" alt="Özel Kişi Grupları" width="100%" />
</p>

### Zengin Ayarlar ve Otomatik 3G / 4G / 5G Kamera Tablosu
XML dosyalarındaki tüm `3G`, `4G` ve `5G` kamera kodları otomatik algılanır, tekrar ekleme engellenir ve aranabilir tablo üzerinden hariç tutulabilir veya silinebilir.

<p align="center">
  <img src="docs/screenshots/05-ayarlar-kameralar.svg" alt="Ayarlar ve Kamera Kodları" width="100%" />
</p>

---

## Öne Çıkan Özellikler

- **Sürükle Bırak ve Toplu Klasör Aktarımı:** Tekli XML, çoklu XML veya tüm klasörü pencereye bırakarak anında içeri aktarın.
- **Akıllı Mükerrer Koruması:** Aynı yayın kaydı birden fazla muhabir XML dosyasında geçse bile Cinegy kimliği ve zaman kodu kontrol edilerek yalnızca bir kez sayılır.
- **Dinamik Kanal Yönetimi:** Varsayılan olarak A Haber Yayın Kaydı seçilidir; A News, Vav TV, Libero, A Spor, A Para, ATV gibi kanallar açılıp kapatılabilir ve istenildiği kadar yeni kanal eklenebilir.
- **Otomatik 3G / 4G / 5G Kamera Algılama:** Ham saha yayınlarını tek anahtarla yayın raporundan hariç tutun veya istediğiniz kamera numarasını ayrı olarak izleyin.
- **AppData Kalıcı Veritabanı:** Tüm arşivler, özel gruplar, kanallar ve ayarlar `%APPDATA%\CinegyRapor\archive.db` içinde saklanır; yeni sürümlerde veya kurulumsuz taşımada veri kaybı yaşanmaz.
- **Tek Tıkla Yedekleme ve Geri Yükleme:** Veritabanını ve tüm kurallarınızı tek `.db` dosyası olarak dışa aktarıp başka bir bilgisayara taşıyabilirsiniz.
- **Formüllü Excel Çıktısı:** Rust ile anında `Özet` (Ocak–Aralık matrisi + `=SUM(...)` formülleri), `Sunucu ve Programlar` ve isteğe bağlı `Detay` sayfaları üretilir.

---

## İndirme ve Kurulum

En güncel Windows paketlerini bu deponun **Releases** (Sürümler) bölümünden indirebilirsiniz:

| Paket | Açıklama |
| --- | --- |
| `CinegyRapor-Portable.exe` | Kurulum gerektirmez, doğrudan çift tıklayarak çalışır |
| `Cinegy Rapor_1.0.0_x64-setup.exe` | Standart Windows kurulum sihirbazı |
| `Cinegy Rapor_1.0.0_x64_en-US.msi` | Kurumsal Windows MSI paketi |

---

## Kaynak Koddan Derleme

Gereksinimler: **Node.js 20+**, **Rust (stable)** ve Windows üzerinde **Visual Studio C++ Build Tools**.

```bash
npm install --legacy-peer-deps
npm run tauri build
```

Geliştirme modunda çalıştırmak için:

```bash
npm run tauri dev
```

Yeni sürüm paketi yayınlamak için bir etiket oluşturup göndermeniz yeterlidir; GitHub Actions otomatik olarak Portable EXE, Setup EXE ve MSI paketlerini derleyip Releases sayfasına ekler:

```bash
git tag v1.0.0
git push origin v1.0.0
```
