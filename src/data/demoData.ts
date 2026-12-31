import {
  todayIsoDate,
  type AiRecord,
  type CustomerRecord,
  type InventoryMovementRecord,
  type InvoiceRecord,
  type LoyaltyTransactionRecord,
  type PosSaleRecord,
  type ProductRecord,
  type PurchaseRecord,
  type RefundRecord,
  type ShopProfile,
  type SupplierPaymentRecord,
  type SupplierRecord,
  type TransactionRecord,
} from '../types';

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export interface DemoWorkspaceState {
  profile: ShopProfile;
  products: ProductRecord[];
  movements: InventoryMovementRecord[];
  customers: CustomerRecord[];
  loyaltyTransactions: LoyaltyTransactionRecord[];
  suppliers: SupplierRecord[];
  purchases: PurchaseRecord[];
  supplierPayments: SupplierPaymentRecord[];
  posSales: PosSaleRecord[];
  refunds: RefundRecord[];
  transactions: TransactionRecord[];
  invoices: InvoiceRecord[];
  aiRecords: AiRecord[];
}

export const DEMO_OWNER_ID = 'demo_sandbox_local';

/**
 * Generates a fresh, clearly labelled in-memory demo retail shop for exploring
 * DukaanAI safely without reading from or writing to Firestore.
 */
