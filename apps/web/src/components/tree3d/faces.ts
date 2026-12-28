/** 顔写真と頭文字を、1枚の絵にまとめる。人ごとに別々の絵にすると、描く回数が人数ぶん増える。 */
import type { Locale, TreePerson } from '@family-tree/shared/pure';
import { avatarTone, initialOf } from '@/lib/display';
import type { FaceSheet } from './scene';

/** 暗い画面の色だけを取り出す（canvas は light-dark() を読めない）。 */
const darkSide = (color: string) =>
  color.match(/light-dark\([^)]*\), (oklch\([^)]*\))\)/)?.[1] ?? color;

export function paintFaces(
  persons: readonly TreePerson[],
  locale: Locale,
  font: string,
  onLoad: () => void,
): FaceSheet {
  const across = Math.max(1, Math.ceil(Math.sqrt(persons.length)));
  const cell = Math.min(160, Math.floor(2048 / across));
  const canvas = document.createElement('canvas');
  canvas.width = across * cell;
  canvas.height = Math.max(1, Math.ceil(persons.length / across)) * cell;
  const cells: FaceSheet['cells'] = new Map();
  const context = canvas.getContext('2d');
  if (!context) return { canvas, cells };
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.font = `500 ${Math.round(cell * 0.46)}px ${font}`;
  persons.forEach((person, i) => {
    const x = (i % across) * cell;
    const y = Math.floor(i / across) * cell;
    cells.set(person.id, [
      x / canvas.width,
      y / canvas.height,
      cell / canvas.width,
      cell / canvas.height,
    ]);
    const tone = avatarTone(person.id);
    context.fillStyle = '#3a2a1c';
    context.fillStyle = darkSide(tone.background);
    context.fillRect(x, y, cell, cell);
    const text = initialOf(person, locale);
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } =
      context.measureText(text);
    context.fillStyle = '#fbead0';
    context.fillStyle = darkSide(tone.color);
    context.fillText(text, x + cell / 2, y + cell / 2 + (up - down) / 2);
    if (!person.avatarUrl) return;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      context.drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        x,
        y,
        cell,
        cell,
      );
      onLoad();
    };
    image.src = person.avatarUrl;
  });
  return { canvas, cells };
}
