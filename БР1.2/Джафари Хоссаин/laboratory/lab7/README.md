# ЛР7. Локальное развёртывание Fitness в Kubernetes

[Отчёт и скриншот](REPORT_LAB7_RU.md)

Для демонстрации нужны запущенный Docker Desktop с Kubernetes и PowerShell 7. В качестве исходного кода используйте каталог `laboratory/lab4` из ветки `feat/hw6`, коммит `de5e108`. [Исходный код Fitness](https://github.com/343549/ITMO-ACS-Backend-2026-A/tree/de5e108)

Передайте путь к каталогу с `package.json` и `apps` при запуске из папки ЛР7.

```powershell
./Deploy-Local.ps1 -ProjectPath 'D:\path\to\lab4'
kubectl --context docker-desktop -n fitness-lab7 port-forward svc/api-gateway 18080:8080
```

Пока перенаправление запущено, откройте [локальный /health](http://127.0.0.1:18080/health).
