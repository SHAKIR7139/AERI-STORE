import React, { useState } from 'react';
import { Download, Smartphone, Share2, PlusSquare, MoreVertical, CheckCircle2, X } from 'lucide-react';
import { useOwnerPWAInstall } from './useOwnerPWAInstall';

interface OwnerInstallAppButtonProps {
  variant?: 'header' | 'menu' | 'card';
}

export const OwnerInstallAppButton: React.FC<OwnerInstallAppButtonProps> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = useOwnerPWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleTrigger = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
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
              src="/owner-icon-192.png"
              alt="Aeri Owner"
              className="w-10 h-10 rounded-xl border border-slate-200 shrink-0"
            />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Install Aeri Owner App</h3>
              <p className="text-[11px] text-slate-500">Opens fullscreen on your phone home screen</p>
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

        {isIOS ? (
          <ol className="space-y-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <li className="flex items-start gap-2.5">
              <Share2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <PlusSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Tap <strong>Add</strong> — <strong>Aeri Owner</strong> will appear on your home screen.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <li className="flex items-start gap-2.5">
              <MoreVertical className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Open this page in <strong>Chrome</strong> and tap the <strong>3-dot menu</strong> at the top right.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Confirm <strong>Install</strong> — Aeri Owner launches like a native mobile app with offline draft support.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowGuide(false)}
          className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition"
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
              src="/owner-icon-192.png"
              alt="Aeri Owner App"
              className="w-12 h-12 rounded-2xl border border-indigo-100 shrink-0"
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
                  : 'Install on Android or iPhone home screen for fullscreen access, quick shortcuts, and offline draft support.'}
              </p>
            </div>
          </div>

          {!isInstalled && (
            <button
              type="button"
              onClick={() => void handleTrigger()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{isInstallable ? 'Install App' : 'How to Install'}</span>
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
          onClick={() => void handleTrigger()}
          className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 text-sm font-semibold flex items-center justify-between gap-2 transition"
        >
          <span className="flex items-center gap-3">
            <Smartphone className="w-4 h-4 text-indigo-600" />
            <span>Install Owner App</span>
          </span>
          <Download className="w-4 h-4 text-indigo-600" />
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleTrigger()}
        title="Install Aeri Owner Mobile App"
        className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install App</span>
      </button>
      {guideModal}
    </>
  );
};
