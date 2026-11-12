import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Info } from 'lucide-react';
import { useSippDataset } from '@/data/loadSipps';
import type { Prediction, SIPP } from '@/data/sippData';
import { PageHead } from './PageShell';
import LeaderboardRow, { ROW_GRID } from './LeaderboardRow';
import { RatingMark, StripAxis } from './RatingStrip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  CATEGORIES,
  type CategoryFilter,
  categoryLabel,
  fmtDate,
  fmtHorizon,
  fmtRating,
  isWebLink,
  plural,
  ratedIn,
  scoreIn,
} from '@/lib/record';

// The leaderboard: search, a category, an order, then one row per pundit.

const shownScore = (sipp: SIPP, category: CategoryFilter) =>
  ratedIn(sipp, category).length ? scoreIn(sipp, category) : NaN;

type ViewMode = 'pundits' | 'predictions';
type LedgerStatusFilter = 'all' | 'rated' | 'pending' | '3' | '2' | '1';

const predictionMatchesQuery = (p: Prediction, q: string) =>
  p.predictedOutcome.toLowerCase().includes(q) ||
  (p.actualOutcome ? p.actualOutcome.toLowerCase().includes(q) : false);

const Dashboard: React.FC = () => {
  const [viewMode, setViewMode] = useState<ViewMode>('pundits');
  const [ledgerStatus, setLedgerStatus] = useState<LedgerStatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { data, isLoading, isError } = useSippDataset();

  if (isLoading) {
    return (
      <>
        <PageHead title="Leaderboard" />
        <p className="t-label py-16" role="status">
          Loading the record…
        </p>
      </>
    );
  }

  if (isError || !data) {
    return (
      <div className="py-24" role="alert">
        <h2 className="t-name m-0 text-[36px]">The data did not load</h2>
        <p className="mt-3 text-ink-soft">public/data/sippData.json did not load. Reload the page to try again.</p>
      </div>
    );
  }

  const query = searchQuery.trim().toLowerCase();
  const filteredSipps = data.sipps
    .filter((sipp) => {
      // A category shows only the pundits with predictions in it.
      if (selectedCategory !== 'all' && !sipp.predictions.some((p) => p.category === selectedCategory)) return false;
      if (query) {
        const nameOrBio =
          sipp.name.toLowerCase().includes(query) || sipp.shortBio.toLowerCase().includes(query);
        const topicHit = sipp.predictions.some(
          (p) =>
            (selectedCategory === 'all' || p.category === selectedCategory) &&
            predictionMatchesQuery(p, query),
        );
        return nameOrBio || topicHit;
      }
      return true;
    })
    .sort((a, b) => {
      // A pundit with nothing rated in the category shows a dash, and goes last.
      const sa = shownScore(a, selectedCategory);
      const sb = shownScore(b, selectedCategory);
      if (Number.isNaN(sa) || Number.isNaN(sb)) return Number.isNaN(sa) ? (Number.isNaN(sb) ? 0 : 1) : -1;
      return sortOrder === 'desc' ? sb - sa : sa - sb;
    });

  const allLedgerEntries = data.sipps
    .flatMap((sipp) => sipp.predictions.map((prediction) => ({ sipp, prediction })))
    .filter(({ sipp, prediction }) => {
      if (selectedCategory !== 'all' && prediction.category !== selectedCategory) return false;
      const isRated =
        prediction.verificationStatus === 'verified' && typeof prediction.accuracyRating === 'number';
      if (ledgerStatus === 'rated' && !isRated) return false;
      if (ledgerStatus === 'pending' && isRated) return false;
      if (ledgerStatus === '3' && (!isRated || Math.round(prediction.accuracyRating!) !== 3)) return false;
      if (ledgerStatus === '2' && (!isRated || Math.round(prediction.accuracyRating!) !== 2)) return false;
      if (ledgerStatus === '1' && (!isRated || Math.round(prediction.accuracyRating!) !== 1)) return false;
      if (query) {
        return (
          sipp.name.toLowerCase().includes(query) ||
          predictionMatchesQuery(prediction, query)
        );
      }
      return true;
    })
    .sort((a, b) =>
      sortOrder === 'desc'
        ? b.prediction.dateStated.localeCompare(a.prediction.dateStated)
        : a.prediction.dateStated.localeCompare(b.prediction.dateStated),
    );

  const rated = data.sipps.reduce((n, s) => n + ratedIn(s).length, 0);
  const total = data.sipps.reduce((n, s) => n + s.predictions.length, 0);
  const synthetic = data.meta.kind === 'synthetic';

  return (
    <div>
      <PageHead
        title={
          <span className="inline-flex items-baseline gap-3">
            <span>Leaderboard</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="About this leaderboard and dataset"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
                >
                  <Info className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" align="center" className="max-w-xs space-y-1.5 p-3 font-sans text-xs leading-relaxed">
                <p className="m-0 text-foreground">
                  Predictions are rated 1 (missed) to 3 (came true) once outcomes are known.
                </p>
                <p className="m-0 text-muted-foreground">
                  {data.sipps.length} pundits · {total} predictions ({rated} rated, {total - rated} pending).{' '}
                  {synthetic
                    ? 'Illustrative synthetic dataset.'
                    : 'Model-sourced dataset; verify primary sources.'}{' '}
                  <Link to="/about#data" className="underline text-foreground">
                    Methodology
                  </Link>
                </p>
              </TooltipContent>
            </Tooltip>
          </span>
        }
      />

      <section aria-labelledby="board-title" className="mt-2 sm:mt-4">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-6">
            <span id="board-title" className="t-label">
              View
            </span>
            <ToggleGroup
              type="single"
              aria-labelledby="board-title"
              size="sm"
              value={viewMode}
              onValueChange={(v) => v && setViewMode(v as ViewMode)}
              className="justify-start gap-x-5"
            >
              <ToggleGroupItem value="pundits" className="h-8 px-0">
                Pundits ({filteredSipps.length})
              </ToggleGroupItem>
              <ToggleGroupItem value="predictions" className="h-8 px-0">
                All predictions ({allLedgerEntries.length})
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          {viewMode === 'predictions' && (
            <div className="flex flex-wrap items-center gap-4">
              <span id="status-filter-label" className="t-label">
                Outcome
              </span>
              <ToggleGroup
                type="single"
                aria-labelledby="status-filter-label"
                size="sm"
                value={ledgerStatus}
                onValueChange={(v) => setLedgerStatus((v || 'all') as LedgerStatusFilter)}
                className="flex-wrap justify-start gap-x-4"
              >
                <ToggleGroupItem value="all" className="h-8 px-0">
                  All
                </ToggleGroupItem>
                <ToggleGroupItem value="rated" className="h-8 px-0">
                  Rated
                </ToggleGroupItem>
                <ToggleGroupItem value="3" className="h-8 px-0">
                  3 · True
                </ToggleGroupItem>
                <ToggleGroupItem value="2" className="h-8 px-0">
                  2 · Partly
                </ToggleGroupItem>
                <ToggleGroupItem value="1" className="h-8 px-0">
                  1 · Missed
                </ToggleGroupItem>
                <ToggleGroupItem value="pending" className="h-8 px-0">
                  Pending
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          )}
        </div>

        {/* Controls: search, category, order. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-8 gap-y-6 md:grid-cols-[minmax(12rem,18rem)_minmax(0,1fr)_auto] md:items-end md:gap-x-10">
          <div>
            <label htmlFor="search" className="t-label block">
              Search
            </label>
            <Input
              id="search"
              type="search"
              placeholder="A name, topic, or claim"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1">
            <span id="category-label" className="t-label block">
              Category
            </span>
            <ToggleGroup
              type="single"
              aria-labelledby="category-label"
              size="sm"
              value={selectedCategory}
              onValueChange={(value) => setSelectedCategory((value || 'all') as CategoryFilter)}
              className="mt-1 flex-wrap justify-start gap-x-5 gap-y-0"
            >
              <ToggleGroupItem value="all" className="h-9 px-0">
                All
              </ToggleGroupItem>
              {CATEGORIES.map((c) => (
                <ToggleGroupItem key={c.value} value={c.value} className="h-9 px-0">
                  {c.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="col-start-2 row-start-1 md:col-start-3">
            <span className="t-label block" id="order-label">
              Order
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-describedby="order-label"
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="mt-1 h-9 px-0 text-foreground hover:bg-transparent hover:text-pencil"
            >
              {viewMode === 'pundits'
                ? sortOrder === 'desc'
                  ? 'Highest first'
                  : 'Lowest first'
                : sortOrder === 'desc'
                  ? 'Newest first'
                  : 'Oldest first'}
              {sortOrder === 'desc' ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
            </Button>
          </div>
        </div>

        {viewMode === 'pundits' ? (
          <>
            {filteredSipps.length > 0 ? (
              <>
                {/* Column heads, aligned with the rows' grid; the strip's scale is spelled out. */}
                <div className="mt-8 border-b border-foreground pb-2" aria-hidden="true">
                  <div className={ROW_GRID}>
                    <span className="t-label">#</span>
                    <span />
                    <span className="t-label">Pundit</span>
                    <span className="t-label text-right lg:hidden">Average</span>
                    <div className="hidden lg:block">
                      <StripAxis />
                    </div>
                    <span className="t-label hidden text-right lg:block">Average</span>
                    <span className="t-label hidden text-right lg:block">Rated</span>
                    <span className="t-label hidden text-right lg:block">Pending</span>
                  </div>
                  <div className={`${ROW_GRID} mt-1 lg:hidden`}>
                    <div className="col-span-3 col-start-2">
                      <StripAxis />
                    </div>
                  </div>
                </div>
                <ol key={`${selectedCategory}-${sortOrder}`} className="m-0 list-none p-0">
                  {filteredSipps.map((sipp, index) => (
                    <LeaderboardRow
                      key={sipp.id}
                      sipp={sipp}
                      rank={index + 1}
                      category={selectedCategory}
                      delay={index * 40}
                    />
                  ))}
                </ol>
              </>
            ) : (
              <div className="mt-10 border-y py-16 text-center">
                <p className="t-name m-0 text-[34px]">No pundit matches</p>
                <p className="m-0 mt-2 text-ink-soft">
                  {query ? `Nothing for “${searchQuery.trim()}”` : 'Nothing'}
                  {selectedCategory !== 'all' ? ` in ${categoryLabel(selectedCategory).toLowerCase()}` : ''}.
                </p>
                <Button
                  variant="outline"
                  className="mt-6"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                >
                  Clear filters
                </Button>
              </div>
            )}
          </>
        ) : allLedgerEntries.length > 0 ? (
          <div className="mt-8">
            <div className="flex items-baseline justify-between border-b border-foreground pb-2">
              <span className="t-label">Prediction Ledger</span>
              <span className="t-label">
                {plural(allLedgerEntries.length, 'prediction')} · {sortOrder === 'desc' ? 'newest first' : 'oldest first'}
              </span>
            </div>
            <ol className="m-0 list-none p-0">
              {allLedgerEntries.slice(0, 120).map(({ sipp, prediction }) => {
                const isRated =
                  prediction.verificationStatus === 'verified' && typeof prediction.accuracyRating === 'number';
                const links = [
                  isWebLink(prediction.source) && { href: prediction.source, label: 'Source' },
                  isWebLink(prediction.outcomeSource) && { href: prediction.outcomeSource, label: 'Outcome source' },
                ].filter(Boolean) as { href: string; label: string }[];
                return (
                  <li
                    key={prediction.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 border-b py-5 md:grid-cols-[11rem_minmax(0,1fr)_auto] md:py-6"
                  >
                    <div className="t-label m-0 md:pt-[4px]">
                      <Link to={`/sipp/${sipp.id}`} className="link-quiet block text-foreground hover:text-pencil">
                        {sipp.name}
                      </Link>
                      <time dateTime={prediction.dateStated} className="mt-1 inline-block md:block">
                        {fmtDate(prediction.dateStated)}
                      </time>
                      <span className="md:hidden"> · </span>
                      <span className="md:mt-0.5 md:block">{categoryLabel(prediction.category)}</span>
                    </div>
                    {isRated ? (
                      <p className="col-start-2 row-start-1 m-0 flex items-center justify-end gap-2 self-start md:col-start-3 md:pt-[5px]">
                        <RatingMark rating={prediction.accuracyRating!} />
                        <span className="t-figure min-w-[3ch] text-right text-[17px] leading-none text-foreground">
                          {fmtRating(prediction.accuracyRating!)}
                        </span>
                        <span className="sr-only"> out of 3</span>
                      </p>
                    ) : (
                      <p className="t-label col-start-2 row-start-1 m-0 text-right md:col-start-3 md:pt-[5px]">
                        {prediction.verificationStatus === 'unverified'
                          ? 'Unverified'
                          : fmtHorizon(prediction.timeframe) || 'Pending'}
                      </p>
                    )}
                    <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1">
                      <p className="m-0 text-[19px] leading-snug text-foreground sm:text-[20px]">
                        {prediction.predictedOutcome}
                      </p>
                      {prediction.actualOutcome && (
                        <p className="m-0 mt-2 text-[16px] leading-normal text-ink-soft">{prediction.actualOutcome}</p>
                      )}
                      {links.length > 0 && (
                        <p className="t-label m-0 mt-3 flex flex-wrap gap-x-5">
                          {links.map((l) => (
                            <a
                              key={l.label}
                              href={l.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link-quiet hover:text-foreground"
                            >
                              {l.label}
                              <span aria-hidden="true"> ↗</span>
                            </a>
                          ))}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <div className="mt-10 border-y py-16 text-center">
            <p className="t-name m-0 text-[34px]">No prediction matches</p>
            <p className="m-0 mt-2 text-ink-soft">
              {query ? `Nothing for “${searchQuery.trim()}”` : 'Nothing'}
              {selectedCategory !== 'all' ? ` in ${categoryLabel(selectedCategory).toLowerCase()}` : ''}.
            </p>
            <Button
              variant="outline"
              className="mt-6"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setLedgerStatus('all');
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </section>
    </div>
  );
};

export default Dashboard;
