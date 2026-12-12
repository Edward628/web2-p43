// For comparing question titles (D-018): trigrams, and text without diacritics.
// Both are trusted extensions, so the owner of the database may create them
// without being a superuser (on Neon too).
export const up = (pgm) => {
  pgm.createExtension(['pg_trgm', 'unaccent'], { ifNotExists: true });
};

export const down = (pgm) => {
  pgm.dropExtension(['pg_trgm', 'unaccent'], { ifExists: true });
};
