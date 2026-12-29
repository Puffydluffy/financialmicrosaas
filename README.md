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
- Merchant codes: in descriptions and payees, a * and everything after it is removed, so amazon*52Bq becomes amazon.
  For payment processors like Square, PayPal and Toast, the store name is kept instead: SQ *BLUE BOTTLE becomes BLUE BOTTLE.
  For Google, both parts are kept: GOOGLE *YOUTUBE becomes GOOGLE YOUTUBE.
  Use the Cleaned up / Original buttons above the preview to switch this on or off. The download matches the version shown.
- Encodings: UTF-16 and older Windows exports.
- Excel date cells are read correctly.

# Sample Data

I've included sample data for practice. None of this is a real bank statement, just for anyone to practice with.

# How To Download If You Don't Have Git Enabled

0. Use a Windows PC.
1. Go to the Green Code Button.
2. Go to the "Download Zip" Button.
3. On Windows, right click and click extract all.
4. There should be the extracted folder and then one folder that contains all the files. Right click the folder that contains all the files (make sure it is this folder and not the one above it) and click open in terminal.
5. Paste the following command into that terminal and hit return: winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements

(as background. node.js is what will allow us to run this program. IF this fails, go to https://nodejs.org and click "Get Node JS" and click Windows Installer.msi - download and follow the instructions from there)

6. Close the terminal. Then right click the same folder from step 4 and click open in terminal again.
7. In your terminal, type npm install. This downloads the packages the app needs to run, which is very common with JavaScript/TypeScript development. Wait for this step to complete.
8. Type npm run dev. Wait until it says it's running. If you see an error about scripts being disabled, type npm.cmd install and then npm.cmd run dev instead.
9. Type the localhost link exactly (including the http part) into your browser. This opens a local port that only runs on your PC (not running online).
10. Confirm the site is running.
11. To test, go to the folder that you extracted and go to the samples folder. Drag and drop a sample file from your country into the browser.
12. Follow remaining instructions on the screen to clean up data, view data, and download as a CSV.
13. Give my repo a star as I continue to develop helpful updates and future applications!
