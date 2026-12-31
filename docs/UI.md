# How the screens look and read

Komoda should feel like a regular clothing store: white, black, clothes on white, few words, quick controls. How the code is put together is in [ARCHITECTURE.md](ARCHITECTURE.md).

Sources: Uniqlo, Everlane and Arket product pages; Apple HIG (Writing, Buttons); Vercel Web Interface Guidelines; Shopify content guidelines.

## Text
1. If the screen works without a sentence, delete the sentence. No intros, no explaining what a screen is for, no reassurance.
2. Never show an assumption or a missing setting as content. Unknown weather: show no weather. Only Today offers one line to choose the town. Unknown price: leave the row out. Never "assumed", "not known yet", "unconfirmed", "no price yet".
3. Setup requests live in Settings and in the one screen that cannot work without them. Never as a stray link.
4. Titles are nouns: "Laundry", "Black jeans". Not sentences, not questions, no "your"/"my".
5. Buttons are one or two words, verb first: "Wear this", "Start wash", "Save", "Add photo". The same action has the same word everywhere (list below).
6. Status is one to three words: "Clean", "Worn", "In laundry", "Washing", "Dry Thu morning", "Away". When something is dry is an estimate, so it is a part of the day, always from `getDryingText` or `formatDryTime` in `packages/domain/src/laundry/availability.ts`.
7. Numbers are digits. Dates: "Today", "Tomorrow", "Thu 24 Dec". Times: "14:00". Units after a space: "12 °C" is written "12°".
8. Sentence case. No full stop on labels, statuses and single-line notes. No exclamation marks.
9. Help text only under a field whose format is not obvious, and only one line. Prefer an example as the placeholder.
10. Empty: a drawing of the komoda, a title of up to four words and one button. Never a blank page. Without clothes, Today and Wardrobe show `<FirstOutfit>` instead: the outlines of an outfit to fill in, the next piece to photograph, and a link to the other ways to add.
11. Errors say what went wrong, if it is not plain, and what to do: "Add a sharper photo", "Couldn’t read this. Fill it in yourself." Never start with "That" and always say who can’t: "This server can’t read photos", not "Photos cannot be read here".
12. Detail that some people want (why this outfit, where a fact came from) goes in a closed `<Folded>` or an info popover, never in the way.
13. Short, but whole: a sentence keeps its subject and its verb. "Takes about 1 minute. You can leave this page.", not "About 1 minute. You can leave."
14. In sentences: can’t, doesn’t, isn’t, with the curly apostrophe.
15. Say where a setting is by the names on the screen: "You, Connections", never "Settings".

One word for one thing: **item** for one garment (never piece, garment or thing), **photo** for what somebody took, **picture** for what comes from a shop or was made (**AI picture**), **alert** (never notification), **suggestions** (never finds), **scan** (what Komoda does with a label or photos of the person), **material** (never composition).

Words: Wear, Keep (worn, but fine to wear again, and all coats and shoes), Laundry (goes in the basket), Start wash, Emptied (the machine), Clean, Home (the clothes for at home), Wear this, Different outfit, Back home, Take off, Put away, Change (one piece of what is on or shown), Swap (the same in a plan), Shuffle (the rows of a new outfit), New outfit, Try on, Wanted, Look up (something from a shop), Suggestions (clothes Komoda found in shops), Price alert, Replace, Bought it, Trip, Plan, Add, Edit, Change (a plan, by talking), Delete, Save, Cancel, Done, Undo.

## Layout
1. One primary (black) button per view, normal size. Everything else is outline, ghost or an icon. Never full width on a laptop.
2. Buttons are 36 px high with a mouse, 44 px on touch (`Button` does this). Never bigger, except on the wall tablet.
3. Clothes lie together on one white surface: `<Stage>` (`components/stage/OutfitStage.tsx`) for an outfit or a load, `bg-tile` for a single piece. What stands on it has light colours in both themes. In Wardrobe each picture has its own `bg-tile` and the page between them stays the page, never one big white surface. The first outfit to fill in has the class `bare`: inside it `stage` and `bg-tile` have the colour of the page. `<GarmentPicture>` shows the product picture without its white, a photo as it is; on a dark page it gets a thin light edge so that black clothes stay visible. A plain `<img>` of a garment gets the class `garment` for that edge, and a drawing of black lines gets `line-drawing`. Below it name (14 px) and one muted line, only when it says something. Controls stand on the page itself, not on that surface. What changes the outfit as a whole may stand on it.
   A single garment that opens something, in a row or a list, is a small picture on `bg-tile`.
