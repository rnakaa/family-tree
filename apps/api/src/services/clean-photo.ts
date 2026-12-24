import sharp from 'sharp';

/**
 * 写真の向きを直し、撮影場所などの記録（EXIF・XMP・IPTC）をすべて落とす（要件 5章）。
 * 残すのは色の情報（ICC）だけ。`withMetadata({ exif: {} })` は、元の EXIF と XMP を残すので使わない。
 */
export function cleanPhoto(original: Buffer) {
  return sharp(original).rotate().keepIccProfile().toBuffer({ resolveWithObject: true });
}
