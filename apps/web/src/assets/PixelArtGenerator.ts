import type Phaser from 'phaser';
import {
  CHARACTERS,
  PLAYER_SLOT_THEMES,
  type CharacterId,
  type PlayerSlot,
} from '../../../../packages/shared/src/index';

// Penjana Aset Pixel Art 16-Bit Prosedur (Nearest-Neighbor, 0 Emoji sebagai watak akhir!)
function makePixelCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  return c;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

export function registerPixelArtTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('char_amir_1_0')) return;

  // 1. Sprite Watak Malaysia (Amir, Mei Ling, Arjun, Alex) x 4 Warna Slot (P1-P4) x 2 Bingkai Jalan
  for (const ch of CHARACTERS) {
    for (const slot of [1, 2, 3, 4] as PlayerSlot[]) {
      const slotHex = PLAYER_SLOT_THEMES[slot].hex;
      const darkHex = PLAYER_SLOT_THEMES[slot].darkHex;

      for (const frame of [0, 1]) {
        const key = `char_${ch.id}_${slot}_${frame}`;
        const canvas = makePixelCanvas(32, 32, (ctx) => {
          const stepOffset = frame === 1 ? 1 : 0;

          // Bayang elips kaki
          ctx.fillStyle = 'rgba(18, 22, 18, 0.36)';
          ctx.fillRect(8, 27, 16, 4);

          // Kaki & selipar (beranimasi antara bingkai 0 & 1)
          px(ctx, 10, 23 - stepOffset, 4, 5, '#2c3e50');
          px(ctx, 18, 23 + stepOffset - 1, 4, 5, '#2c3e50');
          px(ctx, 9, 27 - stepOffset, 5, 2, '#5d4037');
          px(ctx, 18, 27 + stepOffset - 1, 5, 2, '#5d4037');

          // Badan / Pakaian berwarna identiti slot P1-P4 dengan garisan gelap piksel
          px(ctx, 8, 15, 16, 9, '#1a1c2c');
          px(ctx, 9, 16, 14, 7, slotHex);
          px(ctx, 9, 21, 14, 2, darkHex); // Jalur sampin / batik bawah

          // Lengan kiri & kanan
          px(ctx, 6, 16 + stepOffset, 3, 6, ch.skinTone);
          px(ctx, 23, 17 - stepOffset, 3, 6, ch.skinTone);

          // Kepala Chibi 16-bit (sedikit besar & comel)
          px(ctx, 8, 4, 16, 12, '#1a1c2c');
          px(ctx, 9, 5, 14, 10, ch.skinTone);

          // Rambut / Aksesori mengikut watak
          px(ctx, 8, 3, 16, 4, ch.hairColor);
          if (ch.id === 'amir') {
            // Songkok tradisi kemas
            px(ctx, 9, 1, 14, 4, '#1b1b24');
            px(ctx, 10, 4, 12, 1, '#f1c40f');
          } else if (ch.id === 'meiling') {
            // Sanggul comel kiri kanan
            px(ctx, 6, 5, 3, 4, ch.hairColor);
            px(ctx, 23, 5, 3, 4, ch.hairColor);
            px(ctx, 7, 5, 1, 2, '#e74c3c');
            px(ctx, 24, 5, 1, 2, '#e74c3c');
          } else if (ch.id === 'arjun') {
            px(ctx, 8, 4, 16, 3, ch.hairColor);
            px(ctx, 10, 3, 12, 2, ch.hairColor);
          } else {
            // Alex: rambut gaya retro
            px(ctx, 8, 3, 16, 4, ch.hairColor);
            px(ctx, 18, 2, 5, 2, ch.hairColor);
          }

          // Mata ekspresif & senyuman
          px(ctx, 11, 9, 2, 3, '#1a1c2c');
          px(ctx, 19, 9, 2, 3, '#1a1c2c');
          px(ctx, 11, 9, 1, 1, '#ffffff');
          px(ctx, 19, 9, 1, 1, '#ffffff');
          px(ctx, 14, 13, 4, 1, '#8c3b3b');

          // Lencana warna di dada
          px(ctx, 14, 17, 4, 3, '#fff8e7');
        });
        scene.textures.addCanvas(key, canvas);
      }
    }
  }

  // 2. Kereta Kompak Kampung (4 Warna Slot) untuk Lumba Balik Kampung
  for (const slot of [1, 2, 3, 4] as PlayerSlot[]) {
    const hex = PLAYER_SLOT_THEMES[slot].hex;
    const dark = PLAYER_SLOT_THEMES[slot].darkHex;
    const carCanvas = makePixelCanvas(36, 24, (ctx) => {
      // Tayar
      px(ctx, 5, 1, 7, 4, '#1a1c2c');
      px(ctx, 23, 1, 7, 4, '#1a1c2c');
      px(ctx, 5, 19, 7, 4, '#1a1c2c');
      px(ctx, 23, 19, 7, 4, '#1a1c2c');
      // Badan kereta menghadap kanan (+X)
      px(ctx, 2, 3, 32, 18, '#1a1c2c');
      px(ctx, 3, 4, 30, 16, hex);
      px(ctx, 4, 5, 28, 3, dark);
      // Cermin depan & bumbung
      px(ctx, 10, 6, 12, 12, '#fff8e7');
      px(ctx, 19, 6, 5, 12, '#73eff7');
      // Lampu hadapan & belakang
      px(ctx, 32, 5, 2, 4, '#fef08a');
      px(ctx, 32, 15, 2, 4, '#fef08a');
      px(ctx, 2, 5, 2, 4, '#b91c1c');
      px(ctx, 2, 15, 2, 4, '#b91c1c');
    });
    scene.textures.addCanvas(`car_${slot}`, carCanvas);

    // 3. Kereta Kebal Mainan (4 Warna Slot) untuk Tempur Tin!
    const tankCanvas = makePixelCanvas(38, 30, (ctx) => {
      // Rantai trek kiri & kanan
      px(ctx, 4, 2, 24, 6, '#262b44');
      px(ctx, 4, 22, 24, 6, '#262b44');
      for (let tx = 6; tx < 26; tx += 4) {
        px(ctx, tx, 3, 2, 4, '#5a6988');
        px(ctx, tx, 23, 2, 4, '#5a6988');
      }
      // Badan kereta kebal
      px(ctx, 6, 6, 20, 18, '#1a1c2c');
      px(ctx, 7, 7, 18, 16, hex);
      px(ctx, 9, 9, 14, 12, dark);
      // Turet & laras meriam menghadap kanan
      px(ctx, 11, 10, 10, 10, hex);
      px(ctx, 20, 13, 16, 4, '#1a1c2c');
      px(ctx, 20, 14, 15, 2, '#94b0c2');
    });
    scene.textures.addCanvas(`tank_${slot}`, tankCanvas);
  }

  // 4. Ayam Kampung Biasa & Ayam Emas Istimewa (24x24)
  for (const golden of [false, true]) {
    const key = golden ? 'chicken_gold' : 'chicken_white';
    const c = makePixelCanvas(24, 24, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(6, 19, 12, 3);
      px(ctx, 9, 17, 2, 4, '#ef7d57');
      px(ctx, 14, 17, 2, 4, '#ef7d57');
      px(ctx, 5, 9, 14, 9, '#1a1c2c');
      px(ctx, 6, 10, 12, 7, golden ? '#ffd166' : '#f4f4f4');
      px(ctx, 8, 12, 6, 4, golden ? '#f59e0b' : '#dcdcdc'); // Sayap
      // Kepala, balung merah & paruh
      px(ctx, 14, 5, 6, 6, golden ? '#ffe066' : '#ffffff');
      px(ctx, 15, 3, 4, 2, '#e74c3c');
      px(ctx, 20, 7, 3, 2, '#f59e0b');
      px(ctx, 18, 6, 1, 2, '#1a1c2c');
    });
    scene.textures.addCanvas(key, c);
  }

  // 5. Bom Kartun (24x24)
  scene.textures.addCanvas(
    'bomb_cartoon',
    makePixelCanvas(24, 24, (ctx) => {
      px(ctx, 5, 7, 14, 14, '#1a1c2c');
      px(ctx, 7, 9, 10, 10, '#333c57');
      px(ctx, 8, 10, 3, 3, '#94b0c2');
      px(ctx, 10, 4, 4, 3, '#566c86');
      px(ctx, 12, 1, 4, 3, '#f1c40f');
      px(ctx, 14, 0, 3, 2, '#e74c3c');
    })
  );

  // 6. Hantu Kartun Cerita Rakyat (32x32)
  for (const slowed of [false, true]) {
    scene.textures.addCanvas(
      slowed ? 'ghost_slowed' : 'ghost_normal',
      makePixelCanvas(32, 32, (ctx) => {
        const bodyCol = slowed ? '#73eff7' : '#f4f4f4';
        const shadeCol = slowed ? '#3b5dc9' : '#c0cbdc';
        px(ctx, 9, 3, 14, 24, '#1a1c2c');
        px(ctx, 10, 4, 12, 22, bodyCol);
        px(ctx, 10, 22, 12, 4, shadeCol);
        // Ikatan atas comel ala hantu kampung kartun
        px(ctx, 13, 1, 6, 3, '#f1c40f');
        // Mata bersinar
        px(ctx, 12, 10, 3, 3, '#1a1c2c');
        px(ctx, 18, 10, 3, 3, '#1a1c2c');
        px(ctx, 13, 11, 1, 1, slowed ? '#ffffff' : '#ff4d4d');
        px(ctx, 19, 11, 1, 1, slowed ? '#ffffff' : '#ff4d4d');
      })
    );
  }

  // 7. Rumah Kayu Melayu Bertiang (96x80) untuk Latar Kampung & Arena Malam
  scene.textures.addCanvas(
    'kampung_house',
    makePixelCanvas(96, 80, (ctx) => {
      // Bayang rumah
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(8, 68, 80, 10);
      // Tiang kayu rumah panggung
      for (const tx of [16, 44, 74]) {
        px(ctx, tx, 56, 6, 18, '#5d3a1a');
      }
      // Tangga depan
      px(ctx, 41, 60, 14, 15, '#8b5a2b');
      px(ctx, 42, 63, 12, 2, '#c89b6e');
      px(ctx, 42, 68, 12, 2, '#c89b6e');
      // Dinding papan kayu
      px(ctx, 12, 32, 72, 28, '#1a1c2c');
      px(ctx, 14, 34, 68, 24, '#a75d34');
      for (let y = 38; y < 56; y += 4) px(ctx, 14, y, 68, 1, '#7c4120');
      // Pintu & tingkap bercahaya hangat
      px(ctx, 41, 40, 14, 18, '#4e2c14');
      px(ctx, 20, 40, 14, 11, '#2c7a7b');
      px(ctx, 22, 42, 10, 7, '#fde68a');
      px(ctx, 62, 40, 14, 11, '#2c7a7b');
      px(ctx, 64, 42, 10, 7, '#fde68a');
      // Bumbung Zink Bercerun Melayu
      for (let row = 0; row < 26; row++) {
        const halfW = 6 + row * 1.75;
        px(ctx, 48 - halfW, 8 + row, halfW * 2, 2, row % 3 === 0 ? '#566c86' : '#6f87a1');
      }
      px(ctx, 45, 6, 6, 4, '#333c57');
    })
  );

  // 8. Pokok Kelapa Tropika (56x76)
  scene.textures.addCanvas(
    'coconut_tree',
    makePixelCanvas(56, 76, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(16, 67, 24, 6);
      // Batang kelapa sedikit melengkung
      for (let i = 0; i < 12; i++) {
        px(ctx, 24 + Math.sin(i * 0.25) * 4, 66 - i * 4, 7, 5, i % 2 === 0 ? '#8d5b34' : '#6b4226');
      }
      // Daun pelepah kelapa
      px(ctx, 6, 16, 44, 8, '#257179');
      px(ctx, 10, 12, 36, 10, '#38b764');
      px(ctx, 18, 6, 20, 12, '#a7f070');
      px(ctx, 4, 22, 14, 6, '#38b764');
      px(ctx, 38, 22, 14, 6, '#38b764');
      // Buah kelapa
      px(ctx, 24, 22, 5, 5, '#5d7f29');
      px(ctx, 29, 23, 5, 5, '#5d7f29');
    })
  );

  // 9. Pokok Pisang (40x48)
  scene.textures.addCanvas(
    'banana_tree',
    makePixelCanvas(40, 48, (ctx) => {
      px(ctx, 17, 22, 6, 22, '#6b9440');
      px(ctx, 4, 14, 32, 9, '#38b764');
      px(ctx, 8, 8, 24, 10, '#73d658');
      px(ctx, 22, 22, 5, 8, '#f1c40f'); // Pisang kuning
    })
  );
}

export function getCharacterTextureKey(charId: CharacterId, slot: PlayerSlot, moving: boolean, tick: number): string {
  const frame = moving ? Math.floor(tick / 6) % 2 : 0;
  return `char_${charId}_${slot}_${frame}`;
}
