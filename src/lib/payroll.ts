import { AttendanceRecord, LeaveRequest, StaffMember } from "@/types";
import { StudioHoliday } from "@/data/servicesData";

export interface MonthlyPayrollSummary {
  monthLabel: string;
  monthYm: string;
  baseSalary: number;
  workingDaysInMonth: number;
  presentDays: number;
  approvedLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  deductionAmount: number;
  netPayable: number;
}

const PAID_LEAVE_ALLOWANCE_PER_MONTH = 1; // 1 casual paid day allowed per month

export function computeMonthlyPayrollSummary(
  member: StaffMember,
  attendance: AttendanceRecord[],
  leaves: LeaveRequest[],
  holidays: StudioHoliday[],
  todayIst: string
): MonthlyPayrollSummary {
  const [yStr, mStr, dStr] = todayIst.split("-");
  const year = Number(yStr) || new Date().getFullYear();
  const monthIdx = (Number(mStr) || 1) - 1;
  const monthYm = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const maxDayCounted = Math.min(daysInMonth, Number(dStr) || daysInMonth);
  const holidaySet = new Set(holidays.map((h) => h.date));

  let totalWorkingDaysInMonth = 0;
  let elapsedWorkingDays = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${monthYm}-${String(d).padStart(2, "0")}`;
    const dt = new Date(`${ymd}T00:00:00`);
    const isOff = dt.getDay() === 0 || holidaySet.has(ymd);
    if (!isOff) {
      totalWorkingDaysInMonth += 1;
      if (d <= maxDayCounted) elapsedWorkingDays += 1;
    }
  }

  const presentDates = new Set(
    attendance
      .filter((a) => a.staffId === member.id && a.date?.startsWith(monthYm))
      .map((a) => a.date)
  );
  const presentDays = presentDates.size;

  const approvedLeaveDays = leaves
    .filter(
      (l) =>
        l.staffId === member.id &&
        l.status === "approved" &&
        (l.startDate?.startsWith(monthYm) || l.endDate?.startsWith(monthYm))
    )
    .reduce((sum, l) => sum + Math.max(0, Number(l.totalDays) || 0), 0);

  const unpaidLeaveDays = Math.max(0, approvedLeaveDays - PAID_LEAVE_ALLOWANCE_PER_MONTH);
  // Count unexplained absences past elapsed working days (only if attendance tracking has records)
  const rawGap = Math.max(0, elapsedWorkingDays - presentDays - approvedLeaveDays);
  const absentDays = presentDays > 0 || approvedLeaveDays > 0 ? rawGap : 0;
  const totalDeductibleDays = unpaidLeaveDays + absentDays;

  const baseSalary = Math.max(0, Number(member.baseSalary) || 0);
  const perDayRate = totalWorkingDaysInMonth > 0 ? baseSalary / totalWorkingDaysInMonth : 0;
  const deductionAmount = Math.round(totalDeductibleDays * perDayRate);
  const netPayable = Math.max(0, baseSalary - deductionAmount);

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  return {
    monthLabel: `${monthNames[monthIdx] || ""} ${year}`,
    monthYm,
    baseSalary,
    workingDaysInMonth: totalWorkingDaysInMonth,
    presentDays,
    approvedLeaveDays,
    unpaidLeaveDays,
    absentDays,
    deductionAmount,
    netPayable,
  };
}
