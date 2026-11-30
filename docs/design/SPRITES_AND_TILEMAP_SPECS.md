# Spesifikasi Sprite Sheet & Tilemap (16-Bit 2.5D)

## 1. Watak Malaysia (32x32 / 48x48 piksel)
- **4 Watak Asas** (tanpa perbezaan statistik):
  - `amir` (Amir)
  - `meiling` (Mei Ling)
  - `arjun` (Arjun)
  - `alex` (Alex)
- **8 Pilihan Pakaian**: Baju Melayu, Baju Kurung, Baju Batik, T-shirt Kasual, Pakaian Sukan, Pakaian Tradisional Cina, Pakaian Tradisional India, Pakaian Kasual Moden.
- **Animasi Disokong**: `idle`, `walk`, `run`, `jump`, `catch`, `hit`, `fall`, `win`, `lose`, `cheer` dengan 4 arah (`down`, `up`, `left`, `right`) dan bayang elips di kaki.

## 2. Kenderaan & Entiti
- **Kereta Kampung (`32x32`)**: Gaya kompak klasik Malaysia (lampu bulat, bumbung berwarna slot P1–P4, 4 tayar berpusing, kesan asap & drift).
- **Kereta Kebal Mainan (`32x32`)**: Badan berkotak comel dengan turet meriam berputar 360° dan cincin perisai cahaya biru ketika Butang B aktif.
- **Ayam (`24x24`)**: Ayam kampung putih (`1 mata`) dan Ayam Serama emas berkilau (`3 mata`) dengan kepakan sayap kartun.
- **Bom Kartun (`24x24`)**: Sumbu berapi + bayang amaran merah membesar di lantai sebelum letupan kartun.
- **Hantu Kartun (`32x32`)**: Watak cerita rakyat bergaya comel-seram berterbangan lembut (tiada unsur gore).

## 3. Tilemap Persekitaran (`32x32`)
- Rumput, laluan tanah, jalan tar bergaris putih, sawah padi berpetak, air sungai beranimasi, jambatan kayu, tembok bata, kotak kayu boleh musnah, dan 5 fasa jubin lantai runtuh.
