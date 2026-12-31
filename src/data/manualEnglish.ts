import type { UserManualDocument } from './manualTypes';

export const ENGLISH_USER_MANUAL: UserManualDocument = {
  language: 'en',
  dir: 'ltr',
  title: 'DukaanAI User Manual',
  subtitle: 'Complete English Reference Guide for Pakistani Retail Shops',
  version: 'Edition 2.0 · Hybrid Offline + Online POS',
  updatedLabel: 'December 2026',
  pdfFilename: 'DukaanAI-User-Manual-English.pdf',
  coverNote:
    'Every instruction in this manual describes actual, implemented features inside DukaanAI — including Counter POS, barcode & QR scanning, staff shifts, refunds, offline mode, cloud sync, backups, and Urdu/English support.',
  chapters: [
    {
      number: 1,
      id: 'introduction',
      title: 'Introduction to DukaanAI',
      summary:
        'DukaanAI is an all-in-one retail management and Hybrid Point-of-Sale (POS) platform designed for Pakistani shops — grocery marts, boutiques, mobile stores, and home businesses.',
      steps: [
        'Use DukaanAI online with Google Sign-In to store your shop data securely in Cloud Firestore, or click "Try Demo Mode" on the home screen to explore sample retail data safely.',
        'Keep selling even when your internet disconnects: products, offline sales, invoices, and settings are cached locally in IndexedDB and sync automatically once internet returns.',
        'Switch the entire application immediately between English (LTR) and Urdu (RTL) from the top bar, login screen, or Settings without reloading or losing any data.',
        'Access Counter POS, Products, Inventory, Customers, Suppliers, Refunds, Expenses, Reports, AI Assistant, Staff & Shifts, Settings, and Help & Manual from the sidebar.',
      ],
      diagram: 'overview_flow',
      notes: [
        'Currency defaults to Pakistani Rupee (PKR / Rs.).',
        'All records are isolated per shop owner account.',
      ],
    },
    {
      number: 2,
      id: 'owner-login',
      title: 'Owner Account and Login',
      summary:
        'Shop owners sign in with their Google account to create and manage a private, cloud-synced shop workspace.',
      steps: [
        'Open DukaanAI and click "Sign in" in the top-right header (or "Continue with Google" on the landing page).',
        'Complete the Google Sign-In popup using your owner Gmail account.',
        'First-time owners are guided through the 3-step Setup Wizard: Shop Details (name, city, address, phone), Logo & Branding, and Preferences (currency PKR, default language, tax & receipt footer).',
        'Once setup finishes, your private Dashboard opens automatically. To sign out, click your account controls or Settings.',
      ],
      warning:
        'Only the owner Google account can access Settings, create or edit employee accounts, or approve negative-stock conflict overrides.',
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
        'Staff passwords are verified securely on the server using salted scrypt hashing.',
        'Settings remain strictly owner-only even if a staff member has Manager permissions.',
        'Employee logins require server reachability on first sign-in because plain-text passwords are never stored offline.',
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
      title: 'Online Synchronization',
      summary:
        'When internet returns, DukaanAI replays pending offline transactions into Cloud Firestore automatically with strict duplicate prevention and conflict safety.',
      steps: [
        'Click the Sync Status Pill in the top bar anytime to open the "Hybrid Sync & Offline Queue" modal.',
        'View live counts for Connection, Pending, Conflicts, and Synced records, plus your terminal name and ID.',
        'With "Auto-sync when internet returns" enabled (default), pending sales sync automatically as soon as you reconnect — or click "Sync Now" manually.',
        'Each offline sale carries a unique clientRequestId verified by Firestore security rules so retrying or reconnecting never creates duplicate bills or invoices.',
        'If another device sold the same remaining stock while you were offline, the sale pauses safely as a "Conflict" (never deleted!). Restock the item and click "Retry", or an owner can click "Accept Negative Stock & Sync".',
      ],
      notes: [
        'Multiple open browser tabs on the same computer update pending counts instantly via BroadcastChannel.',
        'For multi-computer shops, sign in to the same owner Google account on each desktop/laptop.',
      ],
    },
    {
      number: 19,
      id: 'backup-restore',
      title: 'Backup and Restore',
      summary:
        'Protect your shop records with downloadable checksum-verified JSON backups and safe non-destructive restore merging.',
      steps: [
        'Open "Settings" and scroll to "Hybrid Offline Mode, Sync & Backup".',
        'Enter a clear terminal name (for example, "Front Counter PC" or "Upstairs Laptop") and click "Save terminal name".',
        'Click "Download Backup (.json)" to save a complete local copy of your cached catalog, sales, invoices, customers, settings, and offline outbox queue.',
        'To restore, click "Restore Backup" and select a previously downloaded .json file. DukaanAI validates the FNV-1A integrity checksum before importing — tampered or incomplete files are rejected.',
        'Restoring merges safely so existing unsynchronized local sales on your computer are never overwritten or deleted.',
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
