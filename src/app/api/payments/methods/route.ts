import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { stripe } from '@/lib/stripe/config';
import { getSecurePrisma } from '@/lib/prisma';;

export async function GET(req: NextRequest) {
  const prisma = await getSecurePrisma();
    try {
        // Check if Stripe is configured
        if (!stripe) {
            return NextResponse.json({ paymentMethods: [] });
        }

        const session = await getServerSessionCompat();
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const user = await prisma.user.findUnique({
            where: { email: session.user.email },
            include: { stripeCustomer: true }
        });

        if (!user?.stripeCustomer) {
            return NextResponse.json({ paymentMethods: [] });
        }

        // Get payment methods from Stripe
        const paymentMethods = await stripe.paymentMethods.list({
            customer: user.stripeCustomer.stripeCustomerId,
            type: 'card'
        });

        return NextResponse.json({
            paymentMethods: paymentMethods.data.map((pm) => ({
                id: pm.id,
                brand: pm.card?.brand || 'unknown',
                last4: pm.card?.last4 || '0000',
                expMonth: pm.card?.exp_month || 0,
                expYear: pm.card?.exp_year || 0
            }))
        });
    } catch (error: any) {
        console.error('Error fetching payment methods:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}

export async function DELETE(req: NextRequest) {
  const prisma = await getSecurePrisma();
    try {
        // Check if Stripe is configured
        if (!stripe) {
            return NextResponse.json(
                { error: 'Payment methods management is not available. Stripe is not configured.' },
                { status: 503 }
            );
        }

        const session = await getServerSessionCompat();
        if (!session?.user?.email) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { paymentMethodId } = await req.json();

        if (!paymentMethodId) {
            return NextResponse.json(
                { error: 'Missing paymentMethodId' },
                { status: 400 }
            );
        }

        // Detach payment method from customer
        await stripe.paymentMethods.detach(paymentMethodId);

        return NextResponse.json({ message: 'Payment method removed successfully' });
    } catch (error: any) {
        console.error('Error removing payment method:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}

