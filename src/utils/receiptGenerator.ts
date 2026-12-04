import { formatCurrency } from './currency';

export interface ReceiptDownloadInput {
  storeName: string;
  supportPhone: string;
  businessAddress?: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  paymentLabel: string;
  transactionId?: string;
  customerNotes?: string;
  items: {
    name: string;
    selectedVariant?: string;
    quantity: number;
    price: number;
  }[];
  subtotal: number;
  discount: number;
  promoCode?: string;
  deliveryCharges: number;
  total: number;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export function downloadOrderReceiptImage(data: ReceiptDownloadInput): boolean {
  if (typeof document === 'undefined') return false;

  const scale = 2;
  const width = 640;
  const padX = 36;
  const innerWidth = width - padX * 2;
  const fontFamily = "'Segoe UI', system-ui, -apple-system, sans-serif";

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return false;

  mCtx.font = `600 15px ${fontFamily}`;
  const addressLines = wrapTextLines(
    mCtx,
    `Address: ${data.address}, ${data.city}`,
    innerWidth - 28
  );
  const notesLines = data.customerNotes
    ? wrapTextLines(mCtx, `Note: ${data.customerNotes}`, innerWidth - 28)
    : [];

  mCtx.font = `600 15px ${fontFamily}`;
  const wrappedItems = data.items.map((it) => {
    const label = `${it.quantity}x ${it.name}${
      it.selectedVariant ? ` (${it.selectedVariant})` : ''
    }`;
    const lines = wrapTextLines(mCtx, label, innerWidth - 150);
    return {
      lines,
      amountText: formatCurrency(it.price * it.quantity),
    };
  });

  const infoBoxHeight =
    26 +
    24 +
    22 +
    addressLines.length * 20 +
    24 +
    (notesLines.length > 0 ? notesLines.length * 20 + 6 : 0) +
    14;

  const itemsSectionHeight = wrappedItems.reduce(
    (sum, item) => sum + Math.max(24, item.lines.length * 20) + 10,
    0
  );

  const totalsRowsCount = 2 + (data.discount > 0 ? 1 : 0);
  const totalsHeight = totalsRowsCount * 26 + 54;
  const totalHeight =
    148 + infoBoxHeight + 48 + itemsSectionHeight + 24 + totalsHeight + 92;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.scale(scale, scale);

  // Page background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, totalHeight);

  // Header banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 118);

  const cleanStore = (data.storeName || 'Aeri Store').toUpperCase();
  ctx.fillStyle = '#818cf8';
  ctx.font = `800 12px ${fontFamily}`;
  ctx.fillText('OFFICIAL ORDER RECEIPT', padX, 34);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 26px ${fontFamily}`;
  ctx.fillText(cleanStore, padX, 68);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 14px ${fontFamily}`;
  ctx.fillText(`Order #${data.orderNumber}`, padX, 95);

  const dateText = new Date().toLocaleDateString('en-PK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  ctx.textAlign = 'right';
  ctx.fillText(dateText, width - padX, 95);
  ctx.textAlign = 'left';

  // Customer info box
  let y = 142;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(padX, y, innerWidth, infoBoxHeight, 12);
  ctx.fill();
  ctx.stroke();

  let iy = y + 28;
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 16px ${fontFamily}`;
  ctx.fillText(data.customerName, padX + 16, iy);

  iy += 24;
  ctx.fillStyle = '#475569';
  ctx.font = `500 14px ${fontFamily}`;
  ctx.fillText(`Phone: ${data.phone}`, padX + 16, iy);

  iy += 22;
  for (const line of addressLines) {
    ctx.fillText(line, padX + 16, iy);
    iy += 20;
  }

  iy += 4;
  ctx.fillStyle = '#4338ca';
  ctx.font = `700 14px ${fontFamily}`;
  ctx.fillText(
    `Payment: ${data.paymentLabel}${data.transactionId ? ` (TID: ${data.transactionId})` : ''}`,
    padX + 16,
    iy
  );

  if (notesLines.length > 0) {
    iy += 22;
    ctx.fillStyle = '#64748b';
    ctx.font = `italic 13px ${fontFamily}`;
    for (const line of notesLines) {
      ctx.fillText(line, padX + 16, iy);
      iy += 20;
    }
  }

  // Items header
  y += infoBoxHeight + 28;
  ctx.fillStyle = '#64748b';
  ctx.font = `800 12px ${fontFamily}`;
  ctx.fillText('ITEMS ORDERED', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', width - padX, y);
  ctx.textAlign = 'left';

  y += 10;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 22;
  for (const item of wrappedItems) {
    ctx.fillStyle = '#1e293b';
    ctx.font = `600 15px ${fontFamily}`;
    ctx.textAlign = 'right';
    ctx.fillText(item.amountText, width - padX, y);
    ctx.textAlign = 'left';

    let lineY = y;
    for (const line of item.lines) {
      ctx.fillText(line, padX, lineY);
      lineY += 20;
    }
    y += Math.max(24, item.lines.length * 20) + 10;
  }

  // Totals divider
  y += 6;
  ctx.strokeStyle = '#cbd5e1';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);

  y += 26;
  ctx.fillStyle = '#475569';
  ctx.font = `600 15px ${fontFamily}`;
  ctx.fillText('Subtotal', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(formatCurrency(data.subtotal), width - padX, y);
  ctx.textAlign = 'left';

  if (data.discount > 0) {
    y += 26;
    ctx.fillStyle = '#047857';
    ctx.fillText(`Promo (${data.promoCode || 'Discount'})`, padX, y);
    ctx.textAlign = 'right';
    ctx.fillText(`-${formatCurrency(data.discount)}`, width - padX, y);
    ctx.textAlign = 'left';
  }

  y += 26;
  ctx.fillStyle = '#475569';
  ctx.fillText('Delivery Charges', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(
    data.deliveryCharges === 0 ? 'FREE' : formatCurrency(data.deliveryCharges),
    width - padX,
    y
  );
  ctx.textAlign = 'left';

  y += 18;
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 30;
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 19px ${fontFamily}`;
  ctx.fillText('Total Payable', padX, y);
  ctx.fillStyle = '#4f46e5';
  ctx.textAlign = 'right';
  ctx.fillText(formatCurrency(data.total), width - padX, y);
  ctx.textAlign = 'left';

  // Footer
  y += 42;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, y, width, totalHeight - y);

  ctx.fillStyle = '#475569';
  ctx.font = `600 13px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    `Thank you for shopping with ${data.storeName || 'Aeri Store'}!`,
    width / 2,
    y + 28
  );
  ctx.fillStyle = '#64748b';
  ctx.font = `500 12px ${fontFamily}`;
  ctx.fillText(
    `WhatsApp Support: ${data.supportPhone}  •  ${data.businessAddress || 'Hyderabad, Sindh, Pakistan'}`,
    width / 2,
    y + 48
  );

  const safeOrderNum = (data.orderNumber || 'order').replace(/[^a-zA-Z0-9_-]/g, '');
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `Aeri-Receipt-${safeOrderNum}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return true;
}
