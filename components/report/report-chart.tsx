"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function ReportPerformanceChart({
  data,
}: {
  data: { topic: string; avg_score: number; attempts: number }[];
}) {
  if (data.length === 0) return null;

  const formatted = data.slice(0, 8).map((d) => ({
    ...d,
    shortTopic: d.topic.length > 18 ? `${d.topic.slice(0, 16)}…` : d.topic,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={formatted} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
          <XAxis
            dataKey="shortTopic"
            tick={{ fontSize: 11, fill: "currentColor" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 11, fill: "currentColor" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "rgba(15, 23, 42, 0.92)",
              borderColor: "rgba(99, 102, 241, 0.35)",
              borderRadius: "12px",
              fontSize: "12px",
              color: "#f8fafc",
            }}
          />
          <Bar dataKey="avg_score" name="Avg Score (%)" fill="#6366f1" radius={[8, 8, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
