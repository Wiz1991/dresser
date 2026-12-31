# Changelog

What changed in each version, for people who use Komoda or run it. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0 a new minor version may change how something is set up. That is then said here.

## [Unreleased]

## [0.24.8] - 2026-12-31

### Changed

- Small changes inside. Everything looks and works as before.

## [0.24.7] - 2026-12-31

### Changed

- Small changes inside. Everything looks and works as before.

## [0.24.6] - 2026-12-31

### Changed

- Product pictures keep fine details better. Komoda first notes every detail it sees on your item, up close, and then checks each one in the picture. If one is wrong it tries once more.

## [0.24.5] - 2026-12-31

### Fixed

- Product pictures now keep the slit of a dress or skirt. Before, it could be left out without anybody noticing.

## [0.24.4] - 2026-12-31

### Changed

- Small changes inside. Everything looks and works as before.

## [0.24.3] - 2026-12-31

### Changed

- Small changes inside. Everything looks and works as before.

## [0.24.2] - 2026-12-31

### Removed

- Signing in with only a name, or without signing in at all. That was for a server at home. Google, and email with a password, stay as they are.

## [0.24.1] - 2026-12-31

### Fixed

- A change that waited for a connection and could not be saved is always named when Komoda opens. On a fast connection the message was sometimes lost.

### Removed

- Komoda now runs on Cloudflare only. The Docker image, `compose.yaml` and everything for a server at home are gone, and there are no new images. [DEPLOY.md](docs/DEPLOY.md) says how it runs now. Version 0.24.0 is the last one for Docker.

## [0.24.0] - 2026-12-31

### Added

- With **Share usage** on, Komoda also counts where people stop in the first steps, whether the outfit of the day is worn, changed or passed over, how often a photo was read wrong, and which limits are met. As before without names, clothes, photos or chats.

## [0.23.6] - 2026-12-31

### Fixed

- A photo of somebody wearing the item gets its product picture in its own way now: the person and their other clothes are left out of it. If it still fails, Komoda asks for a photo laid flat or on a hanger.

## [0.23.5] - 2026-12-31

### Fixed

- On a tablet, **Back home** pressed right after **Wear this** sometimes did nothing.

## [0.23.4] - 2026-12-31

### Changed

- New clothes without a shop picture now get a product picture by themselves, when the server has a key for pictures (about 3 to 6 cents each). You, General, **Product pictures** switches it off. Clothes you already have stay as they are.
- The **Morning outfit** alert is on for everybody who gets alerts and has never changed it. You, Alerts, switches it off.

## [0.23.3] - 2026-12-31

### Changed

- Your first outfit is simpler: add any clothes in any order, and the outfit appears as soon as they go together. A dress is enough, and shoes can come later.

## [0.23.2] - 2026-12-31

### Changed

- Komoda now shows how to photograph clothes: lay them flat or hang them up. A photo of you wearing them still works.

### Removed

- **Several** is gone. Take one photo of each item instead. You can still choose many photos at once.

## [0.23.1] - 2026-12-31

### Changed

- Small changes inside. Everything looks and works as before.

## [0.23.0] - 2026-12-30

### Added

- A server with open sign-up can have a free and a paid plan, each with its own limits and its own AI key (`FREE_LIMITS`, `PAID_LIMITS`). Nothing changes until both are set, and never for the owner and invited people.

## [0.22.0] - 2026-12-30

### Added

- People can sign in with an email address and a password, beside Google or without it. A code by email proves the address, and also helps when the password is forgotten. It is off until the server has `EMAIL_SIGN_IN=on` and a domain at Cloudflare to send from.

## [0.21.2] - 2026-12-30

### Changed

- Small changes inside. Everything looks and works as before.

## [0.21.1] - 2026-12-30

### Changed

- The log of the server leaves out email addresses, the values of a failed query and what stands after the `?` in an address. An error now names the part of Komoda that failed.

## [0.21.0] - 2026-12-30

### Added

- `NIGHTLY_COPIES=off` stops the copy of the database that a server makes every night.

## [0.20.1] - 2026-12-30

### Changed

- Many photos at once are ready sooner: finding the colour of a piece takes much less work.
- Large backups are sent in pieces when you restore them.

## [0.20.0] - 2026-12-30

### Added

- A server can count how Komoda is used, which errors happen and what its AI costs, with your own PostHog project (`POSTHOG_KEY`). Without a key nothing is sent. Where it is on, You, Account has **Share usage** to switch it off.

### Changed

- A product picture made from a shop’s photos of somebody wearing the item costs a little less. The smaller model lists the parts it must have. Sonnet still checks the finished picture.

## [0.19.3] - 2026-12-30

### Changed

- The AI costs less. The assistant pays for its long instructions once and not again with every message you send within five minutes. With a key from Claude, order emails, size charts, calendar titles and descriptions of your clothes go to the smaller Claude Haiku, and to Sonnet when Haiku’s answer can’t be used.

## [0.19.2] - 2026-12-30

### Fixed

- Laundry opens without freezing when you have many clothes, and outfits are worked out about twice as fast.

## [0.19.1] - 2026-12-30

### Fixed

Photos and pictures

- **Try again** on photos that couldn’t be read no longer deletes them.
- An exact colour you pick stays, also while the photo is still being measured.
- After you replace a photo, AI pictures and try-ons no longer show the old one. Try-ons use the shop picture, not your photo of the back.
- Photos no longer get stuck when the server runs short of memory, and photos you delete and bring back while they are being read are finished.
- Uploads and restores work again after a connection was cut off. Before, they could hang until Komoda was restarted.

Time zones

- After a flight, Plan shows the right days, and an outfit stays on when you cross the date line.
- A phone without a connection remembers when you arrived. Restoring a backup keeps you in your present time zone.
- A wall tablet shows the date that belongs to its clock, and no longer changes your time zone when it updates.
- A two-day event on the weekend the clocks change no longer becomes a plan.

Accounts and backups

- When the owner removes somebody, their waiting photos are no longer sent to the AI service. They go on if the person comes back.
- Photos, restores and style advice still in progress are not kept after you withdraw your photos and colours.
- Restoring a backup with your photos or colours goes on after you agree.
- A deleted account’s pictures are also deleted when the server’s disk is full.
- Copies from before a restore keep all their pictures.
- People on the server’s list are no longer asked for age and terms after an unfinished sign-up.
- `UPDATE_COPY_DAYS` also works when the disk is nearly full.

Limits for each person

- A new month of AI starts at midnight where you are. What the AI refused, or a restart cut off, no longer counts.
- Photos sent together stay within the storage, and deleting clothes or replacing photos gives room back within about 15 minutes.
- You can restore your own backup when your storage is full, and type in your washing machine when your AI is used up.
- Order emails no longer shows a Gmail that was connected before `SWITCHED_OFF=gmail`.

Everything else

- The app works offline again after a file was cut off on the first visit.
- Names from shop pages in older Central European encodings are read correctly.
- Buttons no longer overlap with very large letters, and screen readers get the name of every item in Wardrobe.
- Several messages say what is true: the limit for a manual, what your photos are used for, what the first outfit still needs, and why an ntfy address on a private network is not used.

