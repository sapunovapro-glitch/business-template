import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { courseFormatLabel } from "@/lib/catalog";
import { formatMoney, plural } from "@/lib/format";

// Карточка курса в каталоге (урок 9)

export type CatalogCourse = {
  id: string;
  title: string;
  description: string | null;
  price: number;
  durationWeeks: number | null;
  format: string;
  hasCover: boolean;
  direction: string | null;
};

export function CourseCard({ course }: { course: CatalogCourse }) {
  return (
    <Card className="overflow-hidden pt-0" data-testid="catalog-card">
      <Link href={`/catalog/${course.id}`} className="block aspect-video bg-muted">
        {course.hasCover ? (
          // Обычный img: обложки отдаёт наш сервер, оптимизация картинок не нужна
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/covers/${course.id}`} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <GraduationCap className="size-10" />
          </div>
        )}
      </Link>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap gap-1">
          {course.direction && <Badge variant="secondary">{course.direction}</Badge>}
          <Badge variant="outline">{courseFormatLabel(course.format)}</Badge>
        </div>
        <CardTitle>
          <Link href={`/catalog/${course.id}`} className="hover:underline">
            {course.title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 text-sm text-muted-foreground">
        <p className="line-clamp-3">{course.description}</p>
      </CardContent>
      <CardFooter className="flex items-center justify-between gap-2">
        <span className="text-lg font-semibold">{course.price > 0 ? formatMoney(course.price) : "Бесплатно"}</span>
        {course.durationWeeks && (
          <span className="text-sm text-muted-foreground">
            {course.durationWeeks} {plural(course.durationWeeks, ["неделя", "недели", "недель"])}
          </span>
        )}
      </CardFooter>
    </Card>
  );
}
