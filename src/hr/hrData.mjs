import { generateId } from '../crm/crmData.mjs';

export const DEPARTMENTS = [
  'Engineering',
  'Sales',
  'Operations',
  'Design',
  'Finance',
  'HR',
];

export const EMPLOYEE_STATUSES = ['Active', 'On Leave', 'Probation', 'Offboarded'];
export const LEAVE_TYPES = ['Annual', 'Sick', 'Casual', 'Remote'];
export const LEAVE_STATUSES = ['Pending', 'Approved', 'Rejected'];
export const ATTENDANCE_STATUSES = ['Present', 'Remote', 'Half Day', 'Absent'];

export function createInitialHrState() {
  const today = new Date().toISOString().slice(0, 10);
  return {
    employees: [
      {
        id: 'emp-1',
        name: 'Aarav Mehta',
        email: 'aarav.mehta@vardaan.local',
        role: 'Account Executive',
        department: 'Sales',
        status: 'Active',
        joinDate: '2024-03-15',
      },
      {
        id: 'emp-2',
        name: 'Priya Nair',
        email: 'priya.nair@vardaan.local',
        role: 'Sales Manager',
        department: 'Sales',
        status: 'Active',
        joinDate: '2023-08-01',
      },
      {
        id: 'emp-3',
        name: 'Rohan Kapoor',
        email: 'rohan.kapoor@vardaan.local',
        role: 'Full-Stack Engineer',
        department: 'Engineering',
        status: 'Active',
        joinDate: '2025-01-10',
      },
      {
        id: 'emp-4',
        name: 'Elena Vance',
        email: 'elena.vance@vardaan.local',
        role: 'Product Designer',
        department: 'Design',
        status: 'On Leave',
        joinDate: '2024-06-20',
      },
    ],
    leaveRequests: [
      {
        id: 'lv-1',
        employeeName: 'Elena Vance',
        type: 'Annual',
        startDate: '2026-12-07',
        endDate: '2026-12-10',
        reason: 'Family travel',
        status: 'Approved',
      },
      {
        id: 'lv-2',
        employeeName: 'Rohan Kapoor',
        type: 'Remote',
        startDate: '2026-12-11',
        endDate: '2026-12-12',
        reason: 'Working from hometown',
        status: 'Pending',
      },
    ],
    attendance: [
      {
        id: 'att-1',
        employeeName: 'Aarav Mehta',
        date: today,
        checkIn: '09:15',
        checkOut: '18:00',
        status: 'Present',
      },
      {
        id: 'att-2',
        employeeName: 'Priya Nair',
        date: today,
        checkIn: '09:05',
        checkOut: '17:50',
        status: 'Present',
      },
      {
        id: 'att-3',
        employeeName: 'Rohan Kapoor',
        date: today,
        checkIn: '09:30',
        checkOut: '18:15',
        status: 'Remote',
      },
    ],
  };
}

export function computeHrMetrics(state) {
  const employees = state.employees ?? [];
  const leaveRequests = state.leaveRequests ?? [];
  const attendance = state.attendance ?? [];
  const today = new Date().toISOString().slice(0, 10);

  return {
    totalEmployees: employees.length,
    activeEmployees: employees.filter((e) => e.status === 'Active').length,
    pendingLeaves: leaveRequests.filter((l) => l.status === 'Pending').length,
    presentToday: attendance.filter(
      (a) => a.date === today && (a.status === 'Present' || a.status === 'Remote')
    ).length,
  };
}

export function filterEmployees(
  employees,
  { query = '', department = 'All', status = 'All' } = {}
) {
  const q = query.trim().toLowerCase();
  return employees.filter((e) => {
    if (department !== 'All' && e.department !== department) return false;
    if (status !== 'All' && e.status !== status) return false;
    if (!q) return true;
    return [e.name, e.email, e.role, e.department, e.status]
      .filter(Boolean)
      .some((f) => String(f).toLowerCase().includes(q));
  });
}

export function createHrRecordId() {
  return generateId();
}
