# Store Akamai 0.4.0 · предварительная проверка

В Codex Cloud прошли сборка, проверка типов и 216 тестов без пропусков. Инспектор Starlight подтвердил 0.4.0 и три секции STAR без WebKit. Тесты используют собранный клиент и модуль страницы, Chromium 156 и публичный SDK Millennium 3.10.0 с имитацией нативных команд. Участие реального аккаунта не требовалось.

## Что проверили

- Выбор Steam, переходы Akamai ↔ Fastly, сохранение только ключа cdn, отложенный ответ при старте, сбой конфигурации, отсутствие повторной загрузки готового изображения, подстановка параметра ссылки без перехода, отказ от резерва Мастерской в двух режимах. Проверены известные форматы адресов магазина и сообщества, наборы размеров, отложенные источники, фон, ограниченные обложки и библиотека.
- Сравнение проверено на имитации ответов. Проверены полный поток JPEG, метод и параметры запроса, одинаковые пути и размеры, чередование, победа каждой стороны, близкие значения, неустойчивость, длинные и недоступные ответы, отмена и отбрасывание позднего результата. Скорость сетей пользователей не измерялась. Для пяти пар использованы предоставленные публичные пути. В начале работы отдельно проверялись CORS и ответы для других публичных миниатюр без аккаунта.
- Запуск без записи, расхождение числа статуса SDK и клиента, явное согласие, повторный вход того же владельца, смена владельца, блокировка, отсутствие владельца, ручная и игровая паузы, выгрузка, пределы 10 минут и 120 строк, очистка предпросмотра и запрет запоздалого копирования. Исключены результаты до согласия, события закрытых и пользовательских разделов, произвольный текст исключений и вывод в консоль из кода плагина.
- Для всех строк сводки проверено соответствие чисел подписям. В Chromium применены настоящие форматы адресов с локальными ответами. Проверены готовые, ожидающие и повреждённые изображения, поздний currentSrc, повторная вставка одного узла, удаление, загрузка из отложенного адреса, обновление при открытом табло, смена раздела, счётчики резерва и приоритета Мастерской, возврат исходной обложки в библиотеке и прошлая сводка. Снимки настроек используют дерево JSX и стили собранного модуля на макете 272 × 750. Стили самого Steam могут отличаться.
- Сохранены проверки запуска игры в процессе подключения, нескольких игр, ручной паузы, восстановления, истечения разрешения, первого открытия, истории и числовой отметки прокрутки. Уведомление о результате загрузки может прийти между проверками. Открытая панель получает обновление при следующем разрешении.

## Что ещё проверить на Windows

1. Реальные события входа и доступность полей App, экрана блокировки и настроек Millennium. При отсутствии подтверждения владельца сравнение и журнал остаются недоступны.
2. Доступность сравнения при текущих ограничениях SteamUI, CORS и сети. Запреты не обходятся. Проверить сохранение CDN после полного перезапуска.
3. Первое открытие без F5, переходы «Назад» и «Вперёд», библиотеку, сочетания клавиш и новые числа при долгой загрузке. Сверить паузу, отмену замера и очистку отчёта. Проверить копирование в буфер и ручное выделение.
4. Реальные FPS, совместимость с античитами и соответствие правилам Steam этими тестами не устанавливаются.

---

# Store Akamai 0.3.1 · предварительная проверка

В Codex Cloud прошли сборка, проверка типов и 178 тестов без пропусков. Инспектор Starlight подтвердил версию 0.3.1 и три секции STAR без WebKit.

## Что изменилось после проверки 0.3.0 в Windows

В Steam с Millennium 3.10.0 работали первое открытие магазина, страница игры, Мастерская, руководства и возврат без F5. При переходе вперёд в руководства с отметкой #scrollTop=0 модуль перестал работать.

