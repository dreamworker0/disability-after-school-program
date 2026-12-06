import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { BRAND_FONT_FAMILY } from './lib/brand-font';

const probeSvg = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="1100" height="240">
    <text x="12" y="68" font-family="${BRAND_FONT_FAMILY}" font-size="56" font-weight="800">장애 청소년 방과후 교실</text>
    <text x="12" y="142" font-family="${BRAND_FONT_FAMILY}" font-size="40" font-weight="500">방과후 활동의 계획과 기록을 한눈에</text>
    <text x="12" y="210" font-family="${BRAND_FONT_FAMILY}" font-size="36" font-weight="800">책과 빛으로 여는 성장</text>
  </svg>
`);
const { data, info } = await sharp(probeSvg)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
let paintedPixels = 0;
for (let offset = info.channels - 1; offset < data.length; offset += info.channels) {
  if (data[offset] > 0) paintedPixels += 1;
}

console.log(JSON.stringify({
  paintedPixels,
  rasterSha256: createHash('sha256').update(data).digest('hex'),
}));
