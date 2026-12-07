import { describe, expect, it } from "vitest";
import { embeddableVideoUrl } from "@/lib/video";

// Видео в уроках (урок 6): только известные видеохостинги и только https.

describe("ссылка на видео", () => {
  it("принимает ссылки для встраивания с видеохостингов", () => {
    expect(embeddableVideoUrl("https://kinescope.io/embed/abc123")).toBe("https://kinescope.io/embed/abc123");
    expect(embeddableVideoUrl("https://vk.com/video_ext.php?oid=-1&id=2&hash=x")).toContain("vk.com/video_ext.php");
    expect(embeddableVideoUrl("https://rutube.ru/play/embed/abc")).toBe("https://rutube.ru/play/embed/abc");
  });

  it("обычные ссылки Rutube и YouTube превращает в ссылки для встраивания", () => {
    expect(embeddableVideoUrl("https://rutube.ru/video/abc123/")).toBe("https://rutube.ru/play/embed/abc123");
    expect(embeddableVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
  });

  it("не пускает чужие сайты, http и мусор", () => {
    expect(embeddableVideoUrl("https://evil.example.com/kinescope.io")).toBeNull();
    expect(embeddableVideoUrl("https://kinescope.io.evil.com/embed/1")).toBeNull();
    expect(embeddableVideoUrl("http://kinescope.io/embed/1")).toBeNull();
    expect(embeddableVideoUrl("javascript:alert(1)")).toBeNull();
    expect(embeddableVideoUrl("не ссылка")).toBeNull();
  });
});
