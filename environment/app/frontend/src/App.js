import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function BookCard({ book, patronValue, onPatronChange, onArchive, onReturn, onCheckoutOrHold, onCancelHold }) {
  async function handleSubmit(e) {
    e.preventDefault();
    await onCheckoutOrHold(book.id, book.checkedOutTo != null);
  }

  return (
    <div className="card" data-testid={`book-${book.id}`}>
      <div className="header-row">
        <strong style={{ fontSize: '18px' }}>{book.title}</strong>
        <div>
          <span data-testid={`fee-${book.id}`} style={{ marginRight: '15px' }}>
            Fee: ${book.fee.toFixed(2)}
          </span>
          <button className="danger" onClick={() => onArchive(book.id)} data-testid={`archive-${book.id}`}>
            Archive
          </button>
        </div>
      </div>

      <div style={{ marginBottom: '10px' }}>
        Status:{' '}
        <span data-testid={`status-${book.id}`}>
          {book.checkedOutTo ? `Checked out to ${book.checkedOutTo}` : 'Available'}
        </span>
        {book.checkedOutTo && (
          <button onClick={() => onReturn(book.id)} data-testid={`return-${book.id}`}>
            Return
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <input
          value={patronValue || ''}
          onChange={(e) => onPatronChange(book.id, e.target.value)}
          placeholder="Patron Name"
          required
        />
        <button type="submit" data-testid={`action-btn-${book.id}`}>
          {book.checkedOutTo ? 'Place Hold' : 'Checkout'}
        </button>
      </form>

      {book.holds.length > 0 && (
        <div style={{ marginTop: '15px' }}>
          <h4>Hold Queue:</h4>
          <div className="hold-queue" data-testid={`queue-${book.id}`}>
            {book.holds.map((patron, idx) => (
              <div key={patron} className="hold-item">
                <span>
                  {idx + 1}. {patron}
                </span>
                <button
                  className="danger"
                  onClick={() => onCancelHold(book.id, patron)}
                  data-testid={`cancel-hold-${book.id}-${patron}`}
                >
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ArchivedBookRow({ book, onRestore }) {
  return (
    <div className="card archived-row" data-testid={`archived-book-${book.id}`}>
      <div className="header-row">
        <strong>{book.title}</strong>
        <button onClick={() => onRestore(book.id)} data-testid={`restore-${book.id}`}>
          Restore
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState({ books: [], totalBooks: 0 });
  const [archivedBooks, setArchivedBooks] = useState([]);
  const [newTitle, setNewTitle] = useState('');
  const [newFee, setNewFee] = useState('');
  const [patronInput, setPatronInput] = useState({});
  const [error, setError] = useState('');

  const fetchBooks = useCallback(async () => {
    setData(await api.getBooks());
  }, []);
  const fetchArchivedBooks = useCallback(async () => {
    setArchivedBooks(await api.getArchivedBooks());
  }, []);

  useEffect(() => {
    Promise.all([fetchBooks(), fetchArchivedBooks()]).catch((e) => setError(e.message));
  }, [fetchBooks, fetchArchivedBooks]);

  async function handleAddBook(e) {
    e.preventDefault();
    setError('');
    try {
      await api.addBook(newTitle, newFee);
      setNewTitle('');
      setNewFee('');
      await fetchBooks();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleArchive(id) {
    setError('');
    try {
      await api.archiveBook(id);
      await Promise.all([fetchBooks(), fetchArchivedBooks()]);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRestore(id) {
    setError('');
    try {
      await api.restoreBook(id);
      await Promise.all([fetchBooks(), fetchArchivedBooks()]);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReturn(id) {
    setError('');
    try {
      await api.returnBook(id);
      await fetchBooks();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCheckoutOrHold(id, isCheckedOut) {
    setError('');
    try {
      const patron = patronInput[id];
      if (isCheckedOut) {
        await api.placeHold(id, patron);
      } else {
        await api.checkoutBook(id, patron);
      }
      setPatronInput((prev) => ({ ...prev, [id]: '' }));
      await fetchBooks();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancelHold(id, patron) {
    setError('');
    try {
      await api.cancelHold(id, patron);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <div className="header-row">
        <h1>LibQueue</h1>
        <strong data-testid="total-books">Total Catalog: {data.totalBooks}</strong>
      </div>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <form onSubmit={handleAddBook} style={{ marginBottom: '20px' }}>
        <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Book Title" required />
        <input
          value={newFee}
          onChange={(e) => setNewFee(e.target.value)}
          type="number"
          step="0.01"
          placeholder="Base Late Fee"
          required
          style={{ margin: '0 10px' }}
        />
        <button type="submit" data-testid="add-btn">
          Add Book
        </button>
      </form>

      {data.books
        .filter((b) => !b.archived)
        .map((book) => (
          <BookCard
            key={book.id}
            book={book}
            patronValue={patronInput[book.id]}
            onPatronChange={(id, value) => setPatronInput((prev) => ({ ...prev, [id]: value }))}
            onArchive={handleArchive}
            onReturn={handleReturn}
            onCheckoutOrHold={handleCheckoutOrHold}
            onCancelHold={handleCancelHold}
          />
        ))}

      {archivedBooks.length > 0 && (
        <div className="archived-section" data-testid="archived-section">
          <h3>Archived Books</h3>
          {archivedBooks.map((book) => (
            <ArchivedBookRow key={book.id} book={book} onRestore={handleRestore} />
          ))}
        </div>
      )}
    </div>
  );
}
