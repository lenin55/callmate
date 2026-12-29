# Self-hosting

You need a Linux server with Node.js 22+, pnpm 10 and PostgreSQL, a domain with HTTPS, and a reverse proxy such as nginx or Caddy. Run **one** copy of the API: live calls are held in its memory, and a restart ends them.

## 1. Install

```bash
git clone https://github.com/lenin55/callmate.git && cd callmate
pnpm install --frozen-lockfile
cp callmate-api/.env.example callmate-api/.env
chmod 600 callmate-api/.env
```

## 2. Configure

Edit `callmate-api/.env`:

- `NODE_ENV=production`. **Without it, anyone can sign in to any account with the demo code.**
- `DATABASE_URL` for your database
- `JWT_SECRET` and `ADMIN_JWT_SECRET`, each from `openssl rand -hex 32`
- `CORS_ORIGINS` and `PUBLIC_API_URL` with your HTTPS address
- `OTP_DEMO_CODE` empty, and `OTP_DEMO_PHONES` empty
- `ADMIN_EMAIL` and `ADMIN_SEED_PASSWORD` for your own admin account
- [Google sign-in](configuration.md#google-sign-in) or [SMS codes](configuration.md#sms-codes), so people can sign in

## 3. Create the tables and your admin account

`pnpm db:init` creates the tables, the disclosure templates, voices, languages, starter playbooks and the spam registry, plus **one admin account of your own**. It creates no demo users, contacts or calls, and deletes nothing. Set `ADMIN_EMAIL` and `ADMIN_SEED_PASSWORD` in `.env` first, then:

```bash
pnpm db:init
```

Delete `ADMIN_SEED_PASSWORD` from `.env` afterwards; it is only read by this step. Your users sign up in the app itself with Google or an SMS code.

> [!CAUTION]
> Never run `pnpm db:seed` on a server. It is the local demo: it **deletes all data** and creates accounts whose logins are published in this repository. It refuses to run when `NODE_ENV=production`.

## 4. Run the API

Keep it running with systemd, for example in `/etc/systemd/system/callmate.service`:

```ini
[Unit]
Description=Callmate API
After=network.target

[Service]
User=callmate
WorkingDirectory=/opt/callmate
ExecStart=/usr/bin/env pnpm --filter @callmate/api start
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

## 5. Serve it over HTTPS

Build the admin console with `pnpm --filter @callmate/admin build`. It must share an address with the API. In nginx, inside your HTTPS `server` block:

```nginx
root /opt/callmate/callmate-admin/dist;

# Phone vendors. These carry callers' numbers, so they are not logged.
location ^~ /webhooks/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    access_log off;
}

location ~ ^/(v1|admin/v1|health) {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 1h;
}

location / { try_files $uri /index.html; }
```

Block port 4000 from the internet, so everything goes through HTTPS. Then open `https://your-domain/health`: it should say `"ok": true`.

## Update

Back up the database, and update when no calls are in progress:

```bash
git pull && pnpm install --frozen-lockfile
pnpm --filter @callmate/api exec prisma migrate deploy
pnpm --filter @callmate/admin build
sudo systemctl restart callmate
```

## Before you go live

- [ ] `/health` names the agent and phone line you expect
- [ ] Signing in with `123456` fails, and `admin@callmate.local` does not exist
- [ ] Only people who need the console have an admin account, and `ADMIN_SEED_PASSWORD` is out of `.env`
- [ ] The database is backed up and not reachable from the internet
- [ ] A test call to your own phone starts with the AI disclosure and recording notice
- [ ] Your vendors have spending limits
- [ ] You have a privacy policy, and a lawyer has checked your use against local law. In India that includes the TRAI rules on commercial calls and the Digital Personal Data Protection Act

Callmate does not yet encrypt transcripts field by field, so use disk encryption for the database. If you find a security problem, please [report it privately](../SECURITY.md).
