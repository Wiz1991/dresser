# Putting Komoda online

Komoda runs on [Cloudflare](https://developers.cloudflare.com/workers/) and nowhere else. It is three Workers: `komoda` with the server, its database and the screens, `komoda-image-processor` with the work on pictures, and `komoda-voice` with the voice that reads aloud. [ARCHITECTURE.md](ARCHITECTURE.md#on-cloudflare) says how they fit together.

This is written for the Komoda at app.getkomoda.com. For one of your own, put your account, your names and your address into the three files called `cloudflare.config.ts`. You need the Workers Paid plan, $5 a month, for the voice and the emails.

## A new version

Merging into `main` is enough. When all tests have passed, `.github/workflows/ci.yml` gives the app its next version. Cloudflare sees the new number in `package.json`, builds the Workers and puts them online. The voice is built only when something in `apps/voice/` changes.

Each Worker is connected to this repository under Workers, Settings, Builds:

| | `komoda` and `komoda-image-processor` | `komoda-voice` |
|---|---|---|
| Root directory | `apps/server`, `apps/image-processor` | `apps/voice` |
| Build command | `cd ../.. && npm ci --ignore-scripts` | the same |
| Deploy command | `npm run deploy` | the same |
| Watched | `package.json` | `apps/voice/*` |

By hand it is `npm ci --ignore-scripts` in the root, then `npm run deploy` in the folder of the Worker. The voice needs Docker for that.

After an upload the version before can go on answering for a few minutes.

**Going back.** Under Deployments of a Worker, choose an older version. The database does not go back with it, and an older version can't open a database that a newer one has changed.

## Settings and keys

Settings that are no secret are in `apps/server/cloudflare.config.ts`. Keys are secrets of the Worker, and only their names are in that file. Change one with `npx cf workers secrets update` or in the dashboard, never in a file here.

| Secret | |
|---|---|
| `DRESSER_SECRET` | Any long random text. It encrypts sign-ins and saved connections. When it changes, everybody has to sign in and connect again |
| `OWNER_EMAIL`, `ALLOWED_EMAILS` | [Who may sign in](#signing-in) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | [Google](#google-sign-in-and-gmail) |
| `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY` | [AI](#ai-services) |
| `CHANNEL3_API_KEY` | [Shops that keep servers out](#shops-that-keep-servers-out) |
| `FORWARD_KEY` | Lets the old address pass visitors on |

## Signing in

People sign in with Google, or with an email address and a password when that is switched on. Only the addresses in `OWNER_EMAIL` and `ALLOWED_EMAILS` get in, unless [sign-up is open](#open-sign-up).

### Email and password

People can also use an email address and a password. Both ways are on one screen.

```sh
EMAIL_SIGN_IN=on
MAIL_FROM=hello@example.com
```

- **A new account and a forgotten password** go the same way: type the address, get a code of six digits by email, type it with a new password. A code works for ten minutes. A new password signs out the other devices.
- **The same people get in** as with Google: `OWNER_EMAIL`, `ALLOWED_EMAILS` and, with [open sign-up](#open-sign-up), everybody. For any other address the screen says the same and no email is sent.
- **One address is one wardrobe**, whichever way somebody signs in.
- **The emails go through [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/)**, which needs the Workers Paid plan and your domain at Cloudflare. Add the domain there under Email Sending. `MAIL_FROM` is an address on that domain, and the binding `EMAIL` in `cloudflare.config.ts` has to allow it.
- **`MAIL_DAILY_LIMIT`** is the most emails in a day for everybody together, 90 if left out. That stays within the 3,000 a month that come with the plan. One address gets five codes an hour at most.
- **Bots** are kept away by [Turnstile](https://developers.cloudflare.com/turnstile/), which is free. Make a widget for the address of your server and set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Open sign-up with email does not start without them.

## Google sign-in and Gmail

You do this once. It takes about ten minutes in the [Google Cloud console](https://console.cloud.google.com/), costs nothing and gives you two values.

1. Make a project. Any name will do.
2. Under **APIs & Services**, **Library**, find **Gmail API** and press **Enable**, then the same for **Google Calendar API**.
3. Under **Google Auth Platform**, fill in the name of the app and your address, and choose the audience:
   - Only you, with the account that made the project: **Personal**, if Google offers it.
   - Several people: **External**, then press **Publish app**, so that it says "In production". Do not leave it on "Testing": Google then ends the Gmail connection every seven days.
4. Under **Clients**, make one of the type **Web application**. As **Authorized redirect URI** enter your address with this behind it:

   ```
   https://wardrobe.example.com/api/auth/callback/google
   ```

5. Save the two values as the secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Now the first page has one button, **Continue with Google**. Komoda asks Google who you are and nothing else.

**Gmail and Google Calendar** are separate permissions that everybody gives for themselves: You, Connections, **Connect**. Komoda may then read them, never send, change or delete anything. In Gmail it searches for the shops on its list and opens only those messages. In the calendar it reads the main one, so that plans get an outfit. Reading Gmail is something Google normally reviews an app for. This one is not reviewed, so Google shows a warning first: press **Advanced**, then **Go to …**. An app like that can have up to 100 users. To take a permission back, press **Disconnect** in the same place, or do it in your Google account.

A sign-in lasts as long as the device is used at least once a year.

## AI services

AI is optional. [What AI adds](GUIDE.md#what-ai-adds) says what each service does and costs. The keys count for everybody.

<a id="what-ai-may-cost"></a>**What it may cost** is decided at the service, not in Komoda, which does not count money. Set a limit before you let others in: at OpenRouter a credit limit on [the key](https://openrouter.ai/settings/keys), in the Claude Console a [spend limit](https://platform.claude.com/spending/spend-limits). When a limit is reached or the credit is used up, Komoda says so and goes on without AI. How much one person may use of it is [set in Komoda](#limits-for-each-person).

**One key for everything, with OpenRouter.** Make a key in your OpenRouter account and see that there is credit on it:

```sh
OPENROUTER_API_KEY=...
AI_PROVIDER=openrouter
```

The line "AI services" in the log names the model for each part.

Try one photo, one product picture and one spoken sentence first, and compare what OpenRouter shows as spent.

- **Reading** uses `anthropic/claude-sonnet-5.6`. Care labels, order emails, receipts sent as text, size charts, calendar titles and names go to the smaller `anthropic/claude-haiku-5.5`, and searching for a product, describing a garment and looking for finds to `google/gemini-3.5-flash-lite`. `AI_MODEL` names one model for all of it. Adding one garment by a photo and its label costs about 2 cents.
- **Pictures.** Leave `IMAGE_MODEL` empty: each job then has a model of its own: Seedream 5.0 Flash (about 2 cents a picture, and 1 more to compare it with the photo) for product pictures, GPT Image 2.5 for trying on your clothes (about 9 cents) and studio photos (about 7 cents), Gemini Nano Banana 3 after a try-on with a wrong colour, and Muse Image 2 (about 1 cent) for a shop find. Setting it uses one model for all of them, for example `google/gemini-nano-banana-3` or `bytedance-seed/seedream-5-5`. It has to take pictures along, up to ten for an outfit, and draw in 1K and 2K. Pictures come from OpenRouter only; a key of another service makes none.
- **Speech** uses `nvidia/nemotron-3.5-transcribe`, about a tenth of a cent a minute. `VOICE_MODEL` names another one. The recording goes to the service, and so do up to 80 names to listen for, where the model takes them: brands, garments and the places of your trips. Komoda keeps nothing of the recording.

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

A server that speaks like OpenAI works with `AI_PROVIDER=other`, `AI_BASE_URL`, `AI_MODEL` and, when it has a key, `AI_API_KEY`. Without a name Komoda uses a key that is there. A service you name is the only one used for that part.

## Shops that keep servers out

Zara, H&M, Zalando, COS and some others do not let a server open their pages. With a key of [Channel3](https://channel3.ai/), a product search service, Komoda asks there instead. That gives the name, price, sizes and stock, for links you add, prices you follow and finds. 

```sh
CHANNEL3_API_KEY=...
```

- **What it costs.** The first 1,000 lookups a month are free, then $0.007 each (December 2026). Komoda stops at 1,000 a month for everybody together, and `CHANNEL3_MONTHLY_LOOKUPS` changes that. A price that is followed takes one lookup a day, so do up to 15 finds that wait in Wanted, but only for shops that stay closed.
- **What it gets.** The address of the product, nothing about you or your clothes. Its links that earn a commission are not used.
- **How well it works.** It knows most products of Zara, H&M and Zalando, fewer of COS, and few of Mango.
- Fabric is marked to be checked, because it is often missing or shortened. Read it from the care label.

**Pictures of Zara.** Channel3 often has none. `ZARA_PICTURES=1` takes them from the lists of products that Zara publishes for search engines, about 8 MB that are kept in the data folder and fetched again after a week. It is off unless you switch it on. Zara's terms are written for customers, so use it for your own wardrobe, not for a service you offer to others.

## The weather

Komoda asks [Open-Meteo](https://open-meteo.com), which needs no key. It is free for private use and for sites without subscriptions or advertising. Komoda has to pay for it or ask elsewhere before it earns money.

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

Android has Komoda in its share menu once it is installed. An iPhone needs a Shortcut, and Apple only lets iPhones open one that was signed on a Mac. On a Mac that is signed in to iCloud, follow the lines at the top of `scripts/shortcut.ts`. They give you `Komoda.shortcut`. Upload it to the bucket `komoda-photos`, in the dashboard under R2.

After the next start, You, Connections shows **iPhone share menu**. Without the file it is not there. Anybody who can reach the server can fetch the file. It holds no key, but its signature may lead Apple to whoever signed it, so keep it out of public places.

## Where things are kept

The database is in the Durable Object `Komoda`, and holds everybody: clothes, wear history, plans, settings and the conversations with the assistant. Every row says whose it is. The bucket `komoda-photos` has the files:

| | |
|---|---|
| `u/<user>/media/` | every picture, originals included |
| `u/<user>/sized/` | smaller versions, made again when they are missing |
| `u/<user>/files/` | the manuals of the washing machine and the dryer, and receipts that are still being read |
| `backups/` | copies of the database from before somebody restored a backup, for 30 days and at most two for each person |
| `deleted/` | a mark with the id of each deleted account, so that an older database does not bring it back |
| `Komoda.shortcut` | the Shortcut for iPhones |

The bucket is private: no public address, no domain and no access keys. Komoda reads it through its binding and shows a picture only to whoever is signed in.

## Several people

Only `OWNER_EMAIL` and the addresses in `ALLOWED_EMAILS` can sign in. Everybody else is refused, whatever Google says about them. In the app only you see who has data here and is no longer on the list. To let anybody in, see [Open sign-up](#open-sign-up).

**Add somebody.** Add their address to the secret `ALLOWED_EMAILS`, separated by commas. They open Komoda and sign in with it.

**Remove somebody.** Take the address out. They are signed out everywhere, also on tablets. Their wardrobe stays in the database and is there again if you add them back.

### Deleting what somebody has here

Whoever was removed is listed for you in You, Account, **Removed people**. **Delete data** deletes their clothes, pictures, chats and everything else for good. Everybody but the owner can do that for themselves with **Delete account** in the same place. With Google, somebody who deletes their account and is still in `ALLOWED_EMAILS` can sign in again and starts empty.

Copies in `backups/` still have what was deleted, without the pictures, for up to 30 days. Cloudflare keeps the past 30 days of the database too, see [Backups](#backups). When the database goes back to an older day, Komoda deletes people again who were deleted since.

Everybody has a wardrobe, photos, plans, notifications, connections and backups of their own. Nobody can see anything of the others in Komoda, and neither can the owner. One thing is offered to the others: a washing machine or dryer that somebody has added, with its programmes and manual, but not whose it is. Whoever runs the server can read its database and files, so add people who are fine with that.

**[AI services](#ai-services)** are used by everybody. Nobody sees or enters a key in the app. What everybody uses is paid with the same keys, so [set a limit on them](#what-ai-may-cost), and [one for each person](#limits-for-each-person) when you don't know everybody.

**A tablet** on the wall shows Today and the laundry in large type. On the tablet itself: sign in, then You, Tablet, **This device**. From another device: You, Tablet, **Another device**, and scan the code with the tablet. One tablet can show several people: tap its clock, then **Add person**, and type the code from the other person's You, Tablet.

**Another address for you.** Change `OWNER_EMAIL`. The wardrobe belongs to the new address, and the old one is signed out.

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

For a server that anybody may join. It is off until you set it, and needs [Google](#google-sign-in-and-gmail), [email and password](#email-and-password) or both, and two pages of your own on the web:

```sh
SIGN_UP=open
TERMS_URL=https://example.com/terms
PRIVACY_URL=https://example.com/privacy
```

- Whoever signs in with an address that is not on your list first says that they are 18 or older and agrees to the terms. Until then they get nothing else, and what is unfinished after a day is deleted. When they agreed is kept with the account.
- They are asked once more before Komoda keeps photos of them or their skin, hair and eye colour. You, Account, **Withdraw** deletes those again. You and the people in `ALLOWED_EMAILS` are asked neither.
- You see them in You, Account, **Signed up**, and can remove them there. They stay out until you delete their data; then they could sign up again.
- `SIGN_UP=closed`, or nothing, stops new people. Those who signed up stay.
- Set [limits](#limits-for-each-person) too, or strangers use your AI keys and your storage without end.

## Backups

- **The database.** Cloudflare can take it back to any moment of the last 30 days. For that Komoda has the address `/_restore`, closed until the Worker has a secret `RESTORE_KEY`. `GET` with the header `x-restore-key` answers the present moment as a bookmark: note one before a risky step. `POST` with `?to=<bookmark>` goes back to it. Take the secret away afterwards.
- **The pictures** have no second copy. What is deleted in Komoda is deleted in the bucket too.
- **One person.** You, Data, Backup, Download gives a zip with every fact, a spreadsheet and all pictures of whoever is signed in, and the same page restores it.

## How it is closed off

Google says who somebody is, or a code sent to their address does, and the list says whether they may come in. The list is checked again with every request. Passwords are stored as scrypt hashes. Ten tries in five minutes are allowed for each network address, and twenty wrong ones in 15 minutes for each account; then that account takes no password for a while, and devices that are signed in stay in. Pairing a tablet allows ten tries in five minutes for each network address, and twenty wrong codes in all. A paired tablet can see outfits and laundry, without prices, shops, notes or photos of you, and its access can be taken away.

PDFs and calendars are read in the image processor, which has no data and no keys. Komoda opens links you give it and shop pages it finds, and refuses addresses that are not public.

## Which addresses it calls

The server makes these connections, and only in the cases named.

| Address | When |
|---|---|
| `api.open-meteo.com` `geocoding-api.open-meteo.com` `archive-api.open-meteo.com` | The weather in your town and on trips, finding a town by its name, and the usual weather for a trip that no forecast reaches yet |
| `www.ecb.europa.eu` | Exchange rates, only while a garment, a find or a price alert has a price in another currency than the one chosen, about twice a day at most |
| `oauth2.googleapis.com` `www.googleapis.com` `gmail.googleapis.com` | Google sign-in, if it is set up, and Gmail and Google Calendar for those who connected them |
| `challenges.cloudflare.com` | The check for bots, only with `EMAIL_SIGN_IN=on`. The browser opens it too, when somebody asks for a code |
| The push service of a browser, for example of Apple, Google or Mozilla | Alerts, for devices that switched them on |
| `widgets.pinterest.com` `i.pinimg.com` `pin.it` `www.pinterest.com` | Only for those who follow a Pinterest board: new pins once a day, their pictures when a screen shows them, and the last two to open a short link |
| Shops and other web pages | Links you add or check, price alerts, finds, garments from order emails, the manual of a washing machine |
| `api.trychannel3.com` | The address of a product, when its shop keeps servers out and there is a key for it |
| `www.zara.com` `static.zara.net` | The lists of Zara and pictures from them, with `ZARA_PICTURES=1` |
| `openrouter.ai` `api.openai.com` `api.anthropic.com` `generativelanguage.googleapis.com` `vertexaisearch.cloud.google.com`, or the one in `AI_BASE_URL` | Only the services with a key or address  |
| `eu.i.posthog.com`, or the one in `POSTHOG_HOST` | Usage, errors and what the AI costs, only with `POSTHOG_KEY` |
| An ntfy server, a mail server or a calendar link | Only when one was set through the [API](ARCHITECTURE.md#api). No screen offers these yet |

The European Central Bank only gets a request for its public list, the same for everybody on the server. Open-Meteo gets the name of the town you search for, and after that a position rounded to about a kilometre.
