import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function generateIcon() {
  const svgPath = path.join(__dirname, 'public', 'Kontext.svg');
  const pngPath = path.join(__dirname, 'public', 'Kontext.png');
  
  if (fs.existsSync(svgPath)) {
    console.log('Converting Kontext.svg to Kontext.png...');
    await sharp(svgPath)
      .resize(256, 256)
      .png()
      .toFile(pngPath);
    console.log('Icon generated successfully!');
  } else {
    console.error('Kontext.svg not found!');
  }
  
  const lightSvgPath = path.join(__dirname, 'public', 'Kontext-light.svg');
  const lightPngPath = path.join(__dirname, 'public', 'Kontext-light.png');
  
  if (fs.existsSync(lightSvgPath)) {
    console.log('Converting Kontext-light.svg to Kontext-light.png...');
    await sharp(lightSvgPath)
      .resize(256, 256)
      .png()
      .toFile(lightPngPath);
    console.log('Light Icon generated successfully!');
  } else {
    console.error('Kontext-light.svg not found!');
  }
}

generateIcon().catch(console.error);
