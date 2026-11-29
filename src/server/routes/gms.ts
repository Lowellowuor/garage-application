import crypto from 'node:crypto';
import { Router, Response, NextFunction } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bays,
  customers,
  dviInspections,
  invoices,
  laborLogs,
  mileageLogs,
  notificationLogs,
  parts,
  payments,
  repairOrders,
  roLineItems,
  roStatusHistory,
  shops,
  stockTransactions,
  suppliers,
  users,
  vehicles,
} from '../../db/schema.ts';
import { ensureDatabaseSeeded, getDefaultShop, getOrCreateUser } from '../../db/users.ts';
import { AuthRequest, requireAuth } from '../../middleware/auth.ts';
import { COPILOT_ROLES, CopilotRoleId, runCopilotChat } from '../gemini.ts';

export const gmsRouter = Router();

type UserRole = 'ADMIN' | 'SERVICE_ADVISOR' | 'MECHANIC' | 'CUSTOMER';

interface AuthedDbRequest extends AuthRequest {
  dbUser?: typeof users.$inferSelect;
}

const attachDbUser = async (
  req: AuthedDbRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user?.uid || !req.user.email) {
      return res.status(401).json({ error: 'Authenticated user email required.' });
    }
    const dbUser = await getOrCreateUser(
      req.user.uid,
      req.user.email,
      req.user.name
    );
    if (!dbUser.isActive) {
      return res.status(403).json({ error: 'Account is deactivated. Contact shop admin.' });
    }
    req.dbUser = dbUser;
    next();
  } catch (error: any) {
    console.error('Failed to attach DB user:', error);
    res.status(500).json({ error: error.message || 'Authentication context failed.' });
  }
};

const requireRole =
  (allowed: UserRole[]) =>
  (req: AuthedDbRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser || !allowed.includes(req.dbUser.role)) {
      return res.status(403).json({
        error: `Forbidden: requires role ${allowed.join(' or ')}.`,
      });
    }
    next();
  };

function parsePositiveInt(val: string): number | null {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isSafeHttpUrl(val: string): boolean {
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function getCustomerIdsForUser(
  shopId: number,
  dbUser: typeof users.$inferSelect
): Promise<number[]> {
  const normalizedEmail = dbUser.email.trim().toLowerCase();
  const rows = await db
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.shopId, shopId),
        or(
          eq(customers.userId, dbUser.id),
          sql`lower(${customers.email}) = ${normalizedEmail}`
        )
      )
    );
  return rows.map((r) => r.id);
}

// ============================================================================
// PUBLIC TOKENIZED CUSTOMER PORTAL ROUTES (No Staff Login Required)
// ============================================================================

gmsRouter.get('/portal/:token', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const token = req.params.token;
    const [ro] = await db
      .select()
      .from(repairOrders)
      .where(eq(repairOrders.portalToken, token))
      .limit(1);

    if (!ro) {
      return res.status(404).json({ error: 'Customer portal link not found or expired.' });
    }

    const [[shop], [customer], [vehicle], dvi, items, [invoice]] = await Promise.all([
      db.select().from(shops).where(eq(shops.id, ro.shopId)).limit(1),
      db.select().from(customers).where(eq(customers.id, ro.customerId)).limit(1),
      db.select().from(vehicles).where(eq(vehicles.id, ro.vehicleId)).limit(1),
      db.select().from(dviInspections).where(eq(dviInspections.repairOrderId, ro.id)),
      db
        .select()
        .from(roLineItems)
        .where(eq(roLineItems.repairOrderId, ro.id))
        .orderBy(roLineItems.sortOrder),
      db.select().from(invoices).where(eq(invoices.repairOrderId, ro.id)).limit(1),
    ]);

    const invoicePayments = invoice
      ? await db
          .select()
          .from(payments)
          .where(eq(payments.invoiceId, invoice.id))
          .orderBy(desc(payments.paidAt))
      : [];

    res.json({
      shop,
      repairOrder: ro,
      customer,
      vehicle,
      dviInspections: dvi,
      lineItems: items,
      invoice: invoice ?? null,
      payments: invoicePayments,
    });
  } catch (error) {
    console.error('Portal fetch error:', error);
    res.status(500).json({ error: 'Failed to load customer portal.' });
  }
});

const portalApproveSchema = z.object({
  decisions: z
    .array(
      z.object({
        lineItemId: z.number().int().positive(),
        approvalStatus: z.enum(['APPROVED', 'DECLINED']),
      })
    )
    .min(1),
});

gmsRouter.post('/portal/:token/approve', async (req, res) => {
  const parsed = portalApproveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid approval payload.' });
  }

  try {
    const [ro] = await db
      .select()
      .from(repairOrders)
      .where(eq(repairOrders.portalToken, req.params.token))
      .limit(1);

    if (!ro) {
      return res.status(404).json({ error: 'Repair order not found.' });
    }

    await db.transaction(async (tx) => {
      for (const decision of parsed.data.decisions) {
        await tx
          .update(roLineItems)
          .set({
            approvalStatus: decision.approvalStatus,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(roLineItems.id, decision.lineItemId),
              eq(roLineItems.repairOrderId, ro.id)
            )
          );
      }

      const anyApproved = parsed.data.decisions.some(
        (d) => d.approvalStatus === 'APPROVED'
      );

      if (anyApproved && (ro.status === 'PENDING_APPROVAL' || ro.status === 'DRAFT_ESTIMATE')) {
        await tx
          .update(repairOrders)
          .set({
            status: 'APPROVED',
            approvedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(repairOrders.id, ro.id));

        await tx.insert(roStatusHistory).values({
          shopId: ro.shopId,
          repairOrderId: ro.id,
          fromStatus: ro.status,
          toStatus: 'APPROVED',
          notes: 'Customer approved estimate items via Customer Portal',
        });
      }
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Portal approve error:', error);
    res.status(500).json({ error: 'Failed to submit customer approval.' });
  }
});

const portalPaySchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['CARD', 'MOBILE_MONEY']),
  externalReference: z.string().trim().min(2).max(120).optional(),
});

