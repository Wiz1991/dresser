# Why it is done this way

The code has no comments. This is what it cannot say itself: limits of browsers and services, choices that look odd, and things that broke before. Look here before you simplify something that seems too careful. How the parts work together is in [ARCHITECTURE.md](ARCHITECTURE.md), what the data means in [DATA.md](DATA.md).

## Clothes and outfits

- `packages/domain/outfits/score.ts`: each step takes the score so far and returns the new one. Adding in another order rounds differently and can change which of two equal outfits comes first.
- `packages/domain/outfits/build-outfits.ts` keeps the best of each visibly different combination. Sorting all of them would take longer than scoring them.
- `packages/domain/outfits/piece-value.ts` and `packages/domain/clothes/colour-harmony.ts` remember what they worked out: one question tries up to a hundred thousand combinations of a few dozen garments.
- `packages/domain/stylist/colouring.ts` knows three depths of skin, because a phone photo is no better than that.
- `packages/domain/clothes/fit.ts`: what a tailor can change follows published menswear alteration limits.
- `packages/domain/clothes/find-items.ts`: "sock boots" are boots, so socks and underwear are only refused when nothing else is named.
- `packages/domain/sample.ts`: numbers that are missing in the examples were socks and underwear once and are not used again. The washer-dryer in it is invented.

## The day

- The day turns at 04:00, so a late night still belongs to the evening before.
- An outfit put on less than two hours before that stays on until the next turn: somebody who gets dressed at 03:40 is on the way to work, not to bed. Somebody who puts on an outfit at midnight is going out and takes it off that night.
- Trips are changed one at a time, because each is saved before the next is looked at.
- `packages/domain/planning/timeline.ts` counts everything that wears a piece before the moment that is asked about, not only where the piece is today.
- A trip that nobody finished does not go on for ever: it ends one day after its last day.

## Weather

- `met-norway.ts` asks again only after the time in `Expires`, and with `If-Modified-Since`: MET Norway blocks who does not. Its forecast starts now, so the hours before are kept from earlier answers, or the lowest and highest of today would change during the day.
- After about two and a half days MET Norway gives one step for six hours. The hours between are worked out, with the highest or lowest of the six in the middle.
- `apparent.ts` is the formula of Open-Meteo with the mean effect of the sun instead of the measured one. The value MET Norway sends leaves out wind and damp when it is mild, and outfits would be picked differently with it.
- `meteostat.ts` takes the nearest station, where 100 m of height count like 10 km, and corrects what is left by 0.65° for 100 m. NASA POWER was tried too: on coasts it was up to 6° too cold.
- `holiday-places.tsv` has islands, mountains and well-known villages that the list of towns from 500 people lacks. It is made by `scripts/list-holiday-places.ts` from the list of all places of GeoNames (CC BY 4.0), more than 400 MB. An island with a high middle has the position of its largest town, or the weather would be that of the summit.

## Laundry

- A stain that is still there is never dried with heat, which would set it.
- `packages/domain/laundry/wash-time.ts` moves deadlines at night back to 21:00, because nobody starts a wash at 05:00.
- A deadline for drying is given as a part of the day, never as a minute. It is an estimate.
- `packages/domain/laundry/dryer.ts`: a dryer holds less than the drum, so one wash can need several runs.

## Paid services

Every one of these protects against paying twice.

