import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DELIVERY_FEE, FREE_SHIPPING_THRESHOLD } from "@/lib/shipping";
import { getSetting, DEFAULT_SETTINGS } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [general, products, categories] = await Promise.all([
      getSetting("general", DEFAULT_SETTINGS.general),
      prisma.product.findMany({
        where: { status: "active" },
        orderBy: { createdAt: "desc" },
        include: { category: true, variants: true }
      }),
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        select: { name: true, slug: true }
      })
    ]);

    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://www.devineora.online").replace(/\/+$/, "");

    const formattedProducts = products.map((p) => {
      let plainDesc = p.description || "";
      let colorImages: Record<string, string> = {};
      try {
        const parsed = JSON.parse(p.description);
        plainDesc = parsed?.content || parsed?.text || "";
        if (parsed?.colorImages) colorImages = parsed.colorImages;
      } catch {}

      let imgs: string[] = [];
      try {
        imgs = JSON.parse(p.images || "[]").map((u: string) => (u.startsWith("http") ? u : `${siteUrl}${u}`));
      } catch {}

      let options: Array<{ name: string; values: string[] }> = [];
      try {
        if (p.options) options = JSON.parse(p.options);
      } catch {}

      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        url: `${siteUrl}/product/${p.slug}`,
        category: p.category?.name || null,
        pricePKR: p.price,
        comparePricePKR: p.comparePrice,
        stock: p.stock,
        description: plainDesc.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        options,
        colorImages,
        images: imgs
      };
    });

    return NextResponse.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      store: {
        name: general.storeName || "DEVINE ORA",
        url: siteUrl,
        phone: general.supportPhone || "+92 370 7765435",
        whatsapp: "https://wa.me/923707765435",
        email: "devineora7@gmail.com",
        currency: "PKR",
        shipping: {
          flatDeliveryFeePKR: DELIVERY_FEE,
          freeShippingThresholdPKR: FREE_SHIPPING_THRESHOLD,
          rule: `PKR ${DELIVERY_FEE} flat delivery below PKR ${FREE_SHIPPING_THRESHOLD.toLocaleString()}, FREE shipping on orders PKR ${FREE_SHIPPING_THRESHOLD.toLocaleString()} and above.`
        },
        paymentMethods: ["Cash on Delivery (COD)"],
        returnPolicy: "3-day return window for unused items in original packaging."
      },
      categories,
      productsCount: formattedProducts.length,
      products: formattedProducts
    });
  } catch (err: any) {
    console.error("Agent catalog feed error:", err);
    return NextResponse.json({ status: "error", error: "Failed to load catalog" }, { status: 500 });
  }
}
