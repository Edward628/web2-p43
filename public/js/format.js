// Romanian text for roles, dates, counts and authors. No DOM here, so it is tested in
// node (test/page-scripts.test.js).

// Romanian role labels (CONTEXT.md).
export const ROLE = { student: 'student', assistant: 'asistent', professor: 'profesor' };

const MONTHS = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

// A number with a dot every three digits: 12.480.
export const formatNumber = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');

// 1 minut, 19 minute, 20 de minute, 101 minute, 12.480 de minute.
export function formatCount(n, one, many) {
  if (n === 1) return `1 ${one}`;
  const lastTwo = n % 100;
  const of = n !== 0 && (lastTwo === 0 || lastTwo >= 20) ? 'de ' : '';
  return `${formatNumber(n)} ${of}${many}`;
}

export const formatAnswers = (count) => (count ? formatCount(count, 'răspuns', 'răspunsuri') : 'niciun răspuns');

// The day something was posted, in the reader's time zone: 9 dec.
export function formatDay(iso, now = new Date()) {
  const date = new Date(iso);
  const year = date.getFullYear() === now.getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${year}`;
}

// When something was posted, in the reader's time zone.
export function formatWhen(iso, now = new Date()) {
  const date = new Date(iso);
  const minutes = Math.floor((now - date) / 60_000);
  if (minutes < 1) return 'acum';
  if (minutes < 60) return `acum ${formatCount(minutes, 'minut', 'minute')}`;

  const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return `azi, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `ieri, ${time}`;
  return `${formatDay(iso, now)}, ${time}`;
}

const LEVEL = {
  public: 'Public',
  anonymous_to_classmates: 'Anonim pentru colegi',
  anonymous_to_professor: 'Anonim și pentru profesor',
};

// Who wrote a post, from the fields of src/authorship.js: the name, and the
// level when it says something (always on the reader's own posts). hidden: the
// reader only learns that the post is anonymous.
export function describeAuthor({ mine, author, anonymity }) {
  if (mine) return { name: 'Tu', level: LEVEL[anonymity], hidden: false };
  if (!author) return { name: 'Anonim', level: null, hidden: true };
  return { name: author.displayName, level: anonymity === 'public' ? null : LEVEL[anonymity], hidden: false };
}

// A time of day in the reader's time zone: 9:05, 14:30.
export const formatTime = (iso) => {
  const date = new Date(iso);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
};

// A file's size: 340 KB, 4,1 MB, 2 MB.
export function formatSize(bytes) {
  const MB = 1024 * 1024;
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / MB).toFixed(1).replace(/\.0$/, '').replace('.', ',')} MB`;
}

// What the question page says of an attachment that is not shown in it (D-029).
export const attachmentFacts = ({ size }) => `PDF · ${formatSize(size)} · se descarcă`;
