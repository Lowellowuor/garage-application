import crypto from 'node:crypto';
import * as dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  bays,
  customers,
  dviInspections,
  laborLogs,
  mileageLogs,
  parts,
  repairOrders,
  roLineItems,
  roStatusHistory,
  shops,
  stockTransactions,
  suppliers,
  users,
  vehicles,
} from './schema.ts';

dotenv.config();

export async function seedDatabase() {
  const existingShop = await db
    .select()
    .from(shops)
    .where(eq(shops.slug, 'apex-auto-diagnostics'))
    .limit(1);

  if (existingShop.length > 0) {
    console.log('Seed skipped: Apex Auto & Diagnostics already exists.');
    return { seeded: false, shopId: existingShop[0].id };
  }

  return await db.transaction(async (tx) => {
    // 1. Shop (Tenant)
    const [shop] = await tx
      .insert(shops)
      .values({
        name: 'Apex Auto & Diagnostics',
        slug: 'apex-auto-diagnostics',
        email: 'service@apexautodiagnostics.com',
        phone: '+1 (512) 555-0194',
        address: '4120 Burnet Rd, Suite B, Austin, TX 78756',
        taxId: 'TX-84-2910482',
        defaultTaxRate: '8.25',
        defaultLaborRate: '125.00',
        currency: 'USD',
        roPrefix: 'RO',
        invoicePrefix: 'INV',
      })
      .returning();

    // 2. Service Bays
    const insertedBays = await tx
      .insert(bays)
      .values([
        {
          shopId: shop.id,
          name: 'Bay 1 - Two-Post Lift',
          bayType: 'Heavy Mechanical',
          isActive: true,
        },
        {
          shopId: shop.id,
          name: 'Bay 2 - Alignment Rack',
          bayType: 'Alignment & Suspension',
          isActive: true,
        },
        {
          shopId: shop.id,
          name: 'Bay 3 - Diagnostics & EV',
          bayType: 'Electrical & Diagnostics',
          isActive: true,
        },
        {
          shopId: shop.id,
          name: 'Bay 4 - Express Pit',
          bayType: 'Preventive Maintenance',
          isActive: true,
        },
      ])
      .returning();

    // 3. Users (All 4 RBAC Roles)
    const insertedUsers = await tx
      .insert(users)
      .values([
        {
          uid: 'seed-admin-001',
          shopId: shop.id,
          email: 'owner@apexautodiagnostics.com',
          fullName: 'David Mercer',
          phone: '+1 (512) 555-0101',
          role: 'ADMIN',
          isActive: true,
        },
        {
          uid: 'seed-advisor-001',
          shopId: shop.id,
          email: 'advisor@apexautodiagnostics.com',
          fullName: 'Claire Bennett',
          phone: '+1 (512) 555-0102',
          role: 'SERVICE_ADVISOR',
          isActive: true,
        },
        {
          uid: 'seed-mechanic-001',
          shopId: shop.id,
          email: 'marcus.tech@apexautodiagnostics.com',
          fullName: 'Marcus Vance',
          phone: '+1 (512) 555-0103',
          role: 'MECHANIC',
          specialty: 'Powertrain, Brakes & Suspension',
          hourlyCostRate: '38.00',
          isActive: true,
        },
        {
          uid: 'seed-mechanic-002',
          shopId: shop.id,
          email: 'elena.tech@apexautodiagnostics.com',
          fullName: 'Elena Rostova',
          phone: '+1 (512) 555-0104',
          role: 'MECHANIC',
          specialty: 'Master Diagnostics & Hybrid/EV',
          hourlyCostRate: '42.00',
          isActive: true,
        },
        {
          uid: 'seed-customer-001',
          shopId: shop.id,
          email: 'jordan.hale@example.com',
          fullName: 'Jordan Hale',
          phone: '+1 (512) 555-0148',
          role: 'CUSTOMER',
          isActive: true,
        },
      ])
      .returning();

    const advisor = insertedUsers.find((u) => u.role === 'SERVICE_ADVISOR')!;
    const mechanic1 = insertedUsers.find((u) => u.email.startsWith('marcus'))!;
    const mechanic2 = insertedUsers.find((u) => u.email.startsWith('elena'))!;
    const customerUser = insertedUsers.find((u) => u.role === 'CUSTOMER')!;

    // 4. Suppliers
    const insertedSuppliers = await tx
      .insert(suppliers)
      .values([
        {
          shopId: shop.id,
          name: 'Bosch Automotive Aftermarket',
          contactName: 'Greg Holloway',
          phone: '+1 (800) 555-0182',
          email: 'orders@bosch-aftermarket.example.com',
          address: '800 Industrial Pkwy, Dallas, TX 75207',
        },
        {
          shopId: shop.id,
          name: 'NAPA ProLink Parts',
          contactName: 'Sandra Kim',
          phone: '+1 (512) 555-0177',
          email: 'prolink@napa-austin.example.com',
          address: '1904 N Lamar Blvd, Austin, TX 78705',
        },
      ])
      .returning();

    // 5. Inventory Parts (2 items intentionally below lowStockThreshold for alerts)
    const insertedParts = await tx
      .insert(parts)
      .values([
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[0].id,
          sku: 'BRK-CER-4401',
          oemPartNumber: '04465-0E060',
          name: 'QuietCast Ceramic Front Brake Pad Set',
          brand: 'Bosch',
          category: 'Brakes',
          costPrice: '42.50',
          retailPrice: '89.95',
          stockQuantity: 11,
          lowStockThreshold: 4,
          binLocation: 'A-12',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[1].id,
          sku: 'BRK-ROT-8820',
          oemPartNumber: '43512-0E030',
          name: 'Vented Front Brake Rotor (Pair)',
          brand: 'Brembo',
          category: 'Brakes',
          costPrice: '96.00',
          retailPrice: '188.00',
          stockQuantity: 2,
          lowStockThreshold: 4,
          binLocation: 'A-14',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[0].id,
          sku: 'FLT-OIL-1092',
          oemPartNumber: '90915-YZZD3',
          name: 'Spin-On Synthetic Oil Filter',
          brand: 'Bosch',
          category: 'Filters',
          costPrice: '6.80',
          retailPrice: '16.50',
          stockQuantity: 28,
          lowStockThreshold: 8,
          binLocation: 'B-03',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[1].id,
          sku: 'OIL-5W30-SYN',
          oemPartNumber: 'MOB-120760',
          name: 'Full Synthetic 5W-30 Motor Oil (1 Quart)',
          brand: 'Mobil 1',
          category: 'Fluids',
          costPrice: '6.40',
          retailPrice: '13.50',
          stockQuantity: 42,
          lowStockThreshold: 12,
          binLocation: 'LUBE-01',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[0].id,
          sku: 'IGN-SPK-7710',
          oemPartNumber: '12290-5A2-A01',
          name: 'Laser Iridium Spark Plug',
          brand: 'NGK',
          category: 'Ignition',
          costPrice: '11.20',
          retailPrice: '24.95',
          stockQuantity: 3,
          lowStockThreshold: 6,
          binLocation: 'C-05',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[1].id,
          sku: 'BAT-AGM-H6',
          oemPartNumber: '48H6-AGM',
          name: 'AGM 12V Automotive Battery (Group H6)',
          brand: 'Interstate',
          category: 'Electrical',
          costPrice: '148.00',
          retailPrice: '259.00',
          stockQuantity: 5,
          lowStockThreshold: 2,
          binLocation: 'E-01',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[0].id,
          sku: 'FLT-CAB-3011',
          oemPartNumber: '87139-0E040',
          name: 'Activated Carbon Cabin Air Filter',
          brand: 'Mann-Filter',
          category: 'Filters',
          costPrice: '14.00',
          retailPrice: '34.00',
          stockQuantity: 14,
          lowStockThreshold: 5,
          binLocation: 'B-09',
        },
        {
          shopId: shop.id,
          supplierId: insertedSuppliers[1].id,
          sku: 'SUS-SWY-2204',
          oemPartNumber: '48820-0E010',
          name: 'Front Stabilizer Sway Bar Link',
          brand: 'Moog',
          category: 'Suspension',
          costPrice: '26.50',
          retailPrice: '58.00',
          stockQuantity: 8,
          lowStockThreshold: 4,
          binLocation: 'D-04',
        },
      ])
      .returning();

    const brakePads = insertedParts[0];
    const brakeRotors = insertedParts[1];
    const oilFilter = insertedParts[2];
    const motorOil = insertedParts[3];
    const batteryAgm = insertedParts[5];
    const cabinFilter = insertedParts[6];

    // 6. Customers
    const insertedCustomers = await tx
      .insert(customers)
      .values([
        {
          shopId: shop.id,
          userId: customerUser.id,
          fullName: 'Jordan Hale',
          phone: '+1 (512) 555-0148',
          email: 'jordan.hale@example.com',
          address: '2108 South Congress Ave, Austin, TX 78704',
          notes: 'Prefers SMS updates before 5 PM.',
        },
        {
          shopId: shop.id,
          fullName: 'Priya Nair',
          phone: '+1 (512) 555-0163',
          email: 'priya.nair@example.com',
          address: '9402 Great Hills Trail, Austin, TX 78759',
          taxId: 'TX-FLEET-109',
          notes: 'Small business fleet account (2 vehicles).',
        },
        {
          shopId: shop.id,
          fullName: 'Carlos Mendoza',
          phone: '+1 (512) 555-0189',
          email: 'c.mendoza@example.com',
          address: '1410 East Cesar Chavez St, Austin, TX 78702',
        },
      ])
      .returning();

    // 7. Vehicles
    const insertedVehicles = await tx
      .insert(vehicles)
      .values([
        {
          shopId: shop.id,
          customerId: insertedCustomers[0].id,
          make: 'Toyota',
          model: 'Highlander XLE',
          year: 2021,
          licensePlate: 'TX-KLP-4821',
          vin: '5TDGZRBH4MS104928',
          engineType: '3.5L V6 DOHC',
          color: 'Magnetic Gray',
          currentMileage: 64320,
        },
        {
          shopId: shop.id,
          customerId: insertedCustomers[1].id,
          make: 'Honda',
          model: 'CR-V Hybrid Touring',
          year: 2023,
          licensePlate: 'TX-VNR-9032',
          vin: '7FARW2H96PE021844',
          engineType: '2.0L Atkinson I4 Hybrid',
          color: 'Platinum White',
          currentMileage: 38450,
        },
        {
          shopId: shop.id,
          customerId: insertedCustomers[1].id,
          make: 'Ford',
          model: 'Transit 250 Cargo',
          year: 2020,
          licensePlate: 'TX-FLT-2219',
          vin: '1FTBR1C89LKA78310',
          engineType: '3.5L PFDi V6',
          color: 'Oxford White',
          currentMileage: 91200,
        },
        {
          shopId: shop.id,
          customerId: insertedCustomers[2].id,
          make: 'Volkswagen',
          model: 'GTI Autobahn',
          year: 2022,
          licensePlate: 'TX-GTR-7740',
          vin: '3VW6T7AU5NM018392',
          engineType: '2.0L TSI Turbo I4',
          color: 'Tornado Red',
          currentMileage: 44110,
        },
      ])
      .returning();

    // 8. Active Repair Order #1 (IN_PROGRESS)
    const [activeRo] = await tx
      .insert(repairOrders)
      .values({
        shopId: shop.id,
        roNumber: 'RO-2026-0001',
        customerId: insertedCustomers[0].id,
        vehicleId: insertedVehicles[0].id,
        serviceAdvisorId: advisor.id,
        mechanicId: mechanic1.id,
        bayId: insertedBays[0].id,
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        intakeMileage: 64320,
        customerConcern:
          'Grinding noise from front wheels under braking and 65k mile synthetic oil service.',
        diagnosticNotes:
          'Front brake pads down to 2mm with heat-spotted rotors. Performing pad/rotor replacement and full synthetic oil service.',
        internalNotes: 'Customer approved full brake job via phone at 10:15 AM.',
        portalToken: crypto.randomBytes(16).toString('hex'),
        approvedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        startedAt: new Date(Date.now() - 90 * 60 * 1000),
        estimatedCompletionAt: new Date(Date.now() + 3 * 60 * 60 * 1000),
        inventoryDeducted: true,
      })
      .returning();

    // Active Repair Order #2 (PENDING_APPROVAL)
    const [pendingRo] = await tx
      .insert(repairOrders)
      .values({
        shopId: shop.id,
        roNumber: 'RO-2026-0002',
        customerId: insertedCustomers[1].id,
        vehicleId: insertedVehicles[1].id,
        serviceAdvisorId: advisor.id,
        mechanicId: mechanic2.id,
        bayId: insertedBays[2].id,
        status: 'PENDING_APPROVAL',
        priority: 'NORMAL',
        intakeMileage: 38450,
        customerConcern:
          'Slow morning crank and intermittent dash warning light; cabin airflow feels weak.',
        diagnosticNotes:
          '12V AGM battery load-tested at 58% SOH (replace recommended). Cabin air filter heavily restricted.',
        portalToken: crypto.randomBytes(16).toString('hex'),
        estimatedCompletionAt: new Date(Date.now() + 5 * 60 * 60 * 1000),
        inventoryDeducted: false,
      })
      .returning();

    // 9. Mileage Logs
    await tx.insert(mileageLogs).values([
      {
        shopId: shop.id,
        vehicleId: insertedVehicles[0].id,
        repairOrderId: activeRo.id,
        mileage: 64320,
        notes: 'Intake odometer reading for RO-2026-0001',
      },
      {
        shopId: shop.id,
        vehicleId: insertedVehicles[1].id,
        repairOrderId: pendingRo.id,
        mileage: 38450,
        notes: 'Intake odometer reading for RO-2026-0002',
      },
    ]);

    // 10. DVI Inspections
    await tx.insert(dviInspections).values([
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        mechanicId: mechanic1.id,
        category: 'Brakes',
        itemName: 'Front Brake Pads & Rotors',
        condition: 'RED',
        technicianNotes:
          'Inner pads at 2mm; rotors scored and below discard spec.',
        customerApproved: true,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        mechanicId: mechanic1.id,
        category: 'Tires & Wheels',
        itemName: 'Tire Tread Depth & Alignment Wear',
        condition: 'YELLOW',
        technicianNotes:
          'Front tires at 5/32", slight inner shoulder wear. Recommend alignment next visit.',
        customerApproved: false,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        mechanicId: mechanic1.id,
        category: 'Fluids & Filters',
        itemName: 'Coolant, Brake Fluid & Belts',
        condition: 'GREEN',
        technicianNotes: 'All fluid levels clean and serpentine belt intact.',
        customerApproved: true,
      },
      {
        shopId: shop.id,
        repairOrderId: pendingRo.id,
        mechanicId: mechanic2.id,
        category: 'Battery & Electrical',
        itemName: '12V Auxiliary AGM Battery Load Test',
        condition: 'RED',
        technicianNotes: 'Measured 390 CCA vs 640 CCA rated. Failing under load.',
        customerApproved: null,
      },
      {
        shopId: shop.id,
        repairOrderId: pendingRo.id,
        mechanicId: mechanic2.id,
        category: 'HVAC & Filters',
        itemName: 'Cabin Air Filter',
        condition: 'YELLOW',
        technicianNotes: 'Heavy debris buildup restricting blower airflow.',
        customerApproved: null,
      },
    ]);

    // 11. RO Line Items
    await tx.insert(roLineItems).values([
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'PART',
        partId: brakePads.id,
        description: brakePads.name,
        quantity: '1.00',
        unitPrice: brakePads.retailPrice,
        unitCost: brakePads.costPrice,
        taxable: true,
        lineTotal: '89.95',
        approvalStatus: 'APPROVED',
        deductedFromStock: true,
        sortOrder: 1,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'PART',
        partId: brakeRotors.id,
        description: brakeRotors.name,
        quantity: '1.00',
        unitPrice: brakeRotors.retailPrice,
        unitCost: brakeRotors.costPrice,
        taxable: true,
        lineTotal: '188.00',
        approvalStatus: 'APPROVED',
        deductedFromStock: true,
        sortOrder: 2,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'PART',
        partId: oilFilter.id,
        description: oilFilter.name,
        quantity: '1.00',
        unitPrice: oilFilter.retailPrice,
        unitCost: oilFilter.costPrice,
        taxable: true,
        lineTotal: '16.50',
        approvalStatus: 'APPROVED',
        deductedFromStock: true,
        sortOrder: 3,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'PART',
        partId: motorOil.id,
        description: motorOil.name,
        quantity: '6.00',
        unitPrice: motorOil.retailPrice,
        unitCost: motorOil.costPrice,
        taxable: true,
        lineTotal: '81.00',
        approvalStatus: 'APPROVED',
        deductedFromStock: true,
        sortOrder: 4,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'LABOR',
        mechanicId: mechanic1.id,
        description:
          'Front Brake Pad & Rotor Replacement + Caliper Slide Service',
        quantity: '1.80',
        unitPrice: '125.00',
        unitCost: '38.00',
        taxable: false,
        lineTotal: '225.00',
        approvalStatus: 'APPROVED',
        sortOrder: 5,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'LABOR',
        mechanicId: mechanic1.id,
        description: 'Full Synthetic Oil & Filter Change + Multi-Point Check',
        quantity: '0.60',
        unitPrice: '125.00',
        unitCost: '38.00',
        taxable: false,
        lineTotal: '75.00',
        approvalStatus: 'APPROVED',
        sortOrder: 6,
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        itemType: 'SUBLET_FEE',
        description: 'Environmental Shop Supplies & Hazardous Waste Disposal',
        quantity: '1.00',
        unitPrice: '18.50',
        unitCost: '0.00',
        taxable: true,
        lineTotal: '18.50',
        approvalStatus: 'APPROVED',
        sortOrder: 7,
      },
      // Pending RO line items
      {
        shopId: shop.id,
        repairOrderId: pendingRo.id,
        itemType: 'PART',
        partId: batteryAgm.id,
        description: batteryAgm.name,
        quantity: '1.00',
        unitPrice: batteryAgm.retailPrice,
        unitCost: batteryAgm.costPrice,
        taxable: true,
        lineTotal: '259.00',
        approvalStatus: 'PENDING',
        sortOrder: 1,
      },
      {
        shopId: shop.id,
        repairOrderId: pendingRo.id,
        itemType: 'PART',
        partId: cabinFilter.id,
        description: cabinFilter.name,
        quantity: '1.00',
        unitPrice: cabinFilter.retailPrice,
        unitCost: cabinFilter.costPrice,
        taxable: true,
        lineTotal: '34.00',
        approvalStatus: 'PENDING',
        sortOrder: 2,
      },
      {
        shopId: shop.id,
        repairOrderId: pendingRo.id,
        itemType: 'LABOR',
        mechanicId: mechanic2.id,
        description: 'Battery Replacement, BMS Reset & Charging System Test',
        quantity: '0.80',
        unitPrice: '125.00',
        unitCost: '42.00',
        taxable: false,
        lineTotal: '100.00',
        approvalStatus: 'PENDING',
        sortOrder: 3,
      },
    ]);

    // 12. Labor Logs & Stock Transactions & RO Status History
    await tx.insert(laborLogs).values([
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        mechanicId: mechanic1.id,
        description: 'Teardown front brakes, clean hub faces & measure runout',
        hoursWorked: '0.85',
        startedAt: new Date(Date.now() - 85 * 60 * 1000),
        endedAt: new Date(Date.now() - 35 * 60 * 1000),
      },
    ]);

    await tx.insert(stockTransactions).values([
      {
        shopId: shop.id,
        partId: brakePads.id,
        repairOrderId: activeRo.id,
        performedById: advisor.id,
        type: 'RO_DEDUCTION',
        quantityDelta: -1,
        balanceAfter: 11,
        notes: 'Deducted for RO-2026-0001',
      },
      {
        shopId: shop.id,
        partId: brakeRotors.id,
        repairOrderId: activeRo.id,
        performedById: advisor.id,
        type: 'RO_DEDUCTION',
        quantityDelta: -1,
        balanceAfter: 2,
        notes: 'Deducted for RO-2026-0001',
      },
    ]);

    await tx.insert(roStatusHistory).values([
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        fromStatus: null,
        toStatus: 'DRAFT_ESTIMATE',
        changedById: advisor.id,
        notes: 'Vehicle checked in at service drive',
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        fromStatus: 'DRAFT_ESTIMATE',
        toStatus: 'APPROVED',
        changedById: advisor.id,
        notes: 'Customer approved estimate',
      },
      {
        shopId: shop.id,
        repairOrderId: activeRo.id,
        fromStatus: 'APPROVED',
        toStatus: 'IN_PROGRESS',
        changedById: mechanic1.id,
        notes: 'Moved onto Bay 1 lift',
      },
      {
        shopId: shop.id,
        repairOrderId: pendingRo.id,
        fromStatus: null,
        toStatus: 'PENDING_APPROVAL',
        changedById: advisor.id,
        notes: 'Digital inspection sent to customer portal',
      },
    ]);

    console.log('Seed completed successfully for Apex Auto & Diagnostics.');
    return {
      seeded: true,
      shopId: shop.id,
      activeRoNumber: activeRo.roNumber,
      pendingRoNumber: pendingRo.roNumber,
    };
  });
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  seedDatabase()
    .then((res) => {
      console.log('Seed result:', res);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
