const codeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function randomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => codeAlphabet[byte & 31]).join("");
}

export function randomPassword() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => alphabet[byte & 63]).join("");
}
