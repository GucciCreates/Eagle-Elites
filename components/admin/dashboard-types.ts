import type { ApplicationRow } from '@/components/admin/applications-tab';

/** Data shapes shared by the admin dashboard page and its tab components. */

/** Owners see everything; operations staff no money; accounts staff can't change trips. */
export type StaffRole = 'owner' | 'operations' | 'accounts';

export type Student = {
  id: string;
  /** AC vehicle: the monthly fee is route price + AC_SURCHARGE. */
  wants_ac?: boolean | null;
  full_name: string;
  email: string;
  status?: string;
  fee_status: string;
  institution: string | null;
  route_id: string | null;
  departure_group_id?: string | null;
  cnic_last4?: string | null;
  user_type?: string | null;
  pickup_area?: string | null;
  payment_proof_url?: string | null;
  phone?: string | null;
  photo_path?: string | null;
  gender?: 'female' | 'male' | null;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  guardian_relation?: string | null;
  /** The first riding day; fees repeat on it every month. */
  fee_start_date?: string | null;
  /** The first day not paid for yet. */
  fee_due_date?: string | null;
  fee_extended_until?: string | null;
  coaster_number?: string;
  driver_name?: string;
  driver_contact?: string;
  routes?: { name: string };
};

export type Route = { id: string; name: string; price: number };
export type Coaster = {
  id: string;
  coaster_number: string;
  vehicle_type?: string;
  seat_capacity?: number;
  maintenance_status?: string;
  default_route_id?: string | null;
  /** Its own home route, and its sector if it always goes to the same one (Setup › Routes & shifts). */
  home_route_id?: string | null;
  sector_id?: string | null;
  /** Version 3: where this van waits between shifts. */
  standby_home_route_id?: string | null;
  standby_sector_id?: string | null;
  standby_label?: string | null;
  standby_lat?: number | null;
  standby_lng?: number | null;
};
export type Driver = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  cnic?: string | null;
  usual_vehicle_id?: string | null;
  standby_home_route_id?: string | null;
  standby_sector_id?: string | null;
  standby_label?: string | null;
  standby_lat?: number | null;
  standby_lng?: number | null;
  active: boolean;
};
export type HelpMessage = {
  id: string;
  message: string;
  status: string;
  reply: string | null;
  created_at: string;
  is_urgent?: boolean;
  admin_read_at?: string | null;
  profiles?: { full_name: string; email: string };
};
export type ActivityEntry = { id: string; action: string; details: Record<string, unknown>; created_at: string };
export type Holiday = { id: string; date: string; reason: string };
export type Notification = {
  id: string;
  title: string;
  message: string;
  created_at: string;
  target_type?: string;
  target_value?: string | null;
};
export type DepartureSelection = { student_id: string; slot_id: string; selection_date: string };
export type AttendanceRecord = { student_id: string; assignment_date: string; driver_id?: string | null; driver_name?: string | null; attendance_status: 'present' | 'absent' | null; attendance_marked_at?: string | null };
export type Application = ApplicationRow;
export type DepartureGroup = {
  id: string;
  university: string;
  department: string;
  description: string;
  active: boolean;
};
export type DepartureSlot = {
  id: string;
  group_id: string;
  slot_date: string;
  slot_number: number;
  pickup_time: string;
  departure_time: string;
  notes: string;
  status: string;
};
export type SlotDraft = {
  slot_number: number;
  pickup_time: string;
  departure_time: string;
  notes: string;
  status: string;
};
export type DailyGroup = {
  route_id: string;
  route_name: string;
  students: Student[];
};
export type AssignmentGroup = {
  coaster_id?: string;
  driver_id?: string;
};
export type DailyAssignment = { id: string; student_id: string; assignment_date: string; route_id?: string | null; coaster_id: string | null; driver_id: string | null; seat_confirmed: boolean; profiles?: { full_name: string; route_id: string | null } | null; coasters?: { coaster_number: string; seat_capacity: number } | null };
export type WeeklyPlanRow = { student_id: string; week_start: string; day_of_week: string; profiles?: { full_name: string; route_id: string | null; routes?: { name: string } | null } | null; pickup_points?: { name: string } | null };
export type FeePayment = { student_id: string; fee_month: string; /** The fee day it pays from. */ period_start: string | null; /** The day the money arrived. */ paid_on: string | null; amount: number; recorded_at: string };