gmsRouter.post('/portal/:token/pay', async (req, res) => {
  const parsed = portalPaySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment payload.' });
  }

  try {
    const [ro] = await db
      .select()
      .from(repairOrders)
      .where(eq(repairOrders.portalToken, req.params.token))
      .limit(1);

    if (!ro) {
      return res.status(404).json({ error: 'Repair order not found.' });
    }

    const [invoice] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.repairOrderId, ro.id))
      .limit(1);

    if (!invoice) {
      return res.status(400).json({ error: 'No invoice has been generated for this repair order yet.' });
    }

    const result = await recordPaymentTransaction({
      shopId: ro.shopId,
      invoiceId: invoice.id,
      amount: parsed.data.amount,
      method: parsed.data.method,
      externalReference:
        parsed.data.externalReference ||
        `PORTAL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      notes: 'Online customer portal payment',
    });

    res.json(result);
  } catch (error: any) {
    console.error('Portal payment error:', error);
    res.status(400).json({ error: error.message || 'Payment failed.' });
  }
});

const publicInquirySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  contact: z.string().trim().min(5).max(120),
  vehicleInfo: z.string().trim().min(2).max(160),
  concern: z.string().trim().min(3).max(800),
});

gmsRouter.post('/public/service-inquiries', async (req, res) => {
  const parsed = publicInquirySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please complete all appointment fields.',
    });
  }

  try {
    const shop = await getDefaultShop();
    const channel = parsed.data.contact.includes('@') ? 'EMAIL' : 'SMS';
    const [logged] = await db
      .insert(notificationLogs)
      .values({
        shopId: shop.id,
        channel,
        recipient: parsed.data.contact,
        subject: `Service Booking Request · ${parsed.data.vehicleInfo}`,
        message: `${parsed.data.fullName} requested an appointment for ${parsed.data.vehicleInfo}: ${parsed.data.concern}`,
        status: 'NEW_INQUIRY',
      })
      .returning();

    res.status(201).json({ ok: true, id: logged.id });
  } catch (error) {
    console.error('Service inquiry error:', error);
    res.status(500).json({ error: 'Failed to submit service request.' });
  }
});

// ============================================================================
// AUTHENTICATED ROUTES
// ============================================================================

gmsRouter.use(requireAuth, attachDbUser);

gmsRouter.get('/bootstrap', async (req: AuthedDbRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const [shop] = await db
      .select()
      .from(shops)
      .where(eq(shops.id, dbUser.shopId))
      .limit(1);

    const isCustomer = dbUser.role === 'CUSTOMER';

    const [shopBays, shopStaff, shopSuppliers] = isCustomer
      ? [[], [], []]
      : await Promise.all([
          db.select().from(bays).where(eq(bays.shopId, dbUser.shopId)).orderBy(bays.id),
          db
            .select()
            .from(users)
            .where(eq(users.shopId, dbUser.shopId))
            .orderBy(users.id),
          db
            .select()
            .from(suppliers)
            .where(eq(suppliers.shopId, dbUser.shopId))
            .orderBy(suppliers.name),
        ]);

    res.json({
      user: dbUser,
      shop,
      bays: shopBays,
      staff: shopStaff,
      suppliers: shopSuppliers,
      copilotRoles: Object.values(COPILOT_ROLES).map((r) => ({
        id: r.id,
        label: r.label,
        description: r.description,
        model: r.model,
      })),
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to load workspace.' });
  }
});

// ----------------------------------------------------------------------------
// SHOP SETTINGS, TEAM RBAC, BAYS, SUPPLIERS & NOTIFICATIONS (ADMIN)
// ----------------------------------------------------------------------------

const updateShopSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(40),
  email: z.string().email(),
  address: z.string().trim().min(4).max(240),
  taxId: z.string().trim().max(60).optional().nullable(),
  defaultTaxRate: z.number().min(0).max(50),
  defaultLaborRate: z.number().min(0).max(1000),
  currency: z.string().trim().min(3).max(6),
});

gmsRouter.patch('/shop', requireRole(['ADMIN']), async (req: AuthedDbRequest, res) => {
  const parsed = updateShopSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid shop settings.' });
  }

  try {
    const [updated] = await db
      .update(shops)
      .set({
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email,
        address: parsed.data.address,
        taxId: parsed.data.taxId ?? null,
        defaultTaxRate: parsed.data.defaultTaxRate.toFixed(2),
        defaultLaborRate: parsed.data.defaultLaborRate.toFixed(2),
        currency: parsed.data.currency.toUpperCase(),
        updatedAt: new Date(),
      })
      .where(eq(shops.id, req.dbUser!.shopId))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Update shop error:', error);
    res.status(500).json({ error: 'Failed to update shop settings.' });
  }
});

const createUserInviteSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  phone: z.string().trim().max(40).optional().nullable(),
  role: z.enum(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC', 'CUSTOMER']),
  specialty: z.string().trim().max(120).optional().nullable(),
  hourlyCostRate: z.number().min(0).max(500).optional().nullable(),
});

gmsRouter.post(
  '/users',
  requireRole(['ADMIN']),
  async (req: AuthedDbRequest, res) => {
    const parsed = createUserInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team member payload.' });
    }

    try {
      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      const [created] = await db
        .insert(users)
        .values({
          uid: `invite-${crypto.randomBytes(8).toString('hex')}`,
          shopId: req.dbUser!.shopId,
          email: normalizedEmail,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone || null,
          role: parsed.data.role,
          specialty: parsed.data.specialty || null,
          hourlyCostRate:
            parsed.data.hourlyCostRate !== undefined && parsed.data.hourlyCostRate !== null
              ? parsed.data.hourlyCostRate.toFixed(2)
              : null,
          isActive: true,
        })
        .returning();

      res.status(201).json(created);
    } catch (error: any) {
      console.error('Invite user error:', error);
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'A user with that email already exists.' });
      }
      res.status(500).json({ error: 'Failed to add team member.' });
    }
  }
);

const updateUserRoleSchema = z.object({
  role: z.enum(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC', 'CUSTOMER']),
  specialty: z.string().trim().max(120).optional().nullable(),
  hourlyCostRate: z.number().min(0).max(500).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  isActive: z.boolean().optional(),
});

gmsRouter.patch(
  '/users/:id',
  requireRole(['ADMIN']),
  async (req: AuthedDbRequest, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });

    const parsed = updateUserRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload.' });
    }

    if (id === req.dbUser!.id && parsed.data.isActive === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own active admin session.' });
    }

    try {
      const [updated] = await db
        .update(users)
        .set({
          role: parsed.data.role,
          ...(parsed.data.specialty !== undefined ? { specialty: parsed.data.specialty || null } : {}),
          ...(parsed.data.hourlyCostRate !== undefined
            ? {
                hourlyCostRate:
                  parsed.data.hourlyCostRate !== null
                    ? parsed.data.hourlyCostRate.toFixed(2)
                    : null,
              }
            : {}),
          ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone || null } : {}),
          ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, id), eq(users.shopId, req.dbUser!.shopId)))
        .returning();

      if (!updated) return res.status(404).json({ error: 'User not found.' });
      res.json(updated);
    } catch (error) {
      console.error('Update user error:', error);
      res.status(500).json({ error: 'Failed to update team member.' });
    }
  }
);

const baySchema = z.object({
  name: z.string().trim().min(2).max(80),
  bayType: z.string().trim().min(2).max(80).default('General Service'),
  isActive: z.boolean().default(true),
});

gmsRouter.post('/bays', requireRole(['ADMIN']), async (req: AuthedDbRequest, res) => {
  const parsed = baySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bay details.' });
  }

  try {
    const [created] = await db
      .insert(bays)
      .values({
        shopId: req.dbUser!.shopId,
        name: parsed.data.name,
        bayType: parsed.data.bayType,
        isActive: parsed.data.isActive,
      })
      .returning();

    res.status(201).json(created);
  } catch (error: any) {
    console.error('Create bay error:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'A bay with that name already exists.' });
    }
    res.status(500).json({ error: 'Failed to create service bay.' });
  }
});

const patchBaySchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  bayType: z.string().trim().min(2).max(80).optional(),
  isActive: z.boolean().optional(),
});

gmsRouter.patch('/bays/:id', requireRole(['ADMIN']), async (req: AuthedDbRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid bay ID.' });

  const parsed = patchBaySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bay update.' });
  }

  try {
    const [updated] = await db
      .update(bays)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.bayType !== undefined ? { bayType: parsed.data.bayType } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
      })
      .where(and(eq(bays.id, id), eq(bays.shopId, req.dbUser!.shopId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Service bay not found.' });
    res.json(updated);
  } catch (error: any) {
    console.error('Update bay error:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'A bay with that name already exists.' });
    }
    res.status(500).json({ error: 'Failed to update service bay.' });
  }
});

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactName: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  address: z.string().trim().max(240).optional().nullable(),
});

gmsRouter.post('/suppliers', requireRole(['ADMIN']), async (req: AuthedDbRequest, res) => {
  const parsed = supplierSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid supplier payload.' });
  }

  try {
    const [created] = await db
      .insert(suppliers)
      .values({
        shopId: req.dbUser!.shopId,
        name: parsed.data.name,
        contactName: parsed.data.contactName || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        address: parsed.data.address || null,
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create supplier error:', error);
    res.status(500).json({ error: 'Failed to create supplier.' });
  }
});

gmsRouter.patch('/suppliers/:id', requireRole(['ADMIN']), async (req: AuthedDbRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid supplier ID.' });

  const parsed = supplierSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid supplier update.' });
  }

  try {
    const [updated] = await db
      .update(suppliers)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.contactName !== undefined ? { contactName: parsed.data.contactName || null } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone || null } : {}),
        ...(parsed.data.email !== undefined ? { email: parsed.data.email || null } : {}),
        ...(parsed.data.address !== undefined ? { address: parsed.data.address || null } : {}),
      })
      .where(and(eq(suppliers.id, id), eq(suppliers.shopId, req.dbUser!.shopId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Supplier not found.' });
    res.json(updated);
  } catch (error) {
    console.error('Update supplier error:', error);
    res.status(500).json({ error: 'Failed to update supplier.' });
  }
});

gmsRouter.delete('/suppliers/:id', requireRole(['ADMIN']), async (req: AuthedDbRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid supplier ID.' });

  try {
    const deleted = await db
      .delete(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.shopId, req.dbUser!.shopId)))
      .returning({ id: suppliers.id });

    if (deleted.length === 0) return res.status(404).json({ error: 'Supplier not found.' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete supplier error:', error);
    res.status(500).json({ error: 'Failed to delete supplier.' });
  }
});

gmsRouter.get(
  '/notifications',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notificationLogs)
        .where(eq(notificationLogs.shopId, req.dbUser!.shopId))
        .orderBy(desc(notificationLogs.sentAt))
        .limit(60);

      res.json(rows);
    } catch (error) {
      console.error('List notifications error:', error);
      res.status(500).json({ error: 'Failed to load notification logs.' });
    }
  }
);

// ----------------------------------------------------------------------------
// CUSTOMERS & VEHICLES CRM
// ----------------------------------------------------------------------------

gmsRouter.get('/customers', async (req: AuthedDbRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const shopId = dbUser.shopId;

    if (dbUser.role === 'CUSTOMER') {
      const custIds = await getCustomerIdsForUser(shopId, dbUser);
      if (custIds.length === 0) return res.json([]);

      const [custRows, vehRows] = await Promise.all([
        db
          .select()
          .from(customers)
          .where(and(eq(customers.shopId, shopId), inArray(customers.id, custIds)))
          .orderBy(desc(customers.createdAt)),
        db
          .select()
          .from(vehicles)
          .where(and(eq(vehicles.shopId, shopId), inArray(vehicles.customerId, custIds))),
      ]);

      const vehiclesByCustomer = new Map<number, (typeof vehRows)[number][]>();
      for (const v of vehRows) {
        const list = vehiclesByCustomer.get(v.customerId) ?? [];
        list.push(v);
        vehiclesByCustomer.set(v.customerId, list);
      }

      return res.json(
        custRows.map((c) => ({
          ...c,
          vehicles: vehiclesByCustomer.get(c.id) ?? [],
        }))
      );
    }

    const [custRows, vehRows] = await Promise.all([
      db
        .select()
        .from(customers)
        .where(eq(customers.shopId, shopId))
        .orderBy(desc(customers.createdAt)),
      db.select().from(vehicles).where(eq(vehicles.shopId, shopId)),
    ]);

    const vehiclesByCustomer = new Map<number, (typeof vehRows)[number][]>();
    for (const v of vehRows) {
      const list = vehiclesByCustomer.get(v.customerId) ?? [];
      list.push(v);
      vehiclesByCustomer.set(v.customerId, list);
    }

    res.json(
      custRows.map((c) => ({
        ...c,
        vehicles: vehiclesByCustomer.get(c.id) ?? [],
      }))
    );
  } catch (error) {
    console.error('List customers error:', error);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(40),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().trim().max(240).optional(),
  taxId: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(500).optional(),
});

gmsRouter.post(
  '/customers',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const parsed = createCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data.' });
    }

    try {
      const [created] = await db
        .insert(customers)
        .values({
          shopId: req.dbUser!.shopId,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email || null,
          address: parsed.data.address || null,
          taxId: parsed.data.taxId || null,
          notes: parsed.data.notes || null,
        })
        .returning();

      res.status(201).json({ ...created, vehicles: [] });
    } catch (error) {
      console.error('Create customer error:', error);
      res.status(500).json({ error: 'Failed to create customer.' });
    }
  }
);

const createVehicleSchema = z.object({
  customerId: z.number().int().positive(),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(80),
  year: z.number().int().min(1950).max(2030),
  licensePlate: z.string().trim().min(2).max(24),
  vin: z.string().trim().min(5).max(32),
  engineType: z.string().trim().max(80).optional(),
  color: z.string().trim().max(40).optional(),
  currentMileage: z.number().int().min(0),
});

gmsRouter.post(
  '/vehicles',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const parsed = createVehicleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid vehicle data.' });
    }

    try {
      const shopId = req.dbUser!.shopId;
      const [vehicle] = await db.transaction(async (tx) => {
        const [v] = await tx
          .insert(vehicles)
          .values({
            shopId,
            customerId: parsed.data.customerId,
            make: parsed.data.make,
            model: parsed.data.model,
            year: parsed.data.year,
            licensePlate: parsed.data.licensePlate.toUpperCase(),
            vin: parsed.data.vin.toUpperCase(),
            engineType: parsed.data.engineType || null,
            color: parsed.data.color || null,
            currentMileage: parsed.data.currentMileage,
          })
          .returning();

        await tx.insert(mileageLogs).values({
          shopId,
          vehicleId: v.id,
          mileage: v.currentMileage,
          notes: 'Initial vehicle intake registration',
        });

        return [v];
      });

      res.status(201).json(vehicle);
    } catch (error: any) {
      console.error('Create vehicle error:', error);
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'A vehicle with that VIN already exists in this shop.' });
      }
      res.status(500).json({ error: 'Failed to create vehicle.' });
    }
  }
);

gmsRouter.get('/vehicles/:id/history', async (req: AuthedDbRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid vehicle ID.' });

  try {
    const dbUser = req.dbUser!;
    const shopId = dbUser.shopId;

    const [veh] = await db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.id, id), eq(vehicles.shopId, shopId)))
      .limit(1);

    if (!veh) return res.status(404).json({ error: 'Vehicle not found.' });

    if (dbUser.role === 'CUSTOMER') {
      const custIds = await getCustomerIdsForUser(shopId, dbUser);
      if (!custIds.includes(veh.customerId)) {
        return res.status(403).json({ error: 'Forbidden: vehicle belongs to another customer.' });
      }
    }

    const [orders, mileages] = await Promise.all([
      db
        .select()
        .from(repairOrders)
        .where(and(eq(repairOrders.vehicleId, id), eq(repairOrders.shopId, shopId)))
        .orderBy(desc(repairOrders.createdAt)),
      db
        .select()
        .from(mileageLogs)
        .where(and(eq(mileageLogs.vehicleId, id), eq(mileageLogs.shopId, shopId)))
        .orderBy(desc(mileageLogs.recordedAt)),
    ]);

    res.json({ repairOrders: orders, mileageLogs: mileages });
  } catch (error) {
    console.error('Vehicle history error:', error);
    res.status(500).json({ error: 'Failed to load vehicle service history.' });
  }
});

// ----------------------------------------------------------------------------
// INVENTORY & PARTS MANAGEMENT
// ----------------------------------------------------------------------------

gmsRouter.get(
  '/parts',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(parts)
        .where(eq(parts.shopId, req.dbUser!.shopId))
        .orderBy(parts.name);
      res.json(rows);
    } catch (error) {
      console.error('List parts error:', error);
      res.status(500).json({ error: 'Failed to load inventory parts.' });
    }
  }
);

const createPartSchema = z.object({
  supplierId: z.number().int().positive().optional().nullable(),
  sku: z.string().trim().min(2).max(60),
  oemPartNumber: z.string().trim().max(60).optional(),
  name: z.string().trim().min(2).max(160),
  brand: z.string().trim().max(80).optional(),
  category: z.string().trim().min(2).max(80),
  costPrice: z.number().min(0),
  retailPrice: z.number().min(0),
  stockQuantity: z.number().int().min(0),
  lowStockThreshold: z.number().int().min(0),
  binLocation: z.string().trim().max(40).optional(),
});

gmsRouter.post(
  '/parts',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const parsed = createPartSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid part payload.' });
    }

    try {
      const shopId = req.dbUser!.shopId;
      const [created] = await db.transaction(async (tx) => {
        const [p] = await tx
          .insert(parts)
          .values({
            shopId,
            supplierId: parsed.data.supplierId ?? null,
            sku: parsed.data.sku.toUpperCase(),
            oemPartNumber: parsed.data.oemPartNumber || null,
            name: parsed.data.name,
            brand: parsed.data.brand || null,
            category: parsed.data.category,
            costPrice: parsed.data.costPrice.toFixed(2),
            retailPrice: parsed.data.retailPrice.toFixed(2),
            stockQuantity: parsed.data.stockQuantity,
            lowStockThreshold: parsed.data.lowStockThreshold,
            binLocation: parsed.data.binLocation || null,
          })
          .returning();

        if (p.stockQuantity > 0) {
          await tx.insert(stockTransactions).values({
            shopId,
            partId: p.id,
            performedById: req.dbUser!.id,
            type: 'PURCHASE_RESTOCK',
            quantityDelta: p.stockQuantity,
            balanceAfter: p.stockQuantity,
            notes: 'Initial catalog stock',
          });
        }
        return [p];
      });

      res.status(201).json(created);
    } catch (error: any) {
      console.error('Create part error:', error);
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'A part with that SKU already exists.' });
      }
      res.status(500).json({ error: 'Failed to create part.' });
    }
  }
);

const adjustStockSchema = z.object({
  quantityDelta: z.number().int().refine((n) => n !== 0, 'Delta cannot be zero'),
  type: z.enum(['PURCHASE_RESTOCK', 'ADJUSTMENT']),
  notes: z.string().trim().max(240).optional(),
});

gmsRouter.post(
  '/parts/:id/adjust',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const partId = parsePositiveInt(req.params.id);
    if (!partId) return res.status(400).json({ error: 'Invalid part ID.' });

    const parsed = adjustStockSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid stock adjustment.' });
    }

    try {
      const shopId = req.dbUser!.shopId;
      const updated = await db.transaction(async (tx) => {
        const [part] = await tx
          .select()
          .from(parts)
          .where(and(eq(parts.id, partId), eq(parts.shopId, shopId)))
          .limit(1);

        if (!part) throw new Error('Part not found.');
        const nextQty = part.stockQuantity + parsed.data.quantityDelta;
        if (nextQty < 0) throw new Error('Insufficient stock for negative adjustment.');

        const [saved] = await tx
          .update(parts)
          .set({ stockQuantity: nextQty, updatedAt: new Date() })
          .where(eq(parts.id, partId))
          .returning();

        await tx.insert(stockTransactions).values({
          shopId,
          partId,
          performedById: req.dbUser!.id,
          type: parsed.data.type,
          quantityDelta: parsed.data.quantityDelta,
          balanceAfter: nextQty,
          notes: parsed.data.notes || 'Manual stock adjustment',
        });

        return saved;
      });

      res.json(updated);
    } catch (error: any) {
      console.error('Adjust stock error:', error);
      res.status(400).json({ error: error.message || 'Failed to adjust stock.' });
    }
  }
);

// ----------------------------------------------------------------------------
// REPAIR ORDERS (JOB CARDS), DVI, LINE ITEMS & LABOR LOGS
// ----------------------------------------------------------------------------

gmsRouter.get('/repair-orders', async (req: AuthedDbRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const shopId = dbUser.shopId;

    let roRows: (typeof repairOrders.$inferSelect)[] = [];
    if (dbUser.role === 'CUSTOMER') {
      const custIds = await getCustomerIdsForUser(shopId, dbUser);
      if (custIds.length === 0) return res.json([]);
      roRows = await db
        .select()
        .from(repairOrders)
        .where(
          and(
            eq(repairOrders.shopId, shopId),
            inArray(repairOrders.customerId, custIds)
          )
        )
        .orderBy(desc(repairOrders.createdAt));
    } else if (dbUser.role === 'MECHANIC') {
      roRows = await db
        .select()
        .from(repairOrders)
        .where(
          and(
            eq(repairOrders.shopId, shopId),
            eq(repairOrders.mechanicId, dbUser.id)
          )
        )
        .orderBy(desc(repairOrders.createdAt));
    } else {
      roRows = await db
        .select()
        .from(repairOrders)
        .where(eq(repairOrders.shopId, shopId))
        .orderBy(desc(repairOrders.createdAt));
    }

    if (roRows.length === 0) return res.json([]);

    const roIds = roRows.map((r) => r.id);
    const [custRows, vehRows, itemRows, dviRows, invRows] = await Promise.all([
      db.select().from(customers).where(eq(customers.shopId, shopId)),
      db.select().from(vehicles).where(eq(vehicles.shopId, shopId)),
      db
        .select()
        .from(roLineItems)
        .where(inArray(roLineItems.repairOrderId, roIds))
        .orderBy(roLineItems.sortOrder),
      db
        .select()
        .from(dviInspections)
        .where(inArray(dviInspections.repairOrderId, roIds)),
      db.select().from(invoices).where(inArray(invoices.repairOrderId, roIds)),
    ]);

    const custMap = new Map(custRows.map((c) => [c.id, c]));
    const vehMap = new Map(vehRows.map((v) => [v.id, v]));
    const invMap = new Map(invRows.map((inv) => [inv.repairOrderId, inv]));

    const isCustomer = dbUser.role === 'CUSTOMER';
    const itemsByRo = new Map<number, (typeof itemRows)[number][]>();
    for (const item of itemRows) {
      const sanitized = isCustomer ? { ...item, unitCost: '0.00' } : item;
      const list = itemsByRo.get(item.repairOrderId) ?? [];
      list.push(sanitized);
      itemsByRo.set(item.repairOrderId, list);
    }

    const dviByRo = new Map<number, (typeof dviRows)[number][]>();
    for (const d of dviRows) {
      const list = dviByRo.get(d.repairOrderId) ?? [];
      list.push(d);
      dviByRo.set(d.repairOrderId, list);
    }

    res.json(
      roRows.map((ro) => ({
        ...ro,
        ...(isCustomer ? { internalNotes: null } : {}),
        customer: custMap.get(ro.customerId) ?? null,
        vehicle: vehMap.get(ro.vehicleId) ?? null,
        lineItems: itemsByRo.get(ro.id) ?? [],
        dviInspections: dviByRo.get(ro.id) ?? [],
        invoice: invMap.get(ro.id) ?? null,
      }))
    );
  } catch (error) {
    console.error('List ROs error:', error);
    res.status(500).json({ error: 'Failed to load repair orders.' });
  }
});

gmsRouter.get('/repair-orders/:id', async (req: AuthedDbRequest, res) => {
  const roId = parsePositiveInt(req.params.id);
  if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

  try {
    const dbUser = req.dbUser!;
    const shopId = dbUser.shopId;
    const [ro] = await db
      .select()
      .from(repairOrders)
      .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, shopId)))
      .limit(1);

    if (!ro) return res.status(404).json({ error: 'Repair order not found.' });

    if (dbUser.role === 'CUSTOMER') {
      const custIds = await getCustomerIdsForUser(shopId, dbUser);
      if (!custIds.includes(ro.customerId)) {
        return res.status(403).json({ error: 'Forbidden: repair order belongs to another customer.' });
      }
    } else if (dbUser.role === 'MECHANIC' && ro.mechanicId !== dbUser.id) {
      return res.status(403).json({ error: 'Forbidden: repair order is assigned to another technician.' });
    }

    const [[customer], [vehicle], items, dvi, logs, history, [invoice]] =
      await Promise.all([
        db.select().from(customers).where(eq(customers.id, ro.customerId)).limit(1),
        db.select().from(vehicles).where(eq(vehicles.id, ro.vehicleId)).limit(1),
        db
          .select()
          .from(roLineItems)
          .where(eq(roLineItems.repairOrderId, ro.id))
          .orderBy(roLineItems.sortOrder, roLineItems.id),
        db
          .select()
          .from(dviInspections)
          .where(eq(dviInspections.repairOrderId, ro.id))
          .orderBy(dviInspections.id),
        db
          .select()
          .from(laborLogs)
          .where(eq(laborLogs.repairOrderId, ro.id))
          .orderBy(desc(laborLogs.createdAt)),
        db
          .select()
          .from(roStatusHistory)
          .where(eq(roStatusHistory.repairOrderId, ro.id))
          .orderBy(desc(roStatusHistory.createdAt)),
        db
          .select()
          .from(invoices)
          .where(eq(invoices.repairOrderId, ro.id))
          .limit(1),
      ]);

    const invoicePayments = invoice
      ? await db
          .select()
          .from(payments)
          .where(eq(payments.invoiceId, invoice.id))
          .orderBy(desc(payments.paidAt))
      : [];

    const isCustomer = dbUser.role === 'CUSTOMER';

    res.json({
      ...ro,
      ...(isCustomer ? { internalNotes: null } : {}),
      customer: customer ?? null,
      vehicle: vehicle ?? null,
      lineItems: isCustomer ? items.map((i) => ({ ...i, unitCost: '0.00' })) : items,
      dviInspections: dvi,
      laborLogs: logs,
      statusHistory: history,
      invoice: invoice ?? null,
      payments: invoicePayments,
    });
  } catch (error) {
    console.error('Get RO detail error:', error);
    res.status(500).json({ error: 'Failed to load repair order details.' });
  }
});

const createRoSchema = z.object({
  customerId: z.number().int().positive(),
  vehicleId: z.number().int().positive(),
  mechanicId: z.number().int().positive().optional().nullable(),
  bayId: z.number().int().positive().optional().nullable(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  intakeMileage: z.number().int().min(0),
  customerConcern: z.string().trim().min(3).max(1000),
  diagnosticNotes: z.string().trim().max(1000).optional(),
});

gmsRouter.post(
  '/repair-orders',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const parsed = createRoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid repair order data.' });
    }

    try {
      const shopId = req.dbUser!.shopId;
      const created = await db.transaction(async (tx) => {
        const shop = await getDefaultShop();
        const existingCount = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(repairOrders)
          .where(eq(repairOrders.shopId, shopId));
        const nextNum = (existingCount[0]?.count ?? 0) + 1;
        const roNumber = `${shop.roPrefix}-${new Date().getFullYear()}-${String(nextNum).padStart(4, '0')}`;

        const [ro] = await tx
          .insert(repairOrders)
          .values({
            shopId,
            roNumber,
            customerId: parsed.data.customerId,
            vehicleId: parsed.data.vehicleId,
            serviceAdvisorId: req.dbUser!.id,
            mechanicId: parsed.data.mechanicId ?? null,
            bayId: parsed.data.bayId ?? null,
            status: 'DRAFT_ESTIMATE',
            priority: parsed.data.priority,
            intakeMileage: parsed.data.intakeMileage,
            customerConcern: parsed.data.customerConcern,
            diagnosticNotes: parsed.data.diagnosticNotes || null,
            portalToken: crypto.randomBytes(16).toString('hex'),
          })
          .returning();

        await tx
          .update(vehicles)
          .set({
            currentMileage: parsed.data.intakeMileage,
            updatedAt: new Date(),
          })
          .where(eq(vehicles.id, parsed.data.vehicleId));

        await tx.insert(mileageLogs).values({
          shopId,
          vehicleId: parsed.data.vehicleId,
          repairOrderId: ro.id,
          mileage: parsed.data.intakeMileage,
          notes: `Intake mileage for ${roNumber}`,
        });

        await tx.insert(roStatusHistory).values({
          shopId,
          repairOrderId: ro.id,
          fromStatus: null,
          toStatus: 'DRAFT_ESTIMATE',
          changedById: req.dbUser!.id,
          notes: 'Repair order created at intake',
        });

        return ro;
      });

      res.status(201).json(created);
    } catch (error) {
      console.error('Create RO error:', error);
      res.status(500).json({ error: 'Failed to create repair order.' });
    }
  }
);

const updateRoStatusSchema = z.object({
  status: z.enum([
    'DRAFT_ESTIMATE',
    'PENDING_APPROVAL',
    'APPROVED',
    'IN_PROGRESS',
    'WAITING_FOR_PARTS',
    'QUALITY_CHECK',
    'COMPLETED',
    'INVOICED',
  ]),
  notes: z.string().trim().max(400).optional(),
  diagnosticNotes: z.string().trim().max(2000).optional(),
});

gmsRouter.patch(
  '/repair-orders/:id/status',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
    const roId = parsePositiveInt(req.params.id);
    if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

    const parsed = updateRoStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status update.' });
    }

    try {
      const shopId = req.dbUser!.shopId;
      const updated = await db.transaction(async (tx) => {
        const [ro] = await tx
          .select()
          .from(repairOrders)
          .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, shopId)))
          .limit(1);

        if (!ro) throw new Error('Repair order not found.');
        if (req.dbUser!.role === 'MECHANIC' && ro.mechanicId !== req.dbUser!.id) {
          throw new Error('Forbidden: repair order is assigned to another technician.');
        }

        const nextStatus = parsed.data.status;
        const shouldDeduct =
          nextStatus === 'IN_PROGRESS' || nextStatus === 'INVOICED';

        if (shouldDeduct) {
          const partItems = await tx
            .select()
            .from(roLineItems)
            .where(
              and(
                eq(roLineItems.repairOrderId, ro.id),
                eq(roLineItems.itemType, 'PART'),
                eq(roLineItems.deductedFromStock, false)
              )
            );

          for (const item of partItems) {
            if (item.approvalStatus === 'DECLINED' || !item.partId) continue;

            const [part] = await tx
              .select()
              .from(parts)
              .where(eq(parts.id, item.partId))
              .limit(1);
            if (!part) continue;

            const qtyNeeded = Math.ceil(Number(item.quantity));
            if (part.stockQuantity < qtyNeeded) {
              throw new Error(
                `Insufficient stock for ${part.name} (available: ${part.stockQuantity}, needed: ${qtyNeeded}).`
              );
            }

            const newBalance = part.stockQuantity - qtyNeeded;
            await tx
              .update(parts)
              .set({ stockQuantity: newBalance, updatedAt: new Date() })
              .where(eq(parts.id, part.id));

            await tx
              .update(roLineItems)
              .set({ deductedFromStock: true, updatedAt: new Date() })
              .where(eq(roLineItems.id, item.id));

            await tx.insert(stockTransactions).values({
              shopId,
              partId: part.id,
              repairOrderId: ro.id,
              performedById: req.dbUser!.id,
              type: 'RO_DEDUCTION',
              quantityDelta: -qtyNeeded,
              balanceAfter: newBalance,
              notes: `Auto-deducted for ${ro.roNumber} (${nextStatus})`,
            });
          }
        }

        const [saved] = await tx
          .update(repairOrders)
          .set({
            status: nextStatus,
            ...(parsed.data.diagnosticNotes !== undefined
              ? { diagnosticNotes: parsed.data.diagnosticNotes }
              : {}),
            ...(nextStatus === 'APPROVED' && !ro.approvedAt
              ? { approvedAt: new Date() }
              : {}),
            ...(nextStatus === 'IN_PROGRESS' && !ro.startedAt
              ? { startedAt: new Date() }
              : {}),
            ...(nextStatus === 'COMPLETED' && !ro.completedAt
              ? { completedAt: new Date() }
              : {}),
            ...(shouldDeduct ? { inventoryDeducted: true } : {}),
            updatedAt: new Date(),
          })
          .where(eq(repairOrders.id, ro.id))
          .returning();

        await tx.insert(roStatusHistory).values({
          shopId,
          repairOrderId: ro.id,
          fromStatus: ro.status,
          toStatus: nextStatus,
          changedById: req.dbUser!.id,
          notes: parsed.data.notes || `Status moved to ${nextStatus}`,
        });

        return saved;
      });

      res.json(updated);
    } catch (error: any) {
      console.error('Update RO status error:', error);
      res.status(400).json({ error: error.message || 'Failed to update status.' });
    }
  }
);

const assignRoSchema = z.object({
  mechanicId: z.number().int().positive().nullable().optional(),
  bayId: z.number().int().positive().nullable().optional(),
  diagnosticNotes: z.string().trim().max(2000).optional(),
});

gmsRouter.patch(
  '/repair-orders/:id/assign',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
    const roId = parsePositiveInt(req.params.id);
    if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

    const parsed = assignRoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid assignment payload.' });
    }

    try {
      const dbUser = req.dbUser!;
      const [existing] = await db
        .select()
        .from(repairOrders)
        .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, dbUser.shopId)))
        .limit(1);

      if (!existing) return res.status(404).json({ error: 'Repair order not found.' });
      if (dbUser.role === 'MECHANIC') {
        if (existing.mechanicId !== dbUser.id) {
          return res.status(403).json({ error: 'Forbidden: repair order is assigned to another technician.' });
        }
        if (parsed.data.mechanicId !== undefined || parsed.data.bayId !== undefined) {
          return res.status(403).json({ error: 'Only service advisors or admins can reassign bays or mechanics.' });
        }
      }

      const [updated] = await db
        .update(repairOrders)
        .set({
          ...(parsed.data.mechanicId !== undefined
            ? { mechanicId: parsed.data.mechanicId }
            : {}),
          ...(parsed.data.bayId !== undefined ? { bayId: parsed.data.bayId } : {}),
          ...(parsed.data.diagnosticNotes !== undefined
            ? { diagnosticNotes: parsed.data.diagnosticNotes }
            : {}),
          updatedAt: new Date(),
        })
        .where(
          and(eq(repairOrders.id, roId), eq(repairOrders.shopId, dbUser.shopId))
        )
        .returning();

      res.json(updated);
    } catch (error) {
      console.error('Assign RO error:', error);
      res.status(500).json({ error: 'Failed to update assignment.' });
    }
  }
);

// DVI Inspections
const createDviSchema = z.object({
  category: z.string().trim().min(2).max(80),
  itemName: z.string().trim().min(2).max(160),
  condition: z.enum(['GREEN', 'YELLOW', 'RED']),
  technicianNotes: z.string().trim().max(500).optional(),
  photoUrls: z
    .array(
      z
        .string()
        .trim()
        .max(500)
        .refine(isSafeHttpUrl, 'Photo URLs must use http:// or https://')
    )
    .max(4)
    .optional(),
});

gmsRouter.post(
  '/repair-orders/:id/dvi',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
    const roId = parsePositiveInt(req.params.id);
    if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

    const parsed = createDviSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inspection item.' });
    }

    try {
      const dbUser = req.dbUser!;
      const [ro] = await db
        .select()
        .from(repairOrders)
        .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, dbUser.shopId)))
        .limit(1);

      if (!ro) return res.status(404).json({ error: 'Repair order not found.' });
      if (dbUser.role === 'MECHANIC' && ro.mechanicId !== dbUser.id) {
        return res.status(403).json({ error: 'Forbidden: repair order is assigned to another technician.' });
      }

      const [created] = await db
        .insert(dviInspections)
        .values({
          shopId: dbUser.shopId,
          repairOrderId: roId,
          mechanicId: dbUser.id,
          category: parsed.data.category,
          itemName: parsed.data.itemName,
          condition: parsed.data.condition,
          technicianNotes: parsed.data.technicianNotes || null,
          photoUrls: parsed.data.photoUrls ?? [],
        })
        .returning();

      res.status(201).json(created);
    } catch (error) {
      console.error('Add DVI error:', error);
      res.status(500).json({ error: 'Failed to add inspection item.' });
    }
  }
);

// Line Items
const createLineItemSchema = z.object({
  itemType: z.enum(['PART', 'LABOR', 'SUBLET_FEE']),
  partId: z.number().int().positive().optional().nullable(),
  description: z.string().trim().min(2).max(240),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discountAmount: z.number().min(0).default(0),
  taxable: z.boolean().default(true),
  approvalStatus: z.enum(['PENDING', 'APPROVED', 'DECLINED']).default('PENDING'),
});

gmsRouter.post(
  '/repair-orders/:id/line-items',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
    const roId = parsePositiveInt(req.params.id);
    if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

    const parsed = createLineItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid line item.' });
    }

    try {
      const dbUser = req.dbUser!;
      const shopId = dbUser.shopId;
      const [ro] = await db
        .select()
        .from(repairOrders)
        .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, shopId)))
        .limit(1);

      if (!ro) return res.status(404).json({ error: 'Repair order not found.' });
      if (dbUser.role === 'MECHANIC' && ro.mechanicId !== dbUser.id) {
        return res.status(403).json({ error: 'Forbidden: repair order is assigned to another technician.' });
      }

      let unitCost = 0;

      if (parsed.data.itemType === 'PART' && parsed.data.partId) {
        const [part] = await db
          .select()
          .from(parts)
          .where(and(eq(parts.id, parsed.data.partId), eq(parts.shopId, shopId)))
          .limit(1);
        if (part) {
          unitCost = Number(part.costPrice);
        }
      }

      const gross = parsed.data.quantity * parsed.data.unitPrice;
      const net = Math.max(0, gross - parsed.data.discountAmount);

      const [created] = await db
        .insert(roLineItems)
        .values({
          shopId,
          repairOrderId: roId,
          itemType: parsed.data.itemType,
          partId: parsed.data.partId ?? null,
          mechanicId: parsed.data.itemType === 'LABOR' ? req.dbUser!.id : null,
          description: parsed.data.description,
          quantity: parsed.data.quantity.toFixed(2),
          unitPrice: parsed.data.unitPrice.toFixed(2),
          unitCost: unitCost.toFixed(2),
          discountAmount: parsed.data.discountAmount.toFixed(2),
          taxable: parsed.data.taxable,
          lineTotal: net.toFixed(2),
          approvalStatus: parsed.data.approvalStatus,
        })
        .returning();

      res.status(201).json(created);
    } catch (error) {
      console.error('Create line item error:', error);
      res.status(500).json({ error: 'Failed to add line item.' });
    }
  }
);

gmsRouter.delete(
  '/line-items/:id',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid line item ID.' });

    try {
      const [item] = await db
        .select()
        .from(roLineItems)
        .where(and(eq(roLineItems.id, id), eq(roLineItems.shopId, req.dbUser!.shopId)))
        .limit(1);

      if (!item) return res.status(404).json({ error: 'Line item not found.' });
      if (item.deductedFromStock) {
        return res.status(400).json({ error: 'Cannot delete a part line item already deducted from inventory.' });
      }

      await db.delete(roLineItems).where(eq(roLineItems.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete line item error:', error);
      res.status(500).json({ error: 'Failed to remove line item.' });
    }
  }
);

// Labor Logs
const createLaborLogSchema = z.object({
  description: z.string().trim().min(2).max(240),
  hoursWorked: z.number().positive().max(100),
});

gmsRouter.post(
  '/repair-orders/:id/labor-logs',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
    const roId = parsePositiveInt(req.params.id);
    if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

    const parsed = createLaborLogSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid labor log.' });
    }

    try {
      const dbUser = req.dbUser!;
      const [ro] = await db
        .select()
        .from(repairOrders)
        .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, dbUser.shopId)))
        .limit(1);

      if (!ro) return res.status(404).json({ error: 'Repair order not found.' });
      if (dbUser.role === 'MECHANIC' && ro.mechanicId !== dbUser.id) {
        return res.status(403).json({ error: 'Forbidden: repair order is assigned to another technician.' });
      }

      const [created] = await db
        .insert(laborLogs)
        .values({
          shopId: dbUser.shopId,
          repairOrderId: roId,
          mechanicId: dbUser.id,
          description: parsed.data.description,
          hoursWorked: parsed.data.hoursWorked.toFixed(2),
          endedAt: new Date(),
        })
        .returning();

      res.status(201).json(created);
    } catch (error) {
      console.error('Create labor log error:', error);
      res.status(500).json({ error: 'Failed to log labor hours.' });
    }
  }
);

// ----------------------------------------------------------------------------
// INVOICING & PAYMENTS
// ----------------------------------------------------------------------------

async function recordPaymentTransaction(params: {
  shopId: number;
  invoiceId: number;
  receivedById?: number;
  amount: number;
  method: 'CASH' | 'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
  externalReference?: string;
  notes?: string;
}) {
  return await db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, params.invoiceId), eq(invoices.shopId, params.shopId)))
      .limit(1);

    if (!inv) throw new Error('Invoice not found.');
    if (inv.status === 'VOID') throw new Error('Cannot pay a voided invoice.');

    const currentBalance = Number(inv.balanceDue);
    if (currentBalance <= 0) throw new Error('Invoice is already paid in full.');

    const appliedAmount = Math.min(params.amount, currentBalance);
    const nextPaid = Number(inv.amountPaid) + appliedAmount;
    const nextBalance = Math.max(0, Number(inv.totalAmount) - nextPaid);
    const nextStatus = nextBalance <= 0.009 ? 'PAID' : 'PARTIALLY_PAID';

    const receiptNumber = `RCPT-${Date.now().toString().slice(-6)}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const [payment] = await tx
      .insert(payments)
      .values({
        shopId: params.shopId,
        invoiceId: inv.id,
        receivedById: params.receivedById ?? null,
        receiptNumber,
        amount: appliedAmount.toFixed(2),
        method: params.method,
        status: 'COMPLETED',
        externalReference: params.externalReference ?? null,
        notes: params.notes ?? null,
      })
      .returning();

    const [updatedInvoice] = await tx
      .update(invoices)
      .set({
        amountPaid: nextPaid.toFixed(2),
        balanceDue: nextBalance.toFixed(2),
        status: nextStatus,
        ...(nextStatus === 'PAID' ? { paidAt: new Date() } : {}),
      })
      .where(eq(invoices.id, inv.id))
      .returning();

    return { payment, invoice: updatedInvoice };
  });
}

