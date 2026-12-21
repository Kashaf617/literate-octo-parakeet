import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, unauthorized } from "@/lib/api-auth";
import { slugify } from "@/lib/utils";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!(await requireAdmin(req))) return unauthorized();
    const product = await prisma.product.findUnique({
      where: { id: params.id },
      include: { collections: true }
    });
    if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(product);
  } catch (e: any) {
    console.error("GET Product ID Error:", e);
    return NextResponse.json({ error: e.message || "Unknown error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!(await requireAdmin(req))) return unauthorized();
    const data = await req.json();
    await prisma.productCollection.deleteMany({ where: { productId: params.id } });
    await prisma.productVariant.deleteMany({ where: { productId: params.id } });

    let slug = data.slug ? slugify(data.slug) : undefined;
    if (slug) {
      let originalSlug = slug;
      let counter = 1;
      while (true) {
        const existing = await prisma.product.findUnique({ where: { slug } });
        if (!existing || existing.id === params.id) break;
        slug = `${originalSlug}-${counter}`;
        counter++;
      }
    }

    const product = await prisma.product.update({
      where: { id: params.id },
      data: {
        name: data.name,
        slug: slug || undefined,
        description: data.description || "",
        price: Number(data.price) || 0,
        comparePrice: data.comparePrice ? Number(data.comparePrice) : null,
        costPrice: data.costPrice ? Number(data.costPrice) : null,
        sku: data.sku || null,
        stock: Number(data.stock) || 0,
        images: JSON.stringify(data.images || []),
        categoryId: data.categoryId || null,
        status: data.status || "active",
        isFeatured: !!data.isFeatured,
        seoTitle: data.seoTitle || null,
        seoDescription: data.seoDescription || null,
        hasVariants: !!data.hasVariants,
        options: data.hasVariants ? JSON.stringify(data.options || []) : null,
        collections: {
          create: (data.collectionIds || []).map((id: string) => ({ collectionId: id }))
        },
        variants: {
          create: (data.hasVariants && data.variants ? data.variants : []).map((v: any) => ({
            sku: v.sku || null,
            price: Number(v.price) || 0,
            stock: Number(v.stock) || 0,
            optionChoices: JSON.stringify(v.optionChoices || {})
          }))
        }
      }
    });
    return NextResponse.json(product);
  } catch (e: any) {
    console.error("PUT Product Error:", e);
    return NextResponse.json({ error: e.message || "Unknown error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!(await requireAdmin(req))) return unauthorized();
    const id = params.id;

    // Detach order history items so deleting a product doesn't violate OrderItem relation
    await prisma.orderItem.updateMany({
      where: { productId: id },
      data: { productId: null }
    });

    // Clean up child relations explicitly for MongoDB
    await Promise.all([
      prisma.productCollection.deleteMany({ where: { productId: id } }),
      prisma.productVariant.deleteMany({ where: { productId: id } }),
      prisma.review.deleteMany({ where: { productId: id } }),
      prisma.celebrityRecommendation.deleteMany({ where: { productId: id } })
    ]);

    await prisma.product.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("DELETE Product Error:", e);
    return NextResponse.json({ error: e.message || "Failed to delete product" }, { status: 500 });
  }
}
