import type { UserManualDocument } from './manualTypes';

export const ENGLISH_USER_MANUAL: UserManualDocument = {
  language: 'en',
  dir: 'ltr',
  title: 'DukaanAI User Manual',
  subtitle: 'Complete English Reference Guide for Pakistani Retail Shops',
  version: 'Edition 3.0 · 100% Offline-Only Encrypted POS',
  updatedLabel: 'January 2027',
  pdfFilename: 'DukaanAI-User-Manual-English.pdf',
  coverNote:
    'Every instruction in this manual describes actual, implemented features inside DukaanAI — including Counter POS, barcode & QR scanning, staff shifts, refunds, 100% offline encrypted SQLite storage, Argon2id authentication, tamper-evident audit logs, encrypted .dkbak backups, and Urdu/English support.',
  chapters: [
    {
      number: 1,
      id: 'introduction',
      title: 'Introduction to DukaanAI',
      summary:
        'DukaanAI is a 100% offline, privacy-first retail management and Point-of-Sale (POS) desktop application designed for Pakistani shops — grocery marts, boutiques, mobile stores, and home businesses.',
      steps: [
        'Use DukaanAI with your built-in local username and password — zero internet connection, zero cloud account, and zero external servers are required.',
        'All products, sales, invoices, customers, staff records, and settings stay strictly on your computer inside an AES-256-GCM encrypted SQLite database.',
        'Switch the entire application immediately between English (LTR) and Urdu (RTL) from the top bar, login screen, or Settings without reloading or losing any data.',
        'Access Counter POS, Products, Inventory, Customers, Suppliers, Refunds, Expenses, Reports, Local Retail Tools, Staff & Shifts, Security & Backups, Settings, and Help & Manual from the sidebar.',
      ],
      diagram: 'overview_flow',
      notes: [
        'Currency defaults to Pakistani Rupee (PKR / Rs.).',
        'No data is ever uploaded to cloud databases, analytics services, or third-party APIs.',
      ],
    },
    {
      number: 2,
      id: 'owner-login',
      title: 'Owner Account and Login',
      summary:
        'Shop owners create a local username and password account secured with RFC 9106 Argon2id hashing, brute-force lockouts, and automatic session expiration.',
      steps: [
        'Open DukaanAI and click "Create Owner Account" (or "Sign In" if your account is already registered).',
        'Enter your full name, a unique username (3–40 letters, numbers, dot, underscore, or hyphen), an optional email, and a strong password (at least 6 characters).',
        'First-time owners are guided through the 3-step Setup Wizard: Shop Details (name, city, address, phone), Logo & Branding, and Preferences (currency PKR, default language, tax & receipt footer).',
        'Once setup finishes, your private Dashboard opens automatically. Subsequent logins are verified 100% locally via Argon2id — repeated wrong passwords trigger an automatic temporary lockout.',
      ],
      warning:
        'Only the Owner account can access Settings, Security & Backups, tamper-evident audit logs, employee management, password resets, or negative-stock overrides.',
    },
    {
      number: 3,
      id: 'employee-accounts',
      title: 'Employee Account Creation and Login',
      summary:
        'Create separate accounts with role-based permissions for managers, cashiers, and stock clerks so every sale and refund is tracked by employee.',
      steps: [
        'As the shop owner, open "Staff & Shifts" in the sidebar.',
        'Click "Add Employee" / "Create Staff Account", enter full name, username, password, and choose a role: Manager, Cashier, or Stock Clerk.',
        'Review or customize module permissions (POS, Products, Inventory, Customers, Suppliers, Refunds, Expenses, Reports, AI Assistant).',
        'On the shop computer, click "Staff Login" in the top header and enter the employee username and password.',
        'When finished, click "Switch Staff" in the header to sign the employee out cleanly.',
      ],
      notes: [
        'All passwords are protected using salted scrypt / PBKDF2 hashing. Plain-text passwords are never stored.',
        'Settings remain strictly owner-only even if a staff member has Manager permissions.',
        'Previously synced employee and manager accounts can also sign in offline on the registered shop computer.',
      ],
    },
    {
      number: 4,
      id: 'dashboard-overview',
      title: 'Dashboard Overview',
      summary:
        'Your Dashboard gives a live snapshot of daily sales, transactions, expenses, estimated profit, inventory value, and low-stock alerts.',
      steps: [
        'Check the 6 KPI cards at the top: Today\'s sales, Transactions today, Total expenses, Estimated profit (sales minus expenses), Inventory value, and Low-stock alerts.',
        'Click the Low-stock alerts card to jump directly to Inventory and restock items running low.',
        'Inspect the 7-Day Sales & Expenses chart to compare daily income against expenses in PKR.',
        'Use the Quick actions panel on the side to jump immediately to Start POS Checkout, Manage Products, Ask AI Assistant, Create Invoice, or View Reports.',
      ],
      notes: [
        'The top bar always displays your shop name, active section, employee badge, live Shift status, Staff Login button, Language switcher, Sync Status Pill, and quick POS shortcut.',
      ],
    },
    {
      number: 5,
      id: 'managing-products',
      title: 'Adding and Managing Products',
      summary:
        'Maintain a clean retail catalog with purchase cost, selling price, SKU, barcode, QR code, category, stock quantity, and low-stock thresholds.',
      steps: [
        'Open "Products" from the sidebar and click "Add Product".',
        'Enter Product Name, Category, Purchase Price (PKR), Selling Price (PKR), Stock Quantity, and Low Stock Threshold.',
        'Optionally attach an image URL or short product description.',
        'Leave Barcode or SKU blank or generate unique codes directly inside the product form, then save.',
        'Use the search bar to locate products by name, SKU, or barcode. Click Edit to update prices/details, or Delete to remove an item.',
      ],
      notes: [
        'Product data is automatically cached in IndexedDB for instant offline POS billing and keyboard search.',
      ],
    },
    {
      number: 6,
      id: 'barcode-sku',
      title: 'Barcode and SKU Management',
      summary:
        'Every product supports a unique SKU, standard barcode (CODE128/EAN), and QR code for rapid checkout and printable shelf/item labels.',
      steps: [
        'In "Products", create or edit an item to assign its manufacturer barcode (for example, 8961001001014) or generate a shop-specific SKU/barcode.',
        'Open the product label preview ("Print Label" / "Print Labels") to display scannable barcode and QR labels with product name and PKR price.',
        'Print labels onto sticker paper or A4 sheets for items that arrive without factory barcodes (loose rice, boutique garments, accessories).',
        'Keep SKUs short and consistent (e.g., RIC-5KG, TEA-900G) so cashiers can type them quickly if a barcode sticker is damaged.',
      ],
      diagram: 'barcode_sku',
    },
    {
      number: 7,
      id: 'pos-billing',
      title: 'Counter POS and Billing',
      summary:
        'Counter Billing / POS is built for fast, full-screen checkout with minimal scrolling, live stock checks, cart editing, and instant receipt generation.',
      steps: [
        'Open "Counter Billing / POS" from the sidebar (or click the "POS" button in the top bar).',
        'Add products by scanning a barcode, searching by name/SKU, or clicking a product card.',
        'Adjust item quantities using the + / − buttons or remove an item using the trash icon.',
        'Select a customer (optional, defaults to Walk-in Customer) to earn or redeem loyalty points.',
        'Apply any discount, card/voucher discount, tax, or service charge, choose payment method (Cash, Card, JazzCash, EasyPaisa, Bank Transfer, Credit/Khata, or Split/Mixed), and enter Customer Paid.',
        'Click "Complete Sale", review the confirmation dialog, then click "Confirm & Complete Sale" to save the bill and open the printable receipt.',
      ],
      diagram: 'pos_checkout',
      notes: [
        'Switch to the "Bills" tab inside POS to browse recent receipts and reprint any original bill.',
      ],
    },
    {
      number: 8,
      id: 'barcode-scanner',
      title: 'Barcode Scanner Usage',
      summary:
        'DukaanAI supports both USB/Bluetooth HID handheld scanners (keyboard mode) and built-in device camera scanning for barcodes and QR codes.',
      steps: [
        'USB / Bluetooth Handheld Scanner: Plug in or pair the scanner. Click the POS search box (or press F2) and scan an item — the scanner types the code and presses Enter automatically to add the item to cart.',
        'Camera Scanner: Click the camera button (or press F4) inside POS and allow browser camera permission. Hold the barcode or QR code inside the frame until it beeps/adds.',
        'Manual Entry: If a label is torn, type the barcode digits, SKU, or product name and press Enter.',
        'Offline Scanning: Barcode scanning and keyboard product search work completely offline using the local IndexedDB product catalog.',
      ],
      notes: [
        'Check the "Last scanned" line below the search box to verify the most recent scan immediately.',
      ],
    },
    {
      number: 9,
      id: 'keyboard-shortcuts',
      title: 'Keyboard Shortcuts',
      summary:
        'Speed up peak-hour billing with built-in POS keyboard shortcuts that work without touching the mouse.',
      steps: [
        'Use the shortcuts below directly inside Counter Billing / POS.',
        'Press Escape anytime to close the active confirmation modal, receipt modal, Sync Queue modal, or floating calculator.',
      ],
      table: {
        headers: ['Shortcut', 'Action', 'Where It Works'],
        rows: [
          ['F2', 'Focus barcode / product search input', 'Counter Billing / POS'],
          ['F4', 'Toggle live camera barcode / QR scanner', 'Counter Billing / POS'],
          ['F8', 'Open or close the floating POS calculator', 'Counter Billing / POS'],
          ['F9', 'Proceed to Complete Sale / Payment confirmation', 'Counter Billing / POS'],
          ['Ctrl + Enter', 'Proceed to Complete Sale (alternate shortcut)', 'Counter Billing / POS'],
          ['Enter', 'Add exact scanned barcode / SKU match to cart', 'POS search box'],
          ['Escape', 'Close active modal, Sync Queue, or calculator', 'POS & Sync dialogs'],
        ],
      },
    },
    {
      number: 10,
      id: 'discounts-taxes',
      title: 'Discounts, Taxes and Payment Calculations',
      summary:
        'Calculate accurate PKR bills with percentage or flat discounts, card/voucher rebates, loyalty point redemptions, GST, sales tax, service charges, and mixed payments.',
      steps: [
        'Rebate / Discount: Enter a flat PKR amount or switch to % mode to deduct a percentage discount from the subtotal.',
        'Card / Voucher Discounts: Click "+ Card/Voucher" to apply a credit-card discount or promotional voucher code and optional rebate notes.',
        'Taxes & Service Charge: Default GST and Sales Tax percentages come from Settings and calculate automatically. Check the live summary above the Complete Sale button.',
        'Mixed / Split Payment: Click "Split" to divide a single bill across multiple methods (for example, Rs. 1,000 Cash + Rs. 750 JazzCash).',
        'Change vs. Remaining Balance: Click "Exact" to match the grand total, enter a higher amount to compute Change to Return, or click "Unpaid" / enter a lower amount to track Remaining Balance due.',
      ],
      diagram: 'tax_discount',
    },
    {
      number: 11,
      id: 'printing-receipts',
      title: 'Printing and Downloading Receipts',
      summary:
        'Every completed sale and refund opens a receipt preview supporting 58mm thermal, 80mm thermal, and A4 layouts — with Print, PDF Download, and Copy Text.',
      steps: [
        'Select your preferred paper size at the top of the receipt modal: 58mm, 80mm, or A4. DukaanAI remembers your last selection.',
        'Click "Print" to send the clean print-only layout to your thermal or office printer.',
        'Click "Download PDF" to save a crisp receipt PDF directly to your computer. When Urdu mode is active, receipts render and download with shaped Urdu RTL text.',
        'Click "Copy Text" to paste a plain-text receipt summary into WhatsApp or SMS.',
        'To reprint an old bill, open POS → Bills and click the receipt. Reprints are clearly marked "REPRINT — ORIGINAL INVOICE COPY".',
      ],
      notes: [
        'Offline bills display an amber "Saved Offline · Pending Sync" badge and an OFF- receipt number until synced.',
      ],
    },
    {
      number: 12,
      id: 'invoice-management',
      title: 'Invoice Management',
      summary:
        'Generate formal printable PKR invoices for wholesale buyers, deliveries, and credit orders separate from quick counter POS bills.',
      steps: [
        'Open the Invoices screen from Dashboard Quick Actions ("Create Invoice") or the POS sub-navigation.',
        'Select or enter customer name, phone, address, issue date, and payment method.',
        'Add one or more line items with quantity and PKR unit price, plus optional discount, tax, and delivery charges.',
        'Save the invoice with status "Unpaid" or "Paid". You can update status later as payment arrives.',
        'Invoices created while offline are queued safely in IndexedDB and synced automatically without duplicating invoice numbers.',
      ],
    },
    {
      number: 13,
      id: 'refunds-returns',
      title: 'Refunds and Returns',
      summary:
        'Process full or partial returns linked directly to the original POS receipt, with optional stock restocking and printed refund receipts.',
      steps: [
        'Open "Refunds" from the sidebar.',
        'Search by the original invoice/receipt number (e.g., DKN-20261231-000002).',
        'Select the item(s) being returned and adjust the refund quantity (partial or full return).',
        'Choose a refund reason (Damaged, Wrong item, Defective, Customer changed mind, or Other) and pick the refund payment method.',
        'Toggle whether returned items should be "Restocked" back into inventory (turn off for damaged goods).',
        'Confirm the refund to record the return, update inventory movements, and open the printable / downloadable Refund Receipt PDF.',
      ],
    },
    {
      number: 14,
      id: 'inventory-stock',
      title: 'Inventory and Stock Management',
      summary:
        'Track real-time stock quantities, every inventory movement (sale, restock, refund, manual adjustment), low-stock thresholds, and supplier purchases.',
      steps: [
        'Open "Inventory" to view current stock levels, total units, inventory value, and items flagged below their low-stock threshold.',
        'Use "Restock" or "Adjust Stock" to record incoming goods, damaged stock write-offs, or physical count corrections with a note.',
        'Review the Inventory Movement Ledger to audit who/what changed each product\'s quantity (POS sale, offline sync, refund restock, or manual adjustment).',
        'Open "Suppliers" to record supplier accounts, purchase orders, and supplier payments so pending payables stay accurate.',
      ],
      notes: [
        'Unsynced offline POS sales immediately subtract from the displayed stock on your terminal to prevent overselling.',
      ],
    },
    {
      number: 15,
      id: 'employee-shifts',
      title: 'Employee Shifts and Reports',
      summary:
        'Track cashier duty hours, opening and closing cash drawer amounts, sales totals per shift, and employee accountability.',
      steps: [
        'Click "Shift Off · Start" in the top bar (or inside "Staff & Shifts"), enter the Opening Cash (PKR) in the drawer, and start the shift.',
        'While active, the header badge turns green ("Shift On") showing live elapsed duration and shift sales total.',
        'Every POS sale and refund completed during the shift automatically tags the logged-in employee and shift ID.',
        'At the end of duty, click "End", enter Closing Cash (PKR), and confirm to save the shift report permanently.',
        'Owners can inspect Shift History in "Staff & Shifts" to review hours worked and sales totals for every team member.',
      ],
    },
    {
      number: 16,
      id: 'sales-analytics',
      title: 'Sales Analytics',
      summary:
        'Turn recorded sales, expenses, and stock data into clear charts, CSV exports, and optional AI business summaries.',
      steps: [
        'Open "Reports" from the sidebar and filter by Today, Last 7 Days, Last 30 Days, or This Month.',
        'Inspect revenue, expenses, profit trends, top-selling products, and payment-method breakdowns.',
        'Click "Export CSV" to download spreadsheet-ready records for your accountant or Excel.',
        'Optionally run grounded AI Insights inside Reports or "AI Assistant" (in English, Roman Urdu, or Urdu) to generate summaries, restocking tips, ads, and customer replies.',
      ],
    },
    {
      number: 17,
      id: 'offline-mode',
      title: 'Offline Mode',
      summary:
        'Keep your shop counter running smoothly during power or internet outages using IndexedDB local storage and the Service Worker app cache.',
      steps: [
        'Once opened online at least once, DukaanAI caches the application shell via Service Worker so it reopens even without internet.',
        'Products, customers, sales, invoices, and settings are mirrored automatically into IndexedDB on your browser.',
        'When internet drops — or when you enable "Work Offline Manually" in the Sync Queue modal or Settings — the top pill turns amber ("Offline").',
        'Continue barcode scanning, product search, and POS billing normally. Each offline sale receives a unique device-scoped code (e.g., OFF-20261231-AB12-0001) so multiple offline laptops never collide.',
        'Pending transactions stay safely queued in IndexedDB even if you reload the browser or restart the computer.',
      ],
      diagram: 'sync_lifecycle',
      warning:
        'Never clear your browser site data while unsynchronized offline sales are pending. Download a JSON backup first if you ever need to switch computers.',
    },
    {
      number: 18,
      id: 'online-sync',
      title: 'Local Encryption & Security Monitoring',
      summary:
        'DukaanAI runs 100% offline with zero cloud dependencies. Protect your business with AES-256-GCM database encryption, Windows DPAPI key sealing, and the owner-only Security Dashboard.',
      steps: [
        'Open "Security & Backups" from the sidebar (Owner account only).',
        'Review live encryption status (AES-256-GCM at rest + OS DPAPI/Credential Manager key sealing in the Windows desktop app), database integrity status, and failed login counts.',
        'Click "Run Integrity Check" anytime to verify SQLite structural health and the SHA-256 hash chain of the tamper-evident security audit log.',
        'Monitor locked accounts after repeated wrong passwords and use the "Unlock" button when needed.',
        'Adjust idle and absolute session expiration timers and lockout thresholds under Security Policy.',
      ],
      notes: [
        'All outbound external internet calls are disabled in the desktop application.',
        'Every login, account change, permission update, backup export/restore, and critical financial event is recorded in an append-only hash-chained audit log.',
      ],
    },
    {
      number: 19,
      id: 'backup-restore',
      title: 'Encrypted Offline Backup and Restore',
      summary:
        'Protect your shop records with password-encrypted .dkbak backups (Argon2id + AES-256-GCM + SHA-256 integrity checksum) stored strictly on your local computer or USB drive.',
      steps: [
        'Open "Security & Backups" (Owner account only) and enter a strong backup passphrase (at least 8 characters).',
        'Click "Export Encrypted Backup (.dkbak)" to download or save an encrypted snapshot via the native Windows Save dialog — nothing is ever uploaded online.',
        'On the Windows desktop app, choose a dedicated local Backup Folder (such as a secondary drive or USB stick) to enable scheduled automatic encrypted local backups.',
        'To restore, select a previously saved .dkbak file and enter its passphrase. DukaanAI verifies the SHA-256 integrity checksum and takes a pre-restore safety snapshot before restoring.',
        'Wrong passphrases or tampered/incomplete files are rejected automatically without altering your live database.',
      ],
      diagram: 'backup_restore',
    },
    {
      number: 20,
      id: 'troubleshooting',
      title: 'Troubleshooting Common Problems',
      summary:
        'Quick fixes for the most common barcode scanner, sync, offline reload, printing, and login questions.',
      steps: [
        'Barcode scanner does not add items: Click the POS search box (press F2), confirm your scanner sends Enter after each scan, and verify the barcode matches the product record.',
        'Camera scanner does not open: Allow camera permission in the browser address bar, ensure no other app is locking the webcam, and use HTTPS or localhost.',
        'Sales stuck on Pending: Check the Sync Status Pill. Make sure "Work Offline Manually" is turned off, confirm internet connectivity, and click "Sync Now".',
        'Stock Conflict warning: Another device sold the last units while this terminal was offline. Restock the item in Inventory and click "Retry", or ask the shop owner to choose "Accept Negative Stock & Sync".',
        'Offline page will not reload after fresh install: Open DukaanAI once online and wait a few seconds so the Service Worker finishes caching assets before disconnecting.',
        'Receipt prints too wide or cuts off: Choose 58mm or 80mm in the receipt modal to match your thermal roll width, and disable browser headers/footers in the Print dialog.',
        'Urdu text looks small or boxes appear in PDF: Make sure Urdu is selected in the Language Switcher and download the PDF through DukaanAI (which renders shaped Noto Naskh Arabic glyphs).',
        'Backup restore says integrity check failed: Choose an unmodified .json file originally exported from DukaanAI.',
      ],
    },
  ],
};
