"use client";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

// Пример графика. Готовые варианты графиков: https://ui.shadcn.com/charts

const config = {
  actions: { label: "Действий", color: "var(--primary)" },
} satisfies ChartConfig;

export function ActivityChart({ data }: { data: { day: string; actions: number }[] }) {
  return (
    <ChartContainer config={config} className="h-64 w-full">
      <BarChart data={data} margin={{ left: -20, right: 4 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Bar dataKey="actions" fill="var(--color-actions)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
