# pingScreener для Windows

Сайт в отдельном окне и прозрачная полоска с импульсами поверх всех программ, на выбранном мониторе.

Сборка: `node build.js && cp binance-screener.html desktop/site.html`, затем в папке `desktop`: `npm install && npm run build`. Готовый файл: `desktop/dist/pingScreener.exe`.
Программа открывает живой сайт (адрес в `main.js`, `SITE`), поэтому обновления сайта приходят без переустановки. Копия `site.html` нужна на случай, если сайт недоступен.

Лёгкий вариант для сайта: `sh desktop/pack.sh` собирает `pingScreener-windows.zip`. Внутри `pingScreener.bat`, который при первом запуске скачивает Electron с официального GitHub и сверяет контрольную сумму. При обновлении Electron поменяйте в нём версию и сумму.