gmsRouter.get(
  '/invoices',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'CUSTOMER']),
  async (req: AuthedDbRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const shopId = dbUser.shopId;

      if (dbUser.role === 'CUSTOMER') {
        const custIds = await getCustomerIdsForUser(shopId, dbUser);
        if (custIds.length === 0) return res.json([]);

        const invRows = await db
          .select()
          .from(invoices)
          .where(and(eq(invoices.shopId, shopId), inArray(invoices.customerId, custIds)))
          .orderBy(desc(invoices.issuedAt));

        if (invRows.length === 0) return res.json([]);
        const invIds = invRows.map((i) => i.id);
        const roIds = invRows.map((i) => i.repairOrderId);

        const [custRows, payRows, roRows] = await Promise.all([
          db
            .select()
            .from(customers)
            .where(and(eq(customers.shopId, shopId), inArray(customers.id, custIds))),
          db
            .select()
            .from(payments)
            .where(and(eq(payments.shopId, shopId), inArray(payments.invoiceId, invIds)))
            .orderBy(desc(payments.paidAt)),
          db
            .select()
            .from(repairOrders)
            .where(and(eq(repairOrders.shopId, shopId), inArray(repairOrders.id, roIds))),
        ]);

        const custMap = new Map(custRows.map((c) => [c.id, c]));
        const roMap = new Map(roRows.map((r) => [r.id, r]));
        const payMap = new Map<number, (typeof payRows)[number][]>();
        for (const p of payRows) {
          const list = payMap.get(p.invoiceId) ?? [];
          list.push(p);
          payMap.set(p.invoiceId, list);
        }

        return res.json(
          invRows.map((inv) => ({
            ...inv,
            customer: custMap.get(inv.customerId) ?? null,
            repairOrder: roMap.get(inv.repairOrderId) ?? null,
            payments: payMap.get(inv.id) ?? [],
          }))
        );
      }

      const [invRows, custRows, payRows, roRows] = await Promise.all([
        db
          .select()
          .from(invoices)
          .where(eq(invoices.shopId, shopId))
          .orderBy(desc(invoices.issuedAt)),
        db.select().from(customers).where(eq(customers.shopId, shopId)),
        db
          .select()
          .from(payments)
          .where(eq(payments.shopId, shopId))
          .orderBy(desc(payments.paidAt)),
        db.select().from(repairOrders).where(eq(repairOrders.shopId, shopId)),
      ]);

      const custMap = new Map(custRows.map((c) => [c.id, c]));
      const roMap = new Map(roRows.map((r) => [r.id, r]));
      const payMap = new Map<number, (typeof payRows)[number][]>();
      for (const p of payRows) {
        const list = payMap.get(p.invoiceId) ?? [];
        list.push(p);
        payMap.set(p.invoiceId, list);
      }

      res.json(
        invRows.map((inv) => ({
          ...inv,
          customer: custMap.get(inv.customerId) ?? null,
          repairOrder: roMap.get(inv.repairOrderId) ?? null,
          payments: payMap.get(inv.id) ?? [],
        }))
      );
    } catch (error) {
      console.error('List invoices error:', error);
      res.status(500).json({ error: 'Failed to load invoices.' });
    }
  }
);

