# استقرار با Docker

با Docker، روی سرور **فقط Docker Desktop نصب می‌کنی، دو تا دستور می‌زنی، تمومه**. نه Node نه PM2 نه چیز دیگه.

---

## مرحله ۱: نصب Docker Desktop روی سرور ویندوز

1. از [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop) installer ویندوز رو دانلود و نصب کن.
2. موقع نصب، گزینه **"Use WSL 2 instead of Hyper-V"** رو تیک بزن (پیش‌فرض هم همینه).
3. بعد از نصب، یه بار restart کن.
4. Docker Desktop رو باز کن، صبر کن تا چراغ پایینش سبز بشه (engine running).

**پیش‌نیاز**: Windows 10/11 یا Windows Server 2019+ با WSL2. اکثر سرورها پشتیبانی می‌کنن.

> اگه Docker Desktop رایگان نیست برای کسب‌وکارت (شرکت بالای ۲۵۰ کارمند یا گردش بالای $10M)، می‌تونی **Rancher Desktop** یا **Podman Desktop** رو رایگان نصب کنی. هر سه یکسان docker-compose رو اجرا می‌کنن.

---

## مرحله ۲: انتقال فایل‌ها به سرور

کل پوشه `salon-booking` رو به سرور منتقل کن. مثلا بذار توی `C:\salon-booking\`.

**مهم**: قبل از انتقال، این پوشه‌ها رو حذف کن (اگه موجود بودن):
- `node_modules` — توی container دوباره نصب میشه
- `data` — روی سرور خالی شروع میشه

---

## مرحله ۳: تنظیم `.env` روی سرور

فایل `.env` رو روی سرور باز کن:
```powershell
notepad C:\salon-booking\.env
```

این مقدارها رو **حتما** عوض کن:

```env
PORT=3000
NODE_ENV=production
JWT_SECRET=<یه رشته جدید ۶۴+ کاراکتری تصادفی>
JWT_REFRESH_SECRET=<یه رشته دیگه ۶۴+ کاراکتری تصادفی>
ACCESS_TOKEN_TTL=2h
REFRESH_TOKEN_TTL=7d
ADMIN_USERNAME=admin
ADMIN_INIT_PASSWORD=<یه پسورد قوی جدید>
```

برای ساخت secret جدید (فقط یه بار باید روی سرور docker بالا بیاد، یا از هرجای دیگه):
```powershell
docker run --rm node:22-slim node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

یا اگه Node نصبه:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## مرحله ۴: ساخت و اجرای container

از داخل پوشه پروژه:

```powershell
cd C:\salon-booking
docker compose up -d --build
```

این دستور:
- یه image از Dockerfile می‌سازه (بار اول ۲-۳ دقیقه طول می‌کشه)
- یه container از اون اجرا می‌کنه
- خودکار دیتابیس رو می‌سازه و کاربر ادمین رو اضافه می‌کنه
- پورت ۳۰۰۰ سرور رو به container متصل می‌کنه
- volume برای داده می‌سازه (`./data` روی سرور = `/app/data` در container)
- `restart: unless-stopped` یعنی با ری‌استارت سرور خودکار بالا میاد

**تمام.** برنامه روی `http://localhost:3000` آماده‌ست.

ورود اولیه:
- نام کاربری: `admin`
- پسورد: همونی که توی `.env` گذاشتی

---

## دستورات روزمره

| دستور | کاربرد |
|---|---|
| `docker compose ps` | وضعیت container |
| `docker compose logs -f` | دیدن لاگ‌های زنده (Ctrl+C برای خروج) |
| `docker compose restart` | ری‌استارت |
| `docker compose stop` | توقف |
| `docker compose start` | شروع مجدد بدون rebuild |
| `docker compose down` | توقف و حذف container (داده باقی می‌مونه) |
| `docker compose up -d --build` | rebuild بعد از تغییر کد |

---

