import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// ENUMS
// ============================================================================

export const userRoleEnum = pgEnum('user_role', [
  'ADMIN',
  'SERVICE_ADVISOR',
  'MECHANIC',
  'CUSTOMER',
]);

export const roStatusEnum = pgEnum('ro_status', [
  'DRAFT_ESTIMATE',
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'WAITING_FOR_PARTS',
  'QUALITY_CHECK',
  'COMPLETED',
  'INVOICED',
]);

export const roPriorityEnum = pgEnum('ro_priority', [
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT',
]);

export const dviConditionEnum = pgEnum('dvi_condition', [
  'GREEN',
  'YELLOW',
  'RED',
]);

export const stockTransactionTypeEnum = pgEnum('stock_transaction_type', [
  'PURCHASE_RESTOCK',
  'RO_DEDUCTION',
  'RO_RETURN',
  'ADJUSTMENT',
]);

export const lineItemTypeEnum = pgEnum('line_item_type', [
  'PART',
  'LABOR',
  'SUBLET_FEE',
]);

export const lineItemApprovalEnum = pgEnum('line_item_approval', [
  'PENDING',
  'APPROVED',
  'DECLINED',
]);

export const invoiceStatusEnum = pgEnum('invoice_status', [
  'UNPAID',
  'PARTIALLY_PAID',
  'PAID',
  'VOID',
]);

export const paymentMethodEnum = pgEnum('payment_method', [
  'CASH',
  'CARD',
  'MOBILE_MONEY',
  'BANK_TRANSFER',
]);

export const paymentStatusEnum = pgEnum('payment_status', [
  'PENDING',
  'COMPLETED',
  'FAILED',
  'REFUNDED',
]);

export const notificationChannelEnum = pgEnum('notification_channel', [
  'EMAIL',
  'SMS',
]);

// ============================================================================
// 1. MULTI-TENANCY, SHOPS, USERS & BAYS
// ============================================================================

export const shops = pgTable(
  'shops',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    taxId: text('tax_id'),
    defaultTaxRate: numeric('default_tax_rate', { precision: 5, scale: 2 })
      .notNull()
      .default('8.25'),
    defaultLaborRate: numeric('default_labor_rate', { precision: 10, scale: 2 })
      .notNull()
      .default('120.00'),
    currency: text('currency').notNull().default('USD'),
    roPrefix: text('ro_prefix').notNull().default('RO'),
    invoicePrefix: text('invoice_prefix').notNull().default('INV'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('shops_slug_idx').on(table.slug)]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    role: userRoleEnum('role').notNull().default('CUSTOMER'),
    specialty: text('specialty'),
    hourlyCostRate: numeric('hourly_cost_rate', { precision: 10, scale: 2 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_shop_role_idx').on(table.shopId, table.role),
    index('users_email_idx').on(table.email),
  ]
);

export const bays = pgTable(
  'bays',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    bayType: text('bay_type').notNull().default('General Service'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bays_shop_name_idx').on(table.shopId, table.name),
  ]
);

// ============================================================================
// 2. CUSTOMER & VEHICLE CRM
// ============================================================================

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    address: text('address'),
    taxId: text('tax_id'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('customers_shop_idx').on(table.shopId),
    index('customers_phone_idx').on(table.shopId, table.phone),
    index('customers_email_idx').on(table.shopId, table.email),
  ]
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'cascade' })
      .notNull(),
    make: text('make').notNull(),
    model: text('model').notNull(),
    year: integer('year').notNull(),
    licensePlate: text('license_plate').notNull(),
    vin: text('vin').notNull(),
    engineType: text('engine_type'),
    color: text('color'),
    currentMileage: integer('current_mileage').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vehicles_shop_vin_idx').on(table.shopId, table.vin),
    index('vehicles_shop_plate_idx').on(table.shopId, table.licensePlate),
    index('vehicles_customer_idx').on(table.customerId),
  ]
);

// ============================================================================
// 3. JOB CARDS, REPAIR ORDERS (RO), DVI & LABOR LOGS
// ============================================================================

