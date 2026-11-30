import path from "node:path";
import { defineConfig } from "vitest/config";

// Быстрые тесты правил (права доступа, проверка файлов, форматирование).
// Запуск: npm test
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
