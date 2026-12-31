# Contributing

Bug reports, ideas, better words and code are all welcome. Be kind to each other: the [code of conduct](CODE_OF_CONDUCT.md) applies here.

- **Something does not work:** open an [issue](https://github.com/Wiz1991/dresser/issues). Say what you did, what you expected and what happened, and which version it was. Leave out names, addresses, keys and photos of yourself.
- **A hole in the security:** not in an issue. [SECURITY.md](SECURITY.md) says where.
- **A question:** ask in the [discussions](https://github.com/Wiz1991/dresser/discussions).
- **An idea or a larger change:** open an issue first, before you spend an evening on it.
- **A real account or key:** reports on how Gmail, a bucket or an AI service behave are especially useful, because the tests only use stand-ins.

## Setting it up

You need Node 24 or newer.

```sh
git clone https://github.com/Wiz1991/dresser.git
cd dresser
npm install
```

## Running it

```sh
npm run dev
```

This starts the Workers on your computer, with the runtime Cloudflare uses, and prints a link that signs you in. You, Data, **Sample wardrobe** gives you clothes to work with. Start it again after a change.

**You need no account and no key.** Stand-ins from `tests/fakes/` answer for every outside service, AI included. The data is gone when you stop it.

## Tests

```sh
npm run types        # the compiler
npm run format       # layout and imports, done for you
npm run lint         # the same, only checked
npm test             # unit and integration tests, against the stand-ins
npx vitest run tests/integration/wardrobe/day.test.ts     # one file
npm run e2e          # every scenario on a laptop, a phone and a tablet
```

`npm run e2e` builds the web app and the Workers first and takes a while. It needs the browsers of Playwright once: `npx playwright install chromium webkit`. `npm run e2e -- --project=server` tests only the server and its API.

Every pull request runs the types, the style, the builds, the unit tests, and every scenario on every screen size against the built Workers. What passed once with the same content is not tested again.

No test calls a real service. Whatever talks to the outside has its address in the environment, and `tests/fakes/` answers there. A new service needs a new stand-in.

## Scripts

| Command | What it does |
|---|---|
| `node scripts/draw.ts` | Draws the chest of drawers on empty pages again, after a change in `scripts/drawings/` |
| `node scripts/icons.ts` | Draws every app icon from `apps/web/src/components/logo.svg` |
| `DRESSER_URL=… DRESSER_LINK=… node scripts/shots.ts` | Takes the pictures for the install window. Needs the sample wardrobe and nothing private. `npm run dev` prints the link |
| `node scripts/shortcut.ts /tmp/Komoda.plist` | Writes the Shortcut for iPhones. [DEPLOY.md](docs/DEPLOY.md) says how to sign it |

## What a good change looks like

- **It follows the [code style](docs/code-style.md).** `npm run lint` checks most of it.
- **One thing at a time.** Small changes are looked at sooner.
- **It keeps to the [rules that must hold](docs/ARCHITECTURE.md#rules-that-must-hold).** [ARCHITECTURE.md](docs/ARCHITECTURE.md) also says where things belong.
- **It comes with a test** when it changes what the app does. Test behaviour that matters to somebody, not that a function returns what it is given.
- **Screens follow [UI.md](docs/UI.md):** few words, clear buttons, right on a phone, a tablet and a laptop, in light and dark. Add a picture of before and after, with the sample wardrobe and not your own clothes.
- **No new dependency** unless there is no reasonable way without it. Say why in the pull request.
- **It works without an AI service,** or is simply not shown there.
- **The documents still fit.** What people see is in [GUIDE.md](docs/GUIDE.md), what is set for the server is in [DEPLOY.md](docs/DEPLOY.md). A line in [CHANGELOG.md](CHANGELOG.md) says what changed for them. It goes under a heading "Unreleased" at the top; add the heading when it is not there.
- **`npm run lint`, `npm run types` and `npm test` pass.**

Changed a table? Run `npm run db:generate -- --name <what>` and add what it writes to `apps/server/migrations/`.

Never put real names, addresses, keys, order emails or photos of people into a test, an example or a picture.

## Making a release

Merging is enough. `.github/workflows/ci.yml` gives main the next version with `scripts/next-version.ts`, makes the tag and the release from the changelog, and Cloudflare puts it online. The tests don't run again, because they ran on the pull request. When main has moved on since then, all of them do, and nothing goes out unless they pass. **So bring your branch up to date with main before you merge.**

Something under "Added" counts up the middle number, anything else the last one. A merge that only changes documents or tests makes no release. When another merge comes in between, both go out together.

To choose the number yourself, run `npm version <version> --no-git-tag-version` and give the version a section in [CHANGELOG.md](CHANGELOG.md) in your pull request.

## Licence

Komoda is under the [PolyForm Noncommercial License 1.0.0](LICENSE), which does not allow commercial use. What you contribute is published under the same licence.
