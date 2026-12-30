// node build.js: собирает всё в один файл binance-screener.html, который открывается двойным кликом
const fs = require('fs'), path = require('path'), rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const html = rd('index.html')
  .replace(/<link rel="stylesheet" href="(.+?)">/, (_, f) => `<style>\n${rd(f)}</style>`)
  .replace(/<script src="(.+?)"><\/script>/g, (_, f) => `<script>\n${rd(f).replace(/<\/script/gi, '<\\/script')}\n</script>`);
fs.writeFileSync(path.join(__dirname, 'binance-screener.html'), html);
