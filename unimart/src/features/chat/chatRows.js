// Group by the local calendar date, using the same timezone as the message clock.
export function formatMessageDay(value) {
  if (value == null || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return [day, month, date.getFullYear()].join('/');
}

/**
 * The list rows: a day label before the first message of each day, then the messages.
 * Each row is { type: 'day', key, label } or { type: 'message', key, message }.
 */
export function buildChatRows(messages) {
  const rows = [];
  let lastDay = null;
  for (const message of messages) {
    const label = formatMessageDay(message.createdAt);
    if (label && label !== lastDay) {
      rows.push({ type: 'day', key: `day-${message.id}`, label });
      lastDay = label;
    }
    rows.push({ type: 'message', key: `m-${message.id}`, message });
  }
  return rows;
}
