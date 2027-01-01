import assert from "node:assert/strict";
import { schedule, pollOne } from "../cloudflare/poll.mjs";
import { harness } from "./poll-harness.mjs";

const warmupMinutes = 30;
const measuredMinutes = 60;

function counters(targetSeconds) {
  return {
    targetSeconds,
    polls: 0,
    latePolls: 0,
    unavailableSourceMinutes: 0,
    gaps: [],
  };
}

function summarize({ gaps, ...counts }) {
  gaps.sort((a, b) => a - b);
  return {
    ...counts,
    p95GapSeconds: gaps[Math.ceil(gaps.length * 0.95) - 1] ?? null,
    maxGapSeconds: gaps.at(-1) ?? null,
  };
}

// Simulate instant successful consumers so the only source of delay is dispatch.
export async function benchmark(extraSources) {
  const { db, env, batches } = harness();
  try {
    const start = 1800000000;
    const sources = db
      .prepare("SELECT id, interval_s, max_age_s FROM sources WHERE enabled=1 ORDER BY id")
      .all();
    const feeds = new Map(sources.map((s) => [s.id, counters(s.interval_s)]));
    const synthetic = counters(300);
    const syntheticMaxAge = 900;
    const add = db.prepare(
      "INSERT INTO sources(id,interval_s,max_age_s,due) VALUES(?,?,?,?)",
    );
    for (let i = 0; i < extraSources; i++) {
      const id = "sim-" + String(i).padStart(4, "0");
      const due = start + (i * 60) % synthetic.targetSeconds;
      add.run(id, synthetic.targetSeconds, syntheticMaxAge, due);
      sources.push({ id, max_age_s: syntheticMaxAge });
    }

    const previous = new Map();
    let polls = 0;
    let peakPerMinute = 0;
    for (let tick = 0; tick < warmupMinutes + measuredMinutes; tick++) {
      const now = start + tick * 60;
      const measuring = tick >= warmupMinutes;
      batches.length = 0;
      await schedule(env, now);
      const jobs = batches.flat();
      assert.ok(jobs.length <= 400);
      assert.equal(new Set(jobs.map((job) => job.id)).size, jobs.length);
      for (const job of jobs) {
        const result = await pollOne(
          env,
          job,
          async () => ({ at: now * 1000, rows: [] }),
          () => now,
        );
        assert.equal(result, "published");
        const last = previous.get(job.id);
        if (measuring) {
          const stats = feeds.get(job.id) ?? synthetic;
          stats.polls++;
          // Count a gap when it ends, including the one crossing the warmup boundary.
          if (last !== undefined) {
            const gap = now - last;
            stats.gaps.push(gap);
            if (gap > stats.targetSeconds) stats.latePolls++;
          }
        }
        previous.set(job.id, now);
      }
      if (!measuring) continue;
      polls += jobs.length;
      peakPerMinute = Math.max(peakPerMinute, jobs.length);
      // Sample every source, including ones that never get a slot.
      for (const { id, max_age_s } of sources) {
        const last = previous.get(id);
        if (last === undefined || now - last >= max_age_s)
          (feeds.get(id) ?? synthetic).unavailableSourceMinutes++;
      }
    }
    return {
      extraSources,
      polls,
      peakPerMinute,
      feeds: Object.fromEntries(
        Array.from(feeds, ([id, stats]) => [id, summarize(stats)]),
      ),
      synthetic: summarize(synthetic),
    };
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  const scenarios = [];
  for (const count of [0, 1000, 2000, 2904])
    scenarios.push(await benchmark(count));
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ warmupMinutes, measuredMinutes, scenarios }, null, 2));
  } else {
    console.log(
      `Polls in ${measuredMinutes} simulated minutes after ${warmupMinutes} minutes of warmup`,
    );
    console.table(
      scenarios.map(({ extraSources, polls, peakPerMinute, feeds, synthetic }) => ({
        extraSources,
        polls,
        peakPerMinute,
        brAlertPolls: feeds.alert.polls,
        usAlertPolls: feeds.usalert.polls,
        brAlertP95Seconds: feeds.alert.p95GapSeconds,
        usAlertP95Seconds: feeds.usalert.p95GapSeconds,
        syntheticPolls: synthetic.polls,
        syntheticP95Seconds: synthetic.p95GapSeconds,
      })),
    );
  }
}
