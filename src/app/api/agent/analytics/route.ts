import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const expected = process.env.HERMES_AGENT_KEY;
  if (!expected) {
    return { ok: false, status: 503, error: "HERMES_AGENT_KEY is not configured in environment variables." };
  }
  const headerKey = req.headers.get("x-agent-key");
  const authHeader = req.headers.get("authorization");
  const bearerKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const provided = headerKey || bearerKey;

  if (!provided || provided !== expected) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}

export async function GET(req: NextRequest) {
  const auth = isAuthorized(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const orderNumber = req.nextUrl.searchParams.get("orderNumber")?.trim();
    if (orderNumber) {
      const order = await prisma.order.findUnique({
        where: { orderNumber },
        include: { items: { select: { name: true, qty: true, price: true } } }
      });
      if (!order) {
        return NextResponse.json({ found: false, orderNumber }, { status: 404 });
      }
      return NextResponse.json({
        found: true,
        orderNumber: order.orderNumber,
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        courierProvider: order.courierProvider,
        trackingNumber: order.trackingNumber,
        city: order.city,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        discount: order.discount,
        total: order.total,
        createdAt: order.createdAt,
        items: order.items
      });
    }

    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [orders7d, abandonedCount, lowStockProducts, totalProducts] = await Promise.all([
      prisma.order.findMany({
        where: { createdAt: { gte: last7d } },
        select: { orderNumber: true, total: true, orderStatus: true, paymentStatus: true, city: true, createdAt: true }
      }),
      prisma.abandonedCart.count({ where: { status: "abandoned" } }),
      prisma.product.findMany({
        where: { status: "active", stock: { lte: 5 } },
        select: { name: true, slug: true, stock: true }
      }),
      prisma.product.count({ where: { status: "active" } })
    ]);

    const orders24h = orders7d.filter((o) => o.createdAt >= last24h);
    const revenue24h = orders24h.reduce((s, o) => s + o.total, 0);
    const revenue7d = orders7d.reduce((s, o) => s + o.total, 0);

    return NextResponse.json({
      timestamp: now.toISOString(),
      summary: {
        activeProducts: totalProducts,
        ordersLast24h: orders24h.length,
        revenueLast24hPKR: revenue24h,
        ordersLast7d: orders7d.length,
        revenueLast7dPKR: revenue7d,
        abandonedCartsPending: abandonedCount,
        lowStockProducts
      },
      recentOrders: orders7d.slice(0, 10)
    });
  } catch (err: any) {
    console.error("Agent analytics error:", err);
    return NextResponse.json({ error: "Failed to load analytics" }, { status: 500 });
  }
}
