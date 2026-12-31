# What the data means

The types are in `packages/domain/types.ts`, the tables in `apps/server/database/schema/`. This says what a name alone does not. Moments are milliseconds, sizes are centimetres.

### Occasion

The style of an outfit. The name is from the time when people chose an occasion.

### CareRule

What a care label says in words, beside its symbols. The words for each are in `packages/domain/laundry/care-rules.ts`.

### GarmentLabels

What somebody could say to point at a garment, sorted by what it is about. Written from its pictures, for finding it again. Never what it is made of: that is `comp`.

- `says`: lettering that can be read in full, as printed
- `logos`: marks of brands and companies, by name
- `shows`: pictures and prints: "smiley face"
- `shade`: how the colour is said aloud: "washed black"
- `surface`: what the surface looks like: "ribbed"
- `wear`: signs of use: "cracked print"
- `details`: cut and parts: "crew neck"
- `kinds`: other everyday words for it: "band tee"

### GarmentFit

Garment measured flat. chest, shoulder, length, sleeve, hem are flat widths or lengths. waist and hip are full circumferences.

### Source

Where a fact came from. 'guess' is always shown to the person as unconfirmed.

### ItemPhotos

- `labelMore`: the other pages of the same label
- `more`: originals, never altered
- `cut`: real pixels, background removed; never shown, only to measure the colour and to draw from
- `flat`: product picture made by AI
- `shop`: picture from the shop page
- `worn`: the shop only has pictures of somebody wearing it. shop is then cut to the garment, more has the shop's other pictures, and flat the garment taken off that person by AI. busy: that is being made; later: once it is in the wardrobe
- `shown`: which one the wardrobe shows; default: flat, else shop, else front. 'cut' is from before and counts as none

The page of a garment shows `flat` and the pictures of the shop. What the person photographed is behind "Your photos" then, unless it is the main picture. State sends `shopPictures`, the ones in `more` that came from a shop.

### Worded

`from`: as the shop wrote it. Counts only while the garment still says `to`.

### Item

- `origin`: the country it was made in
- `f`: dressiness 1 (sofa) to 5 (black tie)
- `warm`: clo, overrides the type default
- `look`: what it looks like in one plain sentence, so that it can be found by talking about it
- `labels`: {} when there was nothing to say
- `words`: the name and colour that Komoda put into the language of the person
- `calls`: what the person calls it: "my Berlin shirt". Only ever from the person
- `styles`: the styles it belongs to, overrides the rule for its type
- `after`: where it goes after wearing, overrides the rule for its type
- `swing`: times in a row the person chose differently: + kept a piece meant for the laundry, - washed a piece after one wear
- `washMin`: how long the programme runs, when the machine's manual says so
- `wears`: since the last wash
- `art`: the drawing used when there is no photo

### Fabric

What a programme is made for, in the words of Komoda. 'hand': the manual says it is safe for things labelled hand wash.

### Dryness

How dry a drying programme leaves things. time: it runs as long as one sets it.

### Programme

One programme of a washing machine, a washer-dryer or a dryer. `name` is what is printed on its panel.

### Machine

A washing machine, a washer-dryer, or a dryer that stands beside one.

- `models`: what was typed is a series: its models, to choose from

### SavedOutfit

Clothes somebody wants to find again as one outfit.

### Trip

weather: what the app looked up; set: which of temp and rain the person typed instead

### TripHow

What was said about a trip besides place and dates. Days count from 0.

- `what`: what happens on a day, in the words of the person: "Hiking"
- `sky`: the forecast day by day, where it reaches that far. temp is how a day outside feels; key: skyKey() of the trip it was made for

### Did

What happened to a piece after wearing it: on again tomorrow, back with the worn ones, in the basket, or in the machine now.

### Outing

One outfit of today. There can be several: work, dinner, at home. The last one without `end` is on now.

- `passed`: pieces that were offered or worn first and left for this outfit. Komoda learns from them when the outfit is put away.

### Tone

Colour families, coarse enough to say aloud.

### StyleRule

One thing the person said about their own clothes. Every field that is set has to match.

- `from`: Read from pictures of looks they like or from the board they follow, not said by them.

### LikedLooks

What pictures of looks somebody likes say about their taste. The pictures themselves are not kept.

- `pictures`: How many pictures it was read from, all rounds together.
- `onYou`: How to wear that with this build and colouring.

