# Exile Desk

Личный Windows-мультитул для Path of Exile 2. Дашборд и HUD работают на Tauri 2, React и TypeScript. Rust отвечает за окна, горячие клавиши и чтение клиентского журнала. Рыночные данные собирает отдельный локальный или приватный сервер на Node.js.

## Запуск из исходников

Нужны Node.js 24, Rust stable, Microsoft C++ Build Tools с Windows SDK и WebView2.

```powershell
npm ci
npm run desktop -- build --no-bundle
.\Start-ExileDesk.cmd
```

Для разработки используй `npm run desktop -- dev`. Чтобы запустить рыночный сервис отдельно, выполни `npm run market`. По умолчанию он слушает `127.0.0.1:4178`. Для Docker Compose перед запуском укажи `MARKET_TOKEN` и `MARKET_AGENT` в окружении.

В настройках кампании укажи `Client.txt` из папки `logs` установленной игры. Для встроенного маршрута выбери **Кампания → Изменить маршрут → Загрузить кампанию до Атласа**. Патч маршрута указан в названии.

## Версии и проверки

История выпусков ведётся в [CHANGELOG.md](CHANGELOG.md). `npm test` запускает тесты сервера и общей логики. `npm run build` проверяет типы и собирает интерфейс.
