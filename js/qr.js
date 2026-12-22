import qrcode from '../vendor/qrcode-generator/qrcode.mjs';

/** The modules of the QR code as an SVG path, plus its size with a quiet zone. */
export function qrPath(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  let path = '';
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      if (!qr.isDark(y, x)) continue;
      let width = 1;
      while (x + width < n && qr.isDark(y, x + width)) width += 1;
      path += `M${x + quiet} ${y + quiet}h${width}v1h-${width}z`;
      x += width - 1;
    }
  }
  return { path, size: n + 2 * quiet };
}