gmsRouter.post(
  '/repair-orders/:id/invoice',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const roId = parsePositiveInt(req.params.id);
    if (!roId) return res.status(400).json({ error: 'Invalid repair order ID.' });

    try {
      const shopId = req.dbUser!.shopId;
      const created = await db.transaction(async (tx) => {
        const [ro] = await tx
          .select()
          .from(repairOrders)
          .where(and(eq(repairOrders.id, roId), eq(repairOrders.shopId, shopId)))
          .limit(1);
        if (!ro) throw new Error('Repair order not found.');

        const existingInv = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.repairOrderId, ro.id))
          .limit(1);
        if (existingInv.length > 0) return existingInv[0];

        const shop = await getDefaultShop();
        const items = await tx
          .select()
          .from(roLineItems)
          .where(eq(roLineItems.repairOrderId, ro.id));

        const billable = items.filter((i) => i.approvalStatus !== 'DECLINED');
        if (billable.length === 0) {
          throw new Error('Add at least one non-declined line item before generating an invoice.');
        }

        // Deduct any remaining non-deducted parts
        for (const item of billable) {
          if (item.itemType === 'PART' && item.partId && !item.deductedFromStock) {
            const [part] = await tx
              .select()
              .from(parts)
              .where(eq(parts.id, item.partId))
              .limit(1);
            if (part) {
              const qtyNeeded = Math.ceil(Number(item.quantity));
              if (part.stockQuantity < qtyNeeded) {
                throw new Error(`Insufficient stock for ${part.name}.`);
              }
              const nextBal = part.stockQuantity - qtyNeeded;
              await tx
                .update(parts)
                .set({ stockQuantity: nextBal, updatedAt: new Date() })
                .where(eq(parts.id, part.id));
              await tx
                .update(roLineItems)
                .set({ deductedFromStock: true, updatedAt: new Date() })
                .where(eq(roLineItems.id, item.id));
              await tx.insert(stockTransactions).values({
                shopId,
                partId: part.id,
                repairOrderId: ro.id,
                performedById: req.dbUser!.id,
                type: 'RO_DEDUCTION',
                quantityDelta: -qtyNeeded,
                balanceAfter: nextBal,
                notes: `Deducted on invoice generation for ${ro.roNumber}`,
              });
            }
          }
        }

        const subtotal = billable.reduce(
          (acc, item) => acc + Number(item.quantity) * Number(item.unitPrice),
          0
        );
        const discountTotal = billable.reduce(
          (acc, item) => acc + Number(item.discountAmount),
          0
        );
        const taxableTotal = billable
          .filter((i) => i.taxable)
          .reduce((acc, item) => acc + Number(item.lineTotal), 0);

        const taxRate = Number(shop.defaultTaxRate);
        const taxAmount = taxableTotal * (taxRate / 100);
        const totalAmount = Math.max(0, subtotal - discountTotal + taxAmount);

        const invCount = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(invoices)
          .where(eq(invoices.shopId, shopId));
        const nextNum = (invCount[0]?.count ?? 0) + 1;
        const invoiceNumber = `${shop.invoicePrefix}-${new Date().getFullYear()}-${String(
          nextNum
        ).padStart(4, '0')}`;

        const [invoice] = await tx
          .insert(invoices)
          .values({
            shopId,
            repairOrderId: ro.id,
            customerId: ro.customerId,
            invoiceNumber,
            status: 'UNPAID',
            subtotal: subtotal.toFixed(2),
            discountTotal: discountTotal.toFixed(2),
            taxRate: taxRate.toFixed(2),
            taxAmount: taxAmount.toFixed(2),
            totalAmount: totalAmount.toFixed(2),
            amountPaid: '0.00',
            balanceDue: totalAmount.toFixed(2),
            dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          })
          .returning();

        await tx
          .update(repairOrders)
          .set({
            status: 'INVOICED',
            inventoryDeducted: true,
            completedAt: ro.completedAt ?? new Date(),
            updatedAt: new Date(),
          })
          .where(eq(repairOrders.id, ro.id));

        await tx.insert(roStatusHistory).values({
          shopId,
          repairOrderId: ro.id,
          fromStatus: ro.status,
          toStatus: 'INVOICED',
          changedById: req.dbUser!.id,
          notes: `Invoice ${invoiceNumber} issued`,
        });

        await tx.insert(notificationLogs).values({
          shopId,
          customerId: ro.customerId,
          repairOrderId: ro.id,
          channel: 'EMAIL',
          recipient: 'customer-portal',
          subject: `Invoice ${invoiceNumber} Ready`,
          message: `Your invoice ${invoiceNumber} for $${totalAmount.toFixed(2)} is ready for review and payment.`,
          status: 'QUEUED',
        });

        return invoice;
      });

      res.status(201).json(created);
    } catch (error: any) {
      console.error('Generate invoice error:', error);
      res.status(400).json({ error: error.message || 'Failed to generate invoice.' });
    }
  }
);

const recordPaymentSchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['CASH', 'CARD', 'MOBILE_MONEY', 'BANK_TRANSFER']),
  externalReference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(240).optional(),
});

gmsRouter.post(
  '/invoices/:id/payments',
  requireRole(['ADMIN', 'SERVICE_ADVISOR']),
  async (req: AuthedDbRequest, res) => {
    const invoiceId = parsePositiveInt(req.params.id);
    if (!invoiceId) return res.status(400).json({ error: 'Invalid invoice ID.' });

    const parsed = recordPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment payload.' });
    }

    try {
      const result = await recordPaymentTransaction({
        shopId: req.dbUser!.shopId,
        invoiceId,
        receivedById: req.dbUser!.id,
        amount: parsed.data.amount,
        method: parsed.data.method,
        externalReference: parsed.data.externalReference,
        notes: parsed.data.notes,
      });

      res.status(201).json(result);
    } catch (error: any) {
      console.error('Record payment error:', error);
      res.status(400).json({ error: error.message || 'Failed to record payment.' });
    }
  }
);

// ----------------------------------------------------------------------------
// GEMINI MULTI-TURN CHATBOT
// ----------------------------------------------------------------------------

const chatRequestSchema = z.object({
  copilotRole: z.enum(['diagnostician', 'estimator', 'assistant', 'fast_lookup']),
  message: z.string().trim().min(1).max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().min(1),
      })
    )
    .max(40)
    .default([]),
  repairOrderId: z.number().int().positive().optional().nullable(),
});

