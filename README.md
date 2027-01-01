# pundit-accuracy-tracker

Who should you believe, and about what?

[![The home page](docs/screenshot.jpg)](https://pundit-accuracy-tracker.vercel.app)

796 predictions by 33 people who make a living from saying what happens next, from 2015 to 2026. Each one links to the page where it was said and to the page that shows how it turned out. Live at [pundit-accuracy-tracker.vercel.app](https://pundit-accuracy-tracker.vercel.app).

- **Who is right about what.** One ranking for everything, and one for each subject.
- **Bold, and right. Certain, and wrong.** The calls that stand out, as front pages.
- **Same question.** Events that several of them called, and who had it.
- **How sure they sounded**, against how often it came true.
- **Safe calls or bold ones.** Being right about what everyone expects is easy.
- **Due next.** What is still open, and when it will be settled.
- **A page for each person**, and every prediction in one searchable list.

## Where the data comes from

There are two collections. The first covers people everybody knows and was made by a script in eight steps, each given to the cheapest thing that can do it well. The second adds writers with their own archives, and takes another look at what the first had thrown out too strictly.

**The first collection**

| Step | Done by | This run |
|---|---|---|
| 1. Collect pages: the same 54 searches for everyone, and free archives | Exa search | 9,871 pages |
| 2. Cut them into sentences and pick the ones about the future | plain code, then a decision model | 1,064,011 sentences, 24,189 candidates |
| 3. Read those again, and write down the claim, the quote and the date | a decision model and a model on a laptop | 10,990 read, 941 count |
| 4. Join repeats, drop what a colleague or guest signed, check each claim against more of its page, then read the doubtful ones beside their page | plain code, a decision model, a model on a laptop, and a read-through by stronger models of what those two were unsure of | 298 different predictions |
| 5. Look up what happened, and judge it twice, blind | Exa search, official figures, and two different models | 244 settled, 45 open, 9 dropped as unclear |
| 6. Open every link and look for the quote | plain code | |
| 7. Compare with an answer key | plain code | see below |
| 8. Write `public/data/predictions.json` | plain code | |

The two judges are not told whose prediction it is, and neither sees the other's answer. When they disagree they get more evidence. What is still split goes to a short list for a stronger model, Claude Opus 5.6. Everything it dropped, reworded or decided is in [`data/review.json`](data/review.json), with the reason.

**The second collection**

The open archives of 62 writers were cut into sentences by plain code. A model on a laptop, Muse Glimmer, named the ones worth reading and drafted the predictions. Claude Sonnet 5.6 then read each passage, kept what a sensible reader would call a prediction, looked up how it ended and judged it, knowing who had said it. The result is [`data/more.json`](data/more.json).

Both together cost about $10 in paid services.

**How often it is wrong.** Claude Sonnet 5.6 read 110 predictions drawn at random beside their pages, 50 from the first collection and 60 from the second, and looked up as many outcomes itself without seeing the published ones. Claude Opus 5.6 settled the differences in the first. In the second the same model made and checked them, so it may share its own blind spots. The mistakes found were corrected. No person has checked them.

| | Checked | Wrong |
|---|---|---|
| Real predictions that the first step passed over | 14 | 11 |
| The prediction: person, claim and date match the page | 110 | 8 |
| The outcome: right, close or wrong | 110 | 7 |

What counts and how it is judged were settled before anything was collected: [docs/RULES.md](docs/RULES.md). What changed later is marked there.

## Run it yourself

The site needs no key:

```bash
npm install
npm run dev
```

The data needs Node 22 and stays on your machine until you publish it. The keys cost money, so they are used only with `PAY=yes`:

```bash
cp .env.example .env
PAY=yes npm run data
```

- `EXA_API_KEY` for search. This run made 1,817 searches, which cost about $7.
- `TYPESAFE_API_KEY` for the decision model. Without it, a second local model does that job.
- [Ollama](https://ollama.com) with `muse-glimmer-1.5:30b-nvfp4`, or any other model you name in `LOCAL_MODEL`.

The second collection needs no key: `scripts/pipeline/collect.mjs start` reads the archives with the local model for as long as you let it.

Every step keeps what it has done in `work/`, so you can stop and start again, or begin at one step with `npm run data -- --from 5`. Who is included, what is searched and how much are all in [`scripts/pipeline/config.mjs`](scripts/pipeline/config.mjs). A decision of your own goes in `data/review.json` and is never overwritten.

## What is where

```
scripts/pipeline/   the steps of both collections, their settings, and the instructions given to the models
scripts/portraits/  how the photographs were cut out
data/               what was dropped, reworded or decided after reading, the answer key, photo credits
docs/RULES.md       what counts, and how it is judged
public/data/        predictions.json, the one file the site reads
src/                the site: React 18, TypeScript, Vite, plain CSS
tests/              the rules, the scoring, and the published data itself
```

`npm test`, `npm run lint` and `npm run build` check all of it. The build fails if a key or a call to a paid service ends up in the site.

## Photographs

All freely licensed, cut out and printed in one ink. People without such a photograph have a silhouette with their initials. Author, licence and page for each are on the [How it works](https://pundit-accuracy-tracker.vercel.app/how) page and in [`data/photos.json`](data/photos.json).

## Licence

MIT for the code, see [LICENSE](LICENSE). The photographs keep their own licences. A related project on one field: [psychiatry-pundit-scorer](https://github.com/itsmartinwho/psychiatry-pundit-scorer).

By José (JJ) Martín Quesada, [@itsmartinwho](https://github.com/itsmartinwho).
