import React, { useState } from 'react';
import {
  Download,
  Smartphone,
  Share2,
  PlusSquare,
  MoreVertical,
  CheckCircle2,
  X,
  Loader2,
  Copy,
  Check,
} from 'lucide-react';
import { useOwnerPWAInstall } from './useOwnerPWAInstall';

const OWNER_PORTAL_URL = 'https://aeri-store.vercel.app/owner-portal/';

interface OwnerInstallAppButtonProps {
  variant?: 'header' | 'menu' | 'card';
}

export const OwnerInstallAppButton: React.FC<OwnerInstallAppButtonProps> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = useOwnerPWAInstall();
  const [installing, setInstalling] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleTrigger = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const result = await install();
      if (result === 'unavailable') {
        setShowGuide(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(OWNER_PORTAL_URL);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const guideModal = showGuide ? (
    <div
      onClick={() => setShowGuide(false)}
      className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/owner-icon-192.png?v=3"
              alt="Aeri Store"
              className="w-11 h-11 rounded-xl border border-slate-200 bg-white object-contain shrink-0"
            />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Install Aeri Owner App</h3>
              <p className="text-[11px] text-slate-500">Opens with your Aeri Store logo</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            aria-label="Close install guide"
            className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInIframe ? (
          <div className="space-y-2.5 text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded-xl p-3.5">
            <p className="font-semibold text-amber-900">
              Preview window mein browser direct install block karta hai.
            </p>
            <p>
              Is link ko direct <strong>Chrome</strong> (Android) ya <strong>Safari</strong> (iPhone) mein open karein aur <strong>Install App</strong> dabayein:
            </p>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white border border-amber-300 text-slate-900 font-mono text-[11px] flex items-center justify-between gap-2"
            >
              <span className="truncate">{OWNER_PORTAL_URL}</span>
              {copiedUrl ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>
          </div>
        ) : isIOS ? (
          <ol className="space-y-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <li className="flex items-start gap-2.5">
              <Share2 className="w-4 h-4 text-[#503DF6] shrink-0 mt-0.5" />
              <span>
                Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <PlusSquare className="w-4 h-4 text-[#503DF6] shrink-0 mt-0.5" />
              <span>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Tap <strong>Add</strong> — <strong>Aeri Owner</strong> will appear with your logo.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <li className="flex items-start gap-2.5">
              <MoreVertical className="w-4 h-4 text-[#503DF6] shrink-0 mt-0.5" />
              <span>
                In <strong>Chrome</strong>, tap the <strong>3-dot menu</strong> at the top right.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#503DF6] shrink-0 mt-0.5" />
              <span>
                Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Confirm <strong>Install</strong> — your app opens fullscreen with the Aeri Store logo.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowGuide(false)}
          className="w-full min-h-[44px] rounded-xl bg-[#503DF6] hover:bg-[#4338ca] text-white text-sm font-semibold transition"
        >
          Got It
        </button>
      </div>
    </div>
  ) : null;

  if (variant === 'card') {
    return (
      <>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/owner-icon-192.png?v=3"
              alt="Aeri Store Owner App"
              className="w-12 h-12 rounded-2xl border border-slate-200 bg-white object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">Aeri Owner Mobile App</h3>
                {isInstalled && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    Installed
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {isInstalled
                  ? 'Running in standalone mobile app mode on this device.'
                  : 'Install with your Aeri Store logo on Android or iPhone home screen for fullscreen access and offline drafts.'}
              </p>
            </div>
          </div>

          {!isInstalled && (
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleTrigger()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#503DF6] hover:bg-[#4338ca] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition shrink-0 disabled:opacity-70"
            >
              {installing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{installing ? 'Opening...' : isInstallable ? 'Install Now' : 'Install App'}</span>
            </button>
          )}
        </div>
        {guideModal}
      </>
    );
  }

  if (isInstalled) {
    return null;
  }

  if (variant === 'menu') {
    return (
      <>
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleTrigger()}
          className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-[#4338ca] hover:bg-indigo-100 text-sm font-semibold flex items-center justify-between gap-2 transition disabled:opacity-70"
        >
          <span className="flex items-center gap-3">
            <Smartphone className="w-4 h-4 text-[#503DF6]" />
            <span>{installing ? 'Opening Install...' : 'Install Owner App'}</span>
          </span>
          {installing ? (
            <Loader2 className="w-4 h-4 text-[#503DF6] animate-spin" />
          ) : (
            <Download className="w-4 h-4 text-[#503DF6]" />
          )}
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={installing}
        onClick={() => void handleTrigger()}
        title="Install Aeri Owner Mobile App"
        className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4338ca] text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 disabled:opacity-70"
      >
        {installing ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Download className="w-3.5 h-3.5" />
        )}
        <span className="hidden sm:inline">{installing ? 'Installing...' : 'Install App'}</span>
      </button>
      {guideModal}
    </>
  );
};
