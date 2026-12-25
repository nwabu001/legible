/** Side-by-side comparison of two finished audits. Pure, so it is unit tested. */

export type ComparableCheck = {
  id: string;
  category: string;
  title: string;
  status: string;
  score: number;
  weight: number;
  summary: string;
  fix?: string;
};

export type CheckGap = {
  id: string;
  category: string;
  title: string;
  /** Weighted points between the two sites on this check, always positive. */
  points: number;
  /** The side that did worse, with the change that would close the gap. */
  behind: { status: string; summary: string; fix?: string };
  ahead: { status: string; summary: string };
};

export type Comparison = {
  /** Checks where the left site is ahead, biggest gap first. */
  leftAhead: CheckGap[];
  rightAhead: CheckGap[];
  tied: number;
  /** Checks that ran on only one side, so they say nothing about either site. */
  notCompared: number;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function compareChecks(left: ComparableCheck[], right: ComparableCheck[]): Comparison {
  const other = new Map(right.map((c) => [c.id, c]));
  const out: Comparison = { leftAhead: [], rightAhead: [], tied: 0, notCompared: 0 };

  for (const l of left) {
    const r = other.get(l.id);
    const lSkipped = l.status === "skip";
    const rSkipped = !r || r.status === "skip";
    if (lSkipped && rSkipped) continue;
    if (!r || lSkipped || rSkipped) {
      out.notCompared++;
      continue;
    }
    const points = round1(l.weight * Math.abs(l.score - r.score));
    if (points === 0) {
      out.tied++;
      continue;
    }
    const [ahead, behind] = l.score > r.score ? [l, r] : [r, l];
    (ahead === l ? out.leftAhead : out.rightAhead).push({
      id: l.id,
      category: l.category,
      title: l.title,
      points,
      behind: { status: behind.status, summary: behind.summary, fix: behind.fix },
      ahead: { status: ahead.status, summary: ahead.summary },
    });
  }

  const biggestFirst = (a: CheckGap, b: CheckGap) => b.points - a.points || a.title.localeCompare(b.title);
  out.leftAhead.sort(biggestFirst);
  out.rightAhead.sort(biggestFirst);
  return out;
}
