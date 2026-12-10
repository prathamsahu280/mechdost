import { priceCart } from '@/demo/cart-pricing';
import { createApplication } from '@/demo/partner-store';
import { createQuote } from '@/demo/quote-store';
import { createDemoRequest, placeDemoOrder } from '@/demo/store';
import { createTicket } from '@/demo/support';

/**
 * Demo helper for the founder review: a few waiting items through the demo store's own functions (the same ones the
 * storefront forms call), so the Today / Command centre queues and the badges have something to show. Browser-only.
 */
export function addSampleQueue() {
  const people = [
    { name: 'Ravi Sahu', phone: '9876543210', address: 'Shankar Nagar, Raipur', pincode: '492007' },
    { name: 'Meena Verma', phone: '9811122233', address: 'Telibandha, Raipur', pincode: '492006' },
    { name: 'Imran Qureshi', phone: '9922233344', address: 'Devendra Nagar, Raipur', pincode: '492001' },
    { name: 'Pooja Tiwari', phone: '9733344455', address: 'Mowa, Raipur', pincode: '492001' },
  ];
  const carts = [
    [{ slug: 'castrol-activ-4t-20w40-900ml', qty: 2 }],
    [{ slug: 'motul-3100-4t-10w30-1l', qty: 1 }],
    [{ slug: 'shell-advance-ax7-10w30-1l', qty: 3 }],
    [
      { slug: 'castrol-activ-4t-20w40-900ml', qty: 1 },
      { slug: 'motul-3100-4t-10w30-1l', qty: 2 },
    ],
  ];
  people.forEach((customer, i) => {
    placeDemoOrder(customer, priceCart(carts[i] ?? []));
  });
  createTicket({
    accountId: 'demo-customer',
    customerName: 'Ravi Sahu',
    kind: 'order_issue',
    orderCode: null,
    body: 'The oil pack I received has a damaged seal. Please help with a replacement.',
  });
  createTicket({
    accountId: 'demo-customer-2',
    customerName: 'Meena Verma',
    kind: 'fitment',
    orderCode: null,
    body: 'Will this engine oil suit my 2019 Activa? I could not find the grade in the manual.',
  });
  createApplication({
    kind: 'seller',
    name: 'Sandeep Agrawal',
    phone: '9000011122',
    business: 'Agrawal Auto Spares',
    pincode: '492001',
    vehicles: [],
    details: 'Spare parts shop in Raipur, 12 years.',
  });
  createApplication({
    kind: 'garage',
    name: 'Rohit Dewangan',
    phone: '9000033344',
    business: 'Dewangan Motors',
    pincode: '492006',
    vehicles: ['car'],
    details: 'Multi-brand car workshop.',
  });
  createQuote({
    customer: { name: 'Gupta Transport', phone: '9000055566' },
    pincode: '492001',
    lines: [
      {
        slug: 'castrol-activ-4t-20w40-900ml',
        name: 'Castrol Activ 4T 20W-40',
        brand: 'Castrol',
        qty: 40,
        listPaise: 38000,
      },
    ],
    note: 'Need 40 packs for our fleet, best price please.',
  });
  createDemoRequest({
    workshopSlug: 'telibandha-car-clinic',
    workshopName: 'Telibandha Car Clinic',
    vehicleType: '4W',
    services: [{ key: 'brake', name: 'Brake service', minPaise: 80_000, maxPaise: 150_000 }],
    vehicle: 'Maruti Swift 2018',
    date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    slot: 'morning',
    concern: 'Brake noise',
    customer: { name: 'Anita Sahu', phone: '9000077788' },
  });
}
