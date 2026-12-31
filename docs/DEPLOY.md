# Putting Komoda on a server

You need a 64-bit Linux machine (Intel/AMD or ARM) with Docker Engine 25 or newer and Docker Compose 2.24 or newer, 2 GB of memory free, and about 2.5 GB of disk for the image, plus room for your pictures.

```sh
mkdir dresser && cd dresser
curl -fsSLO https://raw.githubusercontent.com/Wiz1991/dresser/main/compose.yaml
docker compose up -d
```

This fetches the published image, `ghcr.io/wiz1991/dresser:latest`, and builds nothing. [Building it yourself](#building-it-yourself) is the other way.

Open `http://<the server>:8080` and choose a name and a password. Do it right away: whoever opens a new server first owns it. That is enough for a first look. Then set up [HTTPS](#why-https). [Signing in](#signing-in) has the other ways, and how to use the app is in [GUIDE.md](GUIDE.md).

Settings go in a file called `.env` beside `compose.yaml`. All of them are optional. [.env.example](../.env.example) lists all settings with a comment each. Wash times and reminders use the time zone of each person's device. `TZ` is the zone of the server, for the nightly copies. After a change in `.env` run `docker compose up -d` again.

Komoda is young. Try each service after you set it up, keep a [backup](#backups), and [open an issue](https://github.com/Wiz1991/dresser/issues) when something does not work.

## Signing in

`SIGN_IN` in `.env` says how people get in:

| `SIGN_IN` | How it works | Good for |
|---|---|---|
| `password` | A name and a password. The first person makes theirs in the browser and adds the others. This is what a new server does. | Most people |
| `google` | One button, and only for the addresses in `OWNER_EMAIL` and `ALLOWED_EMAILS`. This is what a server with one of those does. [How to set it up](#google-sign-in-and-gmail) | Those who want no passwords |
| `none` | No sign-in. You tap your name, or go straight in when you are the only one. | A server that only your home can reach |

**With passwords** you add people in You, Account, **People**, give them a new password there and remove them. Everybody changes their own in You, Account. Forgotten yours? This prints a new one; with a name behind it, it is for somebody else:

```sh
docker compose exec dresser node server/new-password.ts
```

### Email and password

On a server with `SIGN_IN=google` people can also use an email address and a password. Both ways are on one screen, and Google itself becomes optional: leave its two settings out and only the email way is there.

```sh
SIGN_IN=google
OWNER_EMAIL=you@example.com
EMAIL_SIGN_IN=on
MAIL_FROM=hello@example.com
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_EMAIL_TOKEN=
```

- **A new account and a forgotten password** go the same way: type the address, get a code of six digits by email, type it with a new password. A code works for ten minutes. A new password signs out the other devices.
- **The same people get in** as with Google: `OWNER_EMAIL`, `ALLOWED_EMAILS` and, with [open sign-up](#open-sign-up), everybody. For any other address the screen says the same and no email is sent.
- **One address is one wardrobe**, whichever way somebody signs in.
- **The emails go through [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/)**, which needs the Workers Paid plan and your domain at Cloudflare. Add the domain there under Email Sending, then make an API token that may only send email. `MAIL_FROM` is an address on that domain.
- **`MAIL_DAILY_LIMIT`** is the most emails in a day for everybody together, 90 if left out. That stays within the 3,000 a month that come with the plan. One address gets five codes an hour at most.
- **Bots** are kept away by [Turnstile](https://developers.cloudflare.com/turnstile/), which is free. Make a widget for the address of your server and set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Open sign-up with email does not start without them.

**Without a sign-in** everybody who can open Komoda can open every wardrobe, photos included. So it only answers devices on the home network or in your Tailscale network, and only under an IP address, a local name such as `nas.local` or the name in `DRESSER_URL`. It looks at the visitor's address, also the one a proxy or a tunnel passes on. That is a safety net and not a lock: a tunnel that does not say who is asking gets past it, so never put such a server on the internet. If it takes a device at home for a stranger, which can happen with IPv6, open it by its IPv4 address.

**Changing it later** keeps every wardrobe.

- To `password` on a server that had another way: run the command above for your first password. It also shows the name you sign in with, which is your address if you came with Google. The others get theirs from you in the app.
- To `google`: your wardrobe goes to `OWNER_EMAIL`. People who were added by name cannot come along, because Google knows no names. They make a [backup](#backups) first and restore it after they sign in with Google.
- Away from `none`: everybody is signed out, tablets and iPhone share menus too.

## Why HTTPS

Browsers only allow these on an `https://` address (or on `localhost`):

| Without HTTPS you lose | Where you notice |
|---|---|
| Alerts on the phone | "Start the wash by 18:00" never arrives. On an iPhone, Komoda must also be on the home screen: Share, Add to Home Screen. |
| Keeping the screen on | The tablet on the wall goes dark. You can still set the tablet itself to never sleep. |
| Opening without a connection | Komoda does not open when the server cannot be reached. |
| Google sign-in | Google accepts plain `http` only for `localhost`. |
| Installing | Chrome and Edge do not offer it, and You, Account, Install app says "The server needs HTTPS". |
| Speaking to the assistant | There is no microphone. You type instead. |
| Use location | You type your town instead. |

Plain HTTP also sends your sign-in unprotected over the network. Taking pictures works either way, through the phone's own camera.

**On a server the internet can reach, set `DRESSER_BIND=127.0.0.1` before the first start**, or use the Caddy way below. Otherwise port 8080 answers the whole internet over plain HTTP, and a firewall such as ufw does not stop it: Docker opens its ports past it.

Pick one of the ways below. **If only you use it, take Tailscale**: no domain, no open ports, nothing visible from the internet.

## Tailscale (private, easiest)

Install [Tailscale](https://tailscale.com/download) on the server, the phone, the tablet and the laptop, signed in to the same account. In the Tailscale admin page, under DNS, switch on MagicDNS and HTTPS Certificates. In `.env`:

```sh
DRESSER_BIND=127.0.0.1
TRUST_PROXY=1
DRESSER_URL=https://<server>.<your-tailnet>.ts.net
```

```sh
docker compose up -d
sudo tailscale serve --bg 8080
tailscale serve status          # shows the address to open
```

Use `serve`, not `funnel`: funnel would put it on the public internet.

## Your own domain, with Caddy included

For a server the internet can reach on ports 80 and 443. Point the domain's DNS record at the server and fetch two more files into the same folder:

```sh
curl -fsSLO https://raw.githubusercontent.com/Wiz1991/dresser/main/compose.https.yaml
curl -fsSLO https://raw.githubusercontent.com/Wiz1991/dresser/main/Caddyfile
```

Then in `.env`:

```sh
DRESSER_DOMAIN=wardrobe.example.com
COMPOSE_FILE=compose.yaml:compose.https.yaml
```

```sh
docker compose up -d
```

Caddy gets the certificate and renews it. Komoda itself no longer has a port of its own; everything goes through Caddy. If the page does not open, `docker compose logs caddy` says why; it is nearly always DNS or a closed port 80.

## Behind a proxy you already have

Set these in `.env`, then add one of the snippets:

```sh
DRESSER_BIND=127.0.0.1
TRUST_PROXY=1
DRESSER_URL=https://wardrobe.example.com
```

Three things matter, whichever proxy it is:

- **`TRUST_PROXY=1`** makes Komoda believe the visitor's address and `https` from the proxy's headers. Without it the sign-in cookie is not marked secure, Google is given an `http` address and refuses it, and everyone shares one limit on wrong pairing codes. Set it only when a proxy is really in front: `1` trusts proxies on private addresses, or give exact addresses separated by commas.
- **No buffering on `/api/events` and `/api/chat`.** The first keeps your devices in step, the second brings the answer of the assistant while it is being written.
- **Room for uploads.** A picture can be 30 MB. Restoring a backup sends the whole file at once, which can be several GB.

### nginx

```nginx
server {
  listen 443 ssl;
  http2 on;
  server_name wardrobe.example.com;
  # ssl_certificate and ssl_certificate_key as usual

  client_max_body_size 8g;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Connection "";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 1h;
  }
}
```

### Traefik

Save as `compose.traefik.yaml`, change the domain, network and resolver to yours, and set `COMPOSE_FILE=compose.yaml:compose.traefik.yaml`. Traefik does not buffer and has no size limit of its own; if you see uploads stop after a minute, raise `respondingTimeouts.readTimeout` on the entry point.

```yaml
services:
  dresser:
    ports: !reset []
    networks: [proxy]
    labels:
      - traefik.enable=true
      - traefik.docker.network=proxy
      - traefik.http.routers.dresser.rule=Host(`wardrobe.example.com`)
      - traefik.http.routers.dresser.entrypoints=websecure
      - traefik.http.routers.dresser.tls.certresolver=letsencrypt
      - traefik.http.services.dresser.loadbalancer.server.port=8080
networks:
  proxy:
    external: true
```

### Cloudflare Tunnel

```yaml
# /etc/cloudflared/config.yml
tunnel: <tunnel id>
credentials-file: /etc/cloudflared/<tunnel id>.json
ingress:
  - hostname: wardrobe.example.com
    service: http://127.0.0.1:8080
  - service: http_status:404
```

Cloudflare refuses uploads over 100 MB on its free and Pro plans, so restore large backups over the local network. If you put Cloudflare Access in front, the tablet has to pass it too.

## Google sign-in and Gmail

You do this once, for the whole server. It takes about ten minutes in the [Google Cloud console](https://console.cloud.google.com/), costs nothing and gives you two values for `.env`.

1. Make a project. Any name will do.
2. Under **APIs & Services**, **Library**, find **Gmail API** and press **Enable**, then the same for **Google Calendar API**.
3. Under **Google Auth Platform**, fill in the name of the app and your address, and choose the audience:
   - Only you, with the account that made the project: **Personal**, if Google offers it.
   - Several people: **External**, then press **Publish app**, so that it says "In production". Do not leave it on "Testing": Google then ends the Gmail connection every seven days.
4. Under **Clients**, make one of the type **Web application**. As **Authorized redirect URI** enter your address with this behind it:

   ```
   https://wardrobe.example.com/api/auth/callback/google
   ```

   Add `http://localhost:8080/api/auth/callback/google` as well if you also open Komoda on the server itself.
5. Put the two values and your address in `.env`, then run `docker compose up -d`:

   ```sh
   OWNER_EMAIL=you@example.com
   ALLOWED_EMAILS=partner@example.com, friend@example.com
   GOOGLE_CLIENT_ID=….apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=…
   DRESSER_URL=https://wardrobe.example.com
   ```

If `SIGN_IN` is in your `.env`, set it to `google` or take the line out. Now the first page has one button, **Continue with Google**. Komoda asks Google who you are and nothing else.

**Gmail and Google Calendar** are separate permissions that everybody gives for themselves: You, Connections, **Connect**. Komoda may then read them, never send, change or delete anything. In Gmail it searches for the shops on its list and opens only those messages. In the calendar it reads the main one, so that plans get an outfit. Reading Gmail is something Google normally reviews an app for. Yours is for your own household and not reviewed, so Google shows a warning first: press **Advanced**, then **Go to …**. An app like that can have up to 100 users. To take a permission back, press **Disconnect** in the same place, or do it in your Google account.

Google accepts a domain name, not an IP address. If it does not accept yours, for example a private one, use a domain of your own.

**When Google does not work**, `docker compose exec dresser node server/sign-in.ts partner@example.com` prints a link that signs in any address on the list, once, within ten minutes.

**Gmail and the calendar, but no Google sign-in.** Do steps 1 to 4, put the client ID, the secret and `DRESSER_URL` in `.env` and set `SIGN_IN=password`. Google then only connects the two and lets nobody in.

A sign-in lasts as long as the device is used at least once a year, whichever way you choose.

## AI services

AI is optional. [What AI adds](GUIDE.md#what-ai-adds) says what each service does and costs. The keys go in `.env` and count for everybody on this server.

<a id="what-ai-may-cost"></a>**What it may cost** is decided at the service, not in Komoda, which does not count money. Set a limit before you let others in: at OpenRouter a credit limit on [the key](https://openrouter.ai/settings/keys), in the Claude Console a [spend limit](https://platform.claude.com/spending/spend-limits). When a limit is reached or the credit is used up, Komoda says so and goes on without AI. How much one person may use of it is [set in Komoda](#limits-for-each-person).

**One key for everything, with OpenRouter.** Make a key in your OpenRouter account, see that there is credit on it, and put this in `.env`:

```sh
OPENROUTER_API_KEY=...
AI_PROVIDER=openrouter
```

```sh
docker compose up -d
docker compose logs dresser        # the line "AI services" names the model for each part
```

Try one photo, one product picture and one spoken sentence first, and compare what OpenRouter shows as spent.

- **Reading** uses `anthropic/claude-sonnet-5.6`. Care labels, order emails, receipts sent as text, size charts, calendar titles and names go to the smaller `anthropic/claude-haiku-5.5`, and searching for a product, describing a garment and looking for finds to `google/gemini-3.5-flash-lite`. `AI_MODEL` names one model for all of it. Adding one garment by a photo and its label costs about 2 cents.
- **Pictures.** Leave `IMAGE_MODEL` empty: each job then has a model of its own: Seedream 5.0 Flash (about 2 cents a picture, and 1 more to compare it with the photo) for product pictures, GPT Image 2.5 for trying on your clothes (about 9 cents) and studio photos (about 7 cents), Gemini Nano Banana 3 after a try-on with a wrong colour, and Muse Image 2 (about 1 cent) for a shop find. Setting it uses one model for all of them, for example `google/gemini-nano-banana-3` or `bytedance-seed/seedream-5-5`. It has to take pictures along, up to ten for an outfit, and draw in 1K and 2K. Pictures come from OpenRouter only; a key of another service makes none.
- **Speech** uses `nvidia/nemotron-3.5-transcribe`, about a tenth of a cent a minute. `VOICE_MODEL` names another one. The recording leaves the server, and so do up to 80 names to listen for, where the model takes them: brands, garments and the places of your trips. Komoda keeps nothing of the recording.

OpenRouter passes everything on to whoever runs the model. What they keep is in their terms, not in Komoda's hands.

**Claude for reading, OpenRouter for the rest.** With a key from the [Claude Console](https://platform.claude.com/settings/keys), everything that reads, thinks and talks runs on Claude directly, and is paid from the credit there. Claude makes no pictures and does not turn speech into words, so those stay with OpenRouter:

```sh
ANTHROPIC_API_KEY=...
OPENROUTER_API_KEY=...
AI_PROVIDER=anthropic,openrouter
```

- **Who does what.** Claude Sonnet 5.6 runs the assistant, reads photos of clothes, receipts and manuals, and gives advice. Claude Haiku 5.5, at a twentieth of the price, reads care labels, order emails, receipts sent as text, size charts and calendar titles, and describes garments. When its answer can’t be used, Sonnet is asked. Searching shops for a product or for finds stays on OpenRouter with `google/gemini-3.5-flash-lite`.
- **When one account is empty**, reaches the limit you set there or refuses the key, the other one answers, and the empty one is left alone for half an hour. That is why the question before photos of a person are sent names both. An outage does not do this.
- **The credit of a Claude plan.** Max, Ultra and Team plans include [monthly API credits](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers). Claim them on claude.ai under Settings, Billing, and make the key in the Console organization you linked. What is left at the end of the billing cycle is lost. When the credit is used up and that organization has bought credit as well, Claude goes on with the bought one.

`AI_PROVIDER` takes any services in this way, the first one before the others. `AI_MODEL` is then a model of the first.

**Other services** read and turn speech into words with a key of their own. For example OpenAI directly, with an OpenRouter key beside it if you want product pictures and try-on:

```sh
OPENAI_API_KEY=...
AI_PROVIDER=openai
VOICE_PROVIDER=openai
```

`.env.example` lists all keys and names, and the variables for a server of your own that speaks like OpenAI. Without a name Komoda uses a key that is there. A service you name is the only one used for that part.

## Shops that keep servers out

Zara, H&M, Zalando, COS and some others do not let a server open their pages. With a key of [Channel3](https://channel3.ai/), a product search service, Komoda asks there instead. That gives the name, price, sizes and stock, for links you add, prices you follow and finds. Put this in `.env`:

```sh
CHANNEL3_API_KEY=...
```

- **What it costs.** The first 1,000 lookups a month are free, then $0.007 each (December 2026). Komoda stops at 1,000 a month for everybody together, and `CHANNEL3_MONTHLY_LOOKUPS` changes that. A price that is followed takes one lookup a day, so do up to 15 finds that wait in Wanted, but only for shops that stay closed.
- **What it gets.** The address of the product, nothing about you or your clothes. Its links that earn a commission are not used.
- **How well it works.** It knows most products of Zara, H&M and Zalando, fewer of COS, and few of Mango.
- Fabric is marked to be checked, because it is often missing or shortened. Read it from the care label.

**Pictures of Zara.** Channel3 often has none. `ZARA_PICTURES=1` takes them from the lists of products that Zara publishes for search engines, about 8 MB that are kept in the data folder and fetched again after a week. It is off unless you switch it on. Zara's terms are written for customers, so use it for your own wardrobe, not for a service you offer to others.

## The weather

Komoda asks [Open-Meteo](https://open-meteo.com), which needs no key. It is free for private use and for sites without subscriptions or advertising. If yours has either, use these sources instead, which are free for that too:

```sh
WEATHER=met-norway
WEATHER_CONTACT=you@example.com
```

| | From | Difference |
|---|---|---|
| Forecast | [MET Norway](https://api.met.no) | 9 days instead of 14, and 16 for trips. After that a trip shows the usual weather. The chance of rain is only there in Northern Europe |
| Usual weather for a trip | [Meteostat](https://meteostat.net), the nearest weather station | About 1° apart on average |
| Finding a town | [GeoNames](https://www.geonames.org), kept on your server | Towns from 500 people, known islands and mountains |

- MET Norway asks every app to say how to reach whoever runs it, so `WEATHER_CONTACT` goes along with each request. It has to be your own: an invented one is refused.
- The first start downloads the list of towns and stations (about 15 MB) into `towns.db` in the data volume, where it takes 50 MB. It is renewed at a start after 90 days. Until it is there no town is found.
- All of them ask to be named. Komoda does that under the forecast and in You, Account.

## Usage, errors and what the AI costs

Off unless you set a key, and then nothing leaves your server. To see how Komoda is used, make a project at [PostHog](https://posthog.com) and put its token here:

```sh
POSTHOG_KEY=phc_...
```

It goes to PostHog in the EU. `POSTHOG_HOST` changes that.

| Sent | What is in it |
|---|---|
| Screens and actions | The name of the screen or action, such as "outfit worn", the id of the account, whether it is a tablet, the browser and the version of Komoda |
| Details of an action | How many pieces, which facts of a photo had to be corrected (only "colour", never which colour), how long a wait was, which limit was met, the plan, how somebody signed up, and why no outfit could be offered |
| Errors | Where in the code, and the message without emails and values |
| Each call to an AI | What for, the model, tokens, time, cost, and whether it failed. Shown under AI observability |

- Never sent: names, emails, clothes, photos, notes, and what somebody asks the assistant or gets as an answer.
- The browser sends through your server, so PostHog does not get anybody's IP address. No cookies, nothing stored in the browser, no recording of the screen.
- **Share usage** in You, Account switches it off for a person. Errors of the server and the cost of the AI are still counted then, without the account.
- If others use your server, say so in your privacy policy first.

The line `ai` in the log of the server has the same numbers for each AI call, also without PostHog.

## The share menu of iPhones

Android has Komoda in its share menu once it is installed. An iPhone needs a Shortcut, and Apple only lets iPhones open one that was signed on a Mac. So each server has its own. On a Mac that is signed in to iCloud, follow the lines at the top of `scripts/shortcut.ts`. They give you `Komoda.shortcut`. Put it into the data folder:

```sh
docker compose cp Komoda.shortcut dresser:/data/Komoda.shortcut
```

After that, You, Connections shows **iPhone share menu**. Without the file it is not there. Anybody who can reach the server can fetch the file. It holds no key, but its signature may lead Apple to whoever signed it, so keep it out of public places.

## Pictures in a bucket (Cloudflare R2)

Pictures and other files belong in a storage bucket of your own. Komoda works with Cloudflare R2 and with any other service that speaks S3. Without a bucket they stay in the data volume, which is fine for a look around.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/r2/overview), open **R2 object storage** and press **Create bucket**. Call it `wardrobe`, for example. To keep the files in the EU, choose **Specify jurisdiction** under Location; that cannot be changed later.
2. Leave public access off, as it is at the start: under the bucket's Settings, no public development URL and no custom domain. Komoda fetches the pictures itself and shows them only to whoever is signed in.
3. Back on the R2 page, press **Manage** next to API Tokens, then **Create Account API token**. Choose **Object Read & Write** and limit it to this one bucket. The next page shows an Access Key ID and a Secret Access Key, the secret only once.
4. In `.env`:

```sh
S3_ENDPOINT=https://<account id>.r2.cloudflarestorage.com      # EU bucket: https://<account id>.eu.r2.cloudflarestorage.com
S3_BUCKET=wardrobe
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

```sh
docker compose up -d
docker compose exec dresser node server/storage-check.ts      # writes, reads and deletes a small file
```

The last line also names the bucket and says whether files still have to move there. Nothing about storage is shown in the app.

| Variable | |
|---|---|
| `S3_ENDPOINT` | the address of the service, without the bucket |
| `S3_BUCKET` | the name of the bucket |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | the token from step 3 |
| `S3_REGION` | leave it out for R2. AWS and Backblaze need the region of the bucket, such as `eu-west-1` |
| `S3_PREFIX` | a folder in the bucket, when something else uses the bucket too |
| `S3_FORCE_PATH_STYLE` | `1` puts the name of the bucket in the path, `0` in front of the host. Only needed when the service insists |
| `DRESSER_PICTURE_CACHE_MB` | memory for the small pictures shown last, 64 if left out |

On AWS the key needs `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on the files and `s3:ListBucket` on the bucket.

**Moving.** Files that are already on the server move to the bucket by themselves after the restart. `docker compose exec dresser node server/storage-check.ts` says how many are left. Each file is compared with what arrived before it is deleted here, everything can be seen meanwhile, and a restart goes on where it stopped. There is no way back by a switch: without the bucket, the pictures in it cannot be seen.

**What it costs.** Each month 10 GB of storage, 1 million writes and 10 million reads are free on R2, and so is all traffic. Photos of a few hundred pieces of clothing usually stay under that. Above it, storage is $0.0185 per GB and month (subscriptions from before 1 January 2027 pay $0.015 until 15 March 2027), $4.50 per million writes and $0.36 per million reads. [Prices](https://developers.cloudflare.com/r2/pricing/) as of December 2026.

**When the bucket cannot be reached**, Komoda keeps running without the pictures it does not have in memory. Adding a photo says so, and work in the background waits for up to a day.

## Where things are kept

On the server, in the volume `dresser_data`, seen inside the container as `/data`:

| | |
|---|---|
| `dresser.db` | clothes, wear history, plans, settings, the conversation with the assistant |
| `secret.key` | unlocks what is saved to read Gmail, Google Calendar and other connections. Not used when `DRESSER_SECRET` is set. It never goes to the bucket |
| `Komoda.shortcut` | the Shortcut for iPhones, if you put it there. [How](#the-share-menu-of-iphones) |
| `tmp/` | working space, empty most of the time. A backup that is being restored lies here until that is done |

In the bucket, or in the same volume as long as there is none:

| | |
|---|---|
| `u/<user>/media/` | every picture, originals included |
| `u/<user>/sized/` | smaller versions, made again when they are missing |
| `u/<user>/files/` | the manuals of the washing machine and the dryer, and receipts that are still being read |
| `towns.db` | with `WEATHER=met-norway`: the list of towns and weather stations. It can be deleted; it is downloaded again |
| `backups/` | a copy of `dresser.db` for each of the last seven nights, without the pictures (none with `NIGHTLY_COPIES=off`). Copies from before a restore stay 30 days, at most two for each person. The last three from before an update that changed the database (`before-update-….db`) stay here, also with a bucket, or as many days as `UPDATE_COPY_DAYS` says. |
| `deleted/` | a mark with the id of each deleted account, so that an old copy does not bring it back |

One database holds everybody, and every row in it says whose it is.

To keep it in a folder of your choice instead, make the folder writable for user 1000 and add a `compose.override.yaml`:

```sh
mkdir -p /srv/dresser && sudo chown 1000:1000 /srv/dresser
```

```yaml
services:
  dresser:
    volumes: !override
      - /srv/dresser:/data
```

Use a local disk. SQLite does not work reliably on NFS or SMB shares.

## Several people

With passwords or without a sign-in, you add and remove people in You, Account, **People**. Whoever is removed is out everywhere, also on tablets. Their wardrobe stays and is there again when you add the same name, until you [delete it](#deleting-what-somebody-has-here).

With Google, only `OWNER_EMAIL` and the addresses in `ALLOWED_EMAILS` can sign in. Everybody else is refused, whatever Google says about them. In the app only you see who has data here and is no longer on the list. To let anybody in, see [Open sign-up](#open-sign-up).

**Add somebody.** Put the address of their Google account in `ALLOWED_EMAILS` in `.env`, separated by commas, and run `docker compose up -d`. They open Komoda and press **Continue with Google**.

**Remove somebody.** Take the address out and run `docker compose up -d`. They are signed out everywhere, also on tablets. Their wardrobe stays in the database and is there again if you add them back.

### Deleting what somebody has here

Whoever was removed is listed for you in You, Account, **Removed people**. **Delete data** deletes their clothes, pictures, chats and everything else for good. Everybody but the owner can do that for themselves with **Delete account** in the same place. With Google, somebody who deletes their account and is still in `ALLOWED_EMAILS` can sign in again and starts empty.

The copies of the database in `backups/` still have what was deleted, without the pictures: the nightly ones for seven days, those from before a restore for 30 days, and the last three from before an update until newer ones replace them or `UPDATE_COPY_DAYS` is over. Your own backups keep it as long as you keep them. When you go back to a copy, Komoda deletes people again who were deleted since, as long as the folder `deleted/` is still there. If you replace the whole volume with an older backup, keep that folder and put it back before the start.

Everybody has a wardrobe, photos, plans, notifications, connections and backups of their own. Nobody can see anything of the others in Komoda, and neither can the owner. One thing is offered to the others: a washing machine or dryer that somebody has added, with its programmes and manual, but not whose it is. Whoever runs the server can read its database and files, so add people who are fine with that.

**[AI services](#ai-services)** are used by everybody. Nobody sees or enters a key in the app. What everybody uses is paid with the same keys, so [set a limit on them](#what-ai-may-cost), and [one for each person](#limits-for-each-person) when you don't know everybody.

**A tablet** on the wall shows Today and the laundry in large type. On the tablet itself: sign in, then You, Tablet, **This device**. From another device: You, Tablet, **Another device**, and scan the code with the tablet. One tablet can show several people: tap its clock, then **Add person**, and type the code from the other person's You, Tablet.

**Another address for you.** Change `OWNER_EMAIL` and run `docker compose up -d`. The wardrobe belongs to the new address, and the old one is signed out.

### Limits for each person

For a server that is open to people you don't know. Nothing is limited until you set it, and the owner never is.

```sh
PERSON_AI=monthly
PERSON_READINGS=60
PERSON_MESSAGES=40
PERSON_SEARCHES=0
PERSON_RECORDINGS=0
PERSON_PICTURES=10
PERSON_STORAGE_MB=500
```

- **What is counted** are uses, not money. A reading is one question to the AI about a photo, label, receipt or link, for a name, a description or advice; adding a garment by a photo and its label takes two to four. What the AI service did not answer is given back.
- **`PERSON_AI`** says how the numbers count. `monthly`, or nothing: they start again on the 1st, and a use without a number has no limit. `trial`: they count once and never again, and a use without a number is off. `none`: no AI at all.
- **`0`** takes a part away. Its buttons are gone for everybody but the owner, as on a server without a key. The same happens when a trial is used up. Clothes, outfits, plans and laundry work without AI, but trips are made and plans changed in the assistant only.
- **`PERSON_STORAGE_MB`** counts the pictures of one person. At the limit no new photo is taken, and everything already there stays.
- Everybody sees what they have used in You, Data.
- With `AI_PROVIDER=anthropic` nothing goes on to another paid account when the credit at Claude is used up.
- The count is kept with the account. Somebody who gets a new account starts with a new trial.

#### Free and paid plans

With [open sign-up](#open-sign-up) you can give people who signed up themselves limits by plan. You and the people in `ALLOWED_EMAILS` have no plan, and the numbers above go on counting for those in the list. Set both or neither:

```sh
FREE_LIMITS=pictures:3+27,storage:500
PAID_LIMITS=readings:60+150,messages:40,recordings:40,searches:5,pictures:20+30,tryons:3,storage:2000
```

- **`pictures:3+27`** means 3 every month and 27 more once, at the start. What is left of those 27 stays for later months. Whoever pays gets the start amount of the paid plan once.
- What is not named is off. Without `storage`, which is in MB, pictures have no limit.
- **`pictures`** are product pictures, and a second try for a better one counts too. **`tryons`** are try-ons and studio photos.
- Everybody starts on the free plan. You change it in You, Account, **Signed up**, with **Make paid** and **Make free**. Komoda takes no payments.
- **Keys of their own**: `FREE_OPENROUTER_API_KEY` pays for everybody on the free plan, also for the check of each product picture, so a limit on that key at OpenRouter limits what free people cost. `PAID_` works the same, and so do the names of the other keys. Once a plan has a key of its own, it uses no shared key. If you set `AI_PROVIDER`, it has to name the service of that key too.

**Switch off connections** with `SWITCHED_OFF`, a list of `gmail`, `google-calendar` and `pinterest`. `shared-machines` in it stops offering the washing machine and dryer of one person to the others, which only makes sense in one home. With open sign-up that is always off. That counts for the owner too. Google sign-in goes on working. What was connected before is kept but no longer read.

Komoda does not start with a setting here that it does not understand.

### Open sign-up

For a server that anybody may join. It is off until you set it, and needs `SIGN_IN=google` with [Google](#google-sign-in-and-gmail), [email and password](#email-and-password) or both, and two pages of your own on the web:

```sh
SIGN_UP=open
TERMS_URL=https://example.com/terms
PRIVACY_URL=https://example.com/privacy
```

- Whoever signs in with an address that is not on your list first says that they are 18 or older and agrees to the terms. Until then they get nothing else, and what is unfinished after a day is deleted. When they agreed is kept with the account.
- They are asked once more before Komoda keeps photos of them or their skin, hair and eye colour. You, Account, **Withdraw** deletes those again. You and the people in `ALLOWED_EMAILS` are asked neither.
- You see them in You, Account, **Signed up**, and can remove them there. They stay out until you delete their data; then they could sign up again.
- `SIGN_UP=closed`, or nothing, stops new people. Those who signed up stay.
- Set [limits](#limits-for-each-person) too, or strangers use your AI keys and your disk without end.
- `UPDATE_COPY_DAYS=30` deletes the copies of the database from before an update after 30 days, so that no copy keeps deleted accounts for longer.

## Backups

The nightly copies of the database hold everybody and no pictures. With a bucket they are there and not on the server, so they also help after a broken disk; without one they are on the same disk. To go back to one, download it from `backups/` in the bucket into the current folder and put it in the place of the database:

```sh
docker compose stop
docker run --rm -v dresser_data:/data -v "$PWD":/in:ro busybox sh -c 'rm -f /data/dresser.db-wal /data/dresser.db-shm && cp /in/dresser-2026-12-21.db /data/dresser.db && chown 1000:1000 /data/dresser.db'
docker compose start
```

Without a bucket the copy is in the volume already: write `/data/backups/dresser-2026-12-21.db` in place of `/in/dresser-2026-12-21.db`.

A bucket is not a backup of the pictures: what is deleted in Komoda is deleted there too. For a real backup use one of these:

**From the app.** You, Data, Backup, Download. One zip with every fact, a spreadsheet and all pictures of the person who is signed in, so everybody makes their own. Sign-ins and connections are left out, so you sign in and connect Gmail and the calendar again after restoring on a new server.

**From the server.** This takes everything of everybody, so store it somewhere safe: whoever has this file has your clothes and photos, and with `secret.key` also the permission to read the Gmail and the calendar of everybody who connected them. Set `DRESSER_SECRET` in `.env` before anybody connects them, and the file alone no longer unlocks that. Keep a copy of that value; without it everybody has to sign in and connect again. Komoda is stopped for a moment so the copy is complete:

```sh
docker compose stop
docker run --rm -v dresser_data:/data:ro -v "$PWD":/out busybox tar czf /out/dresser-backup.tgz -C /data .
docker compose start
```

And back, into an empty volume on a new server. This replaces what is in the volume:

```sh
docker compose create
docker run --rm -v dresser_data:/data -v "$PWD":/in:ro busybox sh -c 'rm -rf /data/* && tar xzf /in/dresser-backup.tgz -C /data'
docker compose up -d
```

## Updating

Take a [backup](#backups) first, then, in the folder with `compose.yaml`:

```sh
docker compose pull
docker compose up -d
```

Your data stays in the volume, and the database is brought up to date at the start. When an update changes the database, Komoda first copies it to `backups/before-update-….db` in the volume. An older version can't open the changed database: to go back, put that copy in its place, [as with a nightly copy](#backups). [CHANGELOG.md](../CHANGELOG.md) says what is new, and whether `compose.yaml` has to be fetched again.

To stay on one version, name it in `.env`, for example `DRESSER_IMAGE=ghcr.io/wiz1991/dresser:0.23.5`.

The images are built by GitHub from this repository. With the GitHub command line you can check that:

```sh
gh attestation verify oci://ghcr.io/wiz1991/dresser:0.23.5 --repo Wiz1991/dresser
```

## Building it yourself

```sh
git clone https://github.com/Wiz1991/dresser.git
cd dresser
cp .env.example .env            # then set DRESSER_IMAGE=dresser:local
docker compose up -d --build
```

The name in `DRESSER_IMAGE` keeps your own image apart from the published one. The first build downloads about 1 GB, needs about 4 GB of disk and takes a few minutes. To update, run `git pull` and the last line again.

A small server can be slow at building. Build elsewhere, for the server's processor, and copy the image over:

```sh
docker build --platform linux/amd64 -t dresser:local .
docker save dresser:local | ssh server docker load
```

Then on the server put `DRESSER_IMAGE=dresser:local` in `.env` and run `docker compose up -d --no-build`.

## Slow servers

Background removal needs the most from the processor. When it takes longer than 90 seconds twice, or runs out of memory, a simpler method takes over. When that fails as well, the photo is added with its background, and you enter the type and the name yourself.

## How it is closed off

The container runs as an ordinary user with no special rights, cannot write anywhere but `/data` and `/tmp`, and is capped at 3 GB of memory (`DRESSER_MEMORY`). With Google sign-in, Google says who somebody is, and the list says whether they may come in; the list is checked again with every request, so taking an address off it works at once. Passwords are stored as scrypt hashes. Ten tries in five minutes are allowed for each network address, and twenty wrong ones in 15 minutes for each account; then that account takes no password for a while, and devices that are signed in stay in. Pairing a tablet allows ten tries in five minutes for each network address, and twenty wrong codes in all, from wherever they come. A paired tablet can see outfits and laundry, without prices, shops, notes or photos of you, and its access can be taken away in Settings.

Emails, web pages, PDFs and calendars are read in a part of their own with a limit on time and memory. One that is broken, or made to do harm, is skipped.

Komoda opens links you give it and shop pages it finds. It refuses addresses on your own network, so a link cannot be used to reach other machines there.

## Which addresses it calls

The server makes these connections, and only in the cases named. This helps if your firewall blocks what goes out.

| Address | When |
|---|---|
| `api.open-meteo.com` `geocoding-api.open-meteo.com` `archive-api.open-meteo.com` | The weather in your town and on trips, finding a town by its name, and the usual weather for a trip that no forecast reaches yet |
| `api.met.no` `data.meteostat.net` `bulk.meteostat.net` `download.geonames.org` | The same, instead of Open-Meteo, with `WEATHER=met-norway` |
| `www.ecb.europa.eu` | Exchange rates, only while a garment, a find or a price alert has a price in another currency than the one chosen, about twice a day at most |
| `oauth2.googleapis.com` `www.googleapis.com` `gmail.googleapis.com` | Google sign-in, if it is set up, and Gmail and Google Calendar for those who connected them |
| `api.cloudflare.com` `challenges.cloudflare.com` | The emails with a code and the check for bots, only with `EMAIL_SIGN_IN=on`. The browser opens the second one too, when somebody asks for a code |
| The push service of a browser, for example of Apple, Google or Mozilla | Alerts, for devices that switched them on |
| `widgets.pinterest.com` `i.pinimg.com` `pin.it` `www.pinterest.com` | Only for those who follow a Pinterest board: new pins once a day, their pictures when a screen shows them, and the last two to open a short link |
| Shops and other web pages | Links you add or check, price alerts, finds, garments from order emails, the manual of a washing machine |
| `api.trychannel3.com` | The address of a product, when its shop keeps servers out and there is a key for it |
| `www.zara.com` `static.zara.net` | The lists of Zara and pictures from them, with `ZARA_PICTURES=1` |
| The address in `S3_ENDPOINT` | Pictures and other files, when a bucket is set |
| `openrouter.ai` `api.openai.com` `api.anthropic.com` `generativelanguage.googleapis.com` `vertexaisearch.cloud.google.com`, or the one in `AI_BASE_URL` | Only the services with a key or address in `.env` |
| `eu.i.posthog.com`, or the one in `POSTHOG_HOST` | Usage, errors and what the AI costs, only with `POSTHOG_KEY` |
| An ntfy server, a mail server or a calendar link | Only when one was set through the [API](ARCHITECTURE.md#api). No screen offers these yet |

The European Central Bank only gets a request for its public list, the same for everybody on the server. Open-Meteo gets the name of the town you search for, and after that a position rounded to about a kilometre. With `WEATHER=met-norway` the name stays on your server, MET Norway gets the rounded position and your `WEATHER_CONTACT`, and Meteostat only the number of a weather station.

The published image comes from `ghcr.io`, and Caddy from Docker Hub. Building the image yourself downloads from Docker Hub, npm, `huggingface.co` and `raw.githubusercontent.com`.