export function createDemoWorkspaceState(): DemoWorkspaceState {
  const today = todayIsoDate();
  const d1 = daysAgoIso(1);
  const d2 = daysAgoIso(2);
  const d4 = daysAgoIso(4);
  const todayKey = today.replace(/-/g, '');
  const d1Key = d1.replace(/-/g, '');
  const sampleInv1 = `DKN-${todayKey}-000001`;
  const sampleInv2 = `DKN-${d1Key}-000001`;

  const profile: ShopProfile = {
    ownerId: DEMO_OWNER_ID,
    displayName: 'Guest Shopkeeper',
    shopName: 'Al-Madina Demo Mart',
    businessType: 'grocery',
    city: 'Lahore',
    address: 'Sample Street #4, Model Town Market (Demo)',
    phone: '0300-0000000',
    email: 'demo@example.invalid',
    currency: 'PKR',
    defaultLanguage: 'en',
    deliveryNote: 'Sample policy: Same-day delivery inside city limits.',
    ntnNumber: '',
    logoDataUrl: '',
    taxRatePercent: 0,
    allowNegativeStock: false,
    receiptFooter: 'DEMO RECEIPT — Sample data only, not a real tax invoice.',
    onboardingCompleted: true,
    loyaltyEnabled: true,
    loyaltyPointsPer100Pkr: 1,
    loyaltyPointValuePkr: 1,
  };

  const products: ProductRecord[] = [
    {
      id: 'demo_prd_rice',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] Super Basmati Rice 5kg',
      sku: 'RICE-5KG',
      barcode: '8961001001014',
      qrCode: 'DUKAAN:demo_prd_rice:RICE-5KG',
      category: 'Groceries & Pantry',
      purchasePricePkr: 1450,
      sellingPricePkr: 1750,
      quantity: 18,
      lowStockThreshold: 5,
    },
    {
      id: 'demo_prd_oil',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] Cooking Oil Pouch 1L',
      sku: 'OIL-1LTR',
      barcode: '8961001001021',
      qrCode: 'DUKAAN:demo_prd_oil:OIL-1LTR',
      category: 'Groceries & Pantry',
      purchasePricePkr: 510,
      sellingPricePkr: 590,
      quantity: 4,
      lowStockThreshold: 6,
    },
    {
      id: 'demo_prd_tea',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] Black Tea Pack 900g',
      sku: 'TEA-900G',
      barcode: '8961001001038',
      qrCode: 'DUKAAN:demo_prd_tea:TEA-900G',
      category: 'Beverages & Snacks',
      purchasePricePkr: 1280,
      sellingPricePkr: 1520,
      quantity: 11,
      lowStockThreshold: 4,
    },
    {
      id: 'demo_prd_milk',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] Full Cream Milk 1L',
      sku: 'MILK-1L',
      barcode: '8961001001045',
      qrCode: 'DUKAAN:demo_prd_milk:MILK-1L',
      category: 'Beverages & Snacks',
      purchasePricePkr: 245,
      sellingPricePkr: 290,
      quantity: 2,
      lowStockThreshold: 8,
    },
    {
      id: 'demo_prd_sugar',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] Refined Sugar 1kg',
      sku: 'SUGR-1KG',
      barcode: '8961001001052',
      qrCode: 'DUKAAN:demo_prd_sugar:SUGR-1KG',
      category: 'Groceries & Pantry',
      purchasePricePkr: 132,
      sellingPricePkr: 155,
      quantity: 32,
      lowStockThreshold: 10,
    },
    {
      id: 'demo_prd_soap',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] Bath Soap 3-Pack',
      sku: 'SOAP-3PK',
      barcode: '8961001001069',
      qrCode: 'DUKAAN:demo_prd_soap:SOAP-3PK',
      category: 'Health & Personal Care',
      purchasePricePkr: 260,
      sellingPricePkr: 330,
      quantity: 15,
      lowStockThreshold: 5,
    },
    {
      id: 'demo_prd_charger',
      ownerId: DEMO_OWNER_ID,
      name: '[DEMO] USB-C Fast Cable 1m',
      sku: 'USBC-1M',
      barcode: 'DEMO-USBC-01',
      qrCode: 'DUKAAN:demo_prd_charger:USBC-1M',
      category: 'Mobile & Accessories',
      purchasePricePkr: 220,
      sellingPricePkr: 450,
      quantity: 9,
      lowStockThreshold: 3,
    },
  ];

  const customers: CustomerRecord[] = [
    {
      id: 'demo_cust_1',
      ownerId: DEMO_OWNER_ID,
      name: 'Ahmed Raza (Demo)',
      phone: '0300-0000001',
      email: 'ahmed.demo@example.invalid',
      notes: 'Sample repeat grocery customer',
      totalPurchasesPkr: 4090,
      purchaseCount: 4,
      lastPurchaseDate: today,
      loyaltyPoints: 40,
      lifetimePointsEarned: 60,
      lifetimePointsRedeemed: 20,
    },
    {
      id: 'demo_cust_2',
      ownerId: DEMO_OWNER_ID,
      name: 'Sana Tariq (Demo)',
      phone: '0300-0000002',
      notes: 'Sample WhatsApp COD customer',
      totalPurchasesPkr: 2110,
      purchaseCount: 2,
      lastPurchaseDate: d1,
      loyaltyPoints: 21,
      lifetimePointsEarned: 21,
      lifetimePointsRedeemed: 0,
    },
    {
      id: 'demo_cust_3',
      ownerId: DEMO_OWNER_ID,
      name: 'Bilal Hardware (Demo)',
      phone: '0300-0000003',
      notes: 'Sample bulk buyer',
      totalPurchasesPkr: 5250,
      purchaseCount: 1,
      lastPurchaseDate: d4,
      loyaltyPoints: 52,
      lifetimePointsEarned: 52,
      lifetimePointsRedeemed: 0,
    },
  ];

  const loyaltyTransactions: LoyaltyTransactionRecord[] = [
    {
      id: 'demo_loy_1',
      ownerId: DEMO_OWNER_ID,
      customerId: 'demo_cust_1',
      customerName: 'Ahmed Raza (Demo)',
      type: 'earn',
      pointsDelta: 60,
      balanceAfter: 60,
      referenceId: 'DEMO-POS-0001',
      note: 'Sample earned points (Demo Mode)',
      date: d2,
    },
    {
      id: 'demo_loy_2',
      ownerId: DEMO_OWNER_ID,
      customerId: 'demo_cust_1',
      customerName: 'Ahmed Raza (Demo)',
      type: 'redeem',
      pointsDelta: -20,
      balanceAfter: 40,
      referenceId: 'DEMO-POS-0001',
      note: 'Sample redeemed discount (Demo Mode)',
      date: today,
    },
    {
      id: 'demo_loy_3',
      ownerId: DEMO_OWNER_ID,
      customerId: 'demo_cust_2',
      customerName: 'Sana Tariq (Demo)',
      type: 'earn',
      pointsDelta: 21,
      balanceAfter: 21,
      referenceId: 'DEMO-POS-0002',
      note: 'Sample earned points (Demo Mode)',
      date: d1,
    },
  ];

  const suppliers: SupplierRecord[] = [
    {
      id: 'demo_sup_1',
      ownerId: DEMO_OWNER_ID,
      name: 'Haji Imran (Demo)',
      businessName: '[DEMO] Punjab Grain Traders',
      phone: '0321-0000011',
      address: 'Grain Market, Akbari Mandi, Lahore',
      notes: 'Sample rice, flour & sugar wholesaler',
      archived: false,
    },
    {
      id: 'demo_sup_2',
      ownerId: DEMO_OWNER_ID,
      name: 'Kamran Siddiqui (Demo)',
      businessName: '[DEMO] Metro FMCG Distributors',
      phone: '0333-0000022',
      address: 'Shah Alam Market, Lahore',
      notes: 'Sample oil, tea, milk & soap supplier',
      archived: false,
    },
  ];

  const purchases: PurchaseRecord[] = [
    {
      id: 'demo_po_1',
      ownerId: DEMO_OWNER_ID,
      supplierId: 'demo_sup_1',
      supplierName: '[DEMO] Punjab Grain Traders',
      referenceNumber: 'DEMO-PO-001',
      clientRequestId: 'demo_po_1',
      items: [
        {
          productId: 'demo_prd_rice',
          productName: '[DEMO] Super Basmati Rice 5kg',
          sku: 'RICE-5KG',
          quantity: 10,
          unitCostPkr: 1450,
          totalPkr: 14500,
        },
        {
          productId: 'demo_prd_sugar',
          productName: '[DEMO] Refined Sugar 1kg',
          sku: 'SUGR-1KG',
          quantity: 20,
          unitCostPkr: 132,
          totalPkr: 2640,
        },
      ],
      totalPkr: 17140,
      status: 'confirmed',
      date: d4,
      notes: 'Sample confirmed grain restock',
    },
    {
      id: 'demo_po_2',
      ownerId: DEMO_OWNER_ID,
      supplierId: 'demo_sup_2',
      supplierName: '[DEMO] Metro FMCG Distributors',
      referenceNumber: 'DEMO-PO-002',
      clientRequestId: 'demo_po_2',
      items: [
        {
          productId: 'demo_prd_oil',
          productName: '[DEMO] Cooking Oil Pouch 1L',
          sku: 'OIL-1LTR',
          quantity: 12,
          unitCostPkr: 510,
          totalPkr: 6120,
        },
      ],
      totalPkr: 6120,
      status: 'draft',
      date: today,
      notes: 'Sample draft awaiting delivery confirmation',
    },
  ];

  const supplierPayments: SupplierPaymentRecord[] = [
    {
      id: 'demo_spay_1',
      ownerId: DEMO_OWNER_ID,
      supplierId: 'demo_sup_1',
      supplierName: '[DEMO] Punjab Grain Traders',
      amountPkr: 12000,
      paymentMethod: 'bank_transfer',
      date: d2,
      referenceNumber: 'DEMO-PAY-001',
      notes: 'Partial sample payment (no bank transfer executed)',
    },
  ];

  const posSales: PosSaleRecord[] = [
    {
      id: 'demo_pos_1',
      ownerId: DEMO_OWNER_ID,
      receiptNumber: sampleInv1,
      clientRequestId: 'demo_pos_1',
      items: [
        {
          productId: 'demo_prd_rice',
          name: '[DEMO] Super Basmati Rice 5kg',
          sku: 'RICE-5KG',
          quantity: 1,
          unitPricePkr: 1750,
          purchasePricePkr: 1450,
          totalPkr: 1750,
        },
        {
          productId: 'demo_prd_sugar',
          name: '[DEMO] Refined Sugar 1kg',
          sku: 'SUGR-1KG',
          quantity: 2,
          unitPricePkr: 155,
          purchasePricePkr: 132,
          totalPkr: 310,
        },
      ],
      subtotalPkr: 2060,
      discountPkr: 0,
      taxRatePercent: 0,
      taxPkr: 0,
      totalPkr: 2060,
      paymentMethod: 'cash',
      amountTenderedPkr: 2500,
      changeDuePkr: 440,
      customerId: 'demo_cust_1',
      customerName: 'Ahmed Raza (Demo)',
      date: today,
      notes: 'Sample POS checkout receipt',
    },
    {
      id: 'demo_pos_2',
      ownerId: DEMO_OWNER_ID,
      receiptNumber: sampleInv2,
      clientRequestId: 'demo_pos_2',
      items: [
        {
          productId: 'demo_prd_tea',
          name: '[DEMO] Black Tea Pack 900g',
          sku: 'TEA-900G',
          quantity: 1,
          unitPricePkr: 1520,
          purchasePricePkr: 1280,
          totalPkr: 1520,
        },
        {
          productId: 'demo_prd_oil',
          name: '[DEMO] Cooking Oil Pouch 1L',
          sku: 'OIL-1LTR',
          quantity: 1,
          unitPricePkr: 590,
          purchasePricePkr: 510,
          totalPkr: 590,
        },
      ],
      subtotalPkr: 2110,
      discountPkr: 0,
      taxRatePercent: 0,
      taxPkr: 0,
      totalPkr: 2110,
      paymentMethod: 'easypaisa',
      amountTenderedPkr: 2110,
      changeDuePkr: 0,
      customerId: 'demo_cust_2',
      customerName: 'Sana Tariq (Demo)',
      date: d1,
      notes: 'Sample EasyPaisa order',
    },
  ];

  const transactions: TransactionRecord[] = [
    {
      id: 'demo_tx_1',
      ownerId: DEMO_OWNER_ID,
      type: 'sale',
      title: `${sampleInv1} · Ahmed Raza (Demo)`,
      category: 'POS Counter Sale',
      amountPkr: 2060,
      paymentMethod: 'cash',
      date: today,
      notes: 'Sample counter sale',
    },
    {
      id: 'demo_tx_2',
      ownerId: DEMO_OWNER_ID,
      type: 'sale',
      title: '[DEMO] Evening walk-in sales',
      category: 'Walk-in Sale',
      amountPkr: 3420,
      paymentMethod: 'cash',
      date: today,
      notes: 'Sample retail sales batch',
    },
    {
      id: 'demo_tx_3',
      ownerId: DEMO_OWNER_ID,
      type: 'sale',
      title: `${sampleInv2} · Sana Tariq (Demo)`,
      category: 'POS Counter Sale',
      amountPkr: 2110,
      paymentMethod: 'easypaisa',
      date: d1,
      notes: 'Sample EasyPaisa payment',
    },
    {
      id: 'demo_tx_4',
      ownerId: DEMO_OWNER_ID,
      type: 'expense',
      title: '[DEMO] Packaging bags & thermal rolls',
      category: 'Packaging & Delivery',
      amountPkr: 850,
      paymentMethod: 'cash',
      date: d1,
      notes: 'Sample shop supplies expense',
    },
    {
      id: 'demo_tx_5',
      ownerId: DEMO_OWNER_ID,
      type: 'sale',
      title: '[DEMO] WhatsApp grocery delivery',
      category: 'WhatsApp Order',
      amountPkr: 2890,
      paymentMethod: 'jazzcash',
      date: d2,
      notes: 'Sample online order',
    },
    {
      id: 'demo_tx_6',
      ownerId: DEMO_OWNER_ID,
      type: 'expense',
      title: '[DEMO] Electricity utility bill share',
      category: 'Electricity & Internet',
      amountPkr: 1900,
      paymentMethod: 'bank_transfer',
      date: d2,
      notes: 'Sample monthly expense',
    },
    {
      id: 'demo_tx_7',
      ownerId: DEMO_OWNER_ID,
      type: 'sale',
      title: '[DEMO] Wholesale rice order',
      category: 'Wholesale Order',
      amountPkr: 5250,
      paymentMethod: 'bank_transfer',
      date: d4,
      notes: 'Sample bulk order',
    },
  ];

  const movements: InventoryMovementRecord[] = [
    {
      id: 'demo_mov_1',
      ownerId: DEMO_OWNER_ID,
      productId: 'demo_prd_rice',
      productName: '[DEMO] Super Basmati Rice 5kg',
      sku: 'RICE-5KG',
      changeType: 'sale',
      quantityChange: -1,
      previousQuantity: 19,
      newQuantity: 18,
      referenceId: 'DEMO-POS-0001',
      note: 'Sample POS sale deduction',
    },
    {
      id: 'demo_mov_2',
      ownerId: DEMO_OWNER_ID,
      productId: 'demo_prd_oil',
      productName: '[DEMO] Cooking Oil Pouch 1L',
      sku: 'OIL-1LTR',
      changeType: 'sale',
      quantityChange: -1,
      previousQuantity: 5,
      newQuantity: 4,
      referenceId: 'DEMO-POS-0002',
      note: 'Sample POS sale deduction',
    },
    {
      id: 'demo_mov_3',
      ownerId: DEMO_OWNER_ID,
      productId: 'demo_prd_sugar',
      productName: '[DEMO] Refined Sugar 1kg',
      sku: 'SUGR-1KG',
      changeType: 'restock',
      quantityChange: 20,
      previousQuantity: 12,
      newQuantity: 32,
      referenceId: 'RESTOCK',
      note: 'Sample supplier restock',
    },
  ];

  const invoices: InvoiceRecord[] = [
    {
      id: 'demo_inv_1',
      ownerId: DEMO_OWNER_ID,
      invoiceNumber: 'DEMO-INV-001',
      customerId: 'demo_cust_3',
      customerName: 'Bilal Hardware (Demo)',
      customerPhone: '0300-0000003',
      customerAddress: 'Sample Commercial Area, Lahore',
      items: [
        {
          name: '[DEMO] Super Basmati Rice 5kg',
          quantity: 3,
          unitPricePkr: 1750,
          totalPkr: 5250,
        },
      ],
      subtotalPkr: 5250,
      discountPkr: 0,
      taxPkr: 0,
      deliveryPkr: 0,
      totalPkr: 5250,
      status: 'paid',
      paymentMethod: 'bank_transfer',
      issueDate: d4,
      notes: 'SAMPLE INVOICE — Paid demo record.',
    },
    {
      id: 'demo_inv_2',
      ownerId: DEMO_OWNER_ID,
      invoiceNumber: 'DEMO-INV-002',
      customerId: 'demo_cust_1',
      customerName: 'Ahmed Raza (Demo)',
      customerPhone: '0300-0000001',
      customerAddress: 'Sample Street #12, Lahore',
      items: [
        {
          name: '[DEMO] Black Tea Pack 900g',
          quantity: 1,
          unitPricePkr: 1520,
          totalPkr: 1520,
        },
        {
          name: '[DEMO] Bath Soap 3-Pack',
          quantity: 1,
          unitPricePkr: 330,
          totalPkr: 330,
        },
      ],
      subtotalPkr: 1850,
      discountPkr: 100,
      taxPkr: 0,
      deliveryPkr: 150,
      totalPkr: 1900,
      status: 'unpaid',
      paymentMethod: 'cod',
      issueDate: today,
      notes: 'SAMPLE INVOICE — Unpaid demo COD record.',
    },
  ];

  const aiRecords: AiRecord[] = [
    {
      id: 'demo_ai_1',
      ownerId: DEMO_OWNER_ID,
      tool: 'ad_writer',
      title: '[DEMO] Sample Ad: Basmati Rice 5kg',
      language: 'en',
      inputSummary: 'Sample ad for Super Basmati Rice 5kg at Rs. 1,750',
      outputText:
        'Sample Demo Output: Fresh long-grain Super Basmati Rice (5kg) now available at Al-Madina Demo Mart for Rs. 1,750. Message us on WhatsApp for same-day home delivery.',
      pricePkr: 1750,
      platform: 'Instagram & Facebook',
    },
  ];

  return {
    profile,
    products,
    movements,
    customers,
    loyaltyTransactions,
    suppliers,
    purchases,
    supplierPayments,
    posSales,
    refunds: [],
    transactions,
    invoices,
    aiRecords,
  };
}
