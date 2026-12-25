/**
 * Loaded into every copy of the app the pictures, the walk and the goal's loop use (`server` in
 * playwright.signed-in.config.ts), so no copy reads an answer another one saved.
 *
 * Next saves each price it is given, and each exchange rate, in .next/cache/fetch-cache, and the copies all run from that
 * one build. One has real prices, one made-up prices and one a day of its own, so what a picture showed hung on which copy
 * had asked first: real prices sized the chart copy's map, and on a phone AVGO joined "2 smaller". Here each saved answer is
 * missing and none is written. A copy still keeps its own answers in memory, for as long as it runs.
 */
const files = require('node:fs').promises;
const isSavedAnswer = (file) => /[\\/]cache[\\/]fetch-cache[\\/]/.test(String(file));
const { readFile, writeFile } = files;
files.readFile = (file, ...rest) => (isSavedAnswer(file) ? Promise.reject(Object.assign(new Error(`ENOENT: ${file} may be another copy's`), { code: 'ENOENT' })) : readFile.call(files, file, ...rest));
files.writeFile = (file, ...rest) => (isSavedAnswer(file) ? Promise.resolve() : writeFile.call(files, file, ...rest));
