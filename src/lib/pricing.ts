import { prisma } from "./prisma";
import { calcShipping } from "./shipping";

export interface CheckoutItemInput {
  productId?: string | null;
  name: string;
  price?: number;
  qty: number;
  image?: string | null;
  variant?: string | null;
}

export interface PricedItem {
  productId: string;
  name: string;
  price: number;
  qty: number;
  image: string | null;
}

export interface CalculatedOrderTotals {
  items: PricedItem[];
  subtotal: number;
  shippingFee: number;
  couponCode: string | null;
  couponDiscount: number;
  advanceDiscount: number;
  discount: number;
  total: number;
}

function parseVariantLabel(rawVariant?: string | null, itemName?: string): Record<string, string> {
  let label = rawVariant?.trim() || "";
  if (!label && itemName) {
    const match = itemName.match(/\(([^()]+)\)\s*$/);
    if (match) label = match[1].trim();
  }
  if (!label) return {};

  const choices: Record<string, string> = {};
  for (const part of label.split(",")) {
    const idx = part.indexOf(":");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key && val) choices[key] = val;
  }
  return choices;
}

/**
 * Recomputes item prices, subtotal, shipping fee, coupon/advance discounts,
 * and final total strictly on the server from MongoDB records.
 */
export async function calculateOrderTotals(params: {
  items: CheckoutItemInput[];
  couponCode?: string | null;
  paymentMethod?: string | null;
}): Promise<{ ok: true; data: CalculatedOrderTotals } | { ok: false; error: string }> {
  const { items, couponCode, paymentMethod } = params;

  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: "Your cart is empty." };
  }

  const productIds = Array.from(
    new Set(
      items
        .map((i) => i.productId?.trim())
        .filter((id): id is string => Boolean(id))
    )
  );

  if (productIds.length === 0) {
    return { ok: false, error: "Invalid product items." };
  }

  const dbProducts = await prisma.product.findMany({
    where: { id: { in: productIds }, status: "active" },
    include: { variants: true }
  });

  const productMap = new Map(dbProducts.map((p) => [p.id, p]));
  const pricedItems: PricedItem[] = [];

  for (const item of items) {
    const qty = Math.floor(Number(item.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 100) {
      return { ok: false, error: "Invalid item quantity." };
    }

    const productId = item.productId?.trim();
    const dbProduct = productId ? productMap.get(productId) : undefined;
    if (!dbProduct) {
      return { ok: false, error: `"${item.name}" is no longer available.` };
    }

    let unitPrice = dbProduct.price;
    const requestedChoices = parseVariantLabel(item.variant, item.name);
    if (dbProduct.variants.length > 0 && Object.keys(requestedChoices).length > 0) {
      const matched = dbProduct.variants.find((v) => {
        try {
          const parsed = JSON.parse(v.optionChoices) as Record<string, string>;
          return Object.entries(requestedChoices).every(([k, val]) => parsed[k] === val);
        } catch {
          return false;
        }
      });
      if (matched) unitPrice = matched.price;
    }

    // Match VariantSelector bundle discount tiers: 2 -> 5% off, 3+ -> 15% off
    if (qty === 2) unitPrice = unitPrice * 0.95;
    else if (qty >= 3) unitPrice = unitPrice * 0.85;
    unitPrice = Math.round(unitPrice * 100) / 100;

    let defaultImage: string | null = item.image || null;
    if (!defaultImage && dbProduct.images) {
      try {
        const imgs = JSON.parse(dbProduct.images);
        if (Array.isArray(imgs) && imgs[0]) defaultImage = imgs[0];
      } catch {}
    }

    pricedItems.push({
      productId: dbProduct.id,
      name: item.variant ? `${dbProduct.name} (${item.variant})` : item.name || dbProduct.name,
      price: unitPrice,
      qty,
      image: defaultImage
    });
  }

  const subtotal = Math.round(
    pricedItems.reduce((sum, item) => sum + item.price * item.qty, 0) * 100
  ) / 100;

  const shippingFee = calcShipping(subtotal);

  let appliedCouponCode: string | null = null;
  let couponDiscount = 0;

  if (couponCode && couponCode.trim()) {
    const normalizedCode = couponCode.trim().toUpperCase();
    const coupon = await prisma.coupon.findUnique({ where: { code: normalizedCode } });
    if (!coupon || !coupon.isActive) {
      return { ok: false, error: "Invalid or inactive coupon code." };
    }
    if (coupon.usageLimit && coupon.usageCount >= coupon.usageLimit) {
      return { ok: false, error: "This coupon has reached its usage limit." };
    }
    if (coupon.minSpend && subtotal < coupon.minSpend) {
      return {
        ok: false,
        error: `Minimum spend of PKR ${coupon.minSpend.toLocaleString()} required for this coupon.`
      };
    }

    couponDiscount =
      coupon.type === "percentage" ? subtotal * (coupon.value / 100) : coupon.value;
    couponDiscount = Math.min(subtotal, Math.max(0, Math.round(couponDiscount * 100) / 100));
    appliedCouponCode = coupon.code;
  }

  let advanceDiscount = 0;
  if (paymentMethod === "advance") {
    const setting = await prisma.setting.findUnique({
      where: { key: "advance_payment_discount" }
    });
    const parsedDiscount = setting ? parseFloat(setting.value) : 200;
    advanceDiscount = Number.isFinite(parsedDiscount) && parsedDiscount > 0 ? parsedDiscount : 0;
  }

  const discount = Math.round((couponDiscount + advanceDiscount) * 100) / 100;
  const total = Math.max(0, Math.round((subtotal + shippingFee - discount) * 100) / 100);

  return {
    ok: true,
    data: {
      items: pricedItems,
      subtotal,
      shippingFee,
      couponCode: appliedCouponCode,
      couponDiscount,
      advanceDiscount,
      discount,
      total
    }
  };
}
