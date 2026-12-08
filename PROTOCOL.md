# Kozmos Blaze-30 – BLE protokolü

Kaynaklar:
- Resmi uygulama `cn.com.kozmos` v1.3, decompile. Blaze-30 = **`model = 30`**, modül `model/newx6s/`
  (`NetData.java` gönderim tablosu, `BluetoothLeService.model30()` alım).
  ⚠️ `guitar_control` (model 46) modülü benzer görünüyor ama **Blaze değil** – onun el sıkışması (`AC "GUITAR"`) amfi tarafından yok sayılıyor.
- Resmi uygulama çalışırken alınan logcat (2026-12-06 23:45): `senddata:` / `myrevedive:` satırları.
- nRF Connect gözlemleri.

## Bağlantı
- BLE adı: `BLAZE-30 APP`, bonding/şifreleme yok
- Servis `0000fff0-0000-1000-8000-00805f9b34fb`
  - **Yazma (app → amfi): `fff3`**
  - **Bildirim (amfi → app): `fff2`** (CCCD ile NOTIFY aç)
- Uygulama komutları 300 ms aralıkla kuyruktan gönderiyor.

## El sıkışma (bağlanınca)
```
FE 0D AB 41 34 42 00 00 00 FF      ("A4B")
```
Amfi hemen tam durumu `BB`…`C0` paketleriyle döker (logcat'te doğrulandı, ~200 ms aralıkla).

✅ **Doğrulandı (nRF Connect, 2026-12-06):** bu el sıkışmadan sonra `FE0D0203021E000000FF` amfinin gain'ini değiştirdi.
El sıkışma olmadan amfi tüm komutları yok sayıyor.
Ayrıca `FE 0D AA 00 00 00 00 00 00 FF` komutu var (index 0,0 – ne işe yaradığı bilinmiyor).

## App → amfi (FFF3): 10 bayt
```
FE 0D <grup> <alt> <param> <değer> 00 00 00 FF
```

### Gitar
| Ayar | Bayt dizisi (VV = değer) | Aralık |
|---|---|---|
| Gitar volume | `FE0D020100VV000000FF` | |
| Efekt seviyesi | `FE0D020200VV000000FF` | (bkz. echo – aynı kod) |
| Echo / delay | `FE0D020200VV000000FF` | |
| **Reverb** | `FE0D020201VV000000FF` | 0–50 (logcat'te görüldü) |
| **Amp type** | `FE0D020300VV000000FF` | 0–4 |
| Amp level | `FE0D020301VV000000FF` | |
| **Gain** | `FE0D020302VV000000FF` | 0–30 (panel `1E`'ye kadar raporluyor) |
| Bass / Middle / High (amp) | `FE0D020303VV…` / `020304` / `020305` | ❌ Blaze'de etkisiz (2026-12-07 testi) – uygulamadan kaldırıldı |
| EQ hepsini sıfırla? | `FE0D02040000000000FF` | |
| EQ bant 1–7 | `FE0D02040NVV000000FF` (N=1..7) | 0–20, 10 = 0 (amfide −10…+10) ✅ çalışıyor |
| Modülasyon tipi | `FE0D020500VV000000FF` | ✅ 0 kapalı, 1 Flanger, 2 Chorus, 3 Phaser, 4 Wah, 5 Vibrato (amfide doğrulandı 2026-12-07; 6+ geçersiz, ekranda Çince yazı) |
| Mod rate / res / depth | `FE0D020501VV…` / `020502` / `020503` | seçili mod için |
| Noise gate threshold | `FE0D020600VV000000FF` | aralık bilinmiyor (döküm 12 gösterdi, uygulamada 0–20) |
| Noise gate time | `FE0D020601VV000000FF` | aralık bilinmiyor (uygulamada 0–20) |
| Ton: bass / middle / high | `FE0D020700VV…` / `020701` / `020702` | ❌ 0–20 ile denendi, amfide etkisiz (2026-12-07). Amfinin menüdeki bass/mid/treble kodu hâlâ bilinmiyor |

### Diğer
| Ayar | Bayt dizisi |
|---|---|
| Kulaklık | `FE0D010200VV000000FF` ⚠️ preset yükle ile **aynı bayt** – Blaze uygulamasında kulaklık için bunu gönderen ekran yok |
| Live mode | `FE0D010300VV000000FF` |
| Preset **kaydet** (slot = tcMode) | `FE0D010100VV000000FF` ⚠️ |
| Preset **yükle** (slot = tcMode) | `FE0D010200VV000000FF` |
| Tuner aç/kapa | `FE0D060100VV000000FF` (1 aç, 0 kapa) ❌ Blaze'de çalışmadı (2026-12-08), uygulamadan kaldırıldı |
| AUX volume | `FE0D040100VV000000FF` |
| AUX EQ 1–7 | `FE0D04080NVV000000FF` |
| AUX bass/mid/high | `FE0D040A00VV…` / `040A01` / `040A02` |
| Drum machine aç/kapa | `FE0D040900VV000000FF` ❌ Blaze'de çalışmadı (2026-12-08), uygulamadan kaldırıldı |
| Drum tipi / hız / ses | `FE0D040901VV…` / `040902` / `040903` | tip 0–10, hız 0–15, ses 0–10 (resmi uygulamanın düğmeleri) |
| Kayıt (AUX record) | `FE0D040600VV000000FF` |
| Mikrofon (bu cihazda yok olabilir) | `FE0D03....` |

⚠️ `FE0D01010000000000FF` (index 0,16) – amacı kesin değil (kaydet/sıfırla); **göndermeyin**.

## Kulaklık takılıyken hoparlörü kapatma
Resmi Blaze uygulamasında böyle bir ayar yok. `NetData`'daki "kulaklık" komutu (`01 02 00 VV`), ana ekrandaki
**load** düğmesinin gönderdiği preset yükleme komutuyla bayt bayt aynı; Live mode (`01 03 00 VV`) da başka bir
preset komutuyla aynı. Amfi `FE 0F 01 02 00 VV` gönderince resmi uygulama yalnızca el sıkışmayı yeniden yapıyor.
Bu yüzden uygulamaya eklenmedi; amfi yanındayken `?debug` ile kulaklık takıp çıkarınca gelen paket izlenip
denenebilir.

## Bluetooth'tan erişilemeyen ayarlar (2026-12-07 testleri)
Amfinin kendi menüsündeki **gitar bass/middle/treble** (gain'e basılı tutunca) ve **müzik bass/middle/treble**
(master'a basılı tutunca), −10…+10:
- Değiştirilince amfi hiçbir paket göndermiyor.
- Yeniden bağlanınca gelen döküm (`BB`–`C0`) bu değişiklikten sonra **bayt bayt aynı** kaldı; yani dökümde de yoklar.
- `FE0D0203 03/04/05` (0–12) ve `FE0D0207 00/01/02` (0–20) yazıldı, amfide etkisi olmadı.
Sonuç: bu ayarlar BLE'den okunamıyor; ton için 7 bant EQ (`02 04 0N`, çalışıyor) kullanılıyor.

Aynı karşılaştırmada uygulamadan değiştirilen **reverb tone/time** (`05 03`, `05 04`) ve **reverb mix** (`02 02 01`)
değerleri yeni dökümde değişmiş olarak geldi → bu komutlar amfiye işleniyor.

## USB ses kartı
Amfi USB ile bağlanınca ses kartı gibi görünüyor. Bilgisayara giden ses amfinin amp modelinden ve
efektlerinden geçmiş oluyor (kayıt sırasında Clean → Metal değişince kaydedilen ses değişti, 2026-12-07).
Yani BLE'den ayarlanan noise gate GarageBand kaydında da etkili.

## Amfi → app (FFF2): 16 bayt
```
FE 0F <grup> <alt> <param> <değer> 00 … FF
```
- Tek ayar raporu: komutla **aynı** `grup alt param` kodları (örn. panel gain: `FE 0F 02 03 02 VV …`).
- Pil (`41`): `FE 0F 41 00 <şarj> <seviye> …` ~0,7 sn'de bir; şarj 0/1, seviye 0–4.
- `FE 0F 40 00 04 VV …` → `information`
- **Tuner** (tuner açıkken): `FE 0F 06 00 00 <tel> <sapma> …`. Tel 0 = kalın E … 5 = ince E
  (resmi uygulamanın görsellerinden). Sapma 10 = akortlu, küçük = pes, büyük = tiz; resmi uygulama 2–18 aralığında çiziyor.
- **Durum dökümü** (`[15] = FF`):
  - `BB`: [3] gitar vol, [4] efekt seviye, [5] amp type, [6] amp level, [7] gain, [8–14] EQ1–7
  - `BC`: [3] mod tipi, [4–12] mod0–2 rate/res/depth, [13] echo, [14] reverb
  - `BD`: [3–7] mod3–4, [8] noise thr, [9] noise time, [10–12] amp bass/mid/high, … (alanlar çakışıyor – kodda iki yorum var)
  - `BE`–`C0`: mic/AUX alanları
  - `BF`: [8] davul aç/kapa, [9] davul tipi, [10] hız, [11] ses (BD [8]/[9] = noise gate eşik/süre)
  - Örnek (logcat): `BB 09 00 02 19 00 14 0A 0A 0A 0A 0A 0A` → vol 9, amp 2, level 25, gain 0, EQ1 20, diğer EQ 10