4. Group with space and one hairline. No cards in cards, no coloured panels, no shadows except dialogs and menus.
5. One size of heading per level: page 24 px medium, section 16 px medium. Text 14 to 15 px. Muted text for the second line only.
6. Colour only for meaning: red for delete and overdue, green tick for fits. Always with a word or icon.
7. Icons: lucide, 1.5 stroke, 18 to 20 px. An icon alone needs an `aria-label` and a tooltip title, and only for things everyone knows (close, search, settings, more).
8. Content starts at the top. No heroes. Rare actions go in a "…" menu.
9. Use `components/ui/*` and Tailwind classes. No new CSS files. These are the shadcn/ui components on [Base UI](https://base-ui.com) in the look of Komoda: what opens, traps the focus, follows a finger or listens to the keyboard comes from the library, never write it again.

## Motion
Something moves to show where it comes from, where it goes and what a finger has done. Nothing moves only to look good, and nobody waits for it: what is new can be used while it still arrives.
- **Springs:** everything uses one of the four in `theme.css`, each with its time. `--move`: a mark, a row, something small. `--snap`: a switch or a tick, the only one that overshoots a little. `--page`: a page. `--sheet`: what comes from an edge. Code reads them with `getSpring()` from `lib/motion/play.ts`.
- **Pages** (`apps/web/src/app/transition-kind.ts` says which, `apps/web/src/app/page-transition.ts` moves them): the four tabs fade, a page further in comes from the right and leaves to the right. On a laptop pages only fade. The picture of a garment grows into its page and shrinks back: put `{...getPictureName(item.id)}` on the box around a picture that opens it. When the browser has moved the page itself, as Safari does with a swipe, nothing moves a second time.
- **Sheets** come from the bottom of a phone and are pulled down to close; in the middle of a larger screen they grow a little. `Sheet` is the Drawer of Base UI and does all of it. The way out in `theme.css` goes by `data-slot`, because a class with a variant, such as `max-sm:animate-sheet`, is another name than `.animate-sheet`. The Drawer moves the sheet with `transform`, so never move it with `translate` as well. It takes six pixels of movement for a pull, on a button too, and then no press comes of it: a button that must not fail gets `data-base-ui-swipe-ignore`.
- **A page that changes** takes its final shape at once: what is where, how high it is and how far the page is scrolled. Only then does everything slide from where it was seen to its new place, all with one spring (`lib/motion/moving.tsx`). So never animate a height, a margin or the scroll position, and never scroll step by step: set the scroll position in a layout effect of the same change. A press half way is fine, the movement goes on from where things are seen.
- **What goes:** React takes it out at once. For what stands by itself, such as a sheet, `ref={keepForExit}` puts it back for the way out, which `theme.css` describes under `data-leaving`; in the middle of a page the parts below do, all from `lib/motion/moving.tsx`. Nobody can press it. Never keep something in the state only to animate it.
- **Lists** that change while somebody looks: `<MovingList>` instead of `ul`, `<MovingGrid>` for a grid. The children need keys. A few that come or go slide and fade. Another filter, order or search is another list and fades in, because nobody can follow twenty clothes that cross each other. Lines between rows that open belong to the row below (`LoadList`).
- No library does this: `motion` and auto-animate measure where things are on the page, so they leap when the page is scrolled in the same change.
- **What opens** in the middle of a page goes in `<Reveal>`. One of a row, such as a week: `<Passing>`. A change that gives the whole page another shape, such as the assistant beside it: `fadePage()`.
- **Choices:** the mark slides from one to the next by itself: `slides` on the row, with `slides-line` for a line under it.
- **Under the finger:** `press` for buttons, `press-picture` for a card, `press-row` for a row of a list. `Button` has it already.
- **Less motion:** whoever asks their device for it gets short fades. CSS does that by itself; code asks `isCalm()`.
- Move only `transform`, `translate`, `scale` and `opacity`. `Folded` and `details` are the exceptions, and the `top` of the message, which stands by itself.

## Talking
- Answers are one to three short sentences of plain text; everything that can be seen is on the card under them, and a card stands only once, under the last answer about it. While it works it says with what ("Checking the weather in Lisbon"). No name, no face, no greeting.
- What was done is a row with the pictures, one or two words ("At home", "Deleted") and Undo. When it is not certain which garment is meant: "Which one?" ("This one?" for a single picture) and pictures to tap.
- All of it is in `features/assistant`: `<Conversation>` has the messages, `<AnswerCard>` picks the card for an answer, `CardParts.tsx` has what the cards are made of.
- Out loud: `<TalkBar>` stands in the place of the field, one button 96 px high that is found without looking. The lower drawer of the logo on it opens with the voice of the person, moves slowly while it works and lightly while it speaks; a word beside it says the same. Every state has a sound too (`sound.ts`), because nobody may be looking.
- `<AssistantButton>` in the bar at the top is the way in, on every page; on a phone it is `<AssistantTab>`, in the middle of the bar at the bottom. Both open the conversation ready for typing, and talking starts only with the microphone beside the message field. It opens one sidebar: beside the page on a laptop, which makes room for it from 1280 px on, and over the whole screen on a phone. No page has a box or a conversation of its own.
- `openAssistant({ about })` opens the same sidebar for a trip, an event or a garment. That is what "Change" does. **Trip** on Plan opens it with the first words written.

## Build it like this
Finished examples to copy from: `features/wardrobe/WardrobeScreen.tsx`, `features/garment/GarmentScreen.tsx`, `features/planning/PlanScreen.tsx`. Look at them running before starting.
- Page frame: `<Page>` from `components/Page.tsx`, then `h1` `text-2xl font-medium` with the one screen action to its right. Sections: `<SectionHeading title note>buttons</SectionHeading>`, 48 px apart (`grid gap-12`).
- Clothes: `<ClothesGrid>` + `<ClothesCard>` (big), `<GarmentPile>` (small, in rows). An outfit is always one picture, never boxes side by side: `<OutfitPicture>` (`components/outfit`), `<LargeOutfit>` on a page of its own, and `<OutfitStage>` on Today, where a tap on a piece or its name changes it. Where each piece lies is in `place-outfit.ts`: coat left, jumper over what is under it, trousers below, shoes standing. The note at a name only says what matters (`getWornNote`), never "Clean". Coming home is asked once, in `<BackHomeSheet>` (`<ComingHome>` on the tablet), not with buttons under each piece. In Wardrobe a tap opens `<PiecePanel>`, an outfit opens `<LookPanel>`. Do not make another card for a garment. Plan opens `<DayPanel>`, one tab for each outfit of the day. The month (`<MonthDays>`) is the same week in small.
- List and detail: `TWO_COLUMNS` and `SIDE_COLUMN` from `components/SidePanel.tsx` put a second column of 380 px beside a list from 1024 px, and `<SidePanel>` in it is a sheet on a phone. What a screen has at the top goes in `<TopBar>` (`components/TopBar.tsx`), which is the bar of the app itself on a phone.
- Lists: `ul` `divide-y border-y`, rows `flex items-center gap-4 py-3`, text `text-sm`, second line `text-[13px] text-muted-foreground`, action on the right as `<Button variant="outline" size="sm">`.
- Choices: more than three options → `Select`. Two or three → `SegmentedControl` from `components/ui`. What to wear → `<StageTabs>`, Home and Going out, with one place below them, and `<StyleSelect>` on the outfit for its style or plan (`components/stage`), on Today and on the tablet. Going out always shows an outfit first and lets people change the style after. Filters → an outline button that shows a row of `Chip`s in place. Rare actions → `…` menu. Details → open sections with a heading; an `Accordion` only for what few people want.
- Dialogs: `Sheet` from `components/ui/Sheet.tsx` (centred, bottom sheet on phones). Inside `<SheetInPlace value={true}>` the same sheet is drawn in the page instead: the right column of Today on a laptop. Forms inside: `Field` + shadcn `Input`/`Select`/`Textarea`, buttons right aligned at the bottom.
- A load that waits is `<LoadDetails>`, one that runs or dries `<RunDetails>` (`features/laundry`): one button, what to set as a list, then the pieces. On Today it is a row of `<NextWash>`, a link to `#laundry-<load>`. The tablet has them in large, `<WallLoadSheet>` (`features/wall`). What to set on the machine is the largest text: programme, temperature, spin, time.
- Empty: `<EmptyState title="No results" drawing="searched"><Button>…</Button></EmptyState>`. The drawings are listed in `apps/web/src/components/Drawing.tsx`. They all show the same oak chest of drawers, in the state the page is in, and work on both themes. `node scripts/draw.ts` makes them again from `scripts/drawings/`, and a new one is a new scene in `scripts/drawings/index.ts`. They stand still. Waiting: `<Spinner label="Reading label" />`.
- Dates and states come from `lib/words.ts`: `date`, `time`, `soon`, `getStatusText`, `n`. No full weekday sentences. Prices of things people own or could buy go through `usePrice()` from `lib/price.ts`, which shows them in the chosen currency.
- The wall is read from across the room and tapped in passing: main buttons 80 px, at the bottom, nothing to tap at the top but Close. What opens there stands in the place of the outfit, not in a dialog.
- Weather: `<WeatherNow>`, one line, on Today, `summariseWeather()` for the words, there and on the wall, `<SkyIcon>` next to a temperature anywhere else (`features/weather`).
- Toasts: one to three words ("Saved", "Planned", "Deleted"); Undo is added for you.
- Icons through `Icon` names in `components/ui/Icon.tsx`; add a lucide icon there when one is missing.
- The only stylesheet is `apps/web/src/theme.css` (tokens and a few base rules).
- Photos are taken with the camera of the phone itself, never with a camera screen of our own. An empty box for a photo of the person shows the pose, `PosePicture` from `features/body/BodyPhotos.tsx`. An empty box for the front of an item shows it flat and on a hanger (`ShotOutline`), and the line beside it says that this is best. A photo of clothes on somebody is accepted all the same.
