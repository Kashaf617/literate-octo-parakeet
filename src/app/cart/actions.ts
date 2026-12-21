"use server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mailer";
import { getCustomerSession } from "@/lib/auth";
import { calculateOrderTotals } from "@/lib/pricing";

export async function createOrder(data: {
  customerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  total?: number;
  shippingFee?: number;
  couponCode?: string;
  discountAmount?: number;
  paymentMethod?: string;
  items: Array<{
    productId?: string | null;
    name: string;
    price: number;
    qty: number;
    image?: string | null;
    variant?: string | null;
  }>;
}): Promise<{ success: boolean; orderId?: string; orderNumber?: string; error?: string }> {
  try {
    const paymentMethod = data.paymentMethod || "cod";
    const priced = await calculateOrderTotals({
      items: data.items,
      couponCode: data.couponCode,
      paymentMethod
    });

    if (!priced.ok) {
      return { success: false, error: priced.error };
    }

    const { items, subtotal, shippingFee, couponCode, discount, total } = priced.data;
    const orderNumber = "ORD-" + Math.floor(100000 + Math.random() * 900000);
    const session = await getCustomerSession();

    const order = await prisma.order.create({
      data: {
        orderNumber,
        customerId: session ? session.sub : null,
        customerName: data.customerName,
        phone: data.phone,
        email: data.email || null,
        address: data.address,
        city: data.city,
        province: data.province || null,
        postalCode: data.postalCode || null,
        subtotal,
        shippingFee,
        discount,
        total,
        paymentMethod,
        items: {
          create: items.map((item) => ({
            productId: item.productId,
            name: item.name,
            price: item.price,
            qty: item.qty,
            image: item.image
          }))
        }
      }
    });

    // If a valid coupon was applied, increment its usageCount
    if (couponCode) {
      try {
        await prisma.coupon.update({
          where: { code: couponCode },
          data: { usageCount: { increment: 1 } }
        });
      } catch (e) {
        console.error("Failed to increment coupon usage:", e);
      }
    }

    // Delete any abandoned cart drafts for this email now that they purchased
    if (data.email) {
      await prisma.abandonedCart
        .deleteMany({ where: { email: data.email } })
        .catch((e) => console.error("Failed to clear abandoned cart:", e));
    }

    const emailPromises: Promise<unknown>[] = [];
    const adminEmail = process.env.ADMIN_EMAIL || "devineora7@gmail.com";

    // Send transactional confirmation email to customer
    if (data.email) {
      emailPromises.push(
        sendEmail({
          to: data.email,
          subject: `Order Confirmation #${orderNumber}`,
          htmlContent: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <h2>Thank you for your order!</h2>
              <p>Hi ${data.customerName},</p>
              <p>We've received your order <strong>#${orderNumber}</strong> and it is now being processed.</p>
              <p>
                <strong>Subtotal:</strong> PKR ${subtotal.toLocaleString()}<br/>
                <strong>Delivery:</strong> ${shippingFee === 0 ? "FREE" : `PKR ${shippingFee.toLocaleString()}`}<br/>
                ${discount > 0 ? `<strong>Discount:</strong> -PKR ${discount.toLocaleString()}<br/>` : ""}
                <strong>Total:</strong> PKR ${total.toLocaleString()}
              </p>
              <p><strong>Shipping Address:</strong><br/>
                ${data.address}<br/>
                ${data.city}, ${data.province}
              </p>
              <p>We'll notify you once it ships!</p>
            </div>
          `
        })
      );
    }

    // Send admin notification email
    emailPromises.push(
      sendEmail({
        to: adminEmail,
        subject: `New Order Received #${orderNumber} (PKR ${total.toLocaleString()})`,
        htmlContent: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2>New Order #${orderNumber}</h2>
            <p><strong>Customer:</strong> ${data.customerName}</p>
            <p><strong>Phone:</strong> ${data.phone}</p>
            <p><strong>Address:</strong> ${data.address}, ${data.city}</p>
            <p><strong>Delivery:</strong> ${shippingFee === 0 ? "FREE" : `PKR ${shippingFee.toLocaleString()}`}</p>
            <p><strong>Total:</strong> PKR ${total.toLocaleString()} (${paymentMethod.toUpperCase()})</p>
          </div>
        `
      })
    );

    await Promise.allSettled(emailPromises);

    return { success: true, orderId: order.id, orderNumber };
  } catch (err: any) {
    console.error("createOrder failed:", err);
    return { success: false, error: "Checkout failed. Please try again." };
  }
}
