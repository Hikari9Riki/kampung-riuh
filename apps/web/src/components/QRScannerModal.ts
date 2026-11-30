import { BrowserQRCodeReader } from '@zxing/browser';

export class QRScannerHelper {
  private controls: { stop: () => void } | null = null;

  public async startScanning(
    videoEl: HTMLVideoElement,
    onCodeDetected: (roomCode: string) => void,
    onError: (msg: string) => void
  ): Promise<void> {
    this.stop();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError('Kamera tidak tersedia pada peranti ini. Sila masukkan kod bilik secara manual.');
      return;
    }

    try {
      const reader = new BrowserQRCodeReader();
      const ctrl = await reader.decodeFromVideoDevice(undefined, videoEl, (result) => {
        if (!result) return;
        const raw = result.getText();
        const extracted = this.extractRoomCode(raw);
        if (extracted) {
          this.stop();
          onCodeDetected(extracted);
        }
      });
      this.controls = ctrl;
    } catch {
      onError('Kebenaran kamera ditolak atau kamera gagal dibuka. Sila gunakan input kod bilik manual di bawah.');
    }
  }

  public extractRoomCode(rawText: string): string | null {
    const trimmed = rawText.trim();
    // Sokong URL QR seperti https://domain/?join=KMPG24 atau #/join/KMPG24 atau kod 6 aksara terus
    const queryMatch = trimmed.match(/[?&#]join=([A-Z0-9]{6})/i);
    if (queryMatch) return queryMatch[1].toUpperCase();
    const hashMatch = trimmed.match(/join\/([A-Z0-9]{6})/i);
    if (hashMatch) return hashMatch[1].toUpperCase();
    const plainMatch = trimmed.match(/^[A-Z0-9]{6}$/i);
    if (plainMatch) return plainMatch[0].toUpperCase();
    return null;
  }

  public stop(): void {
    try {
      this.controls?.stop();
    } catch {
      // ignore
    }
    this.controls = null;
  }
}
