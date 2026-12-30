# pingScreener

Сайт: https://binance-screener-two.vercel.app. Либо скачайте `binance-screener.html` и откройте в браузере на компьютере. Ключи API и сервер не нужны: данные идут из публичного API Binance прямо в браузер.

Исходники: `index.html` и `src/`. После правок запустите `node build.js`, он соберёт всё в один файл `binance-screener.html`.

- `src/themes.js`: темы сайта и графика
- `src/api.js`: Binance REST/WebSocket, формулы NATR и ренджа
- `src/list.js`: список монет, фильтры, сортировка
- `src/tv.js`: график TradingView (официальный виджет)
- `src/chart.js`: свой график
- `src/drawings.js`: рисование, магнит, линейка
- `src/impulse.js`: скринер импульсов
- `src/alerts.js`: звуки и полоска с импульсами
- `desktop/`: программа для Windows
- `src/app.js`: меню и горячие клавиши

График: TradingView Lightweight Charts (Apache 2.0, лицензия в `vendor/`).
