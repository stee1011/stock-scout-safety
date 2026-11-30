# HardwarePro System Manual

## 1. Purpose

HardwarePro is an offline-ready inventory and sales workspace for a hardware store. Its
business data is stored in browser IndexedDB on the current device. It supports item
catalogue management, stock receipts, sales, stock adjustments, transactions, reports,
WhatsApp owner updates, barcode labels, user access control, backups, and worker data
exchange.

No remote business-data service is required. The app remains usable without internet
except for features that explicitly open WhatsApp or share files through the device.

## 2. Starting the System

Run the app with:

```sh
npm install
npm run dev
```

Open the local address printed by Vite, normally `http://localhost:5173`.

For a production build:

```sh
npm run build
npm run preview
```

## 3. First-Time Accounts

HardwarePro seeds demonstration accounts and inventory the first time the local database
is initialized.

| Role          | Username | Initial password | Behavior                                         |
| ------------- | -------- | ---------------- | ------------------------------------------------ |
| Administrator | `admin`  | `Admin@123`      | Must change the password after the first sign-in |
| Worker        | `worker` | `Worker@123`     | Usable immediately                               |

The administrator password policy requires at least eight characters and must include
uppercase, lowercase, and numeric characters.

Session activity lasts 30 minutes. Pointer activity and keyboard activity refresh the
session timeout. Signing out removes the session immediately.

## 4. Role and Navigation Matrix

### Administrator

Administrators can access every area:

- Dashboard
- Inventory
- Stock In
- Stock Out
- Adjustments
- Transactions
- Reports
- Notifications
- Barcode Labels
- Users
- Audit Log
- Data Exchange
- Settings

Administrators can view cost prices and inventory valuation, manage users, void
transactions, recalculate stock, import full backups, and perform administrative
maintenance.

### Worker

Workers can access:

- Home
- Stock In
- Stock Out
- Scan
- Items
- Send to Owner

Workers can view selling prices but cannot view cost prices. They can record inventory
movements, view their own movement history and reports, add catalogue items, export
their own entries, and send owner updates. Workers cannot make stock adjustments,
void transactions, manage users, or import/export full backups.

## 5. Dashboard

The dashboard provides a live overview of active items, low or out-of-stock items,
goods received today, goods sold today, and inventory value for administrators.

Administrators also see:

- Top-moving items
- Items by category
- Thirty-day stock movement
- Thirty-day sales value

Workers see only:

- Items received today
- Items sold today
- Movement entries recorded today

## 6. Inventory Catalogue

Open **Inventory** to search and manage the active catalogue.

### Add or Edit an Item

Each item can contain:

- Name
- SKU
- Barcode
- Category
- Unit
- Cost price
- Selling price
- Opening quantity
- Current quantity
- Reorder level
- Supplier
- Shelf or storage location
- Notes
- Optional photo

Supported units are pieces, bags, kilograms, litres, boxes, and metres. Quantities
support up to three decimal places.

If no SKU is entered, the system generates one automatically using the
`HWP-0001` format. If no barcode is entered, a Code 128 value is generated from the
SKU or item name.

The item form rejects duplicate active items that reuse the same name, SKU, or barcode.

### Browse and Filter

Inventory supports:

- Search by name, SKU, or barcode
- Category filtering
- Stock status filtering
- Name or quantity sorting
- Table or card layout
- Eight items per page
- Keyboard or camera barcode lookup

Stock status is:

- **In stock:** quantity is greater than the reorder level
- **Low stock:** quantity is greater than zero and at or below the reorder level
- **Out of stock:** quantity is zero

### Item Details

An item detail page shows:

- Stock status and quantity
- Selling price
- Cost price for authorized roles
- Storage location
- Photo
- Complete movement history
- Shortcuts to Stock In and Stock Out

Archiving an item hides it from the active catalogue while preserving its historical
transactions. Only administrators can archive items.

## 7. Stock In

Stock In is used to receive goods from a supplier.

Required or available fields include:

- Supplier or counterparty
- Reference
- Date and time
- One or more catalogue items
- Quantity
- Unit cost

The system:

- Adds quantities to stock
- Records the selected supplier, reference, and date
- Stores the actor who recorded the entry
- Recalculates the item's weighted-average cost
- Creates a stock movement and audit entry

After saving, HardwarePro offers a formatted message that can be opened in WhatsApp.

## 8. Stock Out

Stock Out is used to record a sale or issue goods to a customer or other purpose.

Required or available fields include:

- Customer or purpose
- Reference
- Date and time
- One or more catalogue items
- Quantity
- Unit selling price

The system rejects:

- Empty lists
- Zero or negative quantities
- Quantities above the available stock
- Movements that would reduce an item below zero

Stock Out subtracts quantities and records sales totals. After saving, it offers a
WhatsApp movement message.

Workers can change unit prices when selling. Administrators can also see cost information.

## 9. Stock Adjustments

**Adjustments** is administrator-only.

