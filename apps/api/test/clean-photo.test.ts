import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { cleanPhoto } from '../src/services/clean-photo.js';

const xmp =
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description rdf:about="" xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="35,41.0N"/></rdf:RDF></x:xmpmeta>';

describe('写真の位置情報を消す（要件5章）', () => {
  for (const format of ['jpeg', 'png', 'webp'] as const) {
    it(`${format} の EXIF（GPS）と XMP が残らない`, async () => {
      const original = await sharp({
        create: { width: 40, height: 30, channels: 3, background: 'red' },
      })
        .withExif({
          IFD0: { Make: 'SECRETCAM' },
          IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '35/1 41/1 0/1' },
        })
        .withXmp(xmp)
        .toFormat(format)
        .toBuffer();
      const before = await sharp(original).metadata();
      expect(before.exif).toBeDefined();
      expect(before.xmp).toBeDefined();

      const { data } = await cleanPhoto(original);
      const after = await sharp(data).metadata();
      expect(after.exif).toBeUndefined();
      expect(after.xmp).toBeUndefined();
      expect(after.iptc).toBeUndefined();
      expect(data.includes('SECRETCAM')).toBe(false);
      expect(data.includes('GPSLatitude')).toBe(false);
    });
  }

  it('向きは直してから消す', async () => {
    const sideways = await sharp({
      create: { width: 40, height: 30, channels: 3, background: 'red' },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const { info } = await cleanPhoto(sideways);
    expect([info.width, info.height]).toEqual([30, 40]);
  });
});
