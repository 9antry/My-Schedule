// build/icon.svg로 Windows 아이콘(build/icon.ico)을 만든다. 실행: npx electron build/make-icon.js
// Electron 화면에 SVG를 크기별로 그려 PNG로 받고, PNG 여러 장을 ICO 파일 하나로 묶는다.
import { app, BrowserWindow } from 'electron';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SIZES = [16, 24, 32, 48, 64, 128, 256];

/**
 * PNG 여러 장을 ICO 형식으로 묶는다(Windows Vista 이후는 PNG 항목을 읽는다).
 * @param {{ size: number, png: Buffer }[]} images
 * @returns {Buffer}
 */
function toIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

/**
 * 화면 안에서 SVG를 크기별 캔버스에 그려 PNG(base64)로 돌려받는다.
 * @param {string} svg
 * @returns {string} executeJavaScript에 넘길 코드
 */
const renderScript = (svg) => `
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(${JSON.stringify(SIZES)}.map((size) => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(img, 0, 0, size, size);
      return canvas.toDataURL('image/png').split(',')[1];
    }));
    img.onerror = () => reject(new Error('SVG를 읽지 못했습니다.'));
    img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
  })`;

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(here, 'icon.svg'), 'utf8');
  const win = new BrowserWindow({ show: false });
  await win.loadURL('about:blank');
  const pngs = await win.webContents.executeJavaScript(renderScript(svg));
  const images = SIZES.map((size, i) => ({ size, png: Buffer.from(pngs[i], 'base64') }));
  fs.writeFileSync(path.join(here, 'icon.ico'), toIco(images));
  fs.writeFileSync(path.join(here, 'icon.png'), images.at(-1).png);
  win.destroy();
  app.quit();
});
