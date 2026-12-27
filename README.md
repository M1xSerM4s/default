# Store Akamai для Millennium

**[Скачать плагин 0.1.0 для Windows x64 (ZIP)](https://raw.githubusercontent.com/M1xSerM4s/default/main/millennium-store-akamai/dist/millennium-store-akamai-0.1.0.zip)** · [SHA256](https://raw.githubusercontent.com/M1xSerM4s/default/main/millennium-store-akamai/dist/millennium-store-akamai-0.1.0.zip.sha256) · [Инструкция и ограничения](millennium-store-akamai/README.md) · [Выпуск](https://github.com/M1xSerM4s/default/releases/latest)

Плагин готовит ссылки публичного каталога Steam до нажатия и переводит часть изображений на Akamai. При обнаружении запущенной игры или потере сигнала обработка приостанавливается.

Millennium позволяет подключать плагины к настольному Steam. Если в меню Steam нет пункта Millennium, сначала [установите Millennium по официальной инструкции](https://docs.steambrew.app/users/getting-started/installation).

1. Скачайте и распакуйте ZIP. В Steam выберите **Steam → Millennium → Плагины → Открыть локальные файлы**. Оставьте открывшуюся папку на экране и полностью закройте Steam.
2. Скопируйте в эту папку только `com.m1xserm4s.storeakamai.star`. Сам файл `.star` распаковывать не нужно.
3. Запустите Steam, откройте **Steam → Millennium → Плагины**, включите **Store Akamai** и сохраните изменения. Если появится запрос, подтвердите перезагрузку интерфейса.
4. Нажмите стрелку справа от **Store Akamai** и выберите **Настроить**. Здесь видны статус и переключатель ручной паузы.

Инструкция в ZIP составлена на дату сборки. [Актуальная инструкция на GitHub](https://github.com/M1xSerM4s/default/blob/main/millennium-store-akamai/README.md).

**Проверка 0.1.0 в Windows.** В настольном Steam с Millennium 3.10.0 с главной страницы магазина открыли две страницы игр. В обоих адресах появился `_cdn=akamai`. Одно нажатие «Назад» вернуло на главную, а «Вперёд» снова открыло страницу игры.

Запустили одну игру только до главного меню. Статус сменился с «Активен» на «Пауза — игра». После выхода из игры появились «Ожидание — 4 с» и затем «Активен». Совместимость с античитами не проверяли. Скорость загрузки магазина не измеряли. Плагин обрабатывает только часть ссылок и изображений. Трейлеры он не изменяет.

Плагин не подписан. Официального разрешения Valve нет. [Раздел 4 соглашения Steam](https://store.steampowered.com/subscriber_agreement/?l=russian) ограничивает автоматизацию. Риски для аккаунта исключить нельзя.
