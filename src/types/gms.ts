export type UserRole = 'ADMIN' | 'SERVICE_ADVISOR' | 'MECHANIC' | 'CUSTOMER';

export type RoStatus =
  | 'DRAFT_ESTIMATE'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_PARTS'
  | 'QUALITY_CHECK'
  | 'COMPLETED'
  | 'INVOICED';

export type RoPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type DviCondition = 'GREEN' | 'YELLOW' | 'RED';
export type LineItemType = 'PART' | 'LABOR' | 'SUBLET_FEE';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'DECLINED';
export type PaymentMethod = 'CASH' | 'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
export type CopilotRoleId = 'diagnostician' | 'estimator' | 'assistant' | 'fast_lookup';

export interface Shop {
  id: number;
  name: string;
  slug: string;
  email: string;
  phone: string;
  address: string;
  taxId: string | null;
  defaultTaxRate: string;
  defaultLaborRate: string;
  currency: string;
  roPrefix: string;
  invoicePrefix: string;
}

export interface StaffUser {
  id: number;
  uid: string;
  shopId: number;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  specialty: string | null;
  hourlyCostRate: string | null;
  isActive: boolean;
}

export interface Bay {
  id: number;
  shopId: number;
  name: string;
  bayType: string;
  isActive: boolean;
}

export interface Supplier {
  id: number;
  shopId: number;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

export interface NotificationLog {
  id: number;
  shopId: number;
  customerId: number | null;
  repairOrderId: number | null;
  channel: 'EMAIL' | 'SMS';
  recipient: string;
  subject: string | null;
  message: string;
  status: string;
  providerId: string | null;
  sentAt: string;
}

export interface Vehicle {
  id: number;
  shopId: number;
  customerId: number;
  make: string;
  model: string;
  year: number;
  licensePlate: string;
  vin: string;
  engineType: string | null;
  color: string | null;
  currentMileage: number;
}

export interface Customer {
  id: number;
  shopId: number;
  userId: number | null;
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  taxId: string | null;
  notes: string | null;
  vehicles: Vehicle[];
}

export interface Part {
  id: number;
  shopId: number;
  supplierId: number | null;
  sku: string;
  oemPartNumber: string | null;
  name: string;
  brand: string | null;
  category: string;
  costPrice: string;
  retailPrice: string;
  stockQuantity: number;
  lowStockThreshold: number;
  binLocation: string | null;
  isActive: boolean;
}

export interface LineItem {
  id: number;
  repairOrderId: number;
  itemType: LineItemType;
  partId: number | null;
  mechanicId: number | null;
  description: string;
  quantity: string;
  unitPrice: string;
  unitCost: string;
  discountAmount: string;
  taxable: boolean;
  lineTotal: string;
  approvalStatus: ApprovalStatus;
  deductedFromStock: boolean;
}

export interface DviInspection {
  id: number;
  repairOrderId: number;
  mechanicId: number | null;
  category: string;
  itemName: string;
  condition: DviCondition;
  technicianNotes: string | null;
  photoUrls: string[];
  customerApproved: boolean | null;
  inspectedAt: string;
}

export interface LaborLog {
  id: number;
  repairOrderId: number;
  mechanicId: number;
  description: string;
  hoursWorked: string;
  createdAt: string;
}

export interface RoStatusHistoryItem {
  id: number;
  fromStatus: RoStatus | null;
  toStatus: RoStatus;
  notes: string | null;
  createdAt: string;
}

export interface Payment {
  id: number;
  invoiceId: number;
  receiptNumber: string;
  amount: string;
  method: PaymentMethod;
  status: string;
  externalReference: string | null;
  paidAt: string;
  notes: string | null;
}

export interface Invoice {
  id: number;
  shopId: number;
  repairOrderId: number;
  customerId: number;
  invoiceNumber: string;
  status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
  subtotal: string;
  discountTotal: string;
  taxRate: string;
  taxAmount: string;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  issuedAt: string;
  dueAt: string | null;
  paidAt: string | null;
  customer?: Customer | null;
  repairOrder?: RepairOrder | null;
  payments?: Payment[];
}

export interface RepairOrder {
  id: number;
  shopId: number;
  roNumber: string;
  customerId: number;
  vehicleId: number;
  serviceAdvisorId: number | null;
  mechanicId: number | null;
  bayId: number | null;
  status: RoStatus;
  priority: RoPriority;
  intakeMileage: number;
  customerConcern: string;
  diagnosticNotes: string | null;
  internalNotes: string | null;
  portalToken: string;
  estimatedCompletionAt: string | null;
  approvedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  inventoryDeducted: boolean;
  createdAt: string;
  updatedAt: string;
  customer: Customer | null;
  vehicle: Vehicle | null;
  lineItems: LineItem[];
  dviInspections: DviInspection[];
  laborLogs?: LaborLog[];
  statusHistory?: RoStatusHistoryItem[];
  invoice: Invoice | null;
  payments?: Payment[];
}

export interface CopilotRoleInfo {
  id: CopilotRoleId;
  label: string;
  description: string;
  model: string;
}

export interface BootstrapResponse {
  user: StaffUser;
  shop: Shop;
  bays: Bay[];
  staff: StaffUser[];
  suppliers: Supplier[];
  copilotRoles: CopilotRoleInfo[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  copilotRole?: CopilotRoleId;
  createdAt: string;
}

export interface MonthlyPerformancePoint {
  monthKey: string;
  label: string;
  revenue: number;
  laborHours: number;
  invoicedRevenue: number;
  repairOrderCount: number;
}
