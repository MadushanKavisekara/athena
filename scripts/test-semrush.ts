import assert from "node:assert/strict"
import { parsePositionsCsv } from "../src/lib/semrush"

// Semrush Organic Research, Positions export.
const semrush = parsePositionsCsv(
  "﻿Keyword,Position,Previous position,Search Volume,Keyword Difficulty,CPC,URL,Traffic,Traffic (%),Timestamp,Keyword Intents\n" +
    "seo agency,4,6,1300,52,3.1,https://rival.com/seo,120,10.5,2026-09-20,commercial\n" +
    "seo agency,9,0,1300,52,3.1,https://rival.com/blog/seo,5,0.4,2026-09-20,commercial\n" +
    "brand design,12,15,\"1,000\",40,2,https://rival.com/brand,20,1.5,2026-09-20,commercial\n" +
    ",3,1,10,1,1,https://rival.com/x,1,0,2026-09-20,\n",
)
assert.ok(semrush.ok)
assert.equal(semrush.rows.length, 2)
const seo = semrush.rows.find((r) => r.keyword === "seo agency")!
assert.equal(seo.position, 4, "keeps the best position when a keyword repeats")
assert.equal(seo.traffic, 120)
assert.equal(seo.date, "2026-09-20")
assert.equal(semrush.rows.find((r) => r.keyword === "brand design")?.volume, 1000)
assert.equal(semrush.skipped, 2)

// Ahrefs Organic keywords export uses different names.
const ahrefs = parsePositionsCsv(
  "Keyword,Volume,KD,Current position,Current URL,Current organic traffic\n" +
    "logo design,500,20,7,https://rival.com/logo,33\n",
)
assert.ok(ahrefs.ok)
assert.deepEqual(
  [ahrefs.rows[0].position, ahrefs.rows[0].volume, ahrefs.rows[0].difficulty, ahrefs.rows[0].traffic],
  [7, 500, 20, 33],
)

assert.equal(parsePositionsCsv("Domain,Traffic\nrival.com,10\n").ok, false)

console.log("Semrush export checks passed.")
