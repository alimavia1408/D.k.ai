import { formatPkr, type AiToolType, type LanguageCode, type ProductRecord, type TransactionRecord } from '../types';

export interface OfflineInsightResult {
  title: string;
  text: string;
}

/**
 * 100% Offline Smart Retail Assistant & Business Analytics Engine.
 * Generates real data-driven summaries, restock priorities, ad copy,
 * customer replies, and bilingual translations locally with zero external API calls.
 */
export function generateOfflineAssistantOutput(params: {
  tool: AiToolType;
  language: LanguageCode;
  shopName: string;
  productName?: string;
  pricePkr?: number;
  platform?: string;
  tone?: string;
  details?: string;
  customerMessage?: string;
  scenario?: string;
  sourceText?: string;
  question?: string;
  products: ProductRecord[];
  transactions: TransactionRecord[];
}): OfflineInsightResult {
  const shop = params.shopName?.trim() || 'Our Shop';
  const prod = params.productName?.trim() || 'Featured Product';
  const priceText = params.pricePkr ? formatPkr(params.pricePkr) : '';
  const isUrdu = params.language === 'ur';
  const isRoman = params.language === 'roman_ur';

  if (params.tool === 'ad_writer') {
    if (isUrdu) {
      return {
        title: `${prod} اشتہار`,
        text: `${shop} پر دستیاب: ${prod}${priceText ? ` — صرف ${priceText}` : ''}!\n\n${params.details || 'معیاری کوالٹی اور مناسب قیمت، محدود اسٹاک دستیاب ہے۔'}\n\nآج ہی تشریف لائیں یا آرڈر کے لیے رابطہ کریں۔`,
      };
    }
    if (isRoman) {
      return {
        title: `${prod} Ad Copy`,
        text: `${shop} par ab dastiyab: ${prod}${priceText ? ` — sirf ${priceText}` : ''}!\n\n${params.details || 'Behtareen quality aur munasib daam. Limited stock available hai.'}\n\nAaj hi shop visit karein ya order book karwayein.`,
      };
    }
    return {
      title: `${prod} — ${params.platform || 'Shop'} Post`,
      text: `Now at ${shop}: ${prod}${priceText ? ` for just ${priceText}` : ''}!\n\n${params.details || 'Fresh stock, trusted quality, and great value for your family.'}\n\nVisit our counter today or reserve yours before stock runs out.`,
    };
  }

  if (params.tool === 'product_description') {
    const line = priceText ? `Price: ${priceText}` : 'Contact counter for today’s price';
    if (isUrdu) {
      return {
        title: `${prod} تفصیل`,
        text: `پروڈکٹ: ${prod}\n${priceText ? `قیمت: ${priceText}` : ''}\nتفصیل: ${params.details || 'روزمرہ استعمال کے لیے بہترین اور معیاری انتخاب۔'}\nفروخت کنندہ: ${shop}`,
      };
    }
    if (isRoman) {
      return {
        title: `${prod} Description`,
        text: `Product: ${prod}\n${line}\nDetails: ${params.details || 'Daily use ke liye reliable aur quality item.'}\nAvailable at: ${shop}`,
      };
    }
    return {
      title: `${prod} Description`,
      text: `${prod}\n${line}\n\n${params.details || 'Durable, reliable, and ready for immediate pickup at our counter.'}\n\nSold locally by ${shop}.`,
    };
  }

  if (params.tool === 'customer_reply') {
    const msg = params.customerMessage?.trim() || 'your inquiry';
    if (isUrdu) {
      return {
        title: `کسٹمر جواب (${params.scenario || 'معلومات'})`,
        text: `السلام علیکم!\n"${msg}" کے حوالے سے رابطہ کرنے کا شکریہ۔ ${shop} پر آپ کی رہنمائی کے لیے ہم حاضر ہیں۔\n${params.details || 'آپ کا مطلوبہ آئٹم دستیاب ہے۔ براہِ کرم مزید تفصیل یا آرڈر کے لیے تشریف لائیں۔'}\nشکریہ!`,
      };
    }
    if (isRoman) {
      return {
        title: `Customer Reply (${params.scenario || 'Inquiry'})`,
        text: `Assalam-o-Alaikum!\n"${msg}" ke liye shukriya. ${shop} par aap ki madad ke liye hum hazir hain.\n${params.details || 'Item stock mein available hai. Mazeed detail ya order ke liye reply karein.'}\nShukriya!`,
      };
    }
    return {
      title: `Reply — ${params.scenario || 'Customer Inquiry'}`,
      text: `Hello and thank you for reaching out to ${shop}!\n\nRegarding: "${msg}"\n${params.details || 'Yes, we are happy to help you with availability, pricing, and exchange support at the counter.'}\n\nPlease let us know if you would like us to set the item aside for you.`,
    };
  }

  if (params.tool === 'urdu_translator') {
    const src = params.sourceText?.trim() || '';
    const dict: [RegExp, string][] = [
      [/thank you|thanks/gi, 'شکریہ'],
      [/available|in stock/gi, 'دستیاب ہے'],
      [/out of stock/gi, 'اسٹاک ختم ہے'],
      [/price/gi, 'قیمت'],
      [/discount|off/gi, 'رعایت'],
      [/cash on delivery|cod/gi, 'کیش آن ڈیلیوری'],
      [/receipt|invoice/gi, 'رسید'],
      [/welcome/gi, 'خوش آمدید'],
      [/order/gi, 'آرڈر'],
      [/delivery/gi, 'ڈیلیوری'],
    ];
    let translated = src;
    for (const [pattern, replacement] of dict) {
      translated = translated.replace(pattern, replacement);
    }
    return {
      title: 'Offline Translation Note',
      text: `${translated}\n\n(Generated completely offline using the local retail phrasebook. Edit freely before sending.)`,
    };
  }

  // Real local shop metrics for insights, sales summaries, and low-stock tips
  const sales = params.transactions.filter((t) => t.type === 'sale');
  const expenses = params.transactions.filter((t) => t.type === 'expense');
  const totalSales = sales.reduce((s, t) => s + t.amountPkr, 0);
  const totalExpenses = expenses.reduce((s, t) => s + t.amountPkr, 0);
  const net = totalSales - totalExpenses;
  const lowStock = params.products.filter((p) => p.quantity <= p.lowStockThreshold);
  const outOfStock = params.products.filter((p) => p.quantity <= 0);
  const invCost = params.products.reduce(
    (s, p) => s + Math.max(0, p.quantity) * p.purchasePricePkr,
    0
  );
  const potentialRevenue = params.products.reduce(
    (s, p) => s + Math.max(0, p.quantity) * p.sellingPricePkr,
    0
  );

  if (params.tool === 'low_stock_advice') {
    if (lowStock.length === 0) {
      return {
        title: 'Low-Stock Action Plan',
        text: isUrdu
          ? `بہترین! اس وقت تمام ${params.products.length} پروڈکٹس محفوظ اسٹاک سطح پر ہیں۔`
          : `All ${params.products.length} catalog products are currently above their low-stock threshold. No urgent reorders needed today.`,
      };
    }
    const itemsList = lowStock
      .sort((a, b) => a.quantity - b.quantity)
      .slice(0, 12)
      .map(
        (p, idx) =>
          `${idx + 1}. ${p.name} (SKU: ${p.sku}) — On hand: ${p.quantity}, Min: ${p.lowStockThreshold}, Est. restock cost: ${formatPkr(Math.max(1, p.lowStockThreshold * 2 - p.quantity) * p.purchasePricePkr)}`
      )
      .join('\n');
    return {
      title: `Restock Priority (${lowStock.length} items)`,
      text: `Offline Stock Audit for ${shop}\nOut of stock: ${outOfStock.length} | Low stock: ${lowStock.length}\n\nPriority items to reorder:\n${itemsList}\n\nTip: Reorder out-of-stock fast-moving items first before peak counter hours.`,
    };
  }

  // sales_summary or business_insight
  const marginPct =
    potentialRevenue > 0
      ? Math.round(((potentialRevenue - invCost) / potentialRevenue) * 100)
      : 0;
  const topLines = [
    `Offline Business Snapshot — ${shop}`,
    `• Recorded Sales: ${formatPkr(totalSales)} (${sales.length} entries)`,
    `• Recorded Expenses: ${formatPkr(totalExpenses)} (${expenses.length} entries)`,
    `• Net Cashflow: ${formatPkr(net)}`,
    `• Active Products: ${params.products.length} (Low stock: ${lowStock.length})`,
    `• Stock Cost Value: ${formatPkr(invCost)} | Potential Retail Value: ${formatPkr(potentialRevenue)}`,
    `• Estimated Gross Margin on Current Stock: ${marginPct}%`,
  ];
  if (params.question?.trim()) {
    topLines.push(`\nQuestion noted: "${params.question.trim()}"`);
  }
  topLines.push(
    `\nActionable Local Recommendations:\n1. ${
      outOfStock.length > 0
        ? `Restock ${outOfStock.length} out-of-stock product(s) to avoid missed counter sales.`
        : 'Keep monitoring low-stock thresholds weekly.'
    }\n2. ${
      totalExpenses > totalSales * 0.6 && totalSales > 0
        ? 'Expenses exceed 60% of recorded sales — review rent, utility, and packaging costs.'
        : 'Expense ratio looks healthy relative to recorded sales.'
    }\n3. Export an encrypted local backup (.dkbak) at the end of the shift.`
  );
  return {
    title: params.tool === 'sales_summary' ? 'Offline Sales Summary' : 'Offline Business Insights',
    text: topLines.join('\n'),
  };
}

export function generateOfflineCustomerPromo(params: {
  shopName: string;
  customerName: string;
  segment: string;
  loyaltyPoints: number;
  language: LanguageCode;
}): string {
  const shop = params.shopName || 'Our Shop';
  if (params.language === 'ur') {
    return `السلام علیکم ${params.customerName} صاحب!\n${shop} کے وفادار کسٹمر ہونے کا شکریہ۔ آپ کے ${params.loyaltyPoints} لائلٹی پوائنٹس موجود ہیں۔ اگلی خریداری پر خاص رعایت کے لیے آج ہی تشریف لائیں!`;
  }
  if (params.language === 'roman_ur') {
    return `Assalam-o-Alaikum ${params.customerName}!\n${shop} par aap ke ${params.loyaltyPoints} loyalty points mojood hain. Apni agli shopping par unhein redeem karein aur special discount hasil karein!`;
  }
  return `Hi ${params.customerName}! Thank you for shopping with ${shop}${
    params.segment === 'regular' ? ' as one of our valued regular customers' : ''
  }. You currently have ${params.loyaltyPoints} loyalty points available to redeem on your next visit!`;
}
