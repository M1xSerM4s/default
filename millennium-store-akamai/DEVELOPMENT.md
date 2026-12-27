# Сборка и проверка Store Akamai

Использованы [официальный шаблон](https://github.com/SteamClientHomebrew/PluginTemplate/tree/af0a07c7c90de902333ab5268e53ac1bf73bed36), [документация](https://docs.steambrew.app/plugins/introduction/quick-start) и [исходники Millennium v3.10.0](https://github.com/SteamClientHomebrew/Millennium/tree/v3.10.0). Сборка в Codex Cloud на Linux с Node 24 и Chromium. В каталоге плагина выполните

```sh
npm ci --ignore-scripts
npm run build
npm run types
npm test
npx --no-install starlight inspect build/com.m1xserm4s.storeakamai.star
```

Если Chromium находится не в /usr/bin/chromium, задайте путь в переменной окружения CHROMIUM. Сначала выполните сборку. pack.mjs собирает статическую функцию графики через esbuild, затем Starlight упаковывает её строковой константой в клиентский модуль. Проверьте, что инспектор показывает только Metadata, Backend и Frontend. Для сравнительного теста нужен сохранённый dist/0.2.1/com.m1xserm4s.storeakamai.star.

Для тестов с исходниками реального SDK задайте переменную SDK310 с путём к дереву исходников Millennium v3.10.0 и выполните npm test. Без этой переменной используется локальная модель интерфейса SDK. Нативный транспорт и сигналы Steam в обоих случаях имитируются.

## Как устроена пауза

- [Типы SteamClient](https://github.com/SteamClientHomebrew/Millennium/tree/v3.10.0/src/typescript/sdk/src/sharedjscontext/globals/steam-client) описывают GameSessions.RegisterForAppLifetimeNotifications, Apps.RegisterForGameActionStart/End и Apps.GetActiveGameActions(). У ярлыков unAppID может быть равен нулю. Для различения одновременных сеансов в памяти используются nInstanceID и временные номера действий.
- В дополнение к событиям каждые 500 мс проверяются активные действия LaunchApp и снимок SteamUIStore.RunningApps / IsAnyAppRunning(). Готовность списка проверяется по appStore.m_bIsInitialized. Это внутренние свойства интерфейса Steam, которые могут измениться. Сверены с [публичной копией ui.js](https://github.com/SteamTracking/SteamTracking/blob/968b228df51467e947b828146563dea386cf1378/ClientExtracted/steamui/ui.js) и [Router в SDK](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/sharedjscontext/modules/Router.ts). Любой запущенный элемент учитывается консервативно. При несогласованности, недоступности или устаревании снимка разрешения нет. Неизвестный формат события останавливает монитор до перезапуска.
- Клиент запрашивает подключение только при разрешении Gate. Перед продолжением каждой асинхронной операции повторно проверяются окно, адрес, состояние Steam и поколение подключения. При отключении остаётся только освобождение сессии, включая запоздавший ответ на присоединение. Новых проверок страниц во время паузы нет.
- В изолированной среде разрешение истекает через 850 мс от отправки. Проверяются системное и монотонное время. Документ без действующего разрешения не опрашивает клиент. Наблюдатели и обработчики снимаются при скрытии, уходе и истечении срока. Действия и лимиты проб сохраняются в памяти того же документа.
- При подключении выполняется первоначальный поиск графики. В дальнейшем отслеживаются изменения, события загрузки, видимые элементы и ожидающие миниатюры. Продление разрешения не сканирует повторно всю страницу.

## Выбор страницы

Ориентиры — [BrowserManagerHook](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/frontend/quick-access/browserHook.ts), [SDK](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/millennium-api.ts), [проверка вызывающего контекста](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/ffi_binder.cc), [ограничения команд](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/include/millennium/ffi_binder.h) и [Steam UI](https://github.com/SteamTracking/SteamTracking/blob/968b228df51467e947b828146563dea386cf1378/ClientExtracted/steamui/ui.js#L325358-L325590).

Используется MillenniumChromeDevToolsProtocol с собственным идентификатором STAR. Общий объект ядра и его маршрут расширений не используются. Для /browser/ берётся DisplayURL либо m_URLRequested во время загрузки и m_URL после неё. Видимость проверяется у главного окна настольного клиента и у самого документа. Отдельное окно настроек может прервать подключение.

Target.getTargets ограничен страницами. Требуется одно точное совпадение адреса без признаков всплывающего окна. Target.attachToTarget создаёт отдельную сессию. Page.createIsolatedWorld использует идентификатор страницы как идентификатор верхнего фрейма Chromium. Если клиент этого не поддерживает, обработка останавливается с C1. Runtime.callFunctionOn устанавливает статическую функцию без доступа к SDK. Далее клиент вызывает только полученную ссылку на функцию. Адрес передаётся для точного сравнения отдельным аргументом. Значения со страницы не становятся исполняемым кодом. Обратно принимаются только числовой код или массив проверенных чисел.

Смена документа уничтожает ссылку. Клиент заново проверяет страницу даже при неизменном адресе. При сбое пауза между попытками увеличивается до пяти секунд. Target.detachFromTarget закрывает только свою сессию. Нет команд обновления, перехвата, доступа к сети, изменения политики безопасности или выполнения в основном мире. Внутренние свойства Steam и доступность API для обычного STAR нужно подтвердить на целевой сборке Windows.

[Проверки](CHECKS.md)
