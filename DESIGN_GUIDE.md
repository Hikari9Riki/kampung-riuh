# DESIGN GUIDE — KAMPUNG RIUH!
> *"Satu skrin. Empat pemain. Seribu gelagat."*

## 1. Arah Seni: Tropical Malaysian Retro Arcade (16-Bit Pixel Art 2.5D)
- **Perspektif**: Top-down 3/4 view dengan *depth sorting* berasaskan kedudukan kaki (`y`) watak dan bayang elips gelap (`rgba(20, 16, 12, 0.35)`).
- **Penapisan Tekstur**: `pixelArt: true` / `nearest-neighbor` dalam Phaser 3 supaya piksel sentiasa tajam pada semua skrin TV dan telefon.
- **Identiti Budaya Malaysia**: Rumah kayu bertiang dengan bumbung zink, pokok kelapa & pisang, sawah padi, warung kopi, bendera pesta kampung (*panji-panji*), motif batik pada bingkai kad, serta watak kepelbagaian Malaysia (Amir, Mei Ling, Arjun, Alex) yang 100% seimbang tanpa stereotaip.

## 2. Sistem Warna Identiti Pemain (Wajib & Konsisten)
| Slot | Kod | Warna | Hex | Corak Mesra Buta Warna |
| :--- | :--- | :--- | :--- | :--- |
| Pemain 1 | **P1** | Merah | `#E74C3C` | Bulatan / Jalur Tegak |
| Pemain 2 | **P2** | Biru | `#3498DB` | Segi Tiga / Bintik |
| Pemain 3 | **P3** | Kuning | `#F1C40F` | Berlian / Pepenjuru |
| Pemain 4 | **P4** | Hijau | `#2ECC71` | Segi Empat / Silang |

Setiap watak, kenderaan, kereta kebal, papan skor, latar controller telefon, dan kad keputusan memaparkan **lencana P1 / P2 / P3 / P4** berkontras tinggi.

## 3. Pencahayaan Masa
- **Pagi / Petang Cerah**: *Lumba Balik Kampung*, *Ayam Lepas!*, *Bom Bertaburan!*, *Tempur Tin!*, *Jangan Jatuh!*
- **Malam Berkabus & Lampu Jalan**: *Jangan Pandang Belakang!* dengan bulatan cahaya lampu jalan kekuningan dan kon lampu suluh pemain.

## 4. Rujukan Dokumen Lakaran
- [Moodboard & Palet Warna](docs/design/MOODBOARD_AND_PALETTE.md)
- [Spesifikasi Sprite & Tilemap](docs/design/SPRITES_AND_TILEMAP_SPECS.md)
- [Wireframe UI, Lobi, GM & 4 Controller](docs/design/UI_AND_CONTROLLER_WIREFRAMES.md)
- [Lakaran 6 Arena Mini-Game](docs/design/MINIGAME_ARENA_SKETCHES.md)
