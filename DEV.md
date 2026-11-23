# Разработка (форк Voxalike+OrdaxEd)

## Структура и сборка
- `src/vxp-main/` — фрагменты основного модуля; порядок склейки задан в `scripts/build-main.js`.
- `src/vxp-lobby*.js`, `src/vxp-lobby.css` — расширение лобби; `src/vxp-lobby-sandbox.html` — локальный макет для правки CSS без подключения к Voxalike.
- `src/models/*.wasm` — GTCRN и RNNoise; `scripts/embed-models.js` вставляет модели в генерируемый `vxp-denoise.js`.
- `extension/` — Chromium-манифест, popup (`popup.html`, `popup.js`, `popup.css`), иконки.
- `src/vxp-storage-host.js` — фоновый хост настроек и изображений; `src/vxp-mod-library-settings.js` — мост между страницей и расширением.

`./build.sh` требует Node.js и `zip`. Результат:
- `extension-build/` — распакованное расширение для `chrome://extensions`.
- `dist/voxalike-plus-ordaxed-chrome-vX.zip` — Chromium 111+ (Chrome / Edge / Яндекс / Opera / Brave).
- `dist/voxalike-plus-ordaxed-firefox-vX.xpi` — Firefox 128+, без подписи.

Сборка выпускает только расширения. `scripts/make-firefox-manifest.js` генерирует отдельный Firefox-манифест из `extension/manifest.json`: вместо Chromium `background.service_worker` использует `background.scripts`, удаляет Chromium `key` и задаёт Gecko ID и минимальную версию. Не объединяйте эти фоновые конфигурации.

При добавлении MAIN-модуля впишите его в `content_scripts[0].js` в `extension/manifest.json` и цикл копирования в `build.sh`; порядок наследуется Firefox-сборкой. Мост хранилища выполняется отдельно в `ISOLATED` world.

## Popup и хранение
- Вкладки «Настройки» / «Описание»: общие с модом язык, тема, цвета размеров, фоны и оформление; информация, ручная проверка обновлений и перезагрузка расширения.
- Настройки — `storage.local` расширения; изображения и превью — IndexedDB `vxp-bg` в origin расширения, через фоновый хост. Изменения распространяются на открытые вкладки Voxalike. Старые данные сайта не мигрируют.
- Очередь записей остаётся в IndexedDB сайта и не входит в резервную копию popup.
- Экспорт/импорт — локальный JSON с настройками и всеми изображениями, без записей и привязок папок. Импорт заменяет настройки и добавляет изображения, не удаляя текущие.
- Обновление с тем же ID сохраняет данные; удаление расширения их теряет. Переход со старого ID — чистая установка. Chromium ID закреплён публичным `key`: `ngieooojhcehbfhpancjbdenjmhffple`; Firefox ID: `voxalike-plus-ordaxed-storage@ordax.community`. Для переноса между установками нужна резервная копия из нового popup; автоматического переноса со старого сайта нет.
- Ссылка Discord в описании popup: https://discord.gg/MxfUPQnJYu.

## Проверка
```bash
node scripts/test-extension-storage.js
node scripts/test-popup.js
```

`./build.sh` также проверяет синтаксис исходников и собранных модулей. Не редактируйте сгенерированные артефакты вручную.

Нужен ручной тест в живых Chromium 111+ и Firefox 128+ на Voxalike: popup ↔ открытые вкладки, сохранение настроек и фонов после перезапуска/обновления с тем же ID, экспорт/импорт, чистая установка с новым ID и игровые DOM/Fiber/сетевые хуки. Автоматические проверки не заменяют браузерную интеграцию.

Для правки сетки выбора мода откройте `src/vxp-lobby-sandbox.html`: макет подключает соседний CSS, не выполняет JavaScript и не обращается к Voxalike.
