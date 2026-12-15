import type { Word } from "../model.ts";

// A small kana joins the preceding mora. っ, ん and ー each take one beat.
export function splitMora(reading: string) {
  const beats: string[] = [];
  for (const c of reading.normalize("NFKC")) {
    if (c === "・") continue;
    if (beats.length && /[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/u.test(c))
      beats[beats.length - 1] += c;
    else beats.push(c);
  }
  return beats;
}

export function accentError(reading: string, accents: number[]) {
  const count = splitMora(reading).length;
  if (!count || !accents.length) return "请填写读音和声调";
  if (accents.some((a) => !Number.isInteger(a) || a < 0 || a > count))
    return `读音共 ${count} 拍，声调请输入 0–${count} 的整数`;
  if (new Set(accents).size !== accents.length) return "声调不能重复";
}

// Last point is an unaccented following particle, distinguishing 0 from N.
export function pitchPattern(count: number, accent: number) {
  return Array.from({ length: count + 1 }, (_, i) =>
    accent === 1 ? i === 0 : i > 0 && (accent === 0 || i < accent),
  );
}

export function accentLabel(count: number, accent: number) {
  if (accent === 0) return "平板型";
  if (accent === 1) return "头高型";
  return accent === count ? "尾高型" : "中高型";
}

// Old edits store a complete copy. Only inherit missing accents for the same reading.
export function inheritAccent(original: Word, edited: Word): Word {
  const pitchAccent = original.ja?.pitchAccent;
  if (
    !pitchAccent ||
    edited.ja?.pitchAccent ||
    edited.accentCleared ||
    edited.text !== original.text ||
    edited.reading !== original.reading
  )
    return edited;
  return { ...edited, ja: { ...edited.ja, pitchAccent } };
}
