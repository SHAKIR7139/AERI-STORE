import { useEffect, useState, useCallback } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __aeriOwnerInstallPrompt?: BeforeInstallPromptEvent | null;
    __aeriOwnerInstalled?: boolean;
  }
}

export type InstallTriggerResult = 'installed' | 'dismissed' | 'unavailable';

export function useOwnerPWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__aeriOwnerInstallPrompt ?? null : null
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      Boolean(window.__aeriOwnerInstalled);

    setIsInstalled(checkStandalone());

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    if (window.__aeriOwnerInstallPrompt) {
      setDeferredPrompt(window.__aeriOwnerInstallPrompt);
    }

    const syncCapturedPrompt = () => {
      if (window.__aeriOwnerInstallPrompt) {
        setDeferredPrompt(window.__aeriOwnerInstallPrompt);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__aeriOwnerInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      window.__aeriOwnerInstallPrompt = null;
      window.__aeriOwnerInstalled = true;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(checkStandalone());

    window.addEventListener('aeri-owner-install-ready', syncCapturedPrompt);
    window.addEventListener('aeri-owner-app-installed', handleAppInstalled);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('aeri-owner-install-ready', syncCapturedPrompt);
      window.removeEventListener('aeri-owner-app-installed', handleAppInstalled);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = useCallback(async (): Promise<InstallTriggerResult> => {
    let promptEvent = window.__aeriOwnerInstallPrompt ?? deferredPrompt;

    // Give Chrome a short moment if it is still firing beforeinstallprompt right after load
    if (!promptEvent && !isIOS && !isInIframe) {
      promptEvent = await new Promise<BeforeInstallPromptEvent | null>((resolve) => {
        const timer = window.setTimeout(() => {
          window.removeEventListener('aeri-owner-install-ready', onReady);
          resolve(window.__aeriOwnerInstallPrompt ?? null);
        }, 1200);
        const onReady = () => {
          window.clearTimeout(timer);
          window.removeEventListener('aeri-owner-install-ready', onReady);
          resolve(window.__aeriOwnerInstallPrompt ?? null);
        };
        window.addEventListener('aeri-owner-install-ready', onReady);
      });
    }

    if (!promptEvent) {
      return 'unavailable';
    }

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      window.__aeriOwnerInstallPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        window.__aeriOwnerInstalled = true;
        setIsInstalled(true);
        return 'installed';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt, isIOS, isInIframe]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    install,
  };
}
