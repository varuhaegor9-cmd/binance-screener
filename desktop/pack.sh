#!/bin/sh
# собирает pingScreener-windows.zip для скачивания с сайта
cd "$(dirname "$0")" && T=$(mktemp -d) && mkdir -p "$T/pingScreener/app"
cp ../binance-screener.html site.html
cp main.js preload.js overlay.html overlay-preload.js bounds.js site.html icon.png "$T/pingScreener/app/"
node -e "const p=require('./package.json');console.log(JSON.stringify({name:p.name,productName:p.productName,version:p.version,main:p.main}))" > "$T/pingScreener/app/package.json"
cp -r msg "$T/pingScreener/app/"
cp pingScreener.bat "$T/pingScreener/"
rm -f ../pingScreener-windows.zip && (cd "$T" && zip -qr - pingScreener) > ../pingScreener-windows.zip && rm -r "$T"
