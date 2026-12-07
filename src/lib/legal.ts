// Реквизиты владельца сервиса (урок 10). Берутся из .env — их видно в подвале сайта,
// в политике обработки персональных данных и в оферте. Банки требуют их на сайте для подключения оплаты.

export function getOperator() {
  const env = (key: string) => process.env[key]?.trim() || "";
  return {
    name: env("OPERATOR_NAME"), // ИП Иванова Анна Сергеевна / ООО «Школа»
    inn: env("OPERATOR_INN"),
    ogrn: env("OPERATOR_OGRN"), // ОГРНИП или ОГРН
    address: env("OPERATOR_ADDRESS"),
    email: env("CONTACT_EMAIL"),
    phone: env("CONTACT_PHONE"),
  };
}

export type Operator = ReturnType<typeof getOperator>;

/** Заполнены ли реквизиты, без которых сайт не примут в эквайринг */
export function missingOperatorFields(op: Operator): string[] {
  const labels: [keyof Operator, string][] = [
    ["name", "название (ИП или ООО)"],
    ["inn", "ИНН"],
    ["ogrn", "ОГРН / ОГРНИП"],
    ["email", "почта для связи"],
    ["phone", "телефон"],
  ];
  return labels.filter(([key]) => !op[key]).map(([, label]) => label);
}

/** Пустое поле в документах показываем заметной подсказкой, а не пропуском */
export function orPlaceholder(value: string, what: string): string {
  return value || `[укажите ${what}]`;
}
