// Thin layer over the generated types (S4). Regenerate with:
//   npx supabase gen types --lang typescript --linked --schema public > src/lib/database.generated.ts
// Add new table aliases here, never edit database.generated.ts by hand.
import type { Enums, Tables, TablesInsert, TablesUpdate } from './database.generated'

export type { Database, Json, Tables, TablesInsert, TablesUpdate } from './database.generated'

export type SchoolRole = Enums<'school_role'>
export type Gender = Enums<'gender'>

export type School = Tables<'schools'>
export type Profile = Tables<'profiles'>
export type SchoolMember = Tables<'school_members'>
export type EmailLog = Tables<'email_log'>
export type Specialty = Tables<'specialties'>
export type Tag = Tables<'tags'>
export type Student = Tables<'students'>
export type StudentInsert = TablesInsert<'students'>
export type StudentUpdate = TablesUpdate<'students'>

export type Teacher = Tables<'teachers'>
export type TeacherInsert = TablesInsert<'teachers'>
export type Plan = Tables<'plans'>
export type PlanInsert = TablesInsert<'plans'>
export type BillingCycle = Enums<'billing_cycle'>
export type Enrollment = Tables<'enrollments'>
export type EnrollmentStatus = Enums<'enrollment_status'>
export type ClassRow = Tables<'classes'>
export type ClassSchedule = Tables<'class_schedules'>
export type ClassLevel = Enums<'class_level'>
export type Payment = Tables<'payments'>
export type PaymentMethod = Enums<'payment_method'>
export type PaymentStatus = Enums<'payment_status'>
export type PaymentKind = Enums<'payment_kind'>
export type DiscountCode = Tables<'discount_codes'>
export type DiscountScope = Enums<'discount_scope'>
export type Expense = Tables<'expenses'>
export type ExpenseRule = Tables<'expense_rules'>
export type ExpenseCategory = Enums<'expense_category'>
export type ExpenseStatus = Enums<'expense_status'>
export type ExpenseRuleKind = Enums<'expense_rule_kind'>
export type TeacherPayMode = Enums<'teacher_pay_mode'>

export type ShopProduct = Tables<'shop_products'>
export type ShopVariant = Tables<'shop_variants'>
export type ShopOrder = Tables<'shop_orders'>
export type ShopOrderItem = Tables<'shop_order_items'>
export type ShopOrderStatus = Enums<'shop_order_status'>
