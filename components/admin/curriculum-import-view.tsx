"use client";

import * as React from "react";
import { BookOpen, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";

interface CsvRow {
  scheme: string;
  branch: string;
  semester: string;
  subject_code: string;
  subject_name: string;
  credits?: string;
  source_url?: string;
  module_title?: string;
  topic_name?: string;
}

const SAMPLE_CSV = `scheme,branch,semester,subject_code,subject_name,credits,source_url,module_title,topic_name
2025 Scheme,Computer Science & Engineering,5,1BCS501,Software Engineering & Project Management,4,https://vtu.ac.in/en/b-e-scheme-syllabus/,Module 1: Process Models,Agile Development Lifecycle`;

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function parseCsvText(raw: string): { rows: CsvRow[]; errors: string[] } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { rows: [], errors: ["Include a header row and at least one data row."] };
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const required = ["scheme", "branch", "semester", "subject_code", "subject_name"];
  const missing = required.filter((k) => !headers.includes(k));
  if (missing.length > 0) {
    return { rows: [], errors: [`Missing required columns: ${missing.join(", ")}`] };
  }

  const rows: CsvRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] ?? "";
    });
    const sem = Number(rec.semester);
    if (!rec.branch || !rec.subject_code || !rec.subject_name || !(sem >= 1 && sem <= 8)) {
      errors.push(`Row ${i + 1}: invalid branch, code, subject_name, or semester (1-8).`);
      continue;
    }
    rows.push({
      scheme: rec.scheme || "2022 Scheme",
      branch: rec.branch,
      semester: String(sem),
      subject_code: rec.subject_code.toUpperCase(),
      subject_name: rec.subject_name,
      credits: rec.credits || undefined,
      source_url: rec.source_url || undefined,
      module_title: rec.module_title || undefined,
      topic_name: rec.topic_name || undefined,
    });
  }
  return { rows, errors };
}

export function CurriculumImportView({
  stats,
}: {
  stats: { branches: number; subjects: number; modules: number; topics: number };
}) {
  const [csvText, setCsvText] = React.useState("");
  const [importing, setImporting] = React.useState(false);
  const [lastResult, setLastResult] = React.useState<number | null>(null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  const parsed = React.useMemo(
    () => (csvText.trim() ? parseCsvText(csvText) : { rows: [], errors: [] }),
    [csvText]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    setCsvText(text);
    setLastResult(null);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "vtu-curriculum-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (parsed.rows.length === 0) {
      toast.error("No valid rows to import.");
      return;
    }
    setImporting(true);
    try {
      const supabase = createClient();
      let totalProcessed = 0;
      const BATCH = 100;
      for (let i = 0; i < parsed.rows.length; i += BATCH) {
        const chunk = parsed.rows.slice(i, i + BATCH);
        const { data, error } = await supabase.rpc("admin_upsert_vtu_rows", {
          p_rows: chunk,
        });
        if (error) throw error;
        totalProcessed += Number(data?.processed ?? chunk.length);
      }
      setLastResult(totalProcessed);
      toast.success(`Upserted ${totalProcessed} VTU curriculum rows.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <PageMotion className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "VTU Branches", value: stats.branches },
          { label: "Verified Subjects", value: stats.subjects },
          { label: "Syllabus Modules", value: stats.modules },
          { label: "Key Topics", value: stats.topics },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {item.value.toLocaleString()}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-4 w-4 text-indigo-400" />
              Import VTU Syllabus CSV
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Idempotent upsert by scheme, branch, semester, subject code, module, and topic.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadSample}
            >
              <Download className="h-3.5 w-3.5" />
              Template CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Choose CSV
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <Textarea
            rows={8}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setLastResult(null);
            }}
            placeholder={SAMPLE_CSV}
            className="font-mono text-xs"
            aria-label="VTU CSV data"
          />

          {parsed.errors.length > 0 && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 space-y-1">
              {parsed.errors.slice(0, 5).map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          )}

          {parsed.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Badge tone="brand">
                  <BookOpen className="h-3 w-3" />
                  {parsed.rows.length} valid row{parsed.rows.length === 1 ? "" : "s"} ready
                </Badge>
                <Button
                  type="button"
                  loading={importing}
                  onClick={handleImport}
                >
                  Upsert into VTU tree
                </Button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-border/70">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border/60 bg-muted/30 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Scheme</th>
                      <th className="px-3 py-2">Branch</th>
                      <th className="px-3 py-2">Sem</th>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2">Module / Topic</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {parsed.rows.slice(0, 8).map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{r.scheme}</td>
                        <td className="px-3 py-2">{r.branch}</td>
                        <td className="px-3 py-2">{r.semester}</td>
                        <td className="px-3 py-2 font-mono">{r.subject_code}</td>
                        <td className="px-3 py-2">{r.subject_name}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {[r.module_title, r.topic_name].filter(Boolean).join(" › ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {lastResult !== null && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Successfully upserted {lastResult} curriculum row{lastResult === 1 ? "" : "s"}.
            </div>
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
