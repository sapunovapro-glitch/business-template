import { Card, CardContent, CardHeader } from "@/components/ui/card";

// Оформление юридических страниц: заголовок и разделы обычным текстом (без HTML).

export type LegalSection = { title: string; paragraphs: string[] };

export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: LegalSection[] }) {
  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">Редакция от {updated}</p>
      </CardHeader>
      <CardContent className="grid gap-5 text-sm leading-relaxed">
        {sections.map((s, i) => (
          <section key={s.title} className="grid gap-2">
            <h2 className="text-base font-semibold">
              {i + 1}. {s.title}
            </h2>
            {s.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
