export const searchLimit = 250;

function phrases(text: string) {
 return [...new Set(text.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
}

export function buildSearchQuery(wanted: string, avoided: string, mode: 'any' | 'all') {
 const include = phrases(wanted);
 const exclude = phrases(avoided);
 if ([...include, ...exclude].some(phrase => phrase.includes('"'))) {
  throw Error('Убери двойные кавычки из фраз.');
 }
 const escape = (phrase: string) => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
 const positive = include.map(escape).map(phrase => phrase.startsWith('!') ? '[!]'+phrase.slice(1) : phrase);
 const patterns = mode === 'any' ? [positive.join('|')].filter(Boolean) : positive;
 const output = [...patterns, ...exclude.map(phrase => '!'+escape(phrase))].map(pattern => '"'+pattern+'"').join(' ');
 return {
  output,
  matches(sample: string) {
   const lines = sample.split(/\r?\n/).map(line => line.toLowerCase());
   const has = (phrase: string) => lines.some(line => line.includes(phrase.toLowerCase()));
   return (include.length === 0 || (mode === 'any' ? include.some(has) : include.every(has))) && !exclude.some(has);
  }
 };
}
