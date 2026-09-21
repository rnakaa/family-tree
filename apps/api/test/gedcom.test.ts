import { describe, expect, it } from 'vitest';
import {
  gedcomInternals,
  parseGedcom,
  parseGedcomLines,
  previewGedcom,
} from '../src/services/gedcom.js';

const sample = [
  '0 HEAD',
  '1 CHAR UTF-8',
  '0 @I1@ INDI',
  '1 NAME Taro /Yamada/',
  '2 GIVN Taro',
  '2 SURN Yamada',
  '1 SEX M',
  '1 BIRT',
  '2 DATE 2 MAR 1932',
  '2 PLAC 長野県',
  '1 FAMS @F1@',
  '1 NOTE 一行目',
  '2 CONT 二行目',
  '0 @I2@ INDI',
  '1 NAME Hanako /Sato/',
  '1 SEX F',
  '1 FAMS @F1@',
  '0 @I3@ INDI',
  '1 NAME Jiro /Yamada/',
  '1 FAMC @F1@',
  '2 PEDI adopted',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '1 CHIL @I3@',
  '1 MARR',
  '2 DATE ABT 1955',
  '0 TRLR',
].join('\r\n');

describe('GEDCOMの解析', () => {
  it('行と入れ子を読み取る', () => {
    const lines = parseGedcomLines(sample);
    expect(lines[0]).toEqual({ level: 0, tag: 'HEAD', xref: undefined, value: undefined });
    const nodes = parseGedcom(sample);
    const individuals = nodes.filter((n) => n.tag === 'INDI');
    expect(individuals).toHaveLength(3);
    expect(individuals[0]?.xref).toBe('I1');
    const birth = individuals[0]?.children.find((c) => c.tag === 'BIRT');
    expect(birth?.children.find((c) => c.tag === 'DATE')?.value).toBe('2 MAR 1932');
  });

  it('CONTで複数行のNOTEをつなぐ', () => {
    const nodes = parseGedcom(sample);
    const note = nodes.find((n) => n.xref === 'I1')?.children.find((c) => c.tag === 'NOTE');
    expect(note?.value).toBe('一行目\n二行目');
  });

  it('件数を先に数えられる', () => {
    expect(previewGedcom(sample)).toEqual({ persons: 3, families: 1 });
  });

  it('姓名のスラッシュ記法を分解する', () => {
    expect(gedcomInternals.parseName('Taro /Yamada/')).toEqual({ given: 'Taro', family: 'Yamada' });
    expect(gedcomInternals.parseName('/Yamada/')).toEqual({ given: null, family: 'Yamada' });
    expect(gedcomInternals.parseName('Taro')).toEqual({ given: 'Taro', family: null });
  });

  it('参照を外せる', () => {
    expect(gedcomInternals.deref('@I1@')).toBe('I1');
    expect(gedcomInternals.deref('I1')).toBeNull();
    expect(gedcomInternals.deref(undefined)).toBeNull();
  });

  it('壊れた行は読み飛ばす', () => {
    const lines = parseGedcomLines('0 HEAD\nこれは行ではない\n0 TRLR');
    expect(lines.map((l) => l.tag)).toEqual(['HEAD', 'TRLR']);
  });
});