gmsRouter.post('/chat', async (req: AuthedDbRequest, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
  }

  try {
    let roContext: string | undefined;

    if (parsed.data.repairOrderId) {
      const [ro] = await db
        .select()
        .from(repairOrders)
        .where(
          and(
            eq(repairOrders.id, parsed.data.repairOrderId),
            eq(repairOrders.shopId, req.dbUser!.shopId)
          )
        )
        .limit(1);

      if (ro) {
        const dbUser = req.dbUser!;
        if (dbUser.role === 'CUSTOMER') {
          const custIds = await getCustomerIdsForUser(dbUser.shopId, dbUser);
          if (!custIds.includes(ro.customerId)) {
            return res.status(403).json({ error: 'Forbidden: repair order belongs to another customer.' });
          }
        } else if (dbUser.role === 'MECHANIC' && ro.mechanicId !== dbUser.id) {
          return res.status(403).json({ error: 'Forbidden: repair order is assigned to another technician.' });
        }

        const [[veh], [cust], items, dvi] = await Promise.all([
          db.select().from(vehicles).where(eq(vehicles.id, ro.vehicleId)).limit(1),
          db.select().from(customers).where(eq(customers.id, ro.customerId)).limit(1),
          db.select().from(roLineItems).where(eq(roLineItems.repairOrderId, ro.id)),
          db.select().from(dviInspections).where(eq(dviInspections.repairOrderId, ro.id)),
        ]);

        roContext = [
          `RO Number: ${ro.roNumber} | Status: ${ro.status} | Priority: ${ro.priority}`,
          veh
            ? `Vehicle: ${veh.year} ${veh.make} ${veh.model} (${veh.engineType || 'Engine N/A'}, VIN: ${veh.vin}, Mileage: ${ro.intakeMileage})`
            : '',
          cust ? `Customer: ${cust.fullName}` : '',
          `Customer Concern: ${ro.customerConcern}`,
          ro.diagnosticNotes ? `Tech Diagnostic Notes: ${ro.diagnosticNotes}` : '',
          dvi.length
            ? `DVI Findings:\n${dvi
                .map((d) => `- [${d.condition}] ${d.category} / ${d.itemName}: ${d.technicianNotes || ''}`)
                .join('\n')}`
            : '',
          items.length
            ? `Estimate Line Items:\n${items
                .map((i) => `- (${i.itemType}, ${i.approvalStatus}) ${i.description} x${i.quantity} = $${i.lineTotal}`)
                .join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
      }
    }

    const result = await runCopilotChat({
      copilotRole: parsed.data.copilotRole as CopilotRoleId,
      message: parsed.data.message,
      history: parsed.data.history,
      roContext,
    });

    res.json(result);
  } catch (error: any) {
    console.error('Gemini chat error:', error);
    const status = error?.status || 500;
    const msg = error?.message || 'Gemini assistant request failed.';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
  }
});

// ----------------------------------------------------------------------------
// ANALYTICS: MONTHLY REVENUE VS LABOR HOURS
// ----------------------------------------------------------------------------

gmsRouter.get(
  '/analytics/monthly-performance',
  requireRole(['ADMIN', 'SERVICE_ADVISOR', 'MECHANIC']),
  async (req: AuthedDbRequest, res) => {
  try {
    const shopId = req.dbUser!.shopId;
    const now = new Date();
    const months: { monthKey: string; label: string; start: Date; end: Date }[] = [];

    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', {
        month: 'short',
        year: '2-digit',
      });
      months.push({ monthKey, label, start, end });
    }

    const [shopInvoices, shopOrders, shopItems, shopLaborLogs] = await Promise.all([
      db.select().from(invoices).where(eq(invoices.shopId, shopId)),
      db.select().from(repairOrders).where(eq(repairOrders.shopId, shopId)),
      db.select().from(roLineItems).where(eq(roLineItems.shopId, shopId)),
      db.select().from(laborLogs).where(eq(laborLogs.shopId, shopId)),
    ]);

    const invoicedRoIds = new Set(shopInvoices.map((inv) => inv.repairOrderId));

    const points = months.map(({ monthKey, label, start, end }) => {
      const inRange = (dt: Date) => dt >= start && dt < end;

      const invoicedRevenue = shopInvoices
        .filter((inv) => inv.status !== 'VOID' && inRange(new Date(inv.issuedAt)))
        .reduce((sum, inv) => sum + Number(inv.totalAmount), 0);

      const uninvoicedApprovedOrders = shopOrders.filter(
        (ro) => !invoicedRoIds.has(ro.id) && inRange(new Date(ro.createdAt))
      );
      const uninvoicedRoIds = new Set(uninvoicedApprovedOrders.map((r) => r.id));

      const approvedPipelineRevenue = shopItems
        .filter(
          (item) =>
            uninvoicedRoIds.has(item.repairOrderId) &&
            item.approvalStatus === 'APPROVED'
        )
        .reduce((sum, item) => sum + Number(item.lineTotal), 0);

      const loggedHours = shopLaborLogs
        .filter((log) => inRange(new Date(log.createdAt)))
        .reduce((sum, log) => sum + Number(log.hoursWorked), 0);

      const roIdsWithLogs = new Set(
        shopLaborLogs
          .filter((log) => inRange(new Date(log.createdAt)))
          .map((log) => log.repairOrderId)
      );

      const billedLaborHoursFallback = shopItems
        .filter(
          (item) =>
            item.itemType === 'LABOR' &&
            item.approvalStatus !== 'DECLINED' &&
            !roIdsWithLogs.has(item.repairOrderId) &&
            inRange(new Date(item.createdAt))
        )
        .reduce((sum, item) => sum + Number(item.quantity), 0);

      const totalRevenue = Number((invoicedRevenue + approvedPipelineRevenue).toFixed(2));
      const laborHours = Number((loggedHours + billedLaborHoursFallback).toFixed(2));
      const repairOrderCount = shopOrders.filter((ro) =>
        inRange(new Date(ro.createdAt))
      ).length;

      return {
        monthKey,
        label,
        revenue: totalRevenue,
        laborHours,
        invoicedRevenue: Number(invoicedRevenue.toFixed(2)),
        repairOrderCount,
      };
    });

    res.json(points);
  } catch (error) {
    console.error('Monthly performance analytics error:', error);
    res.status(500).json({ error: 'Failed to load monthly performance metrics.' });
  }
});