- A picture order is written down before it is sent (`createPicture` in `apps/server/ai/picture-models.ts`). With the same book and key nothing is ordered again after a restart.
- What a check, a search or a reading found is kept with the job, because it is paid for too. When a later step fails, only that step runs again.
- `searched` in the jobs of drafts and garments is the number that was looked for already.
- `shop/finds/`: nothing starts a search by itself. From the moment the search has answered, a failure never starts it again. More than four lines in one search make the answers worse.
- `shop/finds/contact-sheet.ts` puts many pictures on one sheet, for the price of one picture. Its digits are drawn from bars, because a server may have no fonts.
- `style/board/`: a pin without clothes is kept too, or it would be read and paid for every day.
- `style/read-photos.ts` never asks about the same photo twice. It finds nothing new.
- `imports/size-guide.ts` opens the pages of the shop first, which is free. The address that a search found is kept for 90 days for each brand, department and part of the body, and that nothing was found for a week.
- A product picture gets one more try only when the check named a mistake.
- Only listing the parts of a garment goes to the smaller model (`listParts` in `pictures/lift.ts`). The check of the made picture stays with the larger one, because it alone keeps a wrong picture from being shown.
- The check of a made picture (`judge`) is not counted as a reading of the person. It belongs to the picture, and without it that would be paid for nothing.
- A person with no pictures left is told when they order, not when the job runs, and a second try is left out then.
- The month of the limits is the one in UTC for everybody. With the time zone of the person, changing it on the last day would start the count again.
- In a trial a use without a number is off. Otherwise a forgotten line would give it away without a limit.
- Pictures made from a photo are kept also when the room for pictures is full, because they are paid for or needed.
- Pictures made automatically are on, because people expect them and waited for pictures nobody had ordered. Whoever wants to save the cost switches them off.
- An AI call is recorded where it is made, for each step, because one question can be several calls. The price is the one OpenRouter tells; for other services PostHog works it out from the tokens.
- The SDK leaves the reason out of a failed call when its inputs are kept from telemetry. So they are not, and `record-use.ts` passes on only numbers and codes.
- Somebody who deletes their account is counted without its id, or PostHog would know them again after it is gone.
- While somebody talks hands-free, the microphone stops after a few answers without a tap. With a television on it would hear something for ever.
- The noise of the room is the quietest level of the last five seconds, and complete silence does not count. A microphone gives that for a moment before it really listens, and any room is loud next to it.

## Models

- Only what a model is known to lack is ruled out, so a model of tomorrow is tried.
- A service that turned this deployment down is asked last for a while, so that not every question starts with a refusal.
- `AI_PROVIDER` names all services that may be used. Nothing goes to a service nobody chose.
- Everything the assistant does to garments goes through `assistant/actions.ts`. When it is not certain which garment is meant it asks, so a model cannot guess.
- The page that is open reaches the model as one word of a fixed list, so that nothing else can come in that way.
- `assistant/memory-tools.ts` only stores a sentence when the person said at least half of it. A sentence from a shop page was not said.
- Every memory is a value of its own, so that Undo takes back that sentence and no other.
- `product-finder` opens every page itself, because a model can be wrong about what a page says.
- The hints for speech are brands and names from the wardrobe, so that "Uniqlo" is not heard as "you need low".

## Pictures

- `capture/cutout/` is tuned on real photos. Do not change its numbers without some to compare.
- The cut-out and the reading voice each run in a process of their own. They need several hundred MB, which are given back when nobody uses them.
- The model of the cut-out keeps its memory (about 1.3 GB) from one photo to the next. Asking the system for it again each time took a fifth of the work. The process closes after five idle minutes, which gives it back.
- Its threads sleep while they wait (`allow_spinning`). Waiting awake took a quarter more of the processor and was not faster.
- `cutout/model-worker.ts`: `session.run()` holds up the thread it is called on. In a thread of its own, one photo goes through the model while the next is prepared and the last is drawn. Only one photo at a time is with the model, or the peak of memory would double.
- `capture/draft-cutout.ts`: a draft without a label is identified while its colour still waits to be measured, and the measured shade is added afterwards, to the draft or to the garment it became. The answer is the same in any order. With a label the colour comes first, because the measured colour decides whether a shop shows the right product.
- A new photo gets a quick look (`isQuick`): one look by the model instead of up to three, on a smaller copy, and only the largest piece counts, because a chair beside a jacket would give the jacket a second colour. On photos from a phone and on 17 garments laid over desks, floors and rugs the main colour stayed that of the whole cut-out (a difference of 1.7 at most, where about 2 can be seen). The outline is worse, which only matters once a picture is drawn from it, and few garments get one. When the first look finds next to nothing, the other two are taken after all.
- `cutout.ts` lets two photos into that process and keeps the others outside, so that the 90 seconds a photo may take do not run while it waits.
- The colour balance trusts white paper. A pale background counts only when its tint is slight, because sheets and floors have colours of their own.
- `capture/codes.ts` reads the engine of the barcode library from the disk. By default it would come from a CDN.
- `imports/product/shop-pictures.ts` checks the top of a picture for skin, because a face would be there.
- `pictures/worn-colour.ts` allows for the light of a room, but only so far, or black would pass for white.
- `apps/web/src/lib/photo/sharpness.ts` measures how wide edges are, not how much detail there is, so plain black cloth reads the same as a white shirt. Across and down are measured apart, because a moving hand blurs in one direction.