## [0.19.0] - 2026-12-30

### Added

- The weather can come from MET Norway, Meteostat and GeoNames (`WEATHER=met-norway`), which are also free for a server with subscriptions or ads. Nothing changes unless you set it. See [The weather](docs/DEPLOY.md#the-weather).
- The forecast and You, Account name where the weather comes from.

## [0.18.2] - 2026-12-30

### Changed

- The words in the app are clearer and say what to do. One garment is always an "item", a picture made by AI is an "AI picture", and messages say what went wrong and how to fix it.

### Fixed

- Changing thousands of items at once takes about a tenth of the time, so nobody else waits for it. Everyday changes are saved faster too.

## [0.18.1] - 2026-12-30

### Fixed

- Installing the app for use offline no longer fails when the network changes for a moment on the first visit, such as from Wi-Fi to mobile.
- A load is never put on a programme that it is too heavy for while a larger one is safe for it.
- "Back from…?" also comes when everything that was packed has been worn on the way.
- A price alert for a word that is no address is refused at once.
- With high contrast in dark, black clothes have a white outline.

## [0.18.0] - 2026-12-30

### Added

- `SWITCHED_OFF` takes `shared-machines`, for servers where people don't share a home: nobody is offered the washing machine of somebody else. With open sign-up that is always off.

### Changed

- Only the owner can enter a mail or ntfy server on the home network. Others can use public ones. With `SIGN_IN=none` everybody still can.
- Copies of the database from before a restore: at most two for each person, still for 30 days.

### Security

- Web pages, uploads and sign-ins are handled more strictly, so that one person can't slow Komoda down for the others. An update is recommended for every server with more than one person.

## [0.17.1] - 2026-12-30

### Changed

- Adding photos takes about half the work: a photo is no longer cut out in full when it is added, only looked at long enough to measure the colour, which stays the same. The full cut-out is made when a product picture or a try-on needs it, so the first of those for a garment takes some seconds longer.

## [0.17.0] - 2026-12-29

### Added

- For servers that strangers use: `SIGN_UP=open` lets anybody with a Google account make a wardrobe. They first say that they are 18 or older and agree to your terms. The owner sees who signed up in You, Account and can remove them. Without this setting only the people on your list get in, as before. See [Open sign-up](docs/DEPLOY.md#open-sign-up).
- People who sign up are asked before Komoda keeps photos of them or their skin, hair and eye colour. Taking that back in You, Account deletes them.
- `UPDATE_COPY_DAYS` deletes the copies of the database from before an update after so many days. Without it the last three stay, as before.

### Fixed

- Putting back an old copy of the database no longer brings back people who deleted their account since. Komoda deletes them again when it starts. This works for accounts deleted from this version on.

## [0.16.0] - 2026-12-29

### Added

- For servers that strangers use: a limit for each person on AI and on room for pictures, as so many a month or as one trial, or no AI at all. Nothing is limited until it is set, and the owner never is. See [Limits for each person](docs/DEPLOY.md#limits-for-each-person).
- `SWITCHED_OFF` takes Gmail, Google Calendar and Pinterest out of the app.
- You, Data shows what is used of the AI and the room, where there are limits.

## [0.15.1] - 2026-12-29

### Changed

- Adding many photos goes faster: the next photo is prepared while the one before is cut out, reading a label no longer holds up the photos behind it, and the processor has less to do for each photo. The pictures stay the same.
- With an AI service, a garment without a label photo can be checked and saved as soon as it is recognised. Its exact colour follows from the photo when its turn comes.

### Fixed

- When several people add photos at once, everybody gets a turn. Before, the third person could wait until the first two were done.
- Many photos at once no longer make the server give up on a cut-out because it waited too long.

## [0.15.0] - 2026-12-29

### Added

- You, Account has **Delete account** for everybody but the owner of the server. It deletes the clothes, pictures, outfits, trips, chats and connections of that person, and takes back what Google allowed.
- The owner sees **Removed people** in the same place and can delete what somebody left behind. Until now removing somebody only shut them out.

## [0.14.0] - 2026-12-29

### Added

- Everybody has their own time zone. Komoda takes it from the phone or laptop you use, so days, reminders, wash times, calendar events and the assistant follow you when you travel. Outfits you wore before stay on the day you wore them. `TZ` on the server only counts until somebody opens the app.

## [0.13.4] - 2026-12-29

### Fixed

Your day and trips

- An outfit put on just before four in the morning is no longer put away at four, and one planned after midnight no longer disappears. The day also turns at four when the clocks change, and a late night counts for one month only.
- Clothes that are dirty or lent no longer count as packed, nothing stays packed after a trip, and a trip says when your clothes are in the laundry. Getting dressed on a trip leaves its other days alone, and a deleted garment is replaced.
- A lent piece, or one in repair, stays so when you take its outfit back, and never ends up in a wash.
- The picture of an outfit shows every piece, also a second pair of trousers or a fourth accessory. On a laptop the names of your clothes at home are no longer cut off.
- Today shows Laundry and Plan also while your first outfit is not complete, and **New outfit** leads to Add or Laundry when there is nothing to choose from.
- A tag written with and without a capital has one button in Wardrobe.

Laundry

- Wool blends without a care label are washed as wool, and German "Baumwolle" is cotton.
- Wash and dry is only offered for as much as your machine can dry.

Bad connection

- The sign-in page of a hotel or café no longer counts as "saved". A first visit without an answer says that Komoda can't be reached.
- Changes made offline no longer overwrite newer ones from another device, and packing ticks from both are kept. Undo no longer removes newer changes, it says so instead.
- "Not wearing this" works while the outfit is still being sent, and plans can be removed offline.
- Komoda says when the browser can't keep waiting changes, and names every change that was not saved. A photo that was refused stays and can be sent again.

Adding clothes

- Garments with an odd price, currency or share of a fibre can be edited again. Prices without a currency are no longer shown in pounds, and prices of a million and more are kept.
- A photo of a return or a cancellation adds no clothes, a discarded receipt can be added again, and one without a date no longer gets today's. Guessed details are marked **Check**.
- The assistant no longer says "Done" when nothing happened. When the AI is unavailable, Komoda says so instead of asking for a new photo of the label.
- After repeated crashes the same paid request is no longer sent again and again.

People and tablets

- A tablet in use no longer has to be paired again after a year, and leaving tablet view removes it from your list.
- **Use as tablet** leaves no drafts, receipts or photos in the browser. Tablets no longer receive measurements or your own tags. What you did on a shared tablet is sent before it turns to somebody else.
- Without sign-in, the phone of a removed person no longer opens somebody else's wardrobe by itself. Names nobody can see are refused, and people with the same name can be told apart.

Server

- When the disk is full, Komoda says so, saves nothing by halves and keeps running.
- A backup that was unzipped and zipped again in its folder can be restored, and so can one with a shop address that lacks its slashes. A backup remembers which washes were taken out of the machine.
- A tag that no longer fits on a piece is refused instead of left out.

## [0.13.3] - 2026-12-29

### Fixed

- Leaving **New outfit** while a row still moved could crash the app, and a piece you tapped there could jump back.
- What you typed in a note or a list is kept when you press Back or saving fails.
- Leaving a screen while it saves no longer brings you back to it. Tapping a style twice plans it once.
- A number or a link that can't be read is refused with words that say so, and so is an impossible length. Your name can be taken away again.
- With high-contrast colours, switches, chosen tabs, the current day and the keyboard focus can be seen. After a sheet closes, the focus returns to the button that opened it.
- With very large letters, buttons and settings no longer lie on each other or run off the screen. Very long words no longer widen the page.
- **Trip** can be reached on narrow phones, all keys for the code fit on a small tablet, and **New outfit** shows more of the clothes on a sideways phone.
- Arabic and Hebrew names keep their beginning when they are shortened.

## [0.13.2] - 2026-12-29

### Fixed

- A backup made after you ticked the underwear line of a packing list, or pressed **Pack all**, could not be restored. Backups you already have can be restored too.
- Laundry, Clean, Tag, Delete and the like work for as many clothes as you select. Before, more than 200 or 500 were refused.
- A change that still waited to be sent could land in the wardrobe of the next person who signed in on that device. It is now only ever sent as the person who made it, and signing out says when something is not sent yet.
- Somebody who was removed can no longer connect a tablet with a code they made before, and the server stops fetching their calendar and sending them alerts.
- A receipt with an unusual currency no longer breaks the page of that garment.

## [0.13.1] - 2026-12-29

### Changed

- In Wardrobe each picture has its own white background, and the page around them keeps the colour of the theme.
- A new person is led to a first outfit: a photo of a top, of trousers and of shoes, and there it is. The questions about you come after it. Without clothes, Today, Wardrobe and Outfits show the same outfit to fill in. Laundry and Plan say what they are for.
- Today always shows Laundry and Plan, also when there is nothing to wash and nothing planned. On a laptop the pieces are listed beside the outfit.

### Fixed

- The list of styles on Today could open outside the screen right after getting dressed.

## [0.13.0] - 2026-12-29

### Added

- **New outfit** in Wardrobe, **Outfits**: a row for each kind of clothes to swipe through. Lock what you want to keep, shuffle the rest, then wear or save it.
- **Month** in Plan: what you wore and what is planned, on one page, with the pieces you wore most and the ones you didn't wear.
- **Several** under Add: one photo of clothes lying side by side becomes one piece each. It needs an AI key.
- Wardrobe has buttons for clean clothes, clothes not worn lately, and each of your own tags.

### Changed

- New look on every screen: an outfit is one picture, with the clothes lying together as you would wear them, on Today, Outfits, Plan, Laundry and the wall tablet. Clothes no longer sit in grey boxes of their own.
- Wardrobe shows clothes sorted by kind.
- What to set on the washing machine is the largest text of a wash.

## [0.12.1] - 2026-12-28

### Changed

- New logo: a chest of drawers with one drawer pulled out, in place of the hanger, with the name beside it in the bar at the top. When you talk to the assistant, the drawer moves with your voice. An iPhone keeps the old icon on the Home Screen until you add Komoda again.

## [0.12.0] - 2026-12-28

### Added

- Komoda learns what you like to wear from what you do, without asking. Pieces you swap out or pass over with **Different outfit** come up less, the ones you wear instead come up more, and so does what you wear often in a style.

### Changed

- Going out starts in the style you wore most lately. What you wore weeks ago counts less. The morning message uses the same style.

## [0.11.5] - 2026-12-28

### Changed

- The assistant answers sooner when you speak: it takes a shorter pause as the end of your sentence, and thinks for a shorter time than about what you type.

### Fixed

- The microphone could stay on for up to 45 seconds after you had finished speaking, when there was some noise in the room and the phone began the recording with silence.

## [0.11.4] - 2026-12-28

### Changed

- On a phone the button in the middle opens the assistant for typing, on every page. To talk, tap the microphone beside the message.

## [0.11.3] - 2026-12-28

### Changed

- An update downloads a few MB instead of several hundred, unless a library or a model in it is new. That starts with the version after this one.

## [0.11.2] - 2026-12-28

### Changed

- Today and the tablet have two choices, **Home** and **Going out**, in place of the row of styles. Going out shows an outfit right away: for the next plan of today, otherwise in the style you wear most. The style is one button on the outfit, and a tap changes it.
- Wanted is simpler. Paste a link from a shop and press **Look up**: the product opens with its price, your size, what it goes with, **Try on** and **Save**. What you saved is one list, and a tap opens the same view with the price alert, **Bought it** and **Remove**.
- The size chart is no longer a tab of its own. **Add size chart** stands in the product, and only when none was found.
- What Komoda finds in shops is called **Suggestions** and says what it is.
- To put a garment you own on the list, use **Replace** in its menu.

### Fixed

- Price alerts have **Bought it** too, which takes them off the list.

## [0.11.1] - 2026-12-28

### Fixed

- Find clothes also searches when you own only a few pieces. It looks for the basics that are missing, such as trousers, shoes and a warm layer. Before, it said "Nothing to look for yet" and stopped.
- Finds for a small wardrobe or for a saved look are no longer left out because they make fewer than three new outfits.

## [0.11.0] - 2026-12-28

### Added

- Try on something from a shop without adding it to your wardrobe. **Try on** stands beside a link you checked under Wanted, on every find, and in the menu of a price alert and a saved find. Add your own clothes to it, and the picture stays under You, Photos. It no longer hides when there is no photo of you yet, and asks for one instead.
- Check in Wanted looks for the size chart outside the product page too: the size guide of the shop, and when the server may search the web, the guide of the brand. The address is remembered, so a brand is searched for once. The result links to the guide it came from.
- Charts that say which body a size is for are used. Each size is compared with your own measurements. Before, only charts that measure the garment counted, and most size guides do not.

### Fixed

- Find clothes says how the search ended: nothing found, not enough clothes to go by, or why it failed. Before, the screen showed nothing in these cases and the button seemed dead.
- The sign that a search is running shows right after the tap and stays until the search ends, also while Komoda tries again.

## [0.10.6] - 2026-12-28

### Changed

- Your own photos no longer stand beside the product picture or the pictures of the shop. They open with "Your photos", on the page of a garment and while you check a new one. A photo that you chose as the main picture stays where it is.

## [0.10.5] - 2026-12-28

### Changed

- The code is written in one plain style: folders named by subject, plain names, no comments, reasons in `docs/`. Nothing changes in the app or in your data. The rules are in `docs/code-style.md`.

## [0.10.4] - 2026-12-28

### Fixed

- The button that closes a sheet takes the tap when the finger slips a little, and so do the buttons at the bottom. Before, a slip of a few pixels counted as pulling the sheet and nothing happened.
- The title and the close button of a long sheet stay in sight while it scrolls. Before, they scrolled away.

## [0.10.3] - 2026-12-27

### Changed

- Photos of you are taken with the camera of your phone, which has its own button for front and back. The camera screen with the outline and the countdown is gone. On a laptop you choose a photo.

### Fixed

- On a phone, a sheet slides down as soon as it is closed. Before, it stood still for half a second and then vanished.
- A sheet that is pulled down stays under the finger and goes on from there when it is let go, quicker after a quick pull. Before, it moved twice as far as the finger and jumped back up first.

## [0.10.2] - 2026-12-26

### Changed

- The assistant answers with a voice that your own server makes, in 31 languages. It is free, and what is read out does not leave your server. The image is about 400 MB larger for it, and while somebody talks the server uses about 600 MB more memory. Without it, a voice of the device reads as before.

### Fixed

- Answers are heard on an iPhone that is on silent. Before, the assistant could stay silent there without a word of why.
- When an answer cannot be read out, the screen says so, instead of listening on as if nothing were wrong.

## [0.10.1] - 2026-12-26

### Fixed

- A price that falls a little every day gives an alert once it is 3% below the price at the start, or at the last alert. Before, it never did.

## [0.10.0] - 2026-12-26

### Added

- The assistant talks back. Speak to it and it answers out loud, then listens again by itself until you say nothing. A tap makes it quiet. What you type is answered in writing only. It uses the voices of your device, so it costs nothing. "Answer silently" under "…" switches it off for a device.
- When you speak, answers are made to be heard: garments by name, choices read out. Say which one you meant, or "undo that", instead of tapping. Typing it works too.
- Komoda says when only one clean T-shirt is left, or none, and the rest is in the laundry: an alert in the evening, and that wash comes first on Today and in Laundry, "for clean T-shirts". Tops for at home and trousers count on their own.
- A second alert when a wash is still in the machine three hours after it finished.
- **Change** on a saved outfit puts other pieces in it, more or fewer. Before, it had to be deleted and saved again.
- **Stain** in a load, at Back home and in the menu of a piece. Pick what made it, and Komoda says how to treat it before the wash. A stained piece hangs instead of going in the dryer, because heat sets a stain. Telling the assistant works too.

### Changed

- Wanted is one list: price alerts, saved finds and clothes to replace stand together with large pictures. **Add** at the top adds to it. Checking a link from a shop takes one line, and on a laptop it stands beside the list.
- In lists, plans, trips, laundry and Try on, a photo of a garment now shows it as large as in the wardrobe, whatever the shape of the photo.
- All settings are on one page. On a phone they stand below Size, Style and Photos under You, so nothing is a page further away.
- Plan starts with today and shows the next seven days, instead of Monday to Sunday. The arrow back shows what you wore in the days before.
- On a phone, **Add** opens with the camera button. Barcode, shop link, receipt and order emails stand below it. While something is being read or waits to be checked, that list is there instead.

### Fixed

- The alert to hang up a wash goes away when you press **Emptied**. Before, it stayed for up to ten hours.
- What was tapped while the server is in trouble waits about 40 minutes for it. Before, it was given up after a little more than a minute.
- An answer that breaks off halfway counts as no connection, so the change is kept and sent again instead of being dropped.
- Changing one piece while two accessories are on, a scarf and a beanie for example, no longer drops one of them. "Wear today" adds a second accessory instead of replacing the first, and a dress takes the place of top and trousers.
- A price pasted as 1,299.00, 1.299,00 or 1,299 is read as 1299 instead of 1.299.
- When a number or a text is over a limit, the message says so in plain words.
- A fault in one screen shows a message with Reload instead of a white page, and the other screens still open. A broken link no longer causes one.
- A photo of the machine's manual that cannot be opened says so instead of doing nothing, and more than 12 pages at once say that only the first 12 were read.
- Changing the washing machine to another model no longer keeps how many kilos the old one holds.
- Emptying the start time of a wash no longer counts it as started at midnight. An emptied time of a planned outfit shows the saved one again.
- Adding several photos to one item says how many were left out, when there is no place for all of them.
- On a trip, Today opens with the style and the outfit the trip has for that day, and shows the trip below. Before, it showed the clothes for at home.
- A trip that is over and was not finished no longer stops the reminders about laundry and the morning outfit. Today and a reminder ask to finish it, because its clothes count as packed until then.
- A day before or after a trip is no longer called Today on its page.

## [0.9.3] - 2026-12-26

### Added

- Before an update changes the database, Komoda copies it to `backups/before-update-….db` in the data folder. The last three copies are kept.

## [0.9.2] - 2026-12-25

### Changed

- Buttons, fields, lists, menus, sheets and messages now come from shadcn/ui and Base UI instead of our own code. They look and work the same, only the title of a sheet stands a little closer to what is below it.
- Another filter, order or search fades in, instead of the old and new clothes fading over each other.
- The buttons of every sheet stand in the same bar at the bottom, and the sheet of a connected tablet has a Cancel button.

## [0.9.1] - 2026-12-25

### Changed

- The code is much smaller, and everything it did it still does. Three small things look different: with a mouse all menu rows have the same height, a list to choose from always opens below its field, and the title of a trip changes its size at the same width as other titles.

### Fixed

- A web page, email or PDF made to crash its reader can no longer bring the whole server down. Only the reader stops, and Komoda says that it could not be read.

## [0.9.0] - 2026-12-25

### Added

- **Sign in without Google.** A new server asks for a name and a password in the browser, and nothing in `.env` is needed any more. The owner adds and removes people in You, Account, People. `SIGN_IN=none` leaves the sign-in out, for a server that only your home can reach: you tap your name and are in. `node server/new-password.ts` helps when a password is forgotten. [How it works](docs/DEPLOY.md#signing-in)
- A server with `OWNER_EMAIL` or `ALLOWED_EMAILS` stays with Google and its list. Nothing has to be changed there.

### Changed

- **Care labels are read once, by the AI model.** Komoda no longer compares that with a second reading of its own, so it always asks you to check fibres and care before a new garment is saved. A temperature that no label has is left out, and you are told.
- **New licence: no commercial use.** Komoda is now under the [PolyForm Noncommercial License 1.0.0](LICENSE) instead of AGPL-3.0. You may still use, change and share it for anything that is not commercial. Versions up to 0.8.2 stay under AGPL-3.0.
- Storage in an S3 bucket now goes through Amazon's own client instead of our own code. Nothing to set up: it finds the same files under the same names.
- The large picture of a garment comes from a ready-made viewer. Pinch, wheel, double tap, swipe and pulling down work as before. It fades in now instead of growing out of the page, and on a laptop one click no longer zooms, two do.
- When the AI service cannot compare a product picture with your photo, the picture is only offered and not shown by itself. Before, simple measurements decided.
- When the AI credit of the server or the limit on its key is used up, Komoda now says that, instead of **Not available right now**. If a second service is set up, it takes over as before.
- **Product pictures, studio photos and try-ons now come from OpenRouter only.** With `OPENROUTER_API_KEY` set nothing changes: the same models draw them. If yours came from fal.ai, FASHN, OpenAI, Gemini or a server of your own, set `OPENROUTER_API_KEY`, and delete `IMAGE_PROVIDER` or set it to `openrouter`. With any other name there are no pictures, so that no photo goes to a service you did not choose. `IMAGE_MODEL`, if you use it, has to be a name from OpenRouter. OpenAI, Gemini and your own server still read and turn speech into words.
- Everything AI now runs through one library, the AI SDK.
- A picture that a server was still waiting for at fal.ai or FASHN during the update is reported as lost. It is not ordered again by itself.
- The database loses the list of what was spent. To go back to an older version, restore the copy from before the update.

### Removed

- **Reading care labels and receipts from a photo without an AI key.** The reader built into the server is gone. Without a key you choose fibres and care by hand; barcodes, shop links, order emails and receipts as text or PDF still work.
- **The assistant without an AI key.** Before, it understood a set of English sentences by fixed rules. Now it needs a key, and so does making or changing a trip by writing. Noting what you wear, wash and plan by tapping works without one as before.
- **The monthly limit**, the share of it for each person, the daily limit of the assistant and the most one answer could cost. Komoda no longer counts money. Set a limit on the key at the service instead: [What AI may cost](docs/DEPLOY.md#what-ai-may-cost). `DRESSER_MONTHLY_BUDGET_USD`, `DRESSER_PERSON_BUDGET_USD` and `IMAGE_PRICE_USD` do nothing any more and can be deleted from `.env`.
- Pictures from fal.ai, FASHN, OpenAI, Gemini and a server of your own. `FAL_KEY`, `FASHN_API_KEY`, `IMAGE_BASE_URL` and `IMAGE_API_KEY` do nothing any more and can be deleted from `.env`.

### Fixed

- With Claude, the assistant no longer fails with **No answer to that** once a conversation has more than ten questions.
- A product picture ordered again right after throwing one away no longer stays at work for ever.

## [0.8.2] - 2026-12-25

### Fixed

- The assistant puts the cursor in its field right with the tap, also the first time and on an iPad held sideways. Before, that came a moment later, when a phone or tablet may keep its keyboard closed.
- On a phone the message with Undo slides to its place when a sheet closes, instead of jumping there.

## [0.8.1] - 2026-12-25

### Fixed

- **Things no longer jump before they move.** Opening another load in Laundry made the page leap there and then slide over it again. Now the page changes in one movement, and a tap half way goes on from what you see. The same was wrong in Wardrobe, in Plan and on Today.
- In Wardrobe another filter, order or search fades in, instead of clothes flying across each other.
- Opening the assistant on a laptop no longer squeezes the page step by step.
- In Plan the old week goes as the new one comes, instead of a black moment between them. The arrow to the next week stays where it is.
- In Laundry the load that is open stays open when another piece goes in, also when a different load is now needed first.

## [0.8.0] - 2026-12-25

Studio photos and the new try-ons were tried with GPT Image 2.5 on an invented person: eight pictures of a T-shirt, a ribbed polo and the four poses. Not yet on anybody real.

### Added

- **Studio photo.** Under You, Photos, Komoda makes one good picture of you from your front and face photos: shot like a model for a shop, in one of four poses, with the same face and build. Make as many as you like, press **Use** on the best one, and try-ons from the front start from it. Each one costs about as much as a try-on, and none is made by itself.
- **Clothes are named in your language.** A shirt from a Polish shop gets an English name and colour, and so do the clothes that are in your wardrobe already. You choose the language in You, General, **Language**; it is English until you do. Names you typed yourself stay. This needs an AI service.
- **The assistant keeps to clothes.** Asked for code, homework or anything else that has nothing to do with clothes, laundry, outfits or packing, it says so in one sentence. When somebody talks it into something else, Komoda ends the answer at the first block of code or after 1500 characters.
- **Limits for each person.** The assistant can cost one person a tenth of the monthly limit in a day, and takes 120 messages in an hour. Everybody but the owner can use half of the monthly limit; `DRESSER_PERSON_BUDGET_USD` changes that.

### Changed

- **Clothes without a shop picture can get a proper product picture**, made by AI from your photo with **Make product picture**: smooth, straight, evenly lit, with a soft shadow, instead of the photo cut out. Its colours are put back to the ones in the photo. A faithful one is shown at once, a doubtful one is only offered, and your photo stays. It costs about 3 cents a garment on OpenRouter, about 6 when it takes two tries. You, General, **Product pictures** makes them by themselves for new clothes. That is off until you switch it on.
- **Cut-outs are gone.** Until there is a product picture you see your photo as you took it, also for clothes you already have. A picture from the shop still comes first and is shown as the shop made it.
- Flat lays are now called product pictures.
- **Try-ons are larger** with GPT Image 2.5, 1360 by 2048 pixels, so faces and cloth are sharper. With the close-ups a try-on costs about 9 cents, up from 6.
- **Try-ons know the cut.** Oversized, relaxed, slim or regular, from the name, your tags and notes or the description, and whether the size is the one you usually wear. An oversized shirt no longer has to follow the outline of what you wear in your photo.
- **Try-ons get the cloth from close up.** Your close-up photo of the fabric goes along. Without one, a piece of the garment's picture does when the cloth has ribs or a weave to show.
- A garment that no shop knows and nothing else names is called what it is, such as "Navy shirt", and marked to check.
- The database gets a new column. To go back to an older version, restore the copy from before the update.

### Fixed

- White prints on dark clothes no longer get grey spots, and black clothes no longer turn brown in a made picture.

## [0.7.0] - 2026-12-25

### Added

- **Several photos of one kind.** When a label is split, photograph every part of it, up to six. They are read together as one label, while adding and later on the page of a garment. Front, back and fabric take more than one photo too.
- **The shop from the number on the label.** For Uniqlo and H&M Komoda opens the page of the product straight from its number. With `ZARA_PICTURES=1` it finds Zara products that way too, in the colour of the label. Only when that fails does it search the web.
- **A label scanned for a garment in the wardrobe** also brings its shop page, price and picture, when the page shows the number on the label. The name, the type and the colour stay as they are.
- While checking a new piece, its shop is shown with a link to the page. When no shop has it, **Not found in shops** says so.

### Changed

- A label without a brand is searched for by the company printed on it and the shape of its number.
- A new label photo no longer takes the place of the one before. A wrong one can be deleted, while checking and under **Photos** of a garment. What the label said goes with it, and the rest is read again.
- **Garments are about as large in every product box**, also when the shop's picture has a wide white edge or is very tall. The box itself no longer turns white under a shop picture.

### Fixed

- Zara and its sister brands print the colour behind the article number, and that kept their own page from being recognised as the right one.
- Without AI, a label on two photos lost whatever was not on the photo with the fibres.
- In Wardrobe a tall picture made its box taller than the others. All boxes have one size now.

## [0.6.0] - 2026-12-25

Claude has not been asked directly with a real key yet, only through OpenRouter.

### Added

- **Claude for reading, OpenRouter for the rest.** `AI_PROVIDER=anthropic,openrouter` with both keys runs the assistant, photos, labels, receipts, manuals and advice on Claude directly, paid from the credit in the Claude Console. Searching shops, pictures and speech stay on OpenRouter. When one account is empty, the other one answers. Komoda asks once more before it sends photos of you, and names both. [How to set it up](docs/DEPLOY.md#ai-services).

### Fixed

- A spending limit set at Anthropic itself was shown as a file that could not be read. It now says **Not available right now**.

## [0.5.1] - 2026-12-25

### Changed

- **Today shows the wash that is in the machine**, when it is ready, and **Emptied**. Until now it offered to start the next load while the machine was still running, and its button marked wet clothes as clean.
- **Today no longer repeats a plan** below the clothes when its outfit is shown above or already on. A tap on the next plan opens that plan.
- Choosing your town from Today happens on Today, not in the settings.
- Of two photos of one garment from the library, the second is taken for the care label, not for the cloth.
- On a saved outfit with a piece in the laundry the button says **See laundry**. It only ever opened the laundry.

### Fixed

- On a phone a message no longer covers the title and Close of an open sheet, and it goes away after 6 seconds, not 9.
- A garment in the wash no longer counts how often it was worn since washing.
- **Install app** no longer lies over **Done packing** and over the buttons for selected clothes.
- The buttons at the bottom of Today and of a trip stay in place at the end of the page.

## [0.5.0] - 2026-12-25

The Shortcut for iPhones has not been tried on a real iPhone yet, and the Android share menu not on a real phone.

### Added

- **Share into Komoda.** Pick Komoda in the share menu of a shop, a browser or your photos. A link goes to **Add** when it is yours, or to **Wanted**, where its price is followed. A photo goes to **Add**. On Android it is there once the app is installed. On an iPhone you add a Shortcut once: You, Connections, **iPhone share menu**. That is there when the server [has the Shortcut](docs/DEPLOY.md#the-share-menu-of-iphones). It gets an address of its own that can only add things, and you can turn it off. [How to set it up](docs/GUIDE.md#from-the-share-menu).
- **Polish fabric and care**, on the pages of shops, on care labels and on receipts: "80% wełna, 20% poliamid", "Prać ręcznie", "Nie suszyć w suszarce". Fabric, care and colour are now also read on the pages of Reserved, where they were missing.
- **Orders and receipts in Polish** are read without an AI service too: colour, size, count, price, date and order number, and which mails are about an order, a return or a cancellation.

### Fixed

- Care labels: a line under the tub and the dots in the iron are no longer missed now and then, percentages are not turned round when one language on the label is misread, and a label with both "M" and "UK 38" no longer asks which one it is.
- A sweatshirt on a Pinterest board was taken for sweatpants, and clothes shown beside a person for part of the outfit.
- A question to the assistant that the AI service refused no longer counts towards the monthly limit.

## [0.4.0] - 2026-12-25

### Added

- **Drawings where a page is empty**: a komoda with open drawers when there are no clothes, with folded piles when all is clean, with a suitcase before a trip. They are also on the sign-in page, in the first start, on the wall and when the server can't be reached.

## [0.3.0] - 2026-12-25

**Not tried with real AI models yet**, only against stand-ins: reading the looks of a board.

### Added

- **Works offline.** Komoda opens at once and shows all your clothes with pictures and care labels, your outfits, laundry, plans and trips, also when the server or the VPN is off. What you wear, wash, pack, plan and save goes on, is kept on the device and is sent later with the time at which you did it.
- **Install:** the steps for Firefox on Android and on Windows. The [guide](docs/GUIDE.md#on-your-phone-and-computer) has every device.
- **Follow a Pinterest board.** Paste the link of a public board under You, Style, **Looks you like**. Komoda looks once a day for new pins and reads the clothes in them. What repeats becomes part of your taste, and outfits, finds and advice follow it. What you said yourself always comes first, and a like you remove does not come back. **Unfollow** takes it all back. Only words and colours are kept, never the pictures. Needs a service that reads.
- **Wear this look.** The looks of the board are in Wardrobe, **Outfits**. Tap one to see it made from your own clean clothes, with what stands in for what. **Find** looks in shops for a piece you don't have. Putting a look together asks no AI and costs nothing.
- **Motion:** pages, sheets, lists and pictures move the way they do in the apps of a phone. A sheet is pulled down to close it and a message is pushed up. The picture of a garment grows into its page, and a photo in full screen follows the finger. Whoever asks their device for less motion gets short fades.
- **Shops that keep servers out**, such as Zara, H&M and Zalando: with a key of Channel3 on the server, links, price alerts and finds get the name, price, sizes and stock there. `ZARA_PICTURES=1` adds pictures of Zara products. [How to set it up](docs/DEPLOY.md#shops-that-keep-servers-out).
- **Polish names** of products give the kind of garment, its colour and its pattern: "Czarne spodnie jeansowe w paski" are black striped jeans. Fibres and care in Polish are not read yet.

### Changed

- **Dresser is now called Komoda**, Polish for a dresser. Only the name you read has changed. The repository, the image, the settings in `.env` and your data keep theirs, and older backups can still be restored. On a phone where the app is installed already, the old name may stay under the icon until you remove it and add it to the home screen again.
- The app starts from what it last knew instead of waiting for the server.
- When the server does not answer, a button says so after a few seconds. Before, nothing happened for a long time.

### Fixed

- On very small phones the plus in Wardrobe lay over the button to You.
- On the packing list, clothes showed through between **Done packing** and the tabs.
- The page with which Zara checks visitors is recognised. Komoda said that there is no product on it, instead of that Zara keeps servers out.

## [0.2.1] - 2026-12-25

Most of this version cannot be seen: the code of the screens and of the server was put in order. Nothing has to be set up again, and the data stays as it is.

### Fixed

- **Weather:** with two long spells of rain on one day, Today said that it rains from the first to the last hour.
- **Town:** when a search failed, Save could take a town of the search before.
- A link, a picture address or an ntfy address with a stray "%" is read instead of failing.
- A page that was opened just before the server restarted could end on the browser's error page.
- "White shirt" from a shop without a brand kept the name of the shop behind it.
- **Assistant:** a first message that got lost on the way can be sent again. "at 9 next to Monica" is no longer taken for a Monday, and a trip is never left without a time.
- A backup with a trip that has no real place on the map is refused, instead of stopping the server later.
- **Budget and shops:** a 41st shop is no longer sent without being shown.

## [0.2.0] - 2026-12-24

Everything looks new and has moved into four tabs. Your clothes, photos, plans and settings come along by themselves. Copy the data folder before you update all the same: an older version can't open the database after this one has.

**Not tried with real AI models yet**, only against stand-ins:

- **Finds**, a whole search from start to end. Its search and its comparison were each tried on their own.
- **Try on** with the new models, and the check of its colours.
- Making a flat lay from start to end. The picture models were compared by hand on real garments.
- **Read my photos**, **Advice** and **Looks you like**.
- Looking for a picture of the garment in other shops, and reading a whole care label of any brand but one. One real garment was found by its label.
- What is new in the assistant since its first tests: remembered sentences, names for garments, your style profile.

A search for clothes, a try-on and a flat lay only start when somebody asks for them. What you switched on yourself, such as the calendar, order emails and price alerts, can put small questions to the model on its own. All of it stops for the month at `DRESSER_MONTHLY_BUDGET_USD`.

### Changed

- **Four tabs** instead of six: Today, Wardrobe, Laundry and Plan. **You**, the person at the top right, has your sizes, style, photos and settings. On a phone the assistant is in the middle of the bar at the bottom. Old links and alerts still open the right place.
- **Wanted**, a tab of the wardrobe, takes the place of Shop: check a piece from a shop link, watch its price, and keep a list of what to replace. **Bought it** adds it to your clothes. The search for clothes that go with yours is there too, under **Finds**. It starts when you press **Find clothes**, never by itself.
- **Today** is one screen: what you wear or could wear, the weather in one line, the next wash and the next plan. On a laptop the clothes are on the left and everything else is on the right.
- **Back home** asks once, with every piece already sorted into **Keep** or **Laundry**. Coats, shoes and accessories stay in the wardrobe without a question. The four buttons under each piece are gone.
- A tap on a piece changes it.
- With an OpenRouter key and no `IMAGE_MODEL`, shop finds are tried on with Muse Image 2, at about a cent a picture instead of six.
- **Care labels** are read whole: both sides or several pages, the rules in words such as "wash inside out", and where it was made. The laundry follows these rules: what has to be washed separately gets a load of its own, and what has to dry flat stays out of the dryer.
- Reading labels, searching for products and describing clothes use smaller, cheaper models. `AI_MODEL` still sets one model for everything.
- **Flat lays** keep the garment's colour, cloth and details much better. On OpenRouter they use Seedream 5.0 Flash when `IMAGE_MODEL` is empty, so remove that line from your `.env`. A picture that got something wrong is made once more with the mistake named.
- A garment with a shop picture is never redrawn, and flat lays are no longer made by themselves unless you switch that on.
- A lamp or window that makes one side of a photo brighter is evened out in the cut-out.
- **Wardrobe** shows a piece beside the list on a laptop and in a sheet on a phone, with **Wear today**, **Laundry** and what it goes with. **Details** has the rest: materials and care first, then fit, price and notes. Filters are buttons, and colours are picked by eye.
- **Plan** is a week, and a day can hold several outfits, each with its own time. Past days show what you wore. **Plan** adds an outfit by hand, **Trip** starts a trip with the assistant.
- **Laundry** opens the load that is needed first, with everything to set on the machine in one list and what to do with each piece. **Emptied** and **Put away** say how far it is, also when you are earlier than the clock. While the machine runs, the other loads say when it is free.
- **Machine** is a page: the washing machine, the dryer, wash days and all programmes. A figure that is not certain has **Right** and **Change** beside it.
- **A trip** shows every day in pictures with the packing list beside it, and what has to be washed before you go.
- **Edit** is a page of its own.
- **Try on** is a page of its own: the pieces, which side you want to be seen from, then the picture with the fit beside it, **Keep** and **Wear this**. It says who gets your photo before anything is sent, and it no longer shows your own photo.
- **You** is a list, and every part of it a page: size, style, photos and each group of settings. Usual sizes are typed in directly, and the clothes that fit best are shown as pictures.
- An outfit that you skipped with **Different outfit** on two days is not offered again for a month.
- Outfits look at colours together: strong colours that fight are kept apart, hats, scarves and second colours count, and a big print stays out of smart outfits.
- **Real pictures first.** The shop's picture of the garment alone is the main one, also for a garment you photographed yourself. If the shop only shows it on a model, other shops are looked at. A picture is only made by AI when there is no real one that will do.
- **The tablet** has a new layout, wide and upright. The clock, the weather and one wash are always in sight, and the buttons are larger. A tap on the clock opens its own page: who it shows, **Night**, and **Leave tablet view**. The code is typed on large keys, and you can name a tablet when you connect it. Without a connection it says since when.
- **Add clothes** has all five ways at the top: photos, barcode, shop link, receipt and order emails. What was found from any of them is one list, **To review**, with **Save** beside each piece and **Save all**. On a laptop a piece or a way opens beside the list.
- **The first start** has the same plain look as the rest, one question to a page, and ends with three ways to begin: your own clothes, order emails or the sample wardrobe.
- **Signing in, loading, an empty wardrobe and a server that can't be reached** have screens of their own. The last one tries again by itself.

### Added

- **Finds** looks at the pictures of the clothes you wear most, searches shops for similar ones in your size, and compares the pictures before it shows you anything. You can stop it. **Not this** asks why, and after two answers with the same reason it looks less for such things.
- **Your style**, at the top of You > Style, says how Dresser would describe what you wear. **Correct** replaces it with your own words.
- **Advice** looks at your clothes too, and says which of them work on you and which work less. Finds are compared with all of that in mind.
- **Read my photos**, at the first start and under You > Style, finds your skin, hair and eye colour in your selfie and your build in your full-length photo. The screen names the service that gets them before you press. Nobody has to pick their own skin colour any more; **Change** is there to correct it.
- **Looks you like**, under You > Style: add pictures, and Dresser says what they have in common and how to wear that. The pictures are read once and not kept.
- The first start has a step for what you like to wear. You can skip it, like the others.
- **The assistant** knows more: the laundry and its deadlines, every programme of your machine, its manual page by page, what you wore, your sizes, and what a garment cost. It also knows which page you are on.
- Garments are found by what stands on them, such as "the Google shirt".
- Ask the assistant what suits you. It answers from your style profile and from what the stylist said about your clothes.
- Tell the assistant what you call a garment, "I call the black tee my concert shirt", and it is found by that name. The names are under **Edit**.
- The assistant can remember a short sentence about you when you tell it. Every one can be undone, and they are listed in **You > Settings** and part of the backup.
- Its answers can have buttons to tap, and show how to wash something on your machine as a card.
- A series such as "PerfectCare 600" is not one washing machine. Dresser now shows its models and asks which one is yours.
- **Saved outfits**, a tab of the wardrobe. **Save outfit** on Today, or from what a piece goes with. Each one says whether everything in it is clean. They are in the backup too.
- What a piece goes with opens as an outfit to wear, save or try on. What you really wore comes first.
- **Try on** starts from an outfit on Today and from a single piece as well.
- **The product behind a label.** With a model that searches the web, a photo of the care label or its QR code is enough to find the garment in a shop, with its name, price and picture. It is only taken as found when the shop's page shows the number on the label. Otherwise you choose.
- Every garment gets short labels, such as the lettering on it, so that you can talk about "the shirt that says Google".
- The filter **Does not fit** in the wardrobe.
- A try-on says when a garment came out in another colour. **Try again** then goes to another picture model.
- The tablet says when the machine is done, what goes in the dryer and what to hang. **Emptied** tells Dresser that somebody took it out.

### Fixed

- In Safari the page did not react for some seconds while many drawings of the sample clothes appeared at once.
- With an OpenRouter key, some manuals that the search had found were thrown away, and the machine said **No manual found**.
- Answers of the assistant through OpenRouter cost less: the instructions are no longer charged in full at every step.

## [0.1.1] - 2026-12-22

### Fixed

- The sign-in link from the server names the port in `DRESSER_PORT`. It always said 8080. Fetch `compose.yaml` again if you set that variable outside `.env`.

## [0.1.0] - 2026-12-22

The first public version.

Google sign-in, Gmail, Google Calendar, storage buckets and all AI services have only been tested against stand-ins, not with real accounts and keys.

### Added

- **Today:** a day at home as the starting point, with clothes that stay on until you change them. Five styles for going out, with an outfit for the weather from your own clothes. A tap for each piece says whether it is worn again, goes on the pile, in the laundry or in the wash.
- **Laundry:** loads by care label, material and colour. With your own washing machine and dryer on file, each load says which programme, temperature and spin to select and how to dry. Wash days, and a time to start by when something is needed.
- **Plans and trips:** made by writing a sentence. An outfit for each day, the weather there, a packing list, and what has to be washed before.
- **Adding clothes** by photo, barcode, link, receipt or order email. Photos are checked and cut out on the server, and care labels are read there.
- **The assistant** in a sidebar on every page, by text or speech. It works by fixed rules in English, and with a language model when one is set up.
- **Fit and style:** sizes compared in centimetres, colours and shapes that suit you, and a check of a shop's size chart.
- **Shop:** price alerts, and with an AI service a search for clothes that suit you.
- **With an AI service:** naming clothes in photos, descriptions, flat lays, pictures of you wearing something, reading the manual of your washing machine, advice on your style. One monthly limit for everything that costs money.
- **A tablet view** for the wall, for one person or several.
- **Several people** on one server, each with a wardrobe of their own. Sign-in with Google or with a link from the server, only for addresses on a list.
- **Alerts** on the phone, and installing as an app.
- **Prices** in one currency of your choice.
- **Backup:** a download with all facts and pictures, a way to restore it, and a copy of the database every night.
- **Pictures in a bucket** of your own, such as Cloudflare R2, instead of on the server.
- **A Docker image** at `ghcr.io/wiz1991/dresser`, and compose files with and without HTTPS by Caddy.

[0.24.8]: https://github.com/Wiz1991/komoda/compare/v0.24.7...v0.24.8
[0.24.7]: https://github.com/Wiz1991/komoda/compare/v0.24.6...v0.24.7
[0.24.6]: https://github.com/Wiz1991/komoda/compare/v0.24.5...v0.24.6
[0.24.5]: https://github.com/Wiz1991/komoda/compare/v0.24.4...v0.24.5
[0.24.4]: https://github.com/Wiz1991/komoda/compare/v0.24.3...v0.24.4
[0.24.3]: https://github.com/Wiz1991/komoda/compare/v0.24.2...v0.24.3
[0.24.2]: https://github.com/Wiz1991/komoda/compare/v0.24.1...v0.24.2
[0.24.1]: https://github.com/Wiz1991/komoda/compare/v0.24.0...v0.24.1
[0.24.0]: https://github.com/Wiz1991/komoda/compare/v0.23.6...v0.24.0
[0.23.6]: https://github.com/Wiz1991/komoda/compare/v0.23.5...v0.23.6
[0.23.5]: https://github.com/Wiz1991/komoda/compare/v0.23.4...v0.23.5
[0.23.4]: https://github.com/Wiz1991/komoda/compare/v0.23.3...v0.23.4
[0.23.3]: https://github.com/Wiz1991/komoda/compare/v0.23.2...v0.23.3
[0.23.2]: https://github.com/Wiz1991/komoda/compare/v0.23.1...v0.23.2
[0.23.1]: https://github.com/Wiz1991/komoda/compare/v0.23.0...v0.23.1
[0.23.0]: https://github.com/Wiz1991/komoda/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/Wiz1991/komoda/compare/v0.21.2...v0.22.0
[0.21.2]: https://github.com/Wiz1991/komoda/compare/v0.21.1...v0.21.2
[0.21.1]: https://github.com/Wiz1991/komoda/compare/v0.21.0...v0.21.1
[0.21.0]: https://github.com/Wiz1991/komoda/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/Wiz1991/komoda/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/Wiz1991/komoda/compare/v0.19.3...v0.20.0
[0.19.3]: https://github.com/Wiz1991/komoda/compare/v0.19.2...v0.19.3
[0.19.2]: https://github.com/Wiz1991/komoda/compare/v0.19.1...v0.19.2
[0.19.1]: https://github.com/Wiz1991/komoda/compare/v0.19.0...v0.19.1
[0.19.0]: https://github.com/Wiz1991/komoda/compare/v0.18.2...v0.19.0
[0.18.2]: https://github.com/Wiz1991/komoda/compare/v0.18.1...v0.18.2
[0.18.1]: https://github.com/Wiz1991/komoda/compare/v0.18.0...v0.18.1
[0.18.0]: https://github.com/Wiz1991/komoda/compare/v0.17.1...v0.18.0
[0.17.1]: https://github.com/Wiz1991/komoda/compare/v0.17.0...v0.17.1
[0.17.0]: https://github.com/Wiz1991/komoda/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/Wiz1991/komoda/compare/v0.15.1...v0.16.0
[0.15.1]: https://github.com/Wiz1991/komoda/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/Wiz1991/komoda/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/Wiz1991/komoda/compare/v0.13.4...v0.14.0
[0.13.4]: https://github.com/Wiz1991/komoda/compare/v0.13.3...v0.13.4
[0.13.3]: https://github.com/Wiz1991/komoda/compare/v0.13.2...v0.13.3
[0.13.2]: https://github.com/Wiz1991/komoda/compare/v0.13.1...v0.13.2
[0.13.1]: https://github.com/Wiz1991/komoda/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/Wiz1991/komoda/compare/v0.12.1...v0.13.0
[0.12.1]: https://github.com/Wiz1991/komoda/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/Wiz1991/komoda/compare/v0.11.5...v0.12.0
[0.11.5]: https://github.com/Wiz1991/komoda/compare/v0.11.4...v0.11.5
[0.11.4]: https://github.com/Wiz1991/komoda/compare/v0.11.3...v0.11.4
[0.11.3]: https://github.com/Wiz1991/komoda/compare/v0.11.2...v0.11.3
[0.11.2]: https://github.com/Wiz1991/komoda/compare/v0.11.1...v0.11.2
[0.11.1]: https://github.com/Wiz1991/komoda/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/Wiz1991/komoda/compare/v0.10.6...v0.11.0
[0.10.6]: https://github.com/Wiz1991/komoda/compare/v0.10.5...v0.10.6
[0.10.5]: https://github.com/Wiz1991/komoda/compare/v0.10.4...v0.10.5
[0.10.4]: https://github.com/Wiz1991/komoda/compare/v0.10.3...v0.10.4
[0.10.3]: https://github.com/Wiz1991/komoda/compare/v0.10.2...v0.10.3
[0.10.2]: https://github.com/Wiz1991/komoda/compare/v0.10.1...v0.10.2
[0.10.1]: https://github.com/Wiz1991/komoda/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/Wiz1991/komoda/compare/v0.9.3...v0.10.0
[0.9.3]: https://github.com/Wiz1991/komoda/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/Wiz1991/komoda/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/Wiz1991/komoda/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/Wiz1991/komoda/compare/v0.8.2...v0.9.0
[0.8.2]: https://github.com/Wiz1991/komoda/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/Wiz1991/komoda/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/Wiz1991/komoda/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/Wiz1991/komoda/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/Wiz1991/komoda/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/Wiz1991/komoda/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/Wiz1991/komoda/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Wiz1991/komoda/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Wiz1991/komoda/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/Wiz1991/komoda/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/Wiz1991/komoda/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/Wiz1991/komoda/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/Wiz1991/komoda/releases/tag/v0.1.0
