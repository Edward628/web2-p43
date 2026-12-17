// The texts of the search and filters on DS-p43-course (D-025). No DOM here, so
// they are tested in node (test/page-scripts.test.js). Text for students never
// says "staff".
import { formatCount } from './format.js';

const questions = (n) => formatCount(n, 'întrebare', 'întrebări');
const STATE = {
  unanswered: 'fără răspuns de la profesor sau asistenți',
  validated: 'cu răspuns validat',
};

// The line above the results, as [bold, rest]; null when there is nothing to say.
// filters: { search, state }, search already trimmed. words: 'some' when no question
// had all the words of the search and these have some of them.
export function foundLine(count, { search, state }, words = 'all') {
  if (search && words === 'some') return ['Niciun rezultat cu toate cuvintele;', ' acestea conțin o parte din ele.'];
  if (search) return [questions(count), ` pentru „${search}”${count > 1 ? ', cele mai potrivite primele' : ''}`];
  if (state) return [questions(count), ` ${STATE[state]}`];
  return null;
}

// The empty state, as [title, help]. folderName: the chosen folder, or null.
export function emptyText({ search, state }, folderName) {
  if (search) return [`Nicio întrebare pentru „${search}”.`, 'Încearcă alte cuvinte sau mai puține; diacriticele nu contează. Poate e o întrebare nouă: pune-o tu.'];
  if (state) return [`Nicio întrebare ${STATE[state]}${folderName ? ` în ${folderName}` : ''}.`, 'Alege alt filtru.'];
  return [`Nicio întrebare în ${folderName}.`, 'Alege alt folder sau pune tu prima întrebare.'];
}

export const FOUND_IN_ANSWER = 'găsit într-un răspuns';
export const SEARCH_ERROR = ['Căutarea nu a mers.', 'Lista de mai jos e cea de dinainte. Încearcă din nou.'];

// Announcements (D-031): the latest 3, then a button for all of them.
export const SHOWN_ANNOUNCEMENTS = 3;
export const allAnnouncementsLabel = (count, expanded) => (
  expanded ? `Arată doar ultimele ${SHOWN_ANNOUNCEMENTS}` : `Vezi toate anunțurile (${count})`
);
