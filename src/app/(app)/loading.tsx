import { Skeleton } from "@/components/ui/skeleton";

// Заглушка, пока страница загружается
export default function Loading() {
  return (
    <div className="grid gap-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-full max-w-md" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
