# Сборка и проверка Store Akamai

Проект независим от EXE в корне. Использованы [официальный шаблон](https://github.com/SteamClientHomebrew/PluginTemplate/tree/af0a07c7c90de902333ab5268e53ac1bf73bed36), [документация](https://docs.steambrew.app/plugins/introduction/quick-start) и [исходники Millennium v3.10.0](https://github.com/SteamClientHomebrew/Millennium/tree/v3.10.0). Сборка в Codex Cloud на Linux с Node 24 и Chromium. В каталоге плагина выполните

```sh
npm ci --ignore-scripts
npm run build
npm run types
npm test
npx --no-install starlight inspect build/com.m1xserm4s.storeakamai.star
```

Если Chromium находится не в /usr/bin/chromium, задайте путь в переменной окружения CHROMIUM. Сначала выполните сборку, чтобы получить автоматически сгенерированные типы FFI. Пакет npm @steambrew/starlight закреплён на 1.1.7. Входящий в него Linux-компилятор сообщает 1.1.6 в метаданных. Формат STAR 2.0. В пакете есть метаданные, минимальный Lua-модуль с millennium.ready(), клиентский модуль и webkit-модуль. Встроенный инспектор Starlight извлекает модули прямо из пакета для тестов.

## Как устроена пауза

- [Типы SteamClient](https://github.com/SteamClientHomebrew/Millennium/tree/v3.10.0/src/typescript/sdk/src/sharedjscontext/globals/steam-client) описывают GameSessions.RegisterForAppLifetimeNotifications, Apps.RegisterForGameActionStart/End и Apps.GetActiveGameActions(). У ярлыков unAppID может быть равен нулю. Для различения одновременных сеансов в памяти используются nInstanceID и временные номера действий.
- В дополнение к событиям каждые 500 мс проверяются активные действия LaunchApp и снимок SteamUIStore.RunningApps / IsAnyAppRunning(). Готовность списка проверяется по appStore.m_bIsInitialized. Это внутренние свойства интерфейса Steam, которые могут измениться. Сверены с [публичной копией ui.js](https://github.com/SteamTracking/SteamTracking/blob/968b228df51467e947b828146563dea386cf1378/ClientExtracted/steamui/ui.js) и [Router в SDK](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/typescript/sdk/src/sharedjscontext/modules/Router.ts). Любой запущенный элемент учитывается консервативно. При несогласованности, недоступности или устаревании снимка разрешения нет. Неизвестный формат события останавливает монитор до перезапуска.
- Единственная функция с @ffi — mayPrepare() без аргументов. Ответ содержит только логический признак. Поддерживаются непосредственный boolean и типизированный ответ [core_ipc](https://github.com/SteamClientHomebrew/Millennium/blob/v3.10.0/src/engine/core_ipc.cc). В журнал плагина передаются только изменения общего статуса. URL, запросы и идентификаторы игр не журналируются.
- Обновление разрешения в видимой вкладке выполняется каждые 300 мс. Срок действия разрешения в документе — 850 мс от начала запроса. Клиентский снимок устаревает через 1,5 с. Это не синхронный барьер. При остановке таймеров браузером очистка может задержаться. При паузе отключаются наблюдение за DOM и обработчик ошибок, восстанавливаются только не изменённые сайтом ссылки. Остаются проверка разрешения и события жизненного цикла страницы. Уже загруженные изображения не переоткрываются. Скрытие и восстановление документа требуют нового разрешения.
- Только хост shared.fastly.steamstatic.com заменяется на shared.akamai.steamstatic.com по HTTPS для статических изображений в store_item_assets/steam. Для обложки Portal 2 оба хоста при проверке HEAD вернули HTTP 200, image/jpeg и 44683 байта. Проверка одной обложки не гарантирует доступность всего каталога. При ошибке исходный адрес восстанавливается один раз, элемент исключается из дальнейшей обработки.
- В браузерных тестах Playwright подставляет локальные документы и изображения. Запросы тестовых страниц не достигают Steam. Тестовый код и Playwright в .star не включены. Клиентский модуль выполняется в изолированной среде Node с управляемыми событиями и часами. Это не проверка в настоящем клиенте.
