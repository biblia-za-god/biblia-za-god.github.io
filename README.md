# Библия за год

PWA для чтения и прослушивания Библии (Синодальный перевод), в первую очередь для iPhone.

- План на 365 дней, экран «Сегодня», отметки, догон и сдвиг плана
- Озвучка: А. Бондаренко и И. Прудовский с сайта [predanie.ru](https://predanie.ru/bez-avtora/bibliya-sinodalnyy-perevod-chitaet-aleksandr-bondarenko/) (по адресам из их «Кода для встраивания»), без сети — голос телефона через Web Speech API
- Свои записи (ZIP или MP3 по главам) вместо голоса iPhone: хранятся только на устройстве
- Работа без интернета, крупный шрифт, тёмная тема

## Публикация

1. **Settings → Pages → Source:** выбрать **GitHub Actions**.
2. Слить изменения в `main`: сайт публикуется сам (`.github/workflows/pages.yml`).
3. Адрес: https://miyevtushok31-max.github.io/bibel-app/

## Структура

| Путь | Что это |
|---|---|
| `site/` | само приложение, публикуется как есть, без сборки |
| `site/js/app.js` | экраны и навигация |
| `site/js/speech.js` | озвучка |
| `site/js/audio.js` | свои записи: загрузка, хранение, плеер |
| `site/js/archive.js` | чтение ZIP, распознавание книги по названию |
| `site/js/plan.js`, `store.js`, `offline.js` | даты плана, отметки и настройки, сохранение книг |
| `site/sw.js` | офлайн-оболочка |
| `site/data/` | тексты и план, создаются скриптом |
| `tools/build-data.mjs` | `rst.json` → `site/data/` |

## Разработка

```sh
npm start          # http://localhost:8080
npm test           # текст, план, даты
npm run test:ui    # интерфейс, нужен Playwright
node tools/build-data.mjs rst.json   # пересобрать данные
```

## О тексте

Источник: [bibleapi-bibles-json](https://github.com/bibleapi/bibleapi-bibles-json), файл `rst.json`, 66 канонических книг.
В источнике перепутаны метки книг у посланий, а стихи пронумерованы по английской системе. Скрипт восстанавливает
книги по порядку и переводит нумерацию в синодальную. Слова не меняются, только служебные знаки, тире и кавычки.

Шрифт заголовков — [Ponomar](https://github.com/slavonic/ponomar), лицензия SIL OFL 1.1 (`site/fonts/OFL.txt`).
