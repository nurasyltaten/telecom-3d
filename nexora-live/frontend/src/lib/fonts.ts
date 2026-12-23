/** Unbounded, JetBrains Mono and Playfair lack Kazakh letters. Mixing fallback glyphs into
 *  a word looks broken, so such text switches to Onest as a whole. */
const KAZAKH = /[ӘәҒғҚқҢңӨөҰұҮүҺһ]/;
const FULL = /^"(Onest|Rubik) Variable"/;
const SAFE = '"Onest Variable", sans-serif';
export const coversKazakh = (css: string) => FULL.test(css);
export const safeFont = (text: string, css: string) => (KAZAKH.test(text) && !coversKazakh(css) ? SAFE : css);
/** For headings in the app UI. */
export const displayFont = (text: string) => ({ fontFamily: KAZAKH.test(text) ? SAFE : undefined });
