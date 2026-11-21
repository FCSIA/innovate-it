import { passphraseWords } from "./passphraseWords";

function randomIndex(size: number) {
  const draw = new Uint16Array(1);
  const limit = 65536 - (65536 % size);
  do {
    crypto.getRandomValues(draw);
  } while (draw[0] >= limit);
  return draw[0] % size;
}

export function randomCode() {
  return "P" + (1000 + randomIndex(9000));
}

export function temporaryPassphrase() {
  const words = Array.from({ length: 4 }, () => passphraseWords[randomIndex(passphraseWords.length)]);
  return [...words, String(randomIndex(1000)).padStart(3, "0")].join(" ");
}
