// In-memory data store and domain logic. Kept intentionally simple since
// the app only needs to survive a single server process lifetime for
// this exercise.
let books = [];
let nextBookId = 1;

function findBook(id) {
  return books.find((b) => b.id === id) || null;
}

function computeFee(book) {
  return Math.floor(book.baseFee * 100) / 100;
}

function enrichBook(book) {
  return { ...book, fee: computeFee(book) };
}

/**
 * Whether `title` is already in use by an active (non-archived) book
 * other than `excludeId`. Excluding the book's own id matters for
 * restores: bringing a book back under the title it already has must not
 * be treated as a collision with itself.
 */
function isTitleTakenByAnotherActiveBook(title, excludeId) {
  return books.some((b) => b.id !== excludeId && !b.archived && b.title.toLowerCase() === title.toLowerCase());
}

function listActiveBooks() {
  const enriched = books.map(enrichBook);
  const totalBooks = books.length;
  return { books: enriched, totalBooks };
}

function listArchivedBooks() {
  return books.filter((b) => b.archived).map(enrichBook);
}

function createBook(title, baseFee) {
  const book = { id: nextBookId++, title, baseFee, checkedOutTo: null, holds: [], archived: false };
  books.push(book);
  return book;
}

function archiveBook(book) {
  book.archived = true;
  return book;
}

function restoreBook(book) {
  book.archived = false;
  book.holds = [];
  return book;
}

function checkoutBook(book, patron) {
  book.checkedOutTo = patron;
  return book;
}

function returnBook(book) {
  if (book.holds.length > 0) {
    book.checkedOutTo = book.holds.pop();
  } else {
    book.checkedOutTo = null;
  }
  return book;
}

function placeHold(book, patron) {
  book.holds.push(patron);
  return book;
}

function cancelHold(book, patron) {
  book.holds = book.holds.filter((p) => p !== patron);
  return book;
}

function reset() {
  books = [];
  nextBookId = 1;
}

module.exports = {
  findBook,
  computeFee,
  enrichBook,
  isTitleTakenByAnotherActiveBook,
  listActiveBooks,
  listArchivedBooks,
  createBook,
  archiveBook,
  restoreBook,
  checkoutBook,
  returnBook,
  placeHold,
  cancelHold,
  reset
};
