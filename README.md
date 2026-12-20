# Codex Limits для Redragon SS‑550

Неофициальный плагин для **Redragon Stream Station** на Windows. Показывает остаток лимитов ChatGPT/Codex на LCD‑клавишах стрим‑дека: отдельно окно **5 часов** и **7 дней**. Работает через официальный Codex CLI, который уже авторизован в твоём аккаунте ChatGPT.

[![Release](https://img.shields.io/github/v/release/7usher7/redragon-ss550-codex-limits?style=flat-square&color=2ea043)](https://github.com/7usher7/redragon-ss550-codex-limits/releases)
[![License](https://img.shields.io/github/license/7usher7/redragon-ss550-codex-limits?style=flat-square)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0078d4?style=flat-square)

**[⬇ Скачать последнюю версию](https://github.com/7usher7/redragon-ss550-codex-limits/releases/latest)** · [Все релизы](https://github.com/7usher7/redragon-ss550-codex-limits/releases) · [Исходники](https://github.com/7usher7/redragon-ss550-codex-limits)

![Четыре макета: Bar · bottom, Bar Wide · middle, Ring и Minimal](docs/screenshots/layouts.png)

> Проект не связан с Redragon и OpenAI. Redragon Stream Station и Codex CLI в архив не входят.

## Что показывает

На каждую клавишу ставится своё действие:

| Клавиша | Окно | Что на экране |
|---|---|---|
| **Codex — 5 hours** | 5 часов | `5H`, остаток в процентах, время до сброса |
| **Codex — 7 days** | 7 дней | `7D`, остаток в процентах, время до сброса |

- **Остаток**, а не расход: `67%` означает, что осталось 67% лимита.
- Верхняя надпись — имя окна (`5H` или `7D`).
- Крупный процент — остаток по данным Codex.
- Нижняя строка — сколько осталось до сброса окна (`2H15M`, `6D16H`).
- Полоса или кольцо показывают заполнение по остатку: зелёный от 60%, жёлтый от 25% до 59%, красный ниже 25%.

Показания обновляются при появлении первой клавиши и **раз в минуту**, пока видна хотя бы одна клавиша плагина. Обе клавиши делят один запрос к Codex. Нажатие на клавишу запрашивает обновление, но не чаще раза в 10 секунд.

Если обновить не удалось, на экране появится статус:

| Статус | Что значит |
|---|---|
| `WAIT` | Плагин ещё не получил первый ответ от Codex |
| `LOGIN` | Codex CLI не авторизован — выполни `codex login` |
| `NO CLI` | `codex.exe` не найден по пути из `config.json` |
| `ERROR` | Не удалось прочитать лимиты |
| `STALE` | Обновить не получилось, показаны последние удачные данные |
| `N/A` | Codex не вернул это окно для аккаунта |
| `REFRESH` | Окно уже сброшено, ждём новые данные |
| `BLOCKED` | Codex сообщает, что обычное использование ограничено |

## Установка на Windows

### Что понадобится

- Windows 10 или 11.
- Redragon Stream Station с поддержкой **MiraBox Node SDK V2**. Проверено на версии `3.10.194.0815` (встроенный Node `20.8.1`); манифест требует версию не ниже `3.10.188.226`.
- [Официальный Codex CLI для Windows](https://developers.openai.com/codex/windows) и вход в аккаунт ChatGPT. Нужен **полный официальный пакет** CLI, а не только один `codex.exe` из сторонней сборки.
- Дека Redragon, которую видит Stream Station. Проверено на **SS‑550**.

Сначала проверь, что Codex CLI запускается от твоего пользователя Windows:

```powershell
& 'C:\path\to\codex.exe' --version
& 'C:\path\to\codex.exe' login status
```

Если входа нет:

```powershell
& 'C:\path\to\codex.exe' login
```

Войди в браузере. Пароль, токен или ключи в плагин вводить не нужно.

### Шаги

1. Скачай `redragon-ss550-codex-limits-0.2.3.zip` со [страницы релиза](https://github.com/7usher7/redragon-ss550-codex-limits/releases/latest) и распакуй его.
2. Скопируй папку `com.hermes.codex.limits.sdPlugin` целиком в:

   ```text
   %APPDATA%\HotSpot\StreamDock\plugins
   ```

   Не копируй плагин в `Program Files`.
3. Внутри папки плагина скопируй `config.example.json` в `config.json` и укажи в поле `exe` полный путь к `codex.exe`:

   ```json
   {
     "exe": "C:\\Users\\ИМЯ\\AppData\\Local\\Codex\\codex.exe"
   }
   ```

   В JSON обратные слэши нужно удваивать. Указывай `codex.exe`, а не `codex.cmd`.
4. Полностью закрой Redragon Stream Station (иконка в трее тоже должна завершиться) и запусти её снова.
5. Открой категорию **Codex Limits** и перетащи **Codex — 5 hours** и **Codex — 7 days** на свободные клавиши деки.
6. Сверь процент и время сброса с [официальным Usage](https://chatgpt.com/codex/cloud/settings/usage) для того же аккаунта и окна.

Если что‑то не так:

- **`NO CLI`** — проверь путь в `config.json` и что файл существует. Путь должен быть к `.exe`, не к `.cmd`.
- **`LOGIN`** — запусти `codex login` и войди в ChatGPT, затем перезапусти Stream Station.
- **Плагина нет в списке** — закрой Stream Station через трей, проверь папку `%APPDATA%\HotSpot\StreamDock\plugins` и запусти приложение снова.
- **`ERROR` или `STALE`** — проверь, что Codex CLI запускается вручную и есть доступ к интернету.
- **На экране `WAIT` дольше минуты** — проверь, что деко‑приложение видит клавиши, и посмотри логи в `%APPDATA%\HotSpot\StreamDock\logs`.

## Настройка вида

Настройки применяются **только к выбранной клавише**. Выбери клавишу в Redragon и открой **Key appearance**:

![Панель Key appearance](docs/screenshots/inspector.png)

- **Design** — макет: **Bar · bottom** (тонкая полоса внизу), **Bar Wide · middle** (широкая полоса посередине), **Ring** (кольцо), **Minimal** (только текст).
- **Font** — шрифт: **Pixel**, **Rounded** или **Mono**.
- **Background** — цвет фона из палитры или свой `#RRGGBB`. Кнопка **Reset** возвращает стандартный фон. Фон и шрифт не меняют выбранный макет.
- **Text color** — цвет текста:
  - **Design default** — цвета выбранного макета; у **Minimal** процент окрашивается по остатку квоты даже в этом режиме;
  - **By quota** — процент окрашивается по остатку: зелёный от 60%, жёлтый от 25% до 59%, красный ниже 25%;
  - **Custom text** — весь текст в выбранный цвет. Цвет индикатора остаётся квотным.
- **Custom color** — свой цвет для режима **Custom text**.
- **5H / 7D color** — отдельный цвет верхней надписи. Не меняет процент, время и индикатор. Кнопка **Reset** возвращает цвет из настройки **Text color**.

### Варианты шрифтов

![Три шрифта: Pixel, Rounded и Mono](docs/screenshots/fonts.png)

### Цвет текста

![Design default, By quota и Custom text](docs/screenshots/colors.png)

### Цвет верхней надписи

![Свой цвет 5H и 7D в Bar Wide и Ring](docs/screenshots/heading.png)

### Фон

![Стандартный, чёрный, белый и хвойный фон](docs/screenshots/backgrounds.png)

## Обновление

1. Закрой Redragon Stream Station.
2. Сохрани резервную копию папки плагина вне каталога `plugins` — на случай отката.
3. Замени папку `com.hermes.codex.limits.sdPlugin` файлами из нового ZIP.
4. Сохрани свой `config.json` (он не входит в архив).
5. Запусти Stream Station снова.

Назначать действия на клавиши заново и повторно входить в ChatGPT не нужно: идентификаторы действий не меняются. Если хочешь вернуться на прошлую версию — верни сохранённую папку.

## Как это работает

Плагин подключается к локальному WebSocket Redragon Stream Station и запускает Codex App Server через stdin/stdout для чтения `account/read` и `account/rateLimits/read`. Он не читает файлы с токенами, не отправляет запросы к моделям и не открывает сетевой порт. Входом и запросом к OpenAI управляет официальный Codex CLI. Внешний Node не нужен: используется встроенный в Stream Station.

Проверено на Windows 11, Redragon Stream Station `3.10.194.0815` и физической SS‑550. В комплекте 29 автотестов: макеты, шрифты, цвета, индикаторы, состояния ошибок, WebSocket‑протокол и Property Inspector.

## Разработка

Нужен Node.js 20.8.1 или новее.

```bash
npm --prefix com.hermes.codex.limits.sdPlugin ci --ignore-scripts --no-audit --no-fund
node --test test/*.test.js
python build.py
```

`build.py` собирает в `artifacts/` установочный ZIP и архив исходников. В архив попадают плагин, `README.md`, `CHANGELOG.md`, `LICENSE` и единственная зависимость `ws` вместе с её лицензией. `config.json`, профили, логи и токены в архив не попадают. Стартовые PNG лежат в `static/`.

Полезные ссылки: [MiraBox StreamDock Plugin SDK V2](https://github.com/MiraboxSpace/StreamDock-Plugin-SDK/tree/main/SDNodeJsSDKV2) и [OpenAI Codex App Server](https://developers.openai.com/codex/app-server).

## Лицензия

Код плагина распространяется под [MIT](LICENSE). Входящий в ZIP пакет `ws` распространяется под MIT; его текст находится в `node_modules/ws/LICENSE`. Redragon Stream Station и Codex CLI в архив не входят и распространяются по своим условиям.