## Text from outside

- Emails, pages, PDFs and calendars are read in a process of their own (`apps/server/jobs/child-process.ts`) with a limit on time and memory. A thread is not enough: stopping one in a deeply nested page can end the whole server.
- To try that file by hand, feed a script to `node -`, never to `node -e`: the child would start itself again and again.
- Long runs of blank space are shortened before an email is read. They make the patterns very slow.
- Returns are read before orders, so that what went back is not offered.
- Polish words are compared without their accents, because addresses and some shops leave them out.
- `system/backup/export.ts` puts a quote before a leading `=`, `+`, `-` or `@`, which would run as a formula in a spreadsheet.

## Server and storage

- `StorageUnavailable` is on purpose not an `AppError`: a job that meets it tries again later and does not give up.
- Half a set-up of the bucket stops the start. Otherwise pictures would quietly land on the disk.
- After a failure of the bucket each call is tried once for a while, so that a page full of pictures does not wait for every one.
- `storage/move-to-bucket.ts` does one thing at a time for each file, so that a move never puts back what was just deleted.
- Files are deleted before their row. If the bucket is away, the row stays and it is tried again.
- With a deleted person it is the other way round: the rows go at once and a job of the owner deletes the folder, so that a bucket that is away does not keep somebody in. The job runs a second time after an hour, for files that work still running had written.
- Each deleted person leaves a mark in `deleted/`, next to the pictures and not in the database, because it has to outlive an old copy of the database. An unfinished sign-up leaves none: in an old copy somebody can look unfinished who has agreed since, and the newer copy may still come back.
- Work that is still running for a deleted person ends without a word (`isRegistered()` in `jobs.ts`). Writing down its end would fail, and that would stop the server.
- An update may drop columns, and then an older version can no longer use the database. The way back is the copy that `database/db.ts` makes before each update of the database, `backups/before-update-….db`.
- `session.routes.ts` adds `Secure` to the cookies itself, because the same server may be reached with and without https.
- Wrong passwords are counted before they are looked at, so that many at once count as many.
- A code by email and not a link: a link opens in the browser and not in the app on the home screen of an iPhone.
- `email-codes.ts` makes the code and mails it itself, because Better Auth swallows what goes wrong in its own sending, and people would wait for an email that never comes.
- The answer to an address that may not get in is the same as to one that may. With open sign-up everybody may, so nothing is said there about who has an account.
- Emails are counted before they are sent and the count is in the database, so that a restart does not start it again.
- The keys for alerts are made once. Phones are tied to them, and a new one would silence them all.
- The Shortcut of an iPhone is fetched by Safari, where nobody may be signed in. So its route is open, and the file has no key in it.
- A plan from a calendar is hidden, not deleted, or it would come back with the next look at the calendar.
- Shops are not asked at a fixed minute, so that they are not all asked at once.

## Cloudflare