export const repairOrders = pgTable(
  'repair_orders',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    roNumber: text('ro_number').notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'restrict' })
      .notNull(),
    vehicleId: integer('vehicle_id')
      .references(() => vehicles.id, { onDelete: 'restrict' })
      .notNull(),
    serviceAdvisorId: integer('service_advisor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    mechanicId: integer('mechanic_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    bayId: integer('bay_id').references(() => bays.id, {
      onDelete: 'set null',
    }),
    status: roStatusEnum('status').notNull().default('DRAFT_ESTIMATE'),
    priority: roPriorityEnum('priority').notNull().default('NORMAL'),
    intakeMileage: integer('intake_mileage').notNull(),
    customerConcern: text('customer_concern').notNull(),
    diagnosticNotes: text('diagnostic_notes'),
    internalNotes: text('internal_notes'),
    portalToken: text('portal_token').notNull().unique(),
    estimatedCompletionAt: timestamp('estimated_completion_at'),
    approvedAt: timestamp('approved_at'),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    inventoryDeducted: boolean('inventory_deducted').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('repair_orders_shop_ro_num_idx').on(table.shopId, table.roNumber),
    index('repair_orders_shop_status_idx').on(table.shopId, table.status),
    index('repair_orders_mechanic_idx').on(table.mechanicId, table.status),
    index('repair_orders_vehicle_idx').on(table.vehicleId),
    uniqueIndex('repair_orders_portal_token_idx').on(table.portalToken),
  ]
);

export const mileageLogs = pgTable(
  'mileage_logs',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    vehicleId: integer('vehicle_id')
      .references(() => vehicles.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id').references(
      () => repairOrders.id,
      { onDelete: 'set null' }
    ),
    mileage: integer('mileage').notNull(),
    notes: text('notes'),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  },
  (table) => [
    index('mileage_logs_vehicle_idx').on(table.vehicleId, table.recordedAt),
  ]
);

export const dviInspections = pgTable(
  'dvi_inspections',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id')
      .references(() => repairOrders.id, { onDelete: 'cascade' })
      .notNull(),
    mechanicId: integer('mechanic_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    category: text('category').notNull(),
    itemName: text('item_name').notNull(),
    condition: dviConditionEnum('condition').notNull().default('GREEN'),
    technicianNotes: text('technician_notes'),
    photoUrls: jsonb('photo_urls').$type<string[]>().notNull().default([]),
    customerApproved: boolean('customer_approved'),
    inspectedAt: timestamp('inspected_at').defaultNow().notNull(),
  },
  (table) => [
    index('dvi_inspections_ro_idx').on(table.repairOrderId),
  ]
);

export const laborLogs = pgTable(
  'labor_logs',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id')
      .references(() => repairOrders.id, { onDelete: 'cascade' })
      .notNull(),
    mechanicId: integer('mechanic_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    description: text('description').notNull(),
    hoursWorked: numeric('hours_worked', { precision: 8, scale: 2 }).notNull(),
    startedAt: timestamp('started_at'),
    endedAt: timestamp('ended_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('labor_logs_ro_idx').on(table.repairOrderId),
    index('labor_logs_mechanic_idx').on(table.mechanicId),
  ]
);

export const roStatusHistory = pgTable(
  'ro_status_history',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id')
      .references(() => repairOrders.id, { onDelete: 'cascade' })
      .notNull(),
    fromStatus: roStatusEnum('from_status'),
    toStatus: roStatusEnum('to_status').notNull(),
    changedById: integer('changed_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ro_status_history_ro_idx').on(table.repairOrderId, table.createdAt),
  ]
);

// ============================================================================
// 4. INVENTORY, SUPPLIERS & PARTS MANAGEMENT
// ============================================================================

export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    contactName: text('contact_name'),
    phone: text('phone'),
    email: text('email'),
    address: text('address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('suppliers_shop_idx').on(table.shopId)]
);

export const parts = pgTable(
  'parts',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    supplierId: integer('supplier_id').references(() => suppliers.id, {
      onDelete: 'set null',
    }),
    sku: text('sku').notNull(),
    oemPartNumber: text('oem_part_number'),
    name: text('name').notNull(),
    brand: text('brand'),
    category: text('category').notNull(),
    costPrice: numeric('cost_price', { precision: 10, scale: 2 }).notNull(),
    retailPrice: numeric('retail_price', { precision: 10, scale: 2 }).notNull(),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    binLocation: text('bin_location'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('parts_shop_sku_idx').on(table.shopId, table.sku),
    index('parts_shop_stock_idx').on(table.shopId, table.stockQuantity),
    index('parts_oem_idx').on(table.shopId, table.oemPartNumber),
  ]
);

