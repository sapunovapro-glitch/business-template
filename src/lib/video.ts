// Видео в уроках (урок 6). Само видео лежит на видеохостинге, у нас — только ссылка для встраивания.
// Разрешаем только известные видеохостинги и только https — чтобы в урок нельзя было встроить чужую страницу.

const ALLOWED_HOSTS = [
  "kinescope.io", // платный, для онлайн-школ: можно запретить показ на чужих сайтах
  "vk.com", // VK Видео: ссылка «Поделиться → Код для вставки» (video_ext.php)
  "vkvideo.ru",
  "rutube.ru", // Rutube: ссылка вида rutube.ru/play/embed/…
  "youtube.com",
  "www.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "player.vimeo.com",
];

export const VIDEO_HINT =
  "Ссылка для встраивания с видеохостинга: Kinescope, VK Видео, Rutube. В разделе «Поделиться» → «Код для вставки» скопируйте адрес из src=\"…\"";

/** Проверяет ссылку на видео. Возвращает адрес для встраивания или null. */
export function embeddableVideoUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  const allowed = ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  if (!allowed) return null;

  // Обычные ссылки на ролик превращаем в ссылки для встраивания, где это просто
  if (host === "rutube.ru" && url.pathname.startsWith("/video/")) {
    const id = url.pathname.split("/")[2];
    return id ? `https://rutube.ru/play/embed/${id}` : null;
  }
  if ((host === "youtube.com" || host === "www.youtube.com") && url.pathname === "/watch") {
    const id = url.searchParams.get("v");
    return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
  }
  return url.toString();
}
