"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

// Графики дашборда (урок 8). Готовые варианты графиков: https://ui.shadcn.com/charts

const money = (value: number) =>
  new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 }).format(value);
const short = (value: number) => (value >= 1_000_000 ? `${Math.round(value / 100_000) / 10}м` : value >= 1000 ? `${Math.round(value / 1000)}к` : String(value));

const revenueConfig = { revenue: { label: "Выручка", color: "var(--primary)" } } satisfies ChartConfig;

/** Линия — как меняется со временем: выручка по дням или месяцам */
export function RevenueChart({ data }: { data: { label: string; revenue: number }[] }) {
  return (
    <ChartContainer config={revenueConfig} className="h-64 w-full">
      <AreaChart data={data} margin={{ left: -10, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={short} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(value) => money(Number(value))} />} />
        <Area dataKey="revenue" type="monotone" fill="var(--color-revenue)" fillOpacity={0.15} stroke="var(--color-revenue)" strokeWidth={2} />
      </AreaChart>
    </ChartContainer>
  );
}

const salesConfig = { sales: { label: "Продаж", color: "var(--primary)" } } satisfies ChartConfig;

/** Столбцы — сравнение: продажи по курсам */
export function SalesByCourseChart({ data }: { data: { title: string; sales: number }[] }) {
  return (
    <ChartContainer config={salesConfig} className="w-full" style={{ height: Math.max(160, data.length * 44) }}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 16 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis
          type="category"
          dataKey="title"
          tickLine={false}
          axisLine={false}
          width={140}
          tickFormatter={(t: string) => (t.length > 22 ? `${t.slice(0, 21)}…` : t)}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Bar dataKey="sales" fill="var(--color-sales)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
