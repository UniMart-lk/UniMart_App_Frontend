// Helpers for the rental chat screen.
import { formatRequestTotal } from './providerRequests';

// Ready-made replies shown above the message box, by who is chatting
export const QUICK_REPLIES = {
  RENTER: ['Sounds good!', 'Can we discuss price?', 'What time works for pickup?', 'Where exactly is the pickup?'],
  PROVIDER: ['Sounds good!', 'What time works for you?', "It'll be ready on time.", 'Please bring your ID.'],
};

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "10:33 AM" */
export function formatMessageTime(value) {
  const date = toDate(value);
  return date ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
}

/** "Today", "Yesterday" or "Mon, Dec 14" for the day separator above a group of messages */
export function formatMessageDay(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return '';
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "May 5 – May 7 · LKR 7,500" for the booking strip at the top of the chat */
export function formatChatBookingLine(booking) {
  if (!booking) return '';
  const start = toDate(booking.startDate);
  const end = toDate(booking.endDate);
  const monthDay = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dates = start && end ? `${monthDay(start)} – ${monthDay(end)}` : '';
  const total = formatRequestTotal(booking.totalPrice);
  return [dates, total].filter(Boolean).join(' · ');
}

/** Messages sorted by id with duplicates (same id) replaced by the newer copy */
export function mergeMessages(current, incoming) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * The list rows: a day label before the first message of each day, then the messages.
 * Each row is { type: 'day', key, label } or { type: 'message', key, message }.
 */
export function buildChatRows(messages, now = new Date()) {
  const rows = [];
  let lastDay = null;
  for (const message of messages) {
    const label = formatMessageDay(message.createdAt, now);
    if (label && label !== lastDay) {
      rows.push({ type: 'day', key: `day-${message.id}`, label });
      lastDay = label;
    }
    rows.push({ type: 'message', key: `m-${message.id}`, message });
  }
  return rows;
}

// Report reasons shown in the chat's report form (keys match the backend)
export const REPORT_REASONS = [
  { key: 'INAPPROPRIATE_MESSAGES', label: 'Inappropriate messages' },
  { key: 'HARASSMENT', label: 'Harassment or abuse' },
  { key: 'SPAM_OR_SCAM', label: 'Spam or scam' },
  { key: 'FRAUD', label: 'Fraudulent activity' },
  { key: 'PERSONAL_INFO', label: 'Sharing personal info' },
  { key: 'IMPERSONATION', label: 'Impersonation' },
  { key: 'OTHER', label: 'Other' },
];

/** Messages whose text contains the search words (case-insensitive); all messages when the search is empty */
export function searchMessages(messages, query) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!needle) return messages;
  return messages.filter((message) => typeof message.text === 'string' && message.text.toLowerCase().includes(needle));
}

/** Messages left after "Clear chat": only those newer than the last message that was cleared */
export function visibleAfterClear(messages, clearedThroughId) {
  if (!Number.isFinite(clearedThroughId)) return messages;
  return messages.filter((message) => message.id > clearedThroughId);
}

/** The badge words under a chat partner's name, e.g. ["Student", "Student Provider", "Verified"] */
export function getParticipantBadges(participant) {
  if (!participant) return [];
  const badges = [];
  if (participant.userType === 'STUDENT') badges.push('Student');
  if (participant.providerType === 'STUDENT_PROVIDER') badges.push('Student Provider');
  if (participant.providerType === 'EXTERNAL_PROVIDER') badges.push('External Provider');
  if (participant.verified) badges.push('Verified');
  return badges;
}

/** Block and mute state from the server, with safe defaults when it is missing */
export function normalizeChatSafety(safety) {
  return {
    available: Boolean(safety?.available),
    blockedByMe: Boolean(safety?.blockedByMe),
    blockedMe: Boolean(safety?.blockedMe),
    muted: Boolean(safety?.muted),
  };
}

/**
 * What replaces the message box when a block is in place, or null when the chat is open.
 * A block the user made comes first, because only they can undo it.
 */
export function getBlockNotice(safety, name) {
  const state = normalizeChatSafety(safety);
  const who = typeof name === 'string' && name.trim() ? name.trim() : 'this user';
  if (state.blockedByMe) {
    return {
      title: `You blocked ${who}`,
      text: "You can't message each other in rental chats until you unblock them.",
      canUnblock: true,
    };
  }
  if (state.blockedMe) {
    return { title: "You can't reply to this conversation", text: 'You can no longer message this person.', canUnblock: false };
  }
  return null;
}

/** The Block dialog's wording: only what the app really enforces (rental chat messages, both ways) */
export const BLOCK_DESCRIPTION =
  "They won't be able to message you in rental chats. You can unblock them later from this chat.";
export const BLOCK_EFFECTS = ['Send you messages', 'Reply to your messages', 'Message you about your other rentals'];