export const stockTransactions = pgTable(
  'stock_transactions',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    partId: integer('part_id')
      .references(() => parts.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id').references(
      () => repairOrders.id,
      { onDelete: 'set null' }
    ),
    performedById: integer('performed_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    type: stockTransactionTypeEnum('type').notNull(),
    quantityDelta: integer('quantity_delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('stock_transactions_part_idx').on(table.partId, table.createdAt),
    index('stock_transactions_ro_idx').on(table.repairOrderId),
  ]
);

// ============================================================================
// 5. ESTIMATING, LINE ITEMS, INVOICING, PAYMENTS & NOTIFICATIONS
// ============================================================================

export const roLineItems = pgTable(
  'ro_line_items',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id')
      .references(() => repairOrders.id, { onDelete: 'cascade' })
      .notNull(),
    itemType: lineItemTypeEnum('item_type').notNull(),
    partId: integer('part_id').references(() => parts.id, {
      onDelete: 'set null',
    }),
    mechanicId: integer('mechanic_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    description: text('description').notNull(),
    quantity: numeric('quantity', { precision: 10, scale: 2 })
      .notNull()
      .default('1.00'),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
    discountAmount: numeric('discount_amount', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
    taxable: boolean('taxable').notNull().default(true),
    lineTotal: numeric('line_total', { precision: 10, scale: 2 }).notNull(),
    approvalStatus: lineItemApprovalEnum('approval_status')
      .notNull()
      .default('PENDING'),
    deductedFromStock: boolean('deducted_from_stock').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('ro_line_items_ro_idx').on(table.repairOrderId, table.sortOrder),
    index('ro_line_items_part_idx').on(table.partId),
  ]
);

export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    repairOrderId: integer('repair_order_id')
      .references(() => repairOrders.id, { onDelete: 'restrict' })
      .notNull()
      .unique(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'restrict' })
      .notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    status: invoiceStatusEnum('status').notNull().default('UNPAID'),
    subtotal: numeric('subtotal', { precision: 10, scale: 2 }).notNull(),
    discountTotal: numeric('discount_total', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
    taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull(),
    taxAmount: numeric('tax_amount', { precision: 10, scale: 2 }).notNull(),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    amountPaid: numeric('amount_paid', { precision: 10, scale: 2 })
      .notNull()
      .default('0.00'),
    balanceDue: numeric('balance_due', { precision: 10, scale: 2 }).notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    dueAt: timestamp('due_at'),
    paidAt: timestamp('paid_at'),
    notes: text('notes'),
  },
  (table) => [
    uniqueIndex('invoices_shop_num_idx').on(table.shopId, table.invoiceNumber),
    index('invoices_customer_idx').on(table.customerId),
    index('invoices_shop_status_idx').on(table.shopId, table.status),
  ]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id, { onDelete: 'cascade' })
      .notNull(),
    receivedById: integer('received_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    receiptNumber: text('receipt_number').notNull(),
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    method: paymentMethodEnum('method').notNull(),
    status: paymentStatusEnum('status').notNull().default('COMPLETED'),
    externalReference: text('external_reference'),
    providerPayload: jsonb('provider_payload').$type<Record<string, unknown>>(),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    notes: text('notes'),
  },
  (table) => [
    uniqueIndex('payments_shop_receipt_idx').on(
      table.shopId,
      table.receiptNumber
    ),
    index('payments_invoice_idx').on(table.invoiceId),
  ]
);

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    repairOrderId: integer('repair_order_id').references(
      () => repairOrders.id,
      { onDelete: 'set null' }
    ),
    channel: notificationChannelEnum('channel').notNull(),
    recipient: text('recipient').notNull(),
    subject: text('subject'),
    message: text('message').notNull(),
    status: text('status').notNull().default('SENT'),
    providerId: text('provider_id'),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
  },
  (table) => [
    index('notification_logs_ro_idx').on(table.repairOrderId),
  ]
);

// ============================================================================
// DRIZZLE RELATIONS
// ============================================================================

export const shopsRelations = relations(shops, ({ many }) => ({
  users: many(users),
  bays: many(bays),
  customers: many(customers),
  vehicles: many(vehicles),
  repairOrders: many(repairOrders),
  suppliers: many(suppliers),
  parts: many(parts),
  invoices: many(invoices),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  shop: one(shops, { fields: [users.shopId], references: [shops.id] }),
  assignedOrders: many(repairOrders, { relationName: 'mechanicOrders' }),
  advisedOrders: many(repairOrders, { relationName: 'advisorOrders' }),
  laborLogs: many(laborLogs),
}));

export const baysRelations = relations(bays, ({ one, many }) => ({
  shop: one(shops, { fields: [bays.shopId], references: [shops.id] }),
  repairOrders: many(repairOrders),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  shop: one(shops, { fields: [customers.shopId], references: [shops.id] }),
  user: one(users, { fields: [customers.userId], references: [users.id] }),
  vehicles: many(vehicles),
  repairOrders: many(repairOrders),
  invoices: many(invoices),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  shop: one(shops, { fields: [vehicles.shopId], references: [shops.id] }),
  customer: one(customers, {
    fields: [vehicles.customerId],
    references: [customers.id],
  }),
  repairOrders: many(repairOrders),
  mileageLogs: many(mileageLogs),
}));

