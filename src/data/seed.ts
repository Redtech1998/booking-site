import { StaffMember, Booking, AttendanceRecord, Client, LeaveRequest } from "@/types";

// Client-safe empty fallbacks (real staff credentials are strictly server-only in serverSeed.ts)
export const STAFF: StaffMember[] = [];
export const SEED_CLIENTS: Client[] = [];
export const SEED_BOOKINGS: Booking[] = [];
export const SEED_ATTENDANCE: AttendanceRecord[] = [];
export const SEED_LEAVES: LeaveRequest[] = [];
