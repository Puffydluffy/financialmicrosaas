# financialmicrosaas
A Browser Only Application With Drag and Drop Credit Card Statements to Clean Up and Download as CSV. Runs localhost, so this can run entirely offline.

# Target formats for Output
  - QuickBooks Online: 3-column Date, Description, Amount or 4-column Date, Description, Credit, Debit
  - Xero: Date, Amount, Payee, Description, Reference (Date and Amount are required)

#Architecture
A parsing engine written as a standalone TypeScript library: detect the header row, score each column against its likely meanings, normalizes the values, and exports.
Processing in the browser by default. Data never leave your computer.
CSV and Excel input only.
