const express = require('express');
const cors = require('cors');
const store = require('./store');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/books', (req, res) => {
  res.json(store.listActiveBooks());
});

app.get('/api/books/archived', (req, res) => {
  res.json(store.listArchivedBooks());
});

app.post('/api/books', (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const baseFee = Number(req.body.fee);
  if (!title || !Number.isFinite(baseFee) || baseFee < 0) {
    return res.status(400).json({ error: 'title and a non-negative fee are required' });
  }
  res.status(201).json(store.enrichBook(store.createBook(title, baseFee)));
});

app.delete('/api/books/:id', (req, res) => {
  const id = req.params.id;
  const book = store.findBook(id);
  if (!book) {
    return res.status(404).json({ error: `no book with id ${id}` });
  }
  store.archiveBook(book);
  res.status(200).json({ archived: true, id });
});

app.post('/api/books/:id/restore', (req, res) => {
  const id = Number(req.params.id);
  const book = store.findBook(id);
  if (!book) {
    return res.status(404).json({ error: `no book with id ${id}` });
  }
  res.status(200).json(store.enrichBook(store.restoreBook(book)));
});

app.post('/api/books/:id/checkout', (req, res) => {
  const id = Number(req.params.id);
  const book = store.findBook(id);
  if (!book) {
    return res.status(404).json({ error: `no book with id ${id}` });
  }
  const patron = typeof req.body.patron === 'string' ? req.body.patron.trim() : '';
  if (!patron) {
    return res.status(400).json({ error: 'a patron name is required' });
  }
  res.status(200).json(store.enrichBook(store.checkoutBook(book, patron)));
});

app.post('/api/books/:id/return', (req, res) => {
  const id = Number(req.params.id);
  const book = store.findBook(id);
  if (!book) {
    return res.status(404).json({ error: `no book with id ${id}` });
  }
  res.status(200).json(store.enrichBook(store.returnBook(book)));
});

app.post('/api/books/:id/hold', (req, res) => {
  const id = Number(req.params.id);
  const book = store.findBook(id);
  if (!book) {
    return res.status(404).json({ error: `no book with id ${id}` });
  }
  const patron = typeof req.body.patron === 'string' ? req.body.patron.trim() : '';
  if (!patron) {
    return res.status(400).json({ error: 'a patron name is required' });
  }
  res.status(201).json(store.enrichBook(store.placeHold(book, patron)));
});

app.delete('/api/books/:id/hold/:patron', (req, res) => {
  const id = Number(req.params.id);
  const book = store.findBook(id);
  if (!book) {
    return res.status(404).json({ error: `no book with id ${id}` });
  }
  res.status(200).json(store.enrichBook(store.cancelHold(book, req.params.patron)));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`LibQueue backend listening on port ${PORT}`);
});

module.exports = app;
