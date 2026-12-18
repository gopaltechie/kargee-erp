import {
  BarChart3,
  Boxes,
  Building2,
  CircleDollarSign,
  ClipboardList,
  Cog,
  FileSpreadsheet,
  FileText,
  Gauge,
  Hash,
  KeyRound,
  ListChecks,
  PackageCheck,
  Receipt,
  ScrollText,
  Shirt,
  ShoppingCart,
  Truck,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  path: string
  icon: LucideIcon
  /** CASL check that decides whether the item is shown. Hiding is convenience only; the server enforces it. */
  can: [action: string, subject: string]
}

export interface NavGroup {
  title: string
  items: NavItem[]
}

/** One typed config drives the sidebar and the route guards. */
export const NAV: NavGroup[] = [
  { title: '', items: [{ label: 'Dashboard', path: '/', icon: Gauge, can: ['read', 'Dashboard'] }] },
  {
    title: 'Documents',
    items: [
      { label: 'Quotes', path: '/quotes', icon: FileText, can: ['read', 'Quote'] },
      { label: 'Contracts', path: '/contracts', icon: ScrollText, can: ['read', 'Contract'] },
      { label: 'GRNs', path: '/grns', icon: PackageCheck, can: ['read', 'Grn'] },
      { label: 'Delivery challans', path: '/challans', icon: Truck, can: ['read', 'Dc'] },
      { label: 'Invoices', path: '/invoices', icon: Receipt, can: ['read', 'Invoice'] },
      { label: 'Receipts', path: '/receipts', icon: Wallet, can: ['read', 'Receipt'] },
      { label: 'Purchase orders', path: '/purchase-orders', icon: ShoppingCart, can: ['read', 'Po'] },
      { label: 'Cost efficiency', path: '/cost-efficiency', icon: ClipboardList, can: ['read', 'Costeff'] },
    ],
  },
  {
    title: 'Reports',
    items: [
      { label: 'Tally statement', path: '/reports/tally', icon: FileSpreadsheet, can: ['read', 'TallyReport'] },
      { label: 'Customer outstanding', path: '/reports/outstanding', icon: CircleDollarSign, can: ['read', 'OutstandingReport'] },
    ],
  },
  {
    title: 'Masters',
    items: [
      { label: 'Customers', path: '/customers', icon: Users, can: ['read', 'Customer'] },
      { label: 'Companies', path: '/companies', icon: Building2, can: ['read', 'Company'] },
      { label: 'Machines', path: '/machines', icon: Cog, can: ['read', 'Machine'] },
      { label: 'Suppliers', path: '/suppliers', icon: Boxes, can: ['read', 'Supplier'] },
      { label: 'Dropdown lists', path: '/lookups', icon: ListChecks, can: ['read', 'Lookup'] },
      { label: 'Numbering', path: '/numbering', icon: Hash, can: ['read', 'Numbering'] },
    ],
  },
  {
    title: 'Access',
    items: [
      { label: 'Users', path: '/users', icon: UsersRound, can: ['read', 'User'] },
      { label: 'Roles', path: '/roles', icon: KeyRound, can: ['read', 'Role'] },
    ],
  },
]

export const BRAND_ICON = Shirt
export const REPORT_ICON = BarChart3