### LookPiece

One garment in a picture of a look, as a model saw it.

- `colour`: as people say it: "washed black"

### SavedLook

A picture somebody saved on their board, and what is worn in it. The picture itself stays with Pinterest.

- `about`: The whole look in a few words.

### LookBoard

The public Pinterest board that is followed. What it says about their taste is in `look.board`.

- `reading`: New pictures are being read.
- `problem`: gone: not there any more, or private. away: it could not be read the last time.
- `looks`: Newest first.

### Look

What a stylist would look at. Colours are hex. Everything is optional, set or confirmed by the person, and only used where it is known.

- `seems`: year; how old others think they are
- `build`: overrides what the measurements say
- `tones`: -1 to 1, from comparing colours next to their own face
- `board`: the same, read from the board they follow
- `derived`: only on tablets, in place of the measurements and the birth year, so they pick the same outfits

### Advice

A round of advice by a model. The pieces go through the same rules as every other idea.

- `suits`: Shapes, cloth and colours that work on this person, and those that do not, in a few words each.
- `pieces`: What was said about single pieces they own.

### BodySide

A side of the person that they photograph themselves.

### BodyPhoto

- `kind`: studio: made by AI from the others and chosen by the person. Try-ons start from it; nothing is read from it.

### Settings

- `warm`: personal clo offset, learned from feedback
- `likes`: -4 to 4 for each piece, learned from what was worn instead of what. Fades with each new choice

### Draft

Something found but not yet in the wardrobe. Everything that is added goes through a draft.

### PictureCall

One paid order at a picture service. Kept so that a restart picks the order up again instead of paying twice.

- `closed`: All pictures ordered together with this one are here or lost. None of them is ordered again.
- `checked`: What checking each picture found. It is paid for too, so it is kept for a job that runs again. Null: it could not be checked.

### CheckedVersion

A made picture with what a next version should do better.

### TryOn

- `ids`: empty: a studio photo of the person, not clothes (packages/domain/photos/studio.ts), unless there is a `product`
- `product`: something from a shop that is not owned, worn with the clothes in `ids`; a copy, so that it stays when the find or the price alert goes

### Refusal

Why somebody did not want a find.

### Deal

Something found in a shop that would go with what is owned.

- `image`: a media id
- `inStock`: the wanted size; unknown when the shop does not say
- `verified`: the shop's own page confirmed both the price and the size
- `priceConfirmed`: the price comes from the shop's own page
- `found`: when it turned up
- `item`: what it is, enough to try it on; stays with a discarded one, to learn from
- `reasons`: why it suits this person
- `with`: own pieces it is shown with

### WatchedProduct

A price alert as the screens get it.

- `item`: what its title says it is, worked out for every answer and not stored

### FindsInfo

What a search for clothes knows about somebody's style, for the screens Wanted and You.

- `last`: found: missing when it was stopped or failed

### ShopPage

What the page of a shop says about one product, before it is owned.

### Watch

image: a media id; inStock: the wanted size, unknown when the shop does not say; prices: one entry each time the price changed, oldest first, for the line on the screen

### Rates

How much of each currency one euro buys.

### Sky

What the sky does besides temperature. Missing in forecasts from before this was kept. code: WMO weather code; chance: of rain, in percent; wind: km/h.

### State

- `stale`: set by the service worker when this is the last known copy
- `rates`: day: today's outfits; again: to wear again next; wearing: what is on now, out of `day`; log: last 60 days
- `who`: whose state this is; when it changes, everything on the screen belongs to somebody else
- `me.way`: how people get in, when it is not with Google
- `me.bodyConsent`: only for people who signed up themselves, whether they let Komoda keep photos of them and their colours
- `can`: what this deployment can do with AI; a screen leaves out what is not there
- `can.read`: read photos, receipts and labels, and give advice
- `can.speak`: read an answer out with a voice of its own

### ChatCard

What stands under an answer, drawn from the state as it is now: a trip, an event, garments, outfits, or something new that is being looked up.

### ChatDone

Something that was done, with the way back. `was`: garments that are gone, as they were.

### ChatAsk

"Which one?": nothing happens before somebody has tapped a picture in every group. The server knows what is to be done then.

### ChatPart

One message as it is kept and shown. `step` only travels while an answer is made: what is being done right now.

### Changed

Every change returns this. `undo` can be posted to /api/undo/:token for ten minutes.
