// Gera os tamanhos do ícone a partir da logo original, sem redesenhar.
import sharp from 'sharp';
const logo = await sharp(process.argv[2] ?? 'logo.png').trim().toBuffer();
const PRETO = '#241f21';
await sharp(logo).resize({ height: 640 }).webp({ quality: 88 }).toFile('public/logo.webp');
for (const [nome, lado, ocupa] of [['icone-192', 192, .88], ['icone-512', 512, .88], ['icone-mascara', 512, .66], ['apple-touch-icon', 180, .84]]) {
  const l = await sharp(logo).resize(Math.round(lado * ocupa), Math.round(lado * ocupa), { fit: 'inside' }).toBuffer();
  await sharp({ create: { width: lado, height: lado, channels: 4, background: PRETO } }).composite([{ input: l }]).png().toFile(`public/${nome}.png`);
}
