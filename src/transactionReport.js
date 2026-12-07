function csvText(value) {
  const text = String(value ?? '');
  // Spreadsheet apps can interpret user-entered text as a formula.
  const safe = /^(?:\s*[=+@-]|[\t\r\n])/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function transactionCsv(transactions, t) {
  const header = ['Дата и время', 'Название', 'Категория', 'Сумма (KZT)', 'Комментарий', 'Повтор'].map(label => csvText(t(label)));
  const rows = transactions.map(item => [
    csvText(item.occurredAt.replace('T', ' ')),
    csvText(item.name),
    csvText(t(item.category)),
    item.amount.toFixed(2),
    csvText(item.note),
    csvText(t(item.recurring ? 'Да' : 'Нет')),
  ]);
  return '\ufeff' + [header, ...rows].map(row => row.join(',')).join('\r\n') + '\r\n';
}

export function downloadTransactionReport(transactions, t) {
  const file = new Blob([transactionCsv(transactions, t)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'monetra-transactions.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
