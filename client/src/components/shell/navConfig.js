/**
 * Navbar links by role (T7.5). The navbar only shows links; the server still checks every permission.
 */

export const PUBLIC_LINKS = [
  { path: '/', label: 'Home' },
  { path: '/shop', label: 'Shop' },
  { path: '/categories', label: 'Categories' },
  { path: '/mood-board', label: 'Mood Board' },
];

const CUSTOMER_LINKS = [
  { path: '/orders', label: 'Orders' },
  { path: '/account', label: 'Account' },
  { path: '/notifications', label: 'Messages' },
  { path: '/returns-centre', label: 'Returns' },
];

const STORE_LINKS = [
  { path: '/seller', label: 'Seller' },
  { path: '/seller/coupons', label: 'Coupons' },
  { path: '/store/fulfillment', label: 'Orders to ship' },
  { path: '/store/returns', label: 'Returns' },
  { path: '/store/reports', label: 'Reports' },
  { path: '/admin', label: 'Admin' },
  { path: '/notifications', label: 'Messages' },
];

const ADMIN_LINKS = [
  { path: '/admin', label: 'Platform admin' },
  { path: '/seller', label: 'Seller' },
  { path: '/notifications', label: 'Messages' },
];

export function accountLinksFor(user) {
  if (!user) return [];
  if (user.role === 'platform_admin') return ADMIN_LINKS;
  if (user.role === 'seller' || user.role === 'staff') return STORE_LINKS;
  return CUSTOMER_LINKS;
}

export const STORE_ROLES = ['seller', 'staff', 'platform_admin'];
