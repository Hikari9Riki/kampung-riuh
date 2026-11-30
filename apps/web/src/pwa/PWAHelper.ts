interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export class PWAHelper {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  public isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  constructor(private readonly onOnlineChange?: (online: boolean) => void) {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e as BeforeInstallPromptEvent;
    });

    window.addEventListener('online', () => {
      this.isOnline = true;
      this.onOnlineChange?.(true);
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.onOnlineChange?.(false);
    });

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Abaikan dalam persekitaran tanpa SW
        });
      });
    }
  }

  public async triggerInstall(): Promise<{ ok: boolean; guideHtml: string }> {
    if (this.deferredPrompt) {
      await this.deferredPrompt.prompt();
      const choice = await this.deferredPrompt.userChoice;
      this.deferredPrompt = null;
      if (choice.outcome === 'accepted') {
        return { ok: true, guideHtml: 'Kampung Riuh! sedang dipasang pada peranti anda!' };
      }
    }

    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isIOS) {
      return {
        ok: false,
        guideHtml: `
          <ol style="text-align:left;line-height:1.7;padding-left:20px;margin:0">
            <li>Buka laman menggunakan <strong>Safari</strong>.</li>
            <li>Tekan butang <strong>Kongsi (Share)</strong>.</li>
            <li>Pilih <strong>Tambah ke Skrin Utama</strong>.</li>
            <li>Buka permainan daripada ikon aplikasi.</li>
          </ol>
        `,
      };
    }

    return {
      ok: false,
      guideHtml: 'Buka menu pelayar anda (⋮) dan pilih <strong>Pasang Aplikasi</strong> atau <strong>Tambah ke Skrin Utama</strong>.',
    };
  }

  public async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Sesetengah pelayar mudah alih menyekat fullscreen API
    }
  }

  public async requestLandscape(): Promise<{ locked: boolean; message: string }> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
      const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
        return { locked: true, message: 'Orientasi ditukar ke Landscape.' };
      }
    } catch {
      // Fallback selamat
    }
    return {
      locked: false,
      message: 'Sila putarkan telefon anda untuk menggunakan alat kawalan.',
    };
  }
}