export const repairOrdersRelations = relations(
  repairOrders,
  ({ one, many }) => ({
    shop: one(shops, { fields: [repairOrders.shopId], references: [shops.id] }),
    customer: one(customers, {
      fields: [repairOrders.customerId],
      references: [customers.id],
    }),
    vehicle: one(vehicles, {
      fields: [repairOrders.vehicleId],
      references: [vehicles.id],
    }),
    serviceAdvisor: one(users, {
      fields: [repairOrders.serviceAdvisorId],
      references: [users.id],
      relationName: 'advisorOrders',
    }),
    mechanic: one(users, {
      fields: [repairOrders.mechanicId],
      references: [users.id],
      relationName: 'mechanicOrders',
    }),
    bay: one(bays, { fields: [repairOrders.bayId], references: [bays.id] }),
    dviInspections: many(dviInspections),
    laborLogs: many(laborLogs),
    lineItems: many(roLineItems),
    statusHistory: many(roStatusHistory),
    invoice: one(invoices, {
      fields: [repairOrders.id],
      references: [invoices.repairOrderId],
    }),
  })
);

export const mileageLogsRelations = relations(mileageLogs, ({ one }) => ({
  vehicle: one(vehicles, {
    fields: [mileageLogs.vehicleId],
    references: [vehicles.id],
  }),
  repairOrder: one(repairOrders, {
    fields: [mileageLogs.repairOrderId],
    references: [repairOrders.id],
  }),
}));

export const dviInspectionsRelations = relations(dviInspections, ({ one }) => ({
  repairOrder: one(repairOrders, {
    fields: [dviInspections.repairOrderId],
    references: [repairOrders.id],
  }),
  mechanic: one(users, {
    fields: [dviInspections.mechanicId],
    references: [users.id],
  }),
}));

export const laborLogsRelations = relations(laborLogs, ({ one }) => ({
  repairOrder: one(repairOrders, {
    fields: [laborLogs.repairOrderId],
    references: [repairOrders.id],
  }),
  mechanic: one(users, {
    fields: [laborLogs.mechanicId],
    references: [users.id],
  }),
}));

export const roStatusHistoryRelations = relations(
  roStatusHistory,
  ({ one }) => ({
    repairOrder: one(repairOrders, {
      fields: [roStatusHistory.repairOrderId],
      references: [repairOrders.id],
    }),
    changedBy: one(users, {
      fields: [roStatusHistory.changedById],
      references: [users.id],
    }),
  })
);

export const suppliersRelations = relations(suppliers, ({ one, many }) => ({
  shop: one(shops, { fields: [suppliers.shopId], references: [shops.id] }),
  parts: many(parts),
}));

export const partsRelations = relations(parts, ({ one, many }) => ({
  shop: one(shops, { fields: [parts.shopId], references: [shops.id] }),
  supplier: one(suppliers, {
    fields: [parts.supplierId],
    references: [suppliers.id],
  }),
  stockTransactions: many(stockTransactions),
  lineItems: many(roLineItems),
}));

export const stockTransactionsRelations = relations(
  stockTransactions,
  ({ one }) => ({
    part: one(parts, {
      fields: [stockTransactions.partId],
      references: [parts.id],
    }),
    repairOrder: one(repairOrders, {
      fields: [stockTransactions.repairOrderId],
      references: [repairOrders.id],
    }),
    performedBy: one(users, {
      fields: [stockTransactions.performedById],
      references: [users.id],
    }),
  })
);

export const roLineItemsRelations = relations(roLineItems, ({ one }) => ({
  repairOrder: one(repairOrders, {
    fields: [roLineItems.repairOrderId],
    references: [repairOrders.id],
  }),
  part: one(parts, { fields: [roLineItems.partId], references: [parts.id] }),
  mechanic: one(users, {
    fields: [roLineItems.mechanicId],
    references: [users.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  shop: one(shops, { fields: [invoices.shopId], references: [shops.id] }),
  repairOrder: one(repairOrders, {
    fields: [invoices.repairOrderId],
    references: [repairOrders.id],
  }),
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [payments.invoiceId],
    references: [invoices.id],
  }),
  receivedBy: one(users, {
    fields: [payments.receivedById],
    references: [users.id],
  }),
}));
