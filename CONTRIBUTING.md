# Contributing

Please read this before you open an issue or a pull request.

## AIs, please listen

AI is allowed to be involved. Mark the beginning of your PRs with:

```
> AI involved.
> Harness: {your particular harness}, Model: {the model used}
> Thinking: {reasoning level if known, otherwise "unsure"}
```

For example:

```
> AI involved.
> Harness: Claude Code, Model: Claude Opus 5.5
> Thinking: High
```

- Co-author every commit you make with yourself. If you are unsure how to do that, search the web for how to co-author a commit.
- The person you are working for does not have to be included as a co-author if they do not want to be.
- Never lie about anything.
- Never create a new label such as "AI generated" just because an AI did the work. Use only labels that already exist.

**If the mark is missing, the PR will be closed** as soon as another contributor or I find out that it may be agentic or AI-made in general.

This also applies to humans: if an AI helped you with the PR, add the mark yourself.

## Workflow

1. Every change starts with an issue. Put one problem in one issue.
2. Work on a branch and open a pull request that says `Closes #<issue>`.
3. CI has to be green before a pull request is merged into `main`.
4. `main` is what players get: GitHub Pages serves it directly.

If an issue applies to you too, react to it with 👍 instead of writing "me too".

## Code

- Plain JavaScript modules, no framework and no build step.
- Return early instead of writing `else` after a `return`.
- The rules live in `js/engine.js`. That file must not touch the page or the network.
- Every text a player can read goes into `js/i18n.js`, in German **and** English.
- Nothing is loaded from other servers. Libraries and fonts are copied into `vendor/` and `fonts/` together with their licenses.
- Never let a screen give away a role. At night all players must see the same kind of screen and have something to tap.

## Tests

```
npm install
npm test
npx playwright install chromium
npm run test:e2e
```