Use an adjustment to correct stock when a quantity is found to differ from the ledger.
For each line, enter:

- Item
- Positive or negative quantity
- Reason

A positive quantity increases stock. A negative quantity decreases stock. The reason is
required and stock cannot be adjusted below zero.

Adjustments are posted as movement records and appear in transactions and audit history.

## 10. Transactions

The Transactions screen lists active stock receipts, sales, and adjustments visible to
the signed-in role.

Workers see only movements they created. Administrators see all movements.

Each entry shows date, type, item, quantity, total, and recorder. Administrators can
void an active transaction.

Voiding:

1. Marks the original transaction as voided.
2. Posts a reversal movement.
3. Restores or reverses the affected stock quantity.
4. Creates an audit entry.
5. Prevents the original transaction from being included in normal reports.

Voiding cannot reduce stock below zero. A transaction cannot be voided twice.

## 11. Reports

Reports provide goods received and goods sold data for:

- Today
- This week
- This month
- A custom date range

The report totals include:

- Received quantity and received cost
- Sold quantity and sales value
- Net difference
- Estimated profit

Workers can see sales values and their own received/sold entries, but cost, received
cost, net difference, estimated profit, and inventory valuation remain restricted.
Administrators see all report totals.

Reports can be exported as:

- CSV
- Excel
- PDF
- Print/Paper output

The PDF or print output includes the selected range and the signed-in user's name.

The administrator report section additionally shows:

- Inventory valuation
- Number of low or out-of-stock items
- Worker activity entry count

## 12. Notifications

The Notifications screen shows:

- Low-stock items
- Out-of-stock items
- Sales meeting or exceeding the large-sale threshold

Low and out-of-stock entries can be sent through WhatsApp. Set the owner WhatsApp number
first in Settings. A large-sale notification displays the item and sale value.

## 13. Barcode Scanning and Labels

### Barcode Scanning

The system supports:

- Manual keyboard or scanner input
- Camera scanning
- Item lookup by barcode or SKU

When scanning during Stock In, an unknown barcode opens the new-item form and preloads
the code. In other scanning workflows, an unknown code is reported as not found.

### Barcode Labels

Administrators can select one or more active items, then print label cards containing:

- Item name
- Selling price
- Code 128 barcode

Use the browser Print function to print the selected labels.

## 14. WhatsApp and Owner Messaging

HardwarePro uses the browser's WhatsApp sharing link. It does not store a WhatsApp
Business Cloud API token in the browser.

Workers can open **Send** to:

- Preview a daily summary
- Select low-stock items and preview a restock request
- Edit a custom message
- Send or queue the message

The system creates a message history record for every update. If WhatsApp is online and
an owner number is configured, the app opens a WhatsApp message and marks the entry sent.
If the device is offline or no owner number is configured, the update is retained with
`pending` status.

Pending messages can be retried later with **Send now**.

## 15. Users

Administrators can create worker accounts. Each worker account requires:

- Display name
- Unique username
- Temporary password of at least eight characters

New workers must change their password on first sign-in.

Administrators can enable or disable worker accounts. Disabled accounts cannot sign in.
The administrator account cannot be disabled or replaced through this screen.

## 16. Audit Log

The audit log retains system actions such as:

- Initial data seeding
- Item creation and updates
- Password changes
- Worker creation and access changes
- Stock movements
- Void operations
- Settings changes
- Backup and restore operations
- Stock recalculation
- Entries import/export activity

The audit view shows the time, actor, action, entity, and details.

## 17. Data Exchange

Workers can export entries that they recorded since the last successful export.
The export includes related item snapshots and signed movements in a `.hwp` JSON file.
A SHA-256 checksum is included in the payload.

Administrators can import entries using the `.hwp` or `.json` file. The import validates
the checksum and prevents duplicate movement documents from being imported again.

If item conflicts are detected, existing item records are preserved rather than
overwritten.

## 18. Settings

Administrators can configure:

- Business name
- Owner WhatsApp number
- Currency code
- Large-sale threshold
- Dark mode
- Low-stock alerts
- Out-of-stock alerts
- Large-sale alerts

Settings are saved on the device.

Additional maintenance actions include:

- Export full backup
- Import full backup
- Recalculate stock from the ledger
- Clear demonstration transactions

The app warns when a full backup has not been saved within seven days.

## 19. Backups and Restore

### Full Backup

A full backup exports:

- Items
- Users
- Movements
- Audit entries
- Owner messages
- Settings
- Imported document records

Backups use a versioned JSON format:

```text
.json
```

Only a valid HardwarePro version 1 backup should be restored.

### Automatic SQLite Backup

Administrators can use **Settings → Automatic SQLite backup → Choose SQLite backup
file** to select a `.sqlite3`, `.sqlite`, or `.db` file. The browser asks for permission
to write to that file. HardwarePro writes the current data to it after every successful
business-data change and attempts to flush pending work when the page is hidden or closed.

