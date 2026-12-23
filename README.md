# Financial Micro-Service

A Browser Only Application With Drag and Drop Credit Card Statements to Clean Up and Download as CSV.

# Architecture

A parsing engine written as a standalone TypeScript library: detect the header row, score each column against its likely meanings, normalizes the values, and exports.
Processing in the browser by default. Data never leave your computer. CSV and Excel input only.

# How it works:

1. Upload a CSV, TSV or Excel file by dragging it in or clicking. Everything runs in the browser, so bank data never
   leaves your computer.
2. Check the columns. It finds the header row even below a bank's account details, maps names like Txn Date, Posting
   Date, Paid out or Withdrawals, and guesses columns from their contents when there's no header. You can correct
   any column from a dropdown.
3. Preview the transactions with money in, money out and net totals, which you can check against your statement.
   Skipped rows are listed with the reason.
4. Download as QuickBooks 3-column, QuickBooks 4-column, or Xero, with the date format you choose.

# Messy inputs it handles:

- Dates: works out whether 03/04/2026 means March 4 or April 3 from the rest of the column. If it has to guess from
  the date order, it shows a warning.
- Amounts: (45.00), 45.00-, 45.00 DR, £1,234.56, European 1.234,56, and separate debit/credit columns.
- Junk rows: opening/closing balance rows and repeated page headers are dropped, and descriptions that wrap onto a
  second line are joined back together.
- Encodings: UTF-16 and older Windows exports.
- Excel date cells are read correctly.

# Sample Data

I've included sample data for practice. None of this is a real bank statement, just for anyone to practice with.
