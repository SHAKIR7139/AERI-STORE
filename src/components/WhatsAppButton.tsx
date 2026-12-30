import React from 'react';

export const AERI_WHATSAPP_NUMBER = '03193976872';
export const AERI_WHATSAPP_PREFILL_MESSAGE =
  '*Assalam-o-Alaikum*! I want to order from *AERI STORE*. Please share details.';
export const AERI_WHATSAPP_ORDER_URL = `https://wa.me/923193976872?text=${encodeURIComponent(
  AERI_WHATSAPP_PREFILL_MESSAGE
)}`;
export const AERI_WHATSAPP_CHAT_URL = 'https://wa.me/923193976872';

export const WhatsAppLogo: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.46 0 .1 5.36.1 11.96c0 2.11.55 4.17 1.6 5.98L0 24l6.24-1.64a11.9 11.9 0 0 0 5.82 1.49h.01c6.6 0 11.96-5.36 11.96-11.96 0-3.19-1.24-6.19-3.51-8.41ZM12.07 21.82h-.01a9.9 9.9 0 0 1-5.05-1.38l-.36-.22-3.7.97.99-3.6-.24-.37a9.88 9.88 0 0 1-1.51-5.26c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.82 9.82 0 0 1 2.9 7c0 5.46-4.44 9.86-9.92 9.86Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z" />
  </svg>
);

export const FloatingWhatsAppButton: React.FC = () => {
  return (
    <a
      href={AERI_WHATSAPP_ORDER_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat on WhatsApp (${AERI_WHATSAPP_NUMBER})`}
      title={`Order on WhatsApp - ${AERI_WHATSAPP_NUMBER}`}
      className="fixed bottom-[76px] right-5 z-[45] w-11 h-11 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-white shadow-lg shadow-emerald-950/25 flex items-center justify-center transition-transform duration-200 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 print:hidden"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-[#25D366] animate-wa-ring pointer-events-none"
      />
      <WhatsAppLogo className="w-5 h-5 relative z-10" />
    </a>
  );
};