## مرحله ۵: فایروال ویندوز

برای دسترسی از سایر کامپیوترهای شبکه، پورت ۳۰۰۰ رو روی فایروال باز کن (PowerShell ادمین):

```powershell
New-NetFirewallRule -DisplayName "Salon Booking" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow
```

پیدا کردن IP سرور:
```powershell
ipconfig | findstr IPv4
```

حالا از هر کامپیوتر شبکه: `http://<IP-سرور>:3000`

---

## بک‌آپ گرفتن

پوشه `data/` روی سرور (نه داخل container) همه دیتابیست رو نگه می‌داره. کافیه این پوشه رو بک‌آپ بگیری.

اسکریپت `C:\salon-booking\backup.ps1`:
```powershell
$src = "C:\salon-booking\data\salon.db"
$dst = "C:\backups\salon-$(Get-Date -Format 'yyyy-MM-dd').db"
New-Item -ItemType Directory -Path "C:\backups" -Force | Out-Null
Copy-Item $src $dst
Get-ChildItem "C:\backups\salon-*.db" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item
```

Task Scheduler خودکار شبانه:
```powershell
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-File C:\salon-booking\backup.ps1"
$trigger = New-ScheduledTaskTrigger -Daily -At 2am
Register-ScheduledTask -TaskName "Salon Backup" -Action $action -Trigger $trigger -RunLevel Highest
```

---

## آپدیت کد در آینده

وقتی کد رو تغییر دادی:
```powershell
cd C:\salon-booking
docker compose up -d --build
```

دیتابیس و تنظیمات حفظ می‌مونن. فقط container با image جدید بالا میاد.

---

## (اختیاری) HTTPS از بیرون شبکه

اگه می‌خوای از خارج شبکه هم وصل بشن، nginx رو هم به docker-compose اضافه کن. یه نمونه ساده:

`docker-compose.override.yml`:
```yaml
services:
  nginx:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "443:443"
      - "80:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certs:/etc/nginx/certs:ro
    depends_on:
      - salon
```

`nginx.conf`:
```nginx
server {
    listen 443 ssl http2;
    server_name salon.example.com;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;

    location / {
        proxy_pass http://salon:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}

server {
    listen 80;
    server_name salon.example.com;
    return 301 https://$host$request_uri;
}
```

برای گرفتن گواهی Let's Encrypt، می‌تونی از `certbot` در container دیگه یا win-acme استفاده کنی.

---

## مشکلات احتمالی

| مشکل | راه‌حل |
|---|---|
| `docker: command not found` | Docker Desktop رو نصب کن و یه بار restart کن |
| `Cannot connect to the Docker daemon` | Docker Desktop باز کن، صبر کن engine بالا بیاد (چراغ سبز) |
| `port is already allocated` | پورت ۳۰۰۰ مشغوله. در `.env` و `docker-compose.yml` پورت رو عوض کن یا فرآیند مشغول رو ببند |
| `[FATAL] JWT_SECRET ...` | `.env` رو ویرایش کن، secret حداقل ۳۲ کاراکتر باشه |
| Container بالا میاد ولی crash می‌کنه | `docker compose logs` بزن ببین چه خطایی میده |
| WSL2 نصب نیست | با PowerShell ادمین: `wsl --install` |

---

## چک‌لیست نهایی

- [ ] Docker Desktop نصب و در حال اجرا
- [ ] `.env` با JWT secrets جدید پر شده (`docker compose up` بار اول fail میشه اگه پر نباشن — این طراحی‌شده)
- [ ] پسورد ادمین در `.env` متفاوت با dev
- [ ] فایروال پورت ۳۰۰۰ رو باز کرده
- [ ] بک‌آپ روزانه Task Scheduler ساخته شده
- [ ] از یه کامپیوتر دیگه شبکه تست شد
- [ ] بعد از اولین ورود، پسورد ادمین از داشبورد عوض شد