- One Worker is one folder with its own configuration, because Cloudflare gives everything a build uploads the name of the Worker it is connected to. One script for all four would put one Worker over another.
- Cloudflare forbids code made from text, which Fastify's router does for speed. `build/without-eval.ts` puts plain functions there, and stops the build when the router has changed.
- The headers of the screens are a file (`_headers`), because Cloudflare sends the screens without asking the server.
- `apps/server/worker/types/` describes only what is used. The full types of Cloudflare clash with those of Node and the browser, which the server needs.
- `apps/image-processor` and `apps/voice` import code of `apps/server`: they are the same server, doing one job each.
- In the image the working folder is `/app/apps`, so that `node server/sign-in.ts` stays as people know it.
- Cloudflare watches `package.json` alone. Watching `apps/` too would send a merge out before its version is made.
- `npm run deploy` of the server builds the screens before it calls `cf deploy`, which looks for their folder before its own build.
- A cron trigger asks `/healthz` every five minutes. Cloudflare puts a Durable Object to sleep when nobody asks it anything, whatever timers it has, and then no reminder would go out.
- One Durable Object for everybody, although Cloudflare advises one for each subject: the server expects one database, and a second one that is always on costs more than the plan includes.

## Safari and iPhones

- Never `opacity` on a single shape of a drawing: Safari paints it through a layer of its own, which doubles the cost. `addOpacity` in `apps/web/src/lib/art/colour.ts` puts it into the colour.
- Safari cuts a clipped or blurred group to its bare paths and forgets how wide the strokes are. An unseen path around it makes the box large enough. A blur costs by the area it covers, so that box is no larger than needed.
- Shade in drawings is plain black. Safari rounds a faint colour in a blur to whole numbers and turns navy folds green.
- Drawings become bitmaps, one at a time with a pause (`apps/web/src/lib/drawing-bitmaps.ts`). Safari needs over 100 ms for one and draws them again on every scroll.
- Photos that wait are stored as plain bytes. Safari refuses Blobs in some modes. The names of their fields are those in the storage of the browser: with other ones, waiting photos would be lost.
- iOS keeps the memory of a canvas until it is told otherwise, which matters with forty photos.
- Text fields are large on a phone, so that an iPhone does not zoom in on them.
- Answers are played as sound from the server. An iPhone on silent plays that, but not its own voices, and those can stop the microphone ([WebKit 218815](https://bugs.webkit.org/show_bug.cgi?id=218815)). After the microphone it needs a moment before it can be heard.
- Older iPhones drop what is said right after something was cancelled. Desktop Chrome falls silent after about 14 seconds, so sentences are cut.
- iPhones record mp4, everybody else webm or ogg.
- Safari only lets a page copy during a tap, so the address for the Shortcut is made before.
- Alerts only work on an iPhone when Komoda was added to the Home Screen.
- An iPhone shows a blank screen while an app starts, unless there is a picture of exactly the size of its screen. `apps/web/src/lib/pwa.tsx` draws it.
- On a first visit Safari names the new service worker as controller before it is active. There is nothing to update then.
- Somebody who swipes back on an iPhone has already seen the page move under the finger. It must not move a second time.
- Safari and Firefox cannot ask to install, so `apps/web/src/lib/install.tsx` shows the steps as each version has them.
- The list of suggestions in Safari can keep Enter for itself.

## Screens

- `apps/web/src/components/ui/Sheet.tsx` moves with `transform`, as the Drawer does under the finger. With `translate` as well it would go twice as far. A finger slips a little while it presses, and the Drawer would take that for a pull, so buttons have `data-base-ui-swipe-ignore`.
- A file input is emptied after each choice, or choosing the same file again would do nothing.
- Number fields are text fields, so that a comma works too.
- `apps/web/src/lib/motion/moving.tsx` is a class, because only `getSnapshotBeforeUpdate` is asked right before React touches the page.
- When a page changes, the change of the page is the only movement.
- The page starts afresh when somebody else signs in, because it keeps things of a person in memory. Only a tablet on the wall changes people without that: a reload would end its full screen.
- The tablet moves its picture a few pixels every three minutes, because it stands there all day.
- `use-minute.ts` waits until just past the minute, because a timer may go off a little early.
- The search for clothes has a button to start and another to stop, so that a second tap on the first does not stop it.
- Lists of pieces to choose from are sorted once. Sorted again after each tick, the pieces would jump.
- The fit on Try on is worked out from sizes and never read from the picture, because pictures flatter.
- Unknown is a grey dash, so that it never looks like a pass.
- What is typed for the body is sent as a whole, because the server replaces it.
- Hours, weekdays and dates always go through `getLocalDate()` and the others in `packages/domain/time.ts`. `new Date().getHours()` would give the hour of the server.
- `State.zones` lists the time zones of a person with the moment each began. A past moment is read in the zone of that time, or a flight would move worn outfits to another day.
- Only a device that is opened or used says where the person is. A laptop left on at home would call them back every minute. Tablets never say it.
- A calendar event keeps the key it got from the zone of the server, so that a journey does not replace plans the person changed.
- The process that reads calendars and mails gets the zone of the person as its own, because the calendar library only knows that one.
- A date is stored as noon, so that it is the same day in every time zone nearby.
- `apps/web/src/lib/offline/outbox.ts` gives up on a request after a while. With a VPN that is off it would hang for minutes.
- Another tab that is busy with a photo keeps it, or both would make a draft of it.

## Service worker and styles

- `apps/web/public/sw.js` asks up to four times for each file while it installs. One request that is cut off, as when a phone changes networks, would leave the app without offline use until the next visit.
- `apps/web/public/sw.js` stores each version of the app whole. An open page keeps its own version until it asks for the new one, so old and new files never mix. When stored files went missing, or were removed because one of them was broken, the next visit asks for the same version again. A server that has a newer one no longer has the hashed files, so nothing is mixed then either.
- It asks with `no-store`, or the browser holds back the next question while an earlier one still waits.
- An answer that is not JSON where JSON was expected comes from a proxy in front of a server that is down.
- Pictures from Pinterest (`/looks/`) are never stored, which its rules forbid.
- When the person changes, `epoch` goes up, so an answer that was on its way for the one before is not kept.
- `apps/web/public/theme.js` is a file of its own: it must run before the first paint, and the content policy allows no script in the page. For the same reason the build puts nothing inline.
- In `apps/web/src/theme.css` clothes always lie on something light, or black jeans vanish in the dark theme.
- Pages and the sidebar move with `translate`, because the keyboard of a phone moves the sidebar with `transform`.
- Safari before 17.2 does not know `linear()`. Without the fallback nothing moves there, and code that reads a spring fails.
- What was put back for its way out has `data-leaving`, and nothing in it starts to come in again. A sheet is found by its slot and not by its class, which is called `max-sm:animate-sheet`.
- When a picture grows into its page, the new one comes over the old one. With both half there, the tile behind them would show.

## Scripts and tests

- `scripts/fetch-models.ts` needs nothing but Node, so it can be a cached layer of the image. Files are pinned to a revision and checked by their sum.
- It also rewrites the model of the cut-out. The published one imitates deformable convolution with giant tables and needs over 10 GB for one picture. With the operator of ONNX for it, and three places with huge tables rearranged, it gives the same mask in a tenth of the memory and a third of the time. Full precision is the source, because half precision is slower on a CPU.
- `scripts/draw.ts` makes pictures and not SVG, because Safari needs long for the clothes in them.
- `scripts/next-version.ts`: a branch that is older than the last version still writes its lines where "Unreleased" was then. After the merge they stand in that version, so they move up again.
- The Shortcut takes no HEIC, which the server cannot read, and leaves out where a photo was taken.
- The browser tests run at noon whenever they are started (`tests/e2e/support/`), because some screens show something else in the evening on purpose.
- Failing requests are made in the stand-in and not with `page.route()`. In Safari the service worker sends them, which that does not see.
- In fixtures the app is loaded late, so that mocks and the environment of the test are in place.
- `tests/fakes/s3.ts` answers with short pages, so that turning them is tried.
