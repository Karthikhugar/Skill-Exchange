"use client";

import * as React from "react";
import {
  Award,
  CheckCircle2,
  Edit3,
  HelpCircle,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category, QuestionAdmin, TestRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";
import {
  CategoryTreePicker,
  type SelectedCategorySummary,
} from "@/components/shared/category-tree-picker";

export function AdminTestsView({
  initialTests,
  initialQuestions,
  topics,
  rootCategories = [],
}: {
  initialTests: TestRecord[];
  initialQuestions: QuestionAdmin[];
  topics: { id: string; label: string }[];
  rootCategories?: Category[];
}) {
  const [tests, setTests] = React.useState(initialTests);
  const [questions, setQuestions] = React.useState(initialQuestions);
  const [selectedTestId, setSelectedTestId] = React.useState<string>(
    initialTests[0]?.id ?? ""
  );

  // Test modal state
  const [testModalOpen, setTestModalOpen] = React.useState(false);
  const [editingTest, setEditingTest] = React.useState<TestRecord | null>(null);
  const [testTitle, setTestTitle] = React.useState("");
  const [testCatId, setTestCatId] = React.useState(topics[0]?.id ?? "");
  const [testCatSummary, setTestCatSummary] =
    React.useState<SelectedCategorySummary | null>(null);
  const [testDiff, setTestDiff] = React.useState("Intermediate");
  const [testPassMark, setTestPassMark] = React.useState(60);
  const [testTimeMin, setTestTimeMin] = React.useState(15);

  // Question modal state
  const [qModalOpen, setQModalOpen] = React.useState(false);
  const [editingQ, setEditingQ] = React.useState<QuestionAdmin | null>(null);
  const [qText, setQText] = React.useState("");
  const [qOptions, setQOptions] = React.useState<string[]>(["", "", "", ""]);
  const [qCorrectIdx, setQCorrectIdx] = React.useState<number>(0);

  const [saving, setSaving] = React.useState(false);

  const selectedTest =
    tests.find((t) => t.id === selectedTestId) ?? tests[0] ?? null;

  const activeQuestions = React.useMemo(
    () => questions.filter((q) => q.test_id === selectedTest?.id),
    [questions, selectedTest]
  );

  const topicMap = React.useMemo(() => {
    const m = new Map<string, string>();
    topics.forEach((t) => m.set(t.id, t.label));
    return m;
  }, [topics]);

  const openCreateTest = () => {
    setEditingTest(null);
    setTestTitle("");
    setTestCatId(topics[0]?.id ?? "");
    setTestDiff("Intermediate");
    setTestPassMark(60);
    setTestTimeMin(15);
    setTestModalOpen(true);
  };

  const openEditTest = (t: TestRecord) => {
    setEditingTest(t);
    setTestTitle(t.title);
    setTestCatId(t.category_id);
    setTestDiff(t.difficulty);
    setTestPassMark(t.pass_mark);
    setTestTimeMin(t.time_limit_min);
    setTestModalOpen(true);
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (testTitle.trim().length < 3 || !testCatId) {
      toast.error("Please provide a valid title and topic.");
      return;
    }
    if (testPassMark < 1 || testPassMark > 100) {
      toast.error("Pass mark must be between 1 and 100.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      if (editingTest) {
        const { data, error } = await supabase
          .from("tests")
          .update({
            title: testTitle.trim(),
            category_id: testCatId,
            difficulty: testDiff,
            pass_mark: testPassMark,
            time_limit_min: testTimeMin,
          })
          .eq("id", editingTest.id)
          .select("*")
          .single();
        if (error || !data) throw error || new Error("Update failed");
        setTests((prev) =>
          prev.map((x) => (x.id === editingTest.id ? (data as TestRecord) : x))
        );
        toast.success("Test updated");
      } else {
        const { data, error } = await supabase
          .from("tests")
          .insert({
            title: testTitle.trim(),
            category_id: testCatId,
            difficulty: testDiff,
            pass_mark: testPassMark,
            time_limit_min: testTimeMin,
          })
          .select("*")
          .single();
        if (error || !data) throw error || new Error("Creation failed");
        setTests((prev) => [data as TestRecord, ...prev]);
        setSelectedTestId(data.id);
        toast.success("Test created");
      }
      setTestModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save test.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTest = async (t: TestRecord) => {
    if (!window.confirm(`Delete "${t.title}" and all of its questions?`)) return;
    try {
      const supabase = createClient();
      const { error } = await supabase.from("tests").delete().eq("id", t.id);
      if (error) throw error;
      const next = tests.filter((x) => x.id !== t.id);
      setTests(next);
      setQuestions((prev) => prev.filter((q) => q.test_id !== t.id));
      if (selectedTestId === t.id) setSelectedTestId(next[0]?.id ?? "");
      toast.success("Test deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete test.");
    }
  };

  const openCreateQuestion = () => {
    setEditingQ(null);
    setQText("");
    setQOptions(["", "", "", ""]);
    setQCorrectIdx(0);
    setQModalOpen(true);
  };

  const openEditQuestion = (q: QuestionAdmin) => {
    setEditingQ(q);
    setQText(q.text);
    setQOptions([
      q.options[0] ?? "",
      q.options[1] ?? "",
      q.options[2] ?? "",
      q.options[3] ?? "",
    ]);
    setQCorrectIdx(q.correct_index);
    setQModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTest) return;
    const cleanedOpts = qOptions.map((o) => o.trim());
    if (qText.trim().length < 5) {
      toast.error("Question text must be at least 5 characters.");
      return;
    }
    if (cleanedOpts.some((o) => !o)) {
      toast.error("All 4 answer options are required.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      if (editingQ) {
        const { data, error } = await supabase
          .from("questions")
          .update({
            text: qText.trim(),
            options: cleanedOpts,
            correct_index: qCorrectIdx,
          })
          .eq("id", editingQ.id)
          .select("*")
          .single();
        if (error || !data) throw error || new Error("Update failed");
        setQuestions((prev) =>
          prev.map((q) => (q.id === editingQ.id ? (data as QuestionAdmin) : q))
        );
        toast.success("Question updated");
      } else {
        const { data, error } = await supabase
          .from("questions")
          .insert({
            test_id: selectedTest.id,
            text: qText.trim(),
            options: cleanedOpts,
            correct_index: qCorrectIdx,
          })
          .select("*")
          .single();
        if (error || !data) throw error || new Error("Insert failed");
        setQuestions((prev) => [...prev, data as QuestionAdmin]);
        toast.success("Question added");
      }
      setQModalOpen(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not save question."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (q: QuestionAdmin) => {
    try {
      const supabase = createClient();
      const { error } = await supabase.from("questions").delete().eq("id", q.id);
      if (error) throw error;
      setQuestions((prev) => prev.filter((x) => x.id !== q.id));
      toast.success("Question removed");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not delete question."
      );
    }
  };

  return (
    <PageMotion className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Skill Tests &amp; Question Bank</h2>
          <p className="text-xs text-muted-foreground">
            Correct answers stay hidden behind RLS and server grading RPCs.
          </p>
        </div>
        <Button size="sm" onClick={openCreateTest}>
          <Plus className="h-4 w-4" />
          New test
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        {/* Tests List */}
        <div className="space-y-2.5">
          {tests.map((t) => {
            const count = questions.filter((q) => q.test_id === t.id).length;
            const active = selectedTest?.id === t.id;
            return (
              <div
                key={t.id}
                className={cn(
                  "rounded-2xl border p-4 transition-all",
                  active
                    ? "border-indigo-500 bg-indigo-500/10"
                    : "border-border/80 bg-card hover:border-indigo-500/40"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTestId(t.id)}
                    className="flex-1 text-left cursor-pointer min-w-0"
                  >
                    <p className="truncate text-sm font-semibold text-foreground">
                      {t.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {topicMap.get(t.category_id) || "Topic"}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${t.title}`}
                      onClick={() => openEditTest(t)}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${t.title}`}
                      onClick={() => handleDeleteTest(t)}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Badge tone="outline">{count} MCQs</Badge>
                  <Badge tone="brand">Pass {t.pass_mark}%</Badge>
                  <Badge tone="default">{t.difficulty}</Badge>
                </div>
              </div>
            );
          })}
        </div>

        {/* Questions Editor for Selected Test */}
        {selectedTest ? (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  {selectedTest.title}
                </CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {activeQuestions.length} questions · Pass mark{" "}
                  {selectedTest.pass_mark}/100 · {selectedTest.time_limit_min}{" "}
                  mins
                </p>
              </div>
              <Button size="sm" onClick={openCreateQuestion}>
                <Plus className="h-4 w-4" />
                Add question
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {activeQuestions.length === 0 ? (
                <EmptyState
                  icon={<HelpCircle className="h-6 w-6" />}
                  title="No questions yet"
                  description="Add multiple-choice questions to make this test live."
                  action={
                    <Button size="sm" onClick={openCreateQuestion}>
                      <Plus className="h-4 w-4" />
                      Add first question
                    </Button>
                  }
                />
              ) : (
                activeQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-border/70 bg-secondary/20 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold">
                        {idx + 1}. {q.text}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label="Edit question"
                          onClick={() => openEditQuestion(q)}
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete question"
                          onClick={() => handleDeleteQuestion(q)}
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => (
                        <div
                          key={optIdx}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs",
                            optIdx === q.correct_index
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 font-medium"
                              : "border-border/60 bg-background/50 text-muted-foreground"
                          )}
                        >
                          {optIdx === q.correct_index && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate">{opt}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ) : (
          <EmptyState
            icon={<Award className="h-6 w-6" />}
            title="Select or create a test"
            description="Choose a test on the left or create a new skill assessment."
          />
        )}
      </div>

      {/* Create/Edit Test Dialog */}
      <Dialog open={testModalOpen} onOpenChange={setTestModalOpen}>
        <DialogContent>
          <DialogTitle>
            {editingTest ? "Edit skill test" : "Create skill test"}
          </DialogTitle>
          <DialogDescription>
            Configure topic, difficulty, pass mark, and time limit.
          </DialogDescription>
          <form onSubmit={handleSaveTest} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="t-title">Test title</Label>
              <Input
                id="t-title"
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
                placeholder="e.g. Organic Reaction Mechanisms Check"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Curriculum Subject / Module / Topic</Label>
              <CategoryTreePicker
                mode="single"
                compact
                selectableTypes={["subject", "module", "topic"]}
                initialRoots={rootCategories}
                selectedIds={testCatId ? [testCatId] : []}
                selectedSummaries={
                  testCatSummary
                    ? [testCatSummary]
                    : testCatId && topicMap.get(testCatId)
                      ? [
                          {
                            id: testCatId,
                            name: topicMap.get(testCatId)!,
                            type: "topic",
                          },
                        ]
                      : []
                }
                placeholder="Search VTU subject code or topic..."
                onChange={(ids, summaries) => {
                  setTestCatId(ids[0] ?? "");
                  setTestCatSummary(summaries[0] ?? null);
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="t-diff">Difficulty</Label>
                <select
                  id="t-diff"
                  value={testDiff}
                  onChange={(e) => setTestDiff(e.target.value)}
                  className="h-11 w-full rounded-xl border border-input bg-background px-2.5 text-sm"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-pass">Pass mark</Label>
                <Input
                  id="t-pass"
                  type="number"
                  min={1}
                  max={100}
                  value={testPassMark}
                  onChange={(e) => setTestPassMark(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-time">Minutes</Label>
                <Input
                  id="t-time"
                  type="number"
                  min={1}
                  max={120}
                  value={testTimeMin}
                  onChange={(e) => setTestTimeMin(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTestModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save test
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create/Edit Question Dialog */}
      <Dialog open={qModalOpen} onOpenChange={setQModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogTitle>
            {editingQ ? "Edit question" : "Add MCQ question"}
          </DialogTitle>
          <DialogDescription>
            Enter 4 options and mark the single correct answer.
          </DialogDescription>
          <form onSubmit={handleSaveQuestion} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="q-text">Question prompt</Label>
              <Textarea
                id="q-text"
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="Write a clear, original concept question..."
              />
            </div>

            <div className="space-y-2.5">
              <Label>Options (select the correct answer)</Label>
              {qOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="correct-option"
                    aria-label={`Mark option ${idx + 1} as correct`}
                    checked={qCorrectIdx === idx}
                    onChange={() => setQCorrectIdx(idx)}
                    className="h-4 w-4 accent-indigo-500 cursor-pointer"
                  />
                  <Input
                    value={opt}
                    onChange={(e) => {
                      const next = [...qOptions];
                      next[idx] = e.target.value;
                      setQOptions(next);
                    }}
                    placeholder={`Option ${idx + 1}`}
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setQModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save question
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
