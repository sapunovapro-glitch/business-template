"use client";

// Последний рубеж: ошибка в самом каркасе приложения.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ru">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <div style={{ textAlign: "center" }}>
          <h1>Сервис временно недоступен</h1>
          <p>Попробуйте обновить страницу через минуту.</p>
          <button onClick={reset}>Обновить</button>
        </div>
      </body>
    </html>
  );
}