The database contains `backup_meta` and one table per data collection. The `items` table
stores one row per IndexedDB item with directly queryable columns such as `id`, `name`,
`sku`, `quantity`, and `price`. The `price` and `cost_price` columns are integer minor
currency units. A full JSON `payload` is also retained for reliable restore. Other
collection tables store each record in a `payload` column. The backup includes password
hashes and salts; protect the file like other sensitive business records.

The Settings status shows when the file was last saved or whether permission or a write
failed. If a permission error occurs, choose or reconnect the file in Settings. Use
**Save backup now** to request an immediate update. The file can be restored using
**Restore SQLite backup** in Settings.

This feature requires a browser that supports the File System Access API, such as a
current version of Chrome or Edge, and an HTTPS or localhost origin. The browser must
be open and allowed to write. A sudden power loss or forced browser termination during
a pending write may leave the last change out of the SQLite copy; check the displayed
last-saved time. Keep a second copy, preferably on another drive, for protection against
computer or disk failure.

### Restore

Restoring a full backup replaces the current local database contents. Keep the existing
backup before replacing data with a backup from another device or point in time.

If IndexedDB cannot be opened, the sign-in screen offers:

- Restore latest automatic snapshot
- Restore a backup file

The automatic snapshot system keeps up to three recent snapshots in a separate browser
database. Snapshots are queued after changes and flush on page hide or when the page
becomes hidden.

## 20. Offline Storage and Security

HardwarePro stores all business data locally in IndexedDB. It attempts to request
persistent browser storage, but browser policy and available space can still prevent
this guarantee.

Passwords are salted and hashed using PBKDF2 with 120,000 iterations. Raw passwords are
not stored in the local database.

The browser session is stored in session storage and expires after 30 minutes.

This system is intended for a trusted device. Browser developer tools or direct access
to a device can expose data stored in browser storage. Do not use the app on a shared
public browser for sensitive stock records.

## 21. Data Calculations

### Money

Money values are stored as integer minor units, such as cents or the smallest currency
unit, to avoid ordinary floating-point rounding errors.

### Stock Quantity

Stock movements update quantities transactionally:

- Stock In: add quantity
- Stock Out: subtract quantity
- Adjustment: add or subtract quantity

Stock In recalculates the item cost using a weighted-average calculation based on
existing stock and received stock.

### Stock Recalculation

Administrators can recalculate each item quantity from:

```text
Opening quantity
+ active stock-in quantities
- active stock-out quantities
+ active adjustment quantities
```

Voided movements and reversal references are excluded from active ledger calculations.

## 22. Common Procedures

### First Sign-In

1. Enter `admin` and `Admin@123`.
2. Change the password.
3. Configure the business name, currency, owner WhatsApp number, and alerts.
4. Export a backup.

### Record a Sale

1. Open **Stock Out**.
2. Enter the customer or purpose.
3. Add items.
4. Confirm quantities and selling prices.
5. Choose the date and time.
6. Save the sale.
7. Optionally open the movement message in WhatsApp.

### Receive Goods

1. Open **Stock In**.
2. Enter supplier and reference.
3. Add items.
4. Enter quantities and unit costs.
5. Save.

### Add a Worker

1. Open **Users**.
2. Enter name, username, and temporary password.
3. Create the worker.
4. Give the worker the temporary credentials.
5. The worker must change the password after sign-in.

### Export a Backup

1. Open **Settings**.
2. Select **Export backup**.
3. Store the downloaded JSON file securely.
4. Record the latest backup date and retain copies outside the browser.

### Restore a Backup

1. Open **Settings**, or use the restore option on the sign-in screen.
2. Select **Import backup**.
3. Choose the backup JSON file.
4. Confirm that the app reloads with the restored data.

## 23. Troubleshooting

### Sign-In Fails

- Confirm that username and password are exact.
- Confirm that the account is enabled.
- If using a first-time seed, use `admin` / `Admin@123` or `worker` / `Worker@123`.
- Check that browser storage was not cleared.

### Data Is Missing

- Confirm that no other browser profile or origin is in use.
- Restore the latest automatic snapshot.
- Import the latest full backup.
- Grant persistent browser storage when prompted.

### Camera Scan Does Not Work

- Allow camera permission.
- Use HTTPS or localhost.
- Use the keyboard/scanner field if camera access is unavailable.

### WhatsApp Does Not Open

- Configure the owner phone in Settings.
- Confirm that the device is online.
- Allow pop-ups or external-app redirects.
- Pending messages can be retried from **Send**.

### Stock Count Is Incorrect

- Confirm that no movements are duplicated or incorrectly entered.
- Void incorrect transactions as an administrator.
- Use **Recalculate stock from ledger**.
- Restore a verified full backup if recalculation does not produce the expected value.

### Browser Storage Warning Appears

Use **Export backup** immediately, then store the backup outside the browser. Persistent
storage was not granted, so the browser may evict IndexedDB data under storage pressure.
