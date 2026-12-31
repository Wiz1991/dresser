# Code style

Somebody new should be able to follow a change from top to bottom. `tests/unit/code-style.test.ts` checks what is marked with ✓, and `npm run format` fixes the layout.

## Reading

- Plain words that every developer knows: `query`, `filters`, `getOutfits`. No clever or home-made names.
- A function starts with what it does: `getPrice`, `formatDay`, `createDraft`, `isWorn`.
- One name for one thing, on the screen, in the API, in the code and in the database. Ask before you rename a concept.
- Few tiny functions and few tiny files. Code stays where it is used.
- ✓ No comments. Rename or split the code until it needs none. A reason that code cannot show goes in [REASONS.md](REASONS.md), the meaning of a field in [DATA.md](DATA.md). Settings such as `.env.example`, the `Dockerfile` and the workflows keep theirs.
- ✓ No ternary inside another one. Use `if` with `return`, a `switch` or a table.
- ✓ An empty line between variables and a longer block, and between blocks. A value and the short check on it stay together:

```ts
const draft = store.get('draft', id);
if (!draft) {
  return;
}

const label = await readLabel(draft);

store.change(() => {
  store.save('draft', { ...draft, label });
});
```

## Folders

- What runs by itself is in `apps/`, what several of them use is in `packages/`. Import from another one by its name, `@komoda/domain/…`, never with `../../..`.
- Folders are named by subject: `laundry`, `outfits`, `storage`. ✓ None is called `shared`, `common`, `utils` or `helpers`, and no file either.
- ✓ One folder for each feature and at most one level below it.
- A file name is one to three words, not a sentence.
- A file with a single user belongs in the file of that user, unless it is long.
- ✓ Files do not only pass on what others export.
- ✓ Tests of the web app are in one `__tests__/` in each feature, tests of the server and the rules in `tests/`.

## React

- Follow common practice, and say so when an idea is not.
- A component gets a file of its own when it is reused, repeated in a list, or loads its own data.
- Loose props that belong together are one object.
- Start from the components of shadcn/ui in `apps/web/src/components/ui/`.

## Keeping it simple

- Take a library before you write it yourself, and test it before you swap.
- Use the usual commands. A script of our own is the last choice.
- Build what was asked, and suggest the rest.
- Do a big rename with a script that reads the code tree, then run the types and the tests.
- Names that are stored or sent (columns, JSON fields, addresses, keys in the browser) stay as they are: old data and phones without a connection still use them.
