import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildStepSearchQueries, rankRelevantPlaylists, relevanceScore, type StepTopic } from "./roadmapPlaylistRelevance";

const week1: StepTopic = {
  title: "Week 1 — Nutrition এবং Mental Health-এর মৌলিক ধারণা",
  description: "সুষম খাদ্যাভ্যাস এবং মানসিক সুস্থতার প্রাথমিক ভিত্তি তৈরি করা।",
  details: [
    "ম্যাক্রোনিউট্রিয়েন্টস যেমন কার্বোহাইড্রেট, প্রোটিন এবং ফ্যাট সম্পর্কে জানুন।",
    "দৈনিক খাদ্যের তালিকা থেকে প্রসেসড ফুড বা প্রক্রিয়াজাত খাবার কমানোর পরিকল্পনা করুন।",
  ],
  category: "Health & Wellness",
};

const week2: StepTopic = {
  title: "Week 2 — দৈনন্দিন খাদ্য তালিকা এবং হাইড্রেশন",
  description: "শরীরের শক্তি ও বিপাকক্রিয়া (Metabolism) ঠিক রাখতে পর্যাপ্ত পুষ্টি ও পানি গ্রহণ করা।",
  details: ["প্রতিদিন অন্তত ৮ গ্লাস পানি পান করার অভ্যাস করুন।"],
};

const p = (title: string, description = "") => ({ playlistId: title, title, channelTitle: "", description });

describe("buildStepSearchQueries", () => {
  it("builds separate searches from title, description and details", () => {
    const queries = buildStepSearchQueries(week1);
    assert.equal(queries.length, 3);
    assert.equal(queries[0], "nutrition mental health");
    assert.match(queries[1], /সুষম/);
    assert.match(queries[2], /কার্বোহাইড্রেট/);
  });

  it("never returns blank or repeated queries", () => {
    assert.deepEqual(buildStepSearchQueries({ title: "", description: "" }), []);
    const same = buildStepSearchQueries({ title: "React hooks", description: "React hooks" });
    assert.deepEqual(same, ["react hooks"]);
  });

  it("anchors a vague title to the category", () => {
    assert.deepEqual(buildStepSearchQueries({ title: "Week 1 — Basics", description: "", category: "Python" }), ["python"]);
  });
});

describe("rankRelevantPlaylists", () => {
  it("drops the unrelated playlists seen for the week 2 step", () => {
    const junk = [
      p("রূহানী শক্তি বৃদ্ধির আমল"),
      p("India Alert Bangla"),
      p("SCHOOL GANG | স্কুল গ্যাং ! ২"),
      p("Bangla Nasheed Collection"),
      p("AUTOPSIE"),
    ];
    assert.deepEqual(rankRelevantPlaylists(junk, week2), []);
  });

  it("drops animal-feed and baby-food playlists for the week 1 step", () => {
    const junk = [p("চিনা হাঁসের খাবার তালিকা | Duck Feed Guide"), p("৬ মাসের বাচ্চার খাদ্য তালিকা")];
    assert.deepEqual(rankRelevantPlaylists(junk, week1), []);
  });

  it("keeps and ranks playlists about the step's subject", () => {
    const good = p("Nutrition and Mental Health | পুষ্টি ও মানসিক স্বাস্থ্য");
    const ok = p("সুষম খাদ্যাভ্যাস ও মানসিক সুস্থতা");
    const result = rankRelevantPlaylists([p("Cooking show"), ok, good], week1);
    assert.deepEqual(result.map((x) => x.title), [good.title, ok.title].sort((a, b) => relevanceScore(p(b), week1) - relevanceScore(p(a), week1)));
    assert.ok(result.length === 2);
  });

  it("uses the playlist description too", () => {
    const withDescription = p("Health series", "Nutrition and mental health explained simply");
    assert.equal(rankRelevantPlaylists([withDescription], week1).length, 1);
  });
});
