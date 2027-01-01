import { useEffect } from 'react';
import { Mark } from '@/components/bits';
import { useData } from '@/lib/data';
import { MIN_RANKED, MIN_SHOWN, MIN_TOPIC } from '@/lib/score';
import './How.css';

const SEARCHES = 54; // personQueries() in scripts/pipeline/config.mjs; tests/data.test.ts compares them
const STEP: Record<string, { label: string; bad: string }> = {
  missed: { label: 'Predictions missed', bad: 'real predictions not picked up' },
  claim: { label: 'Claims misread', bad: 'not what the person said' },
  verdict: { label: 'Outcomes misjudged', bad: 'wrong verdicts' },
};

export default function How() {
  const { meta, people, guests, predictions } = useData();
  useEffect(() => { document.title = 'How it works | Pundit Accuracy Tracker'; }, []);
  const c = meta.counts;
  const one = predictions.filter((p) => p.judged === 'reader').length, two = predictions.filter((p) => p.judged && p.judged !== 'reader').length;
  const steps = [
    [c.pages, 'pages of articles, posts and transcripts'], [c.sentences, 'sentences in them'], [c.asked, 'about the future, with a date'],
    [c.read, 'read closely'], [c.unique, 'predictions that count'], [c.settled, 'settled so far'],
  ] as const;
  return (
    <div className="how wrap">
      <h1 className="poster">How it works</h1>
      <ol className="cut">
        {steps.map(([n, label], i) => <li key={label} style={{ '--i': i } as React.CSSProperties}><b className="poster num">{n.toLocaleString('en-US')}</b><span className="cond">{label}</span></li>)}
      </ol>

      {meta.errors.length > 0 && (
        <section className="checked">
          <h2 className="poster">Spot checks</h2>
          <div>
            {meta.errors.map((e) => (
              <figure key={e.step}>
                <figcaption className="cond">{STEP[e.step]?.label ?? e.step}</figcaption>
                <b className="poster num">{e.wrong}<i> of {e.checked}</i></b>
                <span className="ticks" role="img" aria-label={`${e.wrong} of ${e.checked} ${STEP[e.step]?.bad ?? 'wrong'}`}>{Array.from({ length: e.checked }, (_, i) => <i key={i} className={i < e.wrong ? 'bad' : ''} />)}</span>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="rules">
        <Fold title="What counts as a prediction" open>
          <ul className="ticked">
            <li>Said or written by the person, in public, in words found on the page we link to</li>
            <li>About something not yet decided that day</li>
            <li>One specific thing that can be looked up</li>
            <li>With a date in the words, or built into the event</li>
            <li>Takes a side. “Could” and “might” do not count</li>
            <li>Not a wish, a joke, advice, or an “if” that never happened</li>
            <li>Counted once, on the day it was first said</li>
          </ul>
        </Fold>
        <Fold title="How each one is judged">
          <table className="verdicts"><tbody>
            <tr><th><Mark v="right" size={28} />Right</th><td>It happened as said, in time</td><td className="poster num">1</td></tr>
            <tr><th><Mark v="close" size={28} />Close</th><td>It happened a little late, a number was off by up to a quarter, or one of two parts came true</td><td className="poster num">½</td></tr>
            <tr><th><Mark v="wrong" size={28} />Wrong</th><td>It had not happened by the date, or the opposite did</td><td className="poster num">0</td></tr>
            <tr><th><Mark v="open" size={28} />Open</th><td>The date has not come</td><td /></tr>
          </tbody></table>
          <p>The first {two.toLocaleString('en-US')} were judged by two different models from news reports and official figures, without being told who said it. When they disagreed, a stronger model, Claude Opus 5.6, read the evidence and decided. The other {one.toLocaleString('en-US')} were read beside their page, looked up and judged by one model, Claude Sonnet 5.6, which could see who said it. When nothing settles it, a prediction is left out.</p>
          <p>A score is the points divided by the predictions settled. Nobody is ranked with fewer than {MIN_RANKED}, or on one subject with fewer than {MIN_TOPIC}. Nobody leads a subject by being wrong more than half the time.</p>
          <p>For the spot checks, Claude Sonnet 5.6 read predictions drawn at random beside their pages, and looked up the outcomes itself without seeing ours. Claude Opus 5.6 settled the differences in the first collection. The mistakes found were corrected. No person has checked them.</p>
        </Fold>
        <Fold title="How sure, and how bold">
          <p>Certain: “will”, “no chance”, or 90% and over. Likely: “probably”, “I expect”, or 70 to 89%. Leaning: “I think”, or 51 to 69%.</p>
          <p>Bold means most well-informed people expected otherwise that day. Safe means they expected the same. It is a model’s judgement, and is left blank where the model was unsure.</p>
        </Fold>
        <Fold title="The same effort for everyone">
          <p>The best-known people got the same {SEARCHES} searches each, word for word apart from the name, plus posts from anyone who publishes a free archive. The writers added later were read from the archives of their own sites. What is found differs from person to person, and a score covers only what was found.</p>
          <table className="effort"><thead><tr><th>Person</th><th>Pages</th><th>Sentences checked</th><th>Predictions</th></tr></thead><tbody>
            {people.map((p) => { const e = meta.perPerson[p.id]; return <tr key={p.id}><th>{p.name}</th><td className="num">{e.pages}</td><td className="num">{e.asked.toLocaleString('en-US')}</td><td className="num">{e.counted}</td></tr>; })}
          </tbody></table>
        </Fold>
        {meta.leftOut.length > 0 && (
          <Fold title={`Fewer than ${MIN_SHOWN} settled, so no page`}>
            <ul className="plain">{meta.leftOut.map((p) => <li key={p.name}><b className="cond">{p.name}</b> <span className="num quiet">{p.settled}</span></li>)}</ul>
          </Fold>
        )}
        <Fold title="Photographs">
          <ul className="credits">{[...people, ...guests].map(({ id, name, photo }) => photo && <li key={id}><a href={photo.page}><b className="cond">{name}</b></a> {photo.author}, {photo.licenseUrl ? <a href={photo.licenseUrl}>{photo.license}</a> : photo.license}</li>)}</ul>
          <p>Cut out and turned black and white. The cut-outs keep the licence of the original. People without a freely licensed photograph have their initials instead.</p>
        </Fold>
        <Fold title="The code">
          <p>Everything here can be run again with your own keys or a model on your own machine: <a href="https://github.com/itsmartinwho/pundit-accuracy-tracker">github.com/itsmartinwho/pundit-accuracy-tracker</a>. Found a mistake? <a href="https://github.com/itsmartinwho/pundit-accuracy-tracker/issues">Report it</a>.</p>
        </Fold>
      </section>
    </div>
  );
}

function Fold({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return <details open={open}><summary className="cond">{title}</summary><div>{children}</div></details>;
}
