# استقرار روی Windows Server (Native)

این روش روی **هر ویندوز سرور** (2016/2019/2022/2025) و حتی Windows 10/11 Pro کار می‌کنه — بدون Docker، بدون VM، بدون upgrade.

سرور می‌شه یه **Windows Service** که با ری‌استارت سرور خودکار بالا میاد، اگه crash کرد خودکار restart می‌شه، و لاگ‌هاش rotate می‌شن.

---

## پیش‌نیاز روی سرور

تنها چیزی که لازمه: **Node.js 22 LTS**.

دانلود از [nodejs.org](https://nodejs.org/) — نسخه LTS Windows Installer (x64). نصبش `Next/Next/Next` ساده‌ست.

تایید نصب در PowerShell:
```powershell
node --version    # باید v22.x.x بده
npm --version
```

> **مهم**: روی Windows Server 2019 و قبل‌تر، اگه `npm install` خطای build داد (به خاطر `better-sqlite3`)، **Visual Studio Build Tools** هم لازمه:
> ```powershell
> npm install --global windows-build-tools
> ```
> ولی در ۹۵٪ موارد، `better-sqlite3` خود prebuilt binary ویندوز رو دانلود می‌کنه و این لازم نمی‌شه.

---

## مرحله ۱: انتقال فایل‌ها

کل پوشه `salon-booking` رو به سرور منتقل کن. مثلا `C:\salon-booking\`.

**قبل از انتقال این دو رو حذف کن** (روی سرور دوباره می‌سازیم):
- پوشه `node_modules`
- پوشه `data` (اگه می‌خوای روی سرور خالی شروع کنه)

---

## مرحله ۲: نصب dependencyها

```powershell
cd C:\salon-booking
npm install --omit=dev --no-audit --no-fund
```

این فقط dependencyهای production رو نصب می‌کنه (تقریبا ۲۰-۳۰ ثانیه).

---

## مرحله ۳: تنظیم `.env`

```powershell
notepad C:\salon-booking\.env
```

این مقدارها رو **حتما** عوض کن:

```env
PORT=3000
NODE_ENV=production
JWT_SECRET=<یه رشته جدید ۶۴ کاراکتری تصادفی>
JWT_REFRESH_SECRET=<یه رشته جدید ۶۴ کاراکتری متفاوت>
ACCESS_TOKEN_TTL=2h
REFRESH_TOKEN_TTL=7d
ADMIN_USERNAME=admin
ADMIN_INIT_PASSWORD=<پسورد قوی>
```

ساخت secret تصادفی:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

دو بار اجرا کن، یه بار برای `JWT_SECRET` و یه بار برای `JWT_REFRESH_SECRET`.

> ⚠️ در `NODE_ENV=production`، اگه secretها کوتاه‌تر از ۳۲ کاراکتر یا خالی باشن، سرور بالا نمیاد. این طراحی‌شده برای امنیت.

---

## مرحله ۴: نصب به عنوان Windows Service

**PowerShell رو با حالت ادمین** باز کن (روی icon راست‌کلیک → Run as administrator):

```powershell
cd C:\salon-booking
.\scripts\install-service.ps1
```

این اسکریپت **خودکار** این کارها رو می‌کنه:

1. ✅ چک می‌کنه Node نصب باشه، `.env` پر باشه، `node_modules` موجود باشه
2. ✅ NSSM (مدیر سرویس) رو از nssm.cc دانلود می‌کنه (یه فایل ۱ مگابایتی)
3. ✅ دیتابیس رو می‌سازه و کاربر ادمین رو اضافه می‌کنه
4. ✅ سرویس `SalonBooking` رو ثبت می‌کنه (auto-start)
5. ✅ لاگ‌ها رو می‌فرسته به `logs\out.log` و `logs\err.log` با rotation
6. ✅ اگه crash کرد، ۳ ثانیه بعد restart می‌کنه
7. ✅ فایروال پورت ۳۰۰۰ رو باز می‌کنه
8. ✅ health check می‌زنه و IP شبکه رو نمایش می‌ده

> اگه policy اجرای اسکریپت بسته‌ست:
> ```powershell
> Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
> ```

---

## ✅ تمام!

برنامه روی `http://localhost:3000` و از شبکه روی `http://<IP-سرور>:3000` بالاست.

ورود اولیه:
- نام کاربری: `admin`
- پسورد: همونی که توی `.env` گذاشتی

**بعد از اولین ورود، پسورد ادمین رو از داشبورد عوض کن.**

---

## مدیریت روزمره

```powershell
# وضعیت
Get-Service SalonBooking

# توقف / شروع / ری‌استارت
Stop-Service SalonBooking
Start-Service SalonBooking
Restart-Service SalonBooking

# لاگ زنده (مثل tail -f)
Get-Content C:\salon-booking\logs\out.log -Wait -Tail 50

# لاگ خطا
Get-Content C:\salon-booking\logs\err.log -Tail 100
```

از طریق UI: `services.msc` → سرویس `SalonBooking`.

---

## بک‌آپ خودکار شبانه

اسکریپت `C:\salon-booking\scripts\backup.ps1`:
```powershell
$src = "C:\salon-booking\data\salon.db"
$dst = "C:\backups\salon-$(Get-Date -Format 'yyyy-MM-dd_HH-mm').db"
New-Item -ItemType Directory -Path "C:\backups" -Force | Out-Null
Copy-Item $src $dst
# حذف بک‌آپ‌های قدیمی‌تر از ۳۰ روز
Get-ChildItem "C:\backups\salon-*.db" |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } |
    Remove-Item
```

ثبت در Task Scheduler (PowerShell ادمین):
```powershell
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
    -Argument "-ExecutionPolicy Bypass -File C:\salon-booking\scripts\backup.ps1"
$trigger = New-ScheduledTaskTrigger -Daily -At 2am
Register-ScheduledTask -TaskName "Salon Backup" -Action $action `
    -Trigger $trigger -RunLevel Highest -User "SYSTEM"
```

---

## آپدیت کد در آینده

وقتی کد رو تغییر دادی:

```powershell
cd C:\salon-booking
Stop-Service SalonBooking
# فایل‌های جدید رو کپی کن (بدون data/ و .env و node_modules)
npm install --omit=dev --no-audit --no-fund   # فقط اگه package.json عوض شده
Start-Service SalonBooking
```

دیتابیس و تنظیمات دست‌نخورده می‌مونن.

---

## حذف کامل (در صورت نیاز)

```powershell
cd C:\salon-booking
.\scripts\uninstall-service.ps1
```

سرویس و قانون فایروال حذف میشن، ولی **دیتابیس و کد دست‌نخورده** می‌مونن.

---

## (اختیاری) HTTPS و دسترسی از اینترنت

برای دسترسی امن از بیرون شبکه، یه reverse proxy جلوش بذار:

### گزینه A: IIS با URL Rewrite + ARR
کلاسیک ویندوزی. IIS رو نصب کن، URL Rewrite + Application Request Routing اضافه کن، و یه site بساز که به `http://localhost:3000` proxy کنه. SSL با win-acme.

### گزینه B: Caddy (ساده‌تر، خودکار SSL)
فایل `Caddyfile`:
```
salon.example.com {
    reverse_proxy localhost:3000
}
```
Caddy خودش گواهی Let's Encrypt می‌گیره و renew می‌کنه.

---

## مشکلات احتمالی

| مشکل | راه‌حل |
|---|---|
| `node : not recognized` | Node نصب نشده یا PATH ست نشده. PowerShell رو ببند و باز کن، یا restart |
| `npm install` خطای gyp/build | روی Win Server 2019: `npm install --global windows-build-tools` |
| `[FATAL] JWT_SECRET ...` | `.env` رو ویرایش کن، secret حداقل ۳۲ کاراکتر باشه |
| سرویس بالا نمیاد | `Get-Content logs\err.log -Tail 100` ببین چه خطایی میده |
| `Port 3000 is in use` | یه فرآیند دیگه پورت رو گرفته. در `.env` پورت رو عوض کن یا با `netstat -ano \| findstr :3000` پیدا کن |
| از شبکه دسترسی نیست | فایروال — `Get-NetFirewallRule -DisplayName "Salon Booking*"` |
| Service Auto restart loop | اگه دائم restart می‌کنه، `AppThrottle` بالاتر بذار یا err.log رو ببین |

---

## چک‌لیست نهایی

- [ ] Node.js 22 LTS نصبه (`node --version`)
- [ ] فایل‌ها در `C:\salon-booking\` کپی شدن
- [ ] `npm install --omit=dev` بدون خطا تموم شد
- [ ] `.env` با secret های جدید پر شد، `ADMIN_INIT_PASSWORD` عوض شد
- [ ] `.\scripts\install-service.ps1` با PowerShell ادمین اجرا شد
- [ ] `Get-Service SalonBooking` وضعیت `Running` نشون می‌ده
- [ ] از یه کامپیوتر دیگه شبکه با `http://<IP>:3000` تست شد
- [ ] بعد از اولین ورود، پسورد ادمین از داشبورد عوض شد
- [ ] بک‌آپ خودکار با Task Scheduler ثبت شد
