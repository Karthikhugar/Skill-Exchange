#!/usr/bin/env node
/**
 * Idempotent VTU Syllabus Importer for SkillExchange
 * Reads supabase/data/vtu/{2022-first-year,2022-branches,2025-first-year,2025-branches}.json
 * and upserts the full Engineering > VTU > Scheme > Branch > Semester > Subject > Module > Topic tree
 * in fast PostgreSQL batches (safe to re-run anytime).
 *
 * Usage:
 *   $env:DATABASE_URL="postgresql://..."
 *   node scripts/import-vtu.mjs
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Resolve pg from project or scratch fallback
let pg;
try {
  pg = require("pg");
} catch {
  pg = require("C:/Users/karth/.gemini/antigravity/brain/b6cb71f4-a019-435a-87ed-bbc454c6d705/scratch/node_modules/pg");
}

const DATA_DIR = path.resolve(process.cwd(), "supabase/data/vtu");
const DATA_FILES = [
  "2022-first-year.json",
  "2022-branches.json",
  "2025-first-year.json",
  "2025-branches.json",
];

function slugify(str, maxLen = 48) {
  const base = String(str || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (base.length <= maxLen) return base || "item";
  const hash = crypto.createHash("md5").update(base).digest("hex").slice(0, 6);
  return `${base.slice(0, maxLen - 7)}-${hash}`;
}

async function upsertBatch(client, rows) {
  if (rows.length === 0) return new Map();
  // Deduplicate by slug inside the batch
  const dedup = new Map();
  for (const r of rows) {
    if (!dedup.has(r.slug)) dedup.set(r.slug, r);
  }
  const unique = Array.from(dedup.values());
  const idBySlug = new Map();

  const CHUNK = 500;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const parentIds = slice.map((r) => r.parent_id);
    const names = slice.map((r) => r.name);
    const types = slice.map((r) => r.type);
    const slugs = slice.map((r) => r.slug);
    const codes = slice.map((r) => r.subject_code ?? null);
    const schemes = slice.map((r) => r.scheme ?? null);
    const sems = slice.map((r) => r.semester ?? null);
    const credits = slice.map((r) => r.credits ?? null);
    const urls = slice.map((r) => r.source_url ?? null);

    const res = await client.query(
      `
      INSERT INTO public.categories (
        parent_id, name, type, slug, subject_code, scheme, semester, credits, source_url
      )
      SELECT * FROM UNNEST(
        $1::uuid[],
        $2::text[],
        $3::public.category_type[],
        $4::text[],
        $5::text[],
        $6::text[],
        $7::smallint[],
        $8::numeric[],
        $9::text[]
      )
      ON CONFLICT (slug) DO UPDATE SET
        parent_id = EXCLUDED.parent_id,
        name = EXCLUDED.name,
        type = EXCLUDED.type,
        subject_code = COALESCE(EXCLUDED.subject_code, public.categories.subject_code),
        scheme = COALESCE(EXCLUDED.scheme, public.categories.scheme),
        semester = COALESCE(EXCLUDED.semester, public.categories.semester),
        credits = COALESCE(EXCLUDED.credits, public.categories.credits),
        source_url = COALESCE(EXCLUDED.source_url, public.categories.source_url)
      RETURNING id, slug;
      `,
      [parentIds, names, types, slugs, codes, schemes, sems, credits, urls]
    );
    for (const row of res.rows) {
      idBySlug.set(row.slug, row.id);
    }
  }
  return idBySlug;
}

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("ERROR: Set DATABASE_URL environment variable before running.");
    process.exit(1);
  }

  const client = new pg.Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    // 1. Ensure Engineering root & VTU university node
    let engRes = await client.query(
      `SELECT id FROM public.categories WHERE slug = 'engineering' LIMIT 1;`
    );
    let engId = engRes.rows[0]?.id;
    if (!engId) {
      const ins = await client.query(
        `INSERT INTO public.categories (parent_id, name, type, slug)
         VALUES (NULL, 'Engineering', 'level', 'engineering')
         RETURNING id;`
      );
      engId = ins.rows[0].id;
    }

    const vtuMap = await upsertBatch(client, [
      {
        parent_id: engId,
        name: "VTU",
        type: "university",
        slug: "vtu",
      },
    ]);
    const vtuId = vtuMap.get("vtu");

    // 2. Load all JSON files
    const entries = [];
    for (const file of DATA_FILES) {
      const fp = path.join(DATA_DIR, file);
      if (!fs.existsSync(fp)) continue;
      const arr = JSON.parse(fs.readFileSync(fp, "utf8"));
      entries.push(...arr);
    }

    // Level 1: Schemes
    const schemeRows = [];
    const schemeSeen = new Set();
    for (const e of entries) {
      const sSlug = `vtu-${slugify(e.scheme, 24)}`;
      if (!schemeSeen.has(sSlug)) {
        schemeSeen.add(sSlug);
        schemeRows.push({
          parent_id: vtuId,
          name: e.scheme,
          type: "scheme",
          slug: sSlug,
          scheme: e.scheme,
        });
      }
    }
    const schemeIds = await upsertBatch(client, schemeRows);

    // Level 2: Branches
    const branchRows = [];
    for (const e of entries) {
      const sSlug = `vtu-${slugify(e.scheme, 24)}`;
      const bSlug = `${sSlug}-${slugify(e.branch, 42)}`;
      branchRows.push({
        parent_id: schemeIds.get(sSlug),
        name: e.branch,
        type: "branch",
        slug: bSlug,
        scheme: e.scheme,
      });
    }
    const branchIds = await upsertBatch(client, branchRows);

    // Level 3: Semesters
    const semRows = [];
    for (const e of entries) {
      const sSlug = `vtu-${slugify(e.scheme, 24)}`;
      const bSlug = `${sSlug}-${slugify(e.branch, 42)}`;
      const branchId = branchIds.get(bSlug);
      for (const semObj of e.semesters) {
        const semSlug = `${bSlug}-sem-${semObj.semester}`;
        semRows.push({
          parent_id: branchId,
          name: `Semester ${semObj.semester}`,
          type: "semester",
          slug: semSlug,
          scheme: e.scheme,
          semester: semObj.semester,
        });
      }
    }
    const semIds = await upsertBatch(client, semRows);

    // Level 4: Subjects
    const subjRows = [];
    for (const e of entries) {
      const sSlug = `vtu-${slugify(e.scheme, 24)}`;
      const bSlug = `${sSlug}-${slugify(e.branch, 42)}`;
      for (const semObj of e.semesters) {
        const semSlug = `${bSlug}-sem-${semObj.semester}`;
        const semId = semIds.get(semSlug);
        for (const sub of semObj.subjects) {
          const codeSlug = slugify(sub.code, 18);
          const subSlug = `${semSlug}-${codeSlug}`;
          subjRows.push({
            parent_id: semId,
            name: `${sub.code} - ${sub.name}`,
            type: "subject",
            slug: subSlug,
            subject_code: sub.code,
            scheme: e.scheme,
            semester: semObj.semester,
            credits: sub.credits ?? null,
            source_url: sub.source_url ?? null,
          });
        }
      }
    }
    const subjIds = await upsertBatch(client, subjRows);
    console.log(`Upserted ${subjIds.size} VTU subjects.`);

    // Level 5: Modules
    const modRows = [];
    for (const e of entries) {
      const sSlug = `vtu-${slugify(e.scheme, 24)}`;
      const bSlug = `${sSlug}-${slugify(e.branch, 42)}`;
      for (const semObj of e.semesters) {
        const semSlug = `${bSlug}-sem-${semObj.semester}`;
        for (const sub of semObj.subjects) {
          const subSlug = `${semSlug}-${slugify(sub.code, 18)}`;
          const subId = subjIds.get(subSlug);
          if (!subId) continue;
          for (const mod of sub.modules || []) {
            const modSlug = `${subSlug}-m${mod.number}`;
            modRows.push({
              parent_id: subId,
              name: mod.title,
              type: "module",
              slug: modSlug,
              subject_code: sub.code,
              scheme: e.scheme,
              semester: semObj.semester,
              source_url: sub.source_url ?? null,
            });
          }
        }
      }
    }
    const modIds = await upsertBatch(client, modRows);
    console.log(`Upserted ${modIds.size} VTU modules.`);

    // Level 6: Topics
    const topicRows = [];
    for (const e of entries) {
      const sSlug = `vtu-${slugify(e.scheme, 24)}`;
      const bSlug = `${sSlug}-${slugify(e.branch, 42)}`;
      for (const semObj of e.semesters) {
        const semSlug = `${bSlug}-sem-${semObj.semester}`;
        for (const sub of semObj.subjects) {
          const subSlug = `${semSlug}-${slugify(sub.code, 18)}`;
          for (const mod of sub.modules || []) {
            const modSlug = `${subSlug}-m${mod.number}`;
            const modId = modIds.get(modSlug);
            if (!modId) continue;
            (mod.topics || []).forEach((topicName, idx) => {
              const tSlug = `${modSlug}-t${idx + 1}-${slugify(topicName, 24)}`;
              topicRows.push({
                parent_id: modId,
                name: topicName,
                type: "topic",
                slug: tSlug,
                subject_code: sub.code,
                scheme: e.scheme,
                semester: semObj.semester,
                source_url: sub.source_url ?? null,
              });
            });
          }
        }
      }
    }
    const topicIds = await upsertBatch(client, topicRows);
    console.log(`Upserted ${topicIds.size} VTU topics.`);
    console.log("VTU_IMPORT_COMPLETE");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("VTU_IMPORT_ERROR:", err);
  process.exit(1);
});