В 0.3.1 проверили в Chromium переход из Мастерской в руководства, «Назад» и «Вперёд» с разными числовыми отметками прокрутки. Сводка осталась доступной. Изменение одной отметки не вызывало нового подключения. Проверены подмена документа по тому же адресу, недопустимые фрагменты, неоднозначные окна, фильтры, остановка повторных запросов на скрытых и защищённых страницах и пауза во время игры.

В тестах профиля и списка желаемого на запасной сервер ушёл только запрос разрешённой обложки без адреса исходной страницы. Проверены обновление открытой сводки, подсказки и компактная раскладка настроек. При размере 272 × 750 три основных числа видны без прокрутки.

## Что проверить в Windows на версии 0.3.1

В Cloud использованы локальные страницы, модуль из STAR и публичный SDK 3.10.0 с имитацией нативного транспорта и сигналов игр. В реальном Steam нужно повторить переходы без F5, проверить паузу и восстановление, вид панели и обновление чисел. Скорость загрузки и FPS не измеряли. [Шаги проверки](README.md#как-проверить-первое-открытие).

---

# Store Akamai 0.3.0 · предварительная проверка

В Codex Cloud прошли сборка, проверка типов и 148 тестов без пропусков. Инспектор STAR подтвердил версию 0.3.0 и три секции. Секции WebKit нет. Автоматическое первое подключение проверено на локальных документах в Chromium 156. Последующая проверка в Windows описана выше.

## Что именно проверено

- В tests/connection.test.mjs клиентский модуль извлечён из собранного STAR. Для прогона с SDK310 использован публичный класс из millennium-api.ts тега v3.10.0. Тестовая замена нативного транспорта передаёт команды локальному Chromium через Playwright. Выбор страницы проверяется по реальному идентификатору цели. Изолированная среда, вызов статического модуля и обработка изображений выполняются в браузере. Страница не загружает SDK или модуль WebKit.
- Первое открытие магазина, переход в Мастерскую, замена документа с тем же адресом, быстрые «Назад» и «Вперёд». Дополнительно смоделированы события ухода и возврата из кеша истории. Это не подтверждает работу реального кеша Steam.
- Исключённые адреса, оверлей, одинаковые адреса двух окон, отсутствие класса SDK и восстановление, тайм-аут с запоздалым подключением, запуск игры на каждом шаге. Проверены истечение разрешения, отключение команд во время паузы, сохранение счётчиков и восстановление после последней игры.
- Проверены состояния картинок, подтверждение загрузки после замены, удаление элемента, автоматическое и ручное отображение, закрытие и прокрутка. Проверка компоновки панели использует дерево элементов собранного модуля при ширине окна 240 пикселей, всплывающей сводки — 270 пикселей. Стили реального клиента могут отличаться.
- Для отдельных проверок графики и временных состояний используется та же функция из STAR с тестовым источником разрешений. Отдельно проверены библиотека и действия при добавлении 4000 элементов на паузе.

---

# Проверки Store Akamai 0.2.2

В Codex Cloud прошли сборка, проверка типов и 138 тестов, включая 62 в Chromium. Ещё шесть проверок с исходниками SDK 3.10.0 прошли отдельно.

## Проверка в Steam на Windows с Millennium 3.10.0 и Store Akamai 0.2.2

- При первом открытии магазина и Мастерской, а также при обычном переходе из каталога работ в руководства иногда появлялись сообщения запуска SDK без первой метки «Модуль». В этих случаях нажатие Ctrl+Shift+K не показывало статистику. Причина не установлена. Сообщения SDK и статус «Активен» сами по себе не подтверждают запуск плагина в конкретной вкладке.
- После одного нажатия на значок обновления возле адреса каталога работ в Steam появились метки «Модуль», «Вход main», «Страница готова» и «Разрешение получено». После щелчка по свободному месту страницы и нажатия Ctrl+Shift+K появилась статистика. При смене раздела сбой может повториться.
- Библиотека распознана. Счётчик «Замен IMG» показал 0, поэтому фактическую замену обложек в этом прогоне подтвердить не удалось.
- При запуске одной игры до меню и обычном выходе наблюдалась последовательность «Активен» → «Пауза — игра» → «Ожидание — 4 с» → «Активен». Замеры FPS не проводились.

## Первое открытие в Chromium в Codex Cloud

- В одинаковых сценариях готовый STAR 0.2.1 не отправлял запрос, когда временно был задан opener, менялось имя окна, исчезал неподдерживаемый параметр адреса или терялось событие видимости. В этих четырёх сценариях Chromium плагин 0.2.2 получил разрешение на том же документе без обновления страницы. Проверены также запуск до появления body, задержка разбора HTML, поздняя загрузка модуля, медленная картинка и отсутствие меток и запросов на исключённых страницах.
- [Менеджер WebKit](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/plugin_webkit_world_mgr.cc) запускает SDK в контексте страницы и изолированном контексте. [Сообщение SDK](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/index.ts) появляется до [ожидания документа](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/browser-init.ts). В tests/sdk.mjs блокирующий скрипт задержал DOMContentLoaded. За 1,8 с появились две строки SDK без загрузки кода плагина. После разблокировки модуль запустился один раз при interactive, пока картинка ещё загружалась. Адрес не менялся, повторной навигации не было.
- Нативный транспорт и SteamClient имитировались. Это воспроизведение возможных причин, точная причина на Windows пока неизвестна. При остановке загрузчика до исполнения STAR повторные проверки плагина ещё недоступны.

## Библиотека

[Router SDK](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/sharedjscontext/modules/Router.ts) не гарантирует наличие LocationPathName. В [снимке интерфейса Steam](https://github.com/SteamTracking/SteamTracking/blob/968b228df51467e947b828146563dea386cf1378/ClientExtracted/steamui/ui.js#L405176-L405259) это внутреннее состояние маршрутизатора. Адрес оболочки /index.html сам по себе не доказывает открытие /library/home. По результату распознавания нельзя определить точное значение LocationPathName в проверенном окне.

Тесты покрывают активную и скрытую библиотеку, неоднозначный выбор окна, отсутствие фокуса, оверлей, переиспользование изображения и сохранение последнего результата в настройках. Проверено различие между распознаванием и фактической заменой.

---

# Проверки Store Akamai 0.2.1

## Запуск с SDK 3.10.0

- Проверены [регистрация изолированного окружения и compile_star_shim](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/plugin_webkit_world_mgr.cc), [startBrowser](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/index.ts), [ожидание документа](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/browser-init.ts) и [обёртка Starlight](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/starlight/src/bundler/shim.js). Загрузчик проверяет домен, ожидает SDK и загружает модуль. Вызов await PluginModule.default() допускает синхронный экспорт. В 0.2.1 восстановлен явный async. По одному сообщению о запуске SDK нельзя судить о выполнении отдельного плагина.
- Сверены [API FFI](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/millennium-api.ts), [правила доступа](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/ffi_access.cc) и [ответ клиента](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/core_ipc.cc). У собранного модуля console.info остаётся вызовом консоли. Наличие строки в файле Steam не используется как признак успеха.
- 124 проверки, включая 48 в Chromium. Дополнительно tests/sdk.mjs использует сценарий из compile_star_shim, настоящие исходники браузерной части SDK, собранные модули STAR и отдельный изолированный мир Chromium. Проверены магазин, Мастерская, Ctrl+Shift+K, русская клавиша Л, автопоказ, ручная пауза и отсутствие обращений плагина в чате. Нативный транспорт Millennium, SteamClient и документы сайта имитировались. Это не проверка установки в реальном клиенте.
- Восстановление по фокусу требует нового разрешения и проверки документа. Скрытая форма с паролем в тесте блокирует обработку до удаления. Проверки Valve Steam Client, активного документа верхнего уровня, оверлея, адреса, возраста и оплаты сохранены. Если сам Millennium не запустил модуль или FFI недоступен, настройки не смогут назвать конкретную причину отсутствия запросов. Первопричина сообщения пользователя о Windows пока не установлена.

## Ранее проверено для 0.2.0

## Источники и границы доступа

- В Millennium 3.10.0 [список доменов](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/include/millennium/http_hooks.h), [проверка адреса](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/target_url.cc) и [загрузка модуля](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/plugin_webkit_world_mgr.cc) определяют доступность веб-страниц. Изображения обрабатываются средствами страницы. Плагин не регистрирует сетевые перехватчики.
- Для встроенного интерфейса использованы [Router SDK](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/sharedjscontext/modules/Router.ts), [типы хранилищ](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/sharedjscontext/globals/stores.ts) и [публичный снимок интерфейса Steam](https://github.com/SteamTracking/SteamTracking/blob/968b228df51467e947b828146563dea386cf1378/ClientExtracted/steamui/ui.js). Веб-модуль не получает доступ к steamloopback.host. Клиентская часть использует GetFocusedWindowInstance, BrowserWindow и окно SP Desktop_uid0. Внутренние LocationPathName, BIsOverlayPath и класс корневого элемента библиотеки могут измениться. Проверяются только /library/home, /library/app/число и /library/collections. Если проверка не проходит, работа в библиотеке пропускается.
- Без входа изучены [каталог RimWorld](https://steamcommunity.com/workshop/browse/?appid=294100&l=russian), [Мастерская](https://steamcommunity.com/workshop/?l=russian), [руководства](https://steamcommunity.com/app/294100/guides/?l=russian), [центр](https://steamcommunity.com/app/620/), [обзоры](https://steamcommunity.com/app/620/reviews/), [обсуждения](https://steamcommunity.com/app/620/discussions/), [скриншоты](https://steamcommunity.com/app/620/screenshots/), [новости](https://steamcommunity.com/app/730/allnews/), [торговая площадка](https://steamcommunity.com/market/), [поиск товаров](https://steamcommunity.com/market/search/?appid=730). На момент проверки было 30 отложенных картинок в каталоге RimWorld и 8 фонов itemPreviewHolder на главной Мастерской. На торговой площадке часть товаров уже использовала Akamai через --bg-image.
- В [выдаче](https://steamcommunity.com/workshop/browse/?appid=4000) и [выдаче с параметром](https://steamcommunity.com/workshop/browse/?appid=4000&_cdn=akamai) адреса 30 миниатюр сохранили images.steamusercontent.com. При добавлении параметра непосредственно к URL двух GIF файлы изменились с 236772 до 355349 и с 822579 до 1480695 байт. Поэтому параметр для UGC не используется. Пара storepagebackground/app/620 дала разные WebP (24556 и 29438 байт). Вариант новости с /english.jpg вернул две ошибки 404. Эти варианты исключены.

## Сравнение файлов в Cloud

Ссылки 1 и 2 ведут к исходному и альтернативному варианту публичной картинки. Для каждой пары выполнены два полных GET без входа. В таблице только пары с HTTP 200, одинаковым типом изображения, длиной, SHA256 и полным побайтовым совпадением. Для повторения скачайте оба файла без изменения параметров и сравните через Get-FileHash. Содержимое CDN и доступность могут меняться. Совпадение не доказывает ускорение.

| Образец | GET | Байт | SHA256 обоих файлов |
|---|---|---:|---|
| Мастерская RimWorld, 322×181 | [1](https://images.steamusercontent.com/ugc/13560700900787530535/139A6CCE68392396887103518E0361D86E6B4391/?ima=fit&impolicy=Letterbox&imcolor=%23000000&imw=322&imh=181&letterbox=true) · [2](https://images.akamai.steamusercontent.com/ugc/13560700900787530535/139A6CCE68392396887103518E0361D86E6B4391/?ima=fit&impolicy=Letterbox&imcolor=%23000000&imw=322&imh=181&letterbox=true) | 22200 | `bdf9e50f4f9f21c864de21d783e640849308a300c02a71a2f5fde86ec5c2007d` |
| Главная Мастерской, 200 | [1](https://images.steamusercontent.com/ugc/9514080093865981035/C91332A5A4A689F5DC295DC299AC29C570B783E0/?imw=200&&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false) · [2](https://images.akamai.steamusercontent.com/ugc/9514080093865981035/C91332A5A4A689F5DC295DC299AC29C570B783E0/?imw=200&&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false) | 6354 | `2bd59e86980e7cedbb8f3502ae544d447ac7e2d1a30b47ff2ba940225c3dae6d` |
| Руководство, 100×100 | [1](https://images.steamusercontent.com/ugc/13996502352024224629/907BE87C256C60F8C8FF29FAE1BA5EBF21FA7E92/?imw=100&imh=100&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=true) · [2](https://images.akamai.steamusercontent.com/ugc/13996502352024224629/907BE87C256C60F8C8FF29FAE1BA5EBF21FA7E92/?imw=100&imh=100&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=true) | 5726 | `972ebb07c07ea541ae6b77b9de21ba0a69b3a4685d3f7a6e341a253921572ab2` |
| Мастерская, GIF 322×322 | [1](https://images.steamusercontent.com/ugc/12107079990413347284/E8E830E2328D177FC3A9570BB1F3FCB53EDD485F/?ima=fit&impolicy=Letterbox&imcolor=%23000000&imw=322&imh=322&letterbox=true) · [2](https://images.akamai.steamusercontent.com/ugc/12107079990413347284/E8E830E2328D177FC3A9570BB1F3FCB53EDD485F/?ima=fit&impolicy=Letterbox&imcolor=%23000000&imw=322&imh=322&letterbox=true) | 236772 | `aa6a1663bb5dd42a7ffb6650f54175e6363b02c280b72f6b7464e3a3e507aaee` |
| Скриншот, 1024 | [1](https://images.steamusercontent.com/ugc/14122278129373408611/EE6F0AF3EEA920E5EAD1D83E62E15ADB9E54E477/?imw=1024&&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false) · [2](https://images.akamai.steamusercontent.com/ugc/14122278129373408611/EE6F0AF3EEA920E5EAD1D83E62E15ADB9E54E477/?imw=1024&&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false) | 61976 | `d12fb22a6683783457df39c5fb907c60ba3b7bb8de66968eefaf98145fe89d22` |
| Предмет | [1](https://community.fastly.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJai0ki7VeTHjNm1Onic7QQlpta7_EmpRE2mxsfm-XACt_D9badsIanKXT7BmOtz5LY8Gy_jlx8h42rSyI38JGXXMFFXdqAdWw) · [2](https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJai0ki7VeTHjNm1Onic7QQlpta7_EmpRE2mxsfm-XACt_D9badsIanKXT7BmOtz5LY8Gy_jlx8h42rSyI38JGXXMFFXdqAdWw) | 36649 | `c3727be86d8b971ebc5cfa91845f822595a35271fe469973b686dd07c14abae4` |
| Предмет из поиска | [1](https://community.fastly.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJKz2lu_XsnXwtmkJjSU91dh8bj35VTqVBP4io_frnIV7Kb5OaU-JqfHDzXFle0u4LY8Gy_kkRgisGzcm4v4J3vDOAQmDMdyRvlK7EcmeCU3yw) · [2](https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJKz2lu_XsnXwtmkJjSU91dh8bj35VTqVBP4io_frnIV7Kb5OaU-JqfHDzXFle0u4LY8Gy_kkRgisGzcm4v4J3vDOAQmDMdyRvlK7EcmeCU3yw) | 73776 | `1420c8b6a66f2ccc4171e53205f94493ae89f85e079d5d8395be343a6096d485` |
| Новость | [1](https://clan.fastly.steamstatic.com/images/3381077/fc872e428a2ea89432ed86e31b273e76dc645048.png) · [2](https://clan.akamai.steamstatic.com/images/3381077/fc872e428a2ea89432ed86e31b273e76dc645048.png) | 419525 | `c24bc2cebc172971983e934664a47d07704bffc79779fb9aac02d4eecf2f6385` |
| Значок игры | [1](https://shared.fastly.steamstatic.com/community_assets/images/apps/620/25a5a16b2423bf7487ac5340b5b0948cef48c5f8.jpg) · [2](https://shared.akamai.steamstatic.com/community_assets/images/apps/620/25a5a16b2423bf7487ac5340b5b0948cef48c5f8.jpg) | 1025 | `0cff6d4a3d6480688d4f0f6ec614a76d5d6b95607169cbb699b56a2c9205f445` |
| Значок обсуждения | [1](https://community.fastly.steamstatic.com/public/images/skin_1/forum_icon_Comments.png) · [2](https://community.akamai.steamstatic.com/public/images/skin_1/forum_icon_Comments.png) | 694 | `8518e6997272fb6d5be2bf325ba986cce718b3360bf682055ab26dc4ed4a97e9` |
| Рубрика руководств | [1](https://community.fastly.steamstatic.com/public/images//sharedfiles/guides/categories/strategy_Maps_default.png?v=2) · [2](https://community.akamai.steamstatic.com/public/images//sharedfiles/guides/categories/strategy_Maps_default.png?v=2) | 6578 | `8a79928308a29c75a44ccfa9588c7d3e428c71ed4a24d4d7a25fb792d2bb0b80` |
| Реакция | [1](https://store.fastly.steamstatic.com/public/images/loyalty/reactions/still/2.png?v=5) · [2](https://store.akamai.steamstatic.com/public/images/loyalty/reactions/still/2.png?v=5) | 8708 | `ee2bff4549218db68fc67b23b1133c51528ebb3335b88593f2950971a6bc8f0e` |
| Обложка | [1](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/faffc0f560786e2f05104a8d2fac837c6969bf13/header.jpg?t=1790187113) · [2](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/faffc0f560786e2f05104a8d2fac837c6969bf13/header.jpg?t=1790187113) | 41191 | `f8d3e67e30a6b1b96be98bc52d5759a1e027ea41bd62f5ba6c4008ff780de58f` |
| Библиотечный постер | [1](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/library_600x900.jpg?t=1793054556) · [2](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/library_600x900.jpg?t=1793054556) | 38081 | `1bc18cc4a602923e6411d3515bd4f90b635ce8d064ce33ef4a65048834f377e4` |

## Проверки собранного STAR

- В Cloud 120 проверок, включая 46 в Chromium. Клиентские события, часы и FFI имитировались. Проверка планировщика в тестовом браузере при фиксированном сетевом профиле 4G зафиксировала начальный приоритет High для отложенной картинки и один запрос после прокрутки. Тест повторён отдельно три раза. Повышение приоритета не гарантирует ускорение уже начатого запроса.
- На сохранённой разметке трёх публичных страниц отдельно воспроизведено зависание оригинала. Скрипты сайта отключены, тест сделал первый образец видимым и подставил локальный ответ для резерва. В каталоге RimWorld, на главной Мастерской и в руководствах в каждом случае за время наблюдения сработала одна замена. В отдельном тесте нормальные IMG и фон за девять секунд не вызвали резервных запросов.
- После сигнала запуска добавлены 4000 карточек с отложенными картинками. За 5,35 секунды паузы зарегистрированы один вызов разрешения, ноль обращений к querySelector и querySelectorAll, ноль загрузок и отсутствие замены. После окончания игры замены возобновились. Также проверены отключение при потере связи, отмена незавершённого резерва, скрытие вкладки, ручная пауза и несколько одновременных игр.
- В отдельной имитации клиентского окна заменена загружаемая видимая сетевая обложка, пропущены локальный файл и картинка вне корня библиотеки. После сигнала игры добавлено 1000 изображений без новых запросов к селекторам со стороны модуля.
- В тестах применены инструменты тестового Chromium, которых нет в плагине. Запуск 0.2.0 под Windows, доступность конкретных окон в клиенте, реальная скорость CDN и влияние на FPS в игре не проверялись.
